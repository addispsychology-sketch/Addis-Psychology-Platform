begin;
create table public.push_devices (
 id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 token text not null unique check(length(token) between 20 and 2048),
 enabled boolean not null default true,
 updated_at timestamptz not null default now()
);
create index push_devices_by_user on public.push_devices(user_id) where enabled;
alter table public.push_devices enable row level security;
revoke all on public.push_devices from public,anon,authenticated;
grant select,insert,update,delete on public.push_devices to service_role;
create function public.register_push_device(actor uuid,installation uuid,fcm_token text,opted_in boolean) returns void
language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(actor::text,3));
 if not exists(select 1 from public.account_status where user_id=actor and status<>'active') then
  if (select count(*) from public.push_devices where user_id=actor and id<>installation)>=10 then raise exception 'Remove an old device before adding another.'; end if;
  delete from public.push_devices where token=fcm_token and id<>installation;
  insert into public.push_devices(id,user_id,token,enabled) values(installation,actor,fcm_token,opted_in)
  on conflict(id) do update set user_id=excluded.user_id,token=excluded.token,enabled=excluded.enabled,updated_at=now();
 else raise exception 'Account unavailable.'; end if;
end $$;
revoke all on function public.register_push_device(uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.register_push_device(uuid,uuid,text,boolean) to service_role;
alter table public.notification_jobs drop constraint notification_jobs_channel_check;
alter table public.notification_jobs add constraint notification_jobs_channel_check check(channel in ('telegram','email','fcm'));
alter table public.notification_jobs drop constraint notification_jobs_kind_check;
alter table public.notification_jobs add constraint notification_jobs_kind_check check(kind in ('message','appointment','reminder','payment','admin_booking','admin_payment','application','telegram_support','call'));
alter table public.notification_jobs add column push_data jsonb;
create function private.queue_android_message() returns trigger language plpgsql security definer set search_path='' as $$
declare recipient_id uuid; destination text;
begin
 select case when new.sender_id=c.client_id then p.user_id else c.client_id end,
 case when new.sender_id=c.client_id then '/portal?conversation='||c.id::text else '/chat?therapist='||c.therapist_id::text end
 into recipient_id,destination from public.conversations c join public.practitioners p on p.id=c.therapist_id where c.id=new.conversation_id;
 if exists(select 1 from public.push_devices where user_id=recipient_id and enabled) then
  insert into public.notification_jobs(recipient,channel,kind,path,summary,dedupe_key,conversation_id,message_at,push_data)
  values(recipient_id,'fcm','message',destination,'You have a new message.','android:message:'||new.id,new.conversation_id,new.created_at,jsonb_build_object('messageId',new.id,'conversationId',new.conversation_id));
 end if;return new;
end $$;
revoke all on function private.queue_android_message() from public,anon,authenticated;
create trigger queue_android_message after insert on public.messages for each row execute function private.queue_android_message();
create function private.queue_android_call() returns trigger language plpgsql security definer set search_path='' as $$
declare who uuid;
begin
 if tg_op='UPDATE' and new.state=old.state then return new;end if;
 if new.state not in ('ringing','accepted','ended') then return new;end if;
 for who in select unnest(array[new.client_id,new.therapist_user_id]) loop
  if new.state='ringing' and who=new.caller_id then continue;end if;
  if exists(select 1 from public.push_devices where user_id=who and enabled) then
   insert into public.notification_jobs(recipient,channel,kind,path,summary,dedupe_key,conversation_id,push_data)
   values(who,'fcm','call','/chat','Private call','android:call:'||new.id||':'||new.state||':'||who,new.conversation_id,
    jsonb_build_object('callId',new.id,'state',new.state,'expiresAt',new.expires_at,'recipient',who));
  end if;
 end loop;return new;
end $$;
revoke all on function private.queue_android_call() from public,anon,authenticated;
create trigger queue_android_call after insert or update of state on public.live_calls for each row execute function private.queue_android_call();
-- Wake only for real device notifications; no new idle polling or public webhook.
create function private.wake_android_notifications() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.channel='fcm' then
  begin perform private.wake_notifications();exception when others then null;end;
 end if;return new;
end $$;
revoke all on function private.wake_android_notifications() from public,anon,authenticated;
create trigger wake_android_notifications after insert on public.notification_jobs for each row execute function private.wake_android_notifications();
-- Time-sensitive ringing must not wait behind old email retries.
create or replace function public.claim_notification_jobs() returns setof public.notification_jobs
language sql security definer set search_path='' as $$
 update public.notification_jobs j set attempts=attempts+1,lease_until=now()+interval '5 minutes',lease_token=gen_random_uuid()
 where id in (select id from public.notification_jobs where delivered_at is null and attempts<8 and due_at<=now() and (lease_until is null or lease_until<now())
 order by case when kind='call' then 0 else 1 end,due_at limit 20 for update skip locked) returning *;
$$;
revoke all on function public.claim_notification_jobs() from public,anon,authenticated;
grant execute on function public.claim_notification_jobs() to service_role;
commit;
