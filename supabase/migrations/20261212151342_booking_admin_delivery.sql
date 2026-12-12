begin;
alter table public.appointments add column session_kind text not null default 'standard' check(session_kind in ('standard','live_call'));
alter table public.appointments add column duration_minutes integer not null default 60 check(duration_minutes in (30,60));
alter table public.appointments add constraint appointment_live_duration check(session_kind<>'live_call' or (medium='online' and duration_minutes=30));
alter table public.notification_jobs add column admin_email text;
alter table public.notification_jobs drop constraint notification_destination;
alter table public.notification_jobs add constraint notification_destination check(recipient is not null or admin_chat_id is not null or (admin_email='dawitaynalem92@gmail.com' and channel='email' and kind in ('admin_booking','admin_payment')));
create or replace function private.queue_admin_alert() returns trigger language plpgsql security definer set search_path='' as $$
declare target text; alert_kind text; detail text; booking uuid; event_key text; begin
 alert_kind:=case when tg_table_name='appointments' then 'admin_booking' else 'admin_payment' end;
 if tg_op='UPDATE' and tg_table_name='payment_requests' and (new.status=old.status or new.status<>'approved') then return new; end if;
 if alert_kind='admin_booking' then
  booking:=new.id;
  detail:='A new appointment request needs your review. Open the secure admin workspace for contact and scheduling details.';
  event_key:='requested';
 else
  detail:=initcap(new.kind)||' package · '||((new.principal_cents+new.fee_cents)::numeric/100)::text||' ETB · '||case when new.status='approved' then 'Payment approved.' else 'Payment submitted for verification.' end;
  event_key:=new.status;
 end if;
 for target in select trim(value) from regexp_split_to_table(coalesce((select value from public.platform_config where key='telegram_admin_ids'),''),',') value loop
  if target ~ '^[0-9]+$' then
   insert into public.notification_jobs(admin_chat_id,channel,kind,path,summary,dedupe_key,appointment_id)
   values(target::bigint,'telegram',alert_kind,'/admin',detail,alert_kind||':'||new.id::text||':'||event_key||':'||target,booking) on conflict(dedupe_key) do nothing;
  end if;
 end loop;
 insert into public.notification_jobs(admin_email,channel,kind,path,summary,dedupe_key,appointment_id)
 values('dawitaynalem92@gmail.com','email',alert_kind,'/admin',detail,alert_kind||':'||new.id::text||':'||event_key||':admin-email',booking) on conflict(dedupe_key) do nothing;
 return new;
end $$;
create trigger admin_purchase_approved after update of status on public.payment_requests for each row execute function private.queue_admin_alert();
commit;
