-- Keep consent and routing state, without copying chat transcripts.
create table public.telegram_support_chats (
  connection_id text not null check (length(connection_id) between 1 and 128),
  chat_id bigint not null check (chat_id > 0),
  mode text not null default 'new' check (mode in ('new','offered','ai','human','receipt')),
  language text not null default 'en' check (language in ('en','am')),
  consent_until timestamptz,
  package_kind text check (package_kind in ('text','voice','combined','comprehensive')),
  last_message_id bigint not null default 0,
  lease_token uuid,
  lease_until timestamptz,
  primary key (connection_id,chat_id)
);
alter table public.telegram_support_chats enable row level security;
revoke all on public.telegram_support_chats from public,anon,authenticated;
grant select,insert,update on public.telegram_support_chats to service_role;

create function public.claim_telegram_support_chat(connection text, peer bigint, incoming bigint)
returns setof public.telegram_support_chats
language sql security invoker set search_path = ''
as $$
  insert into public.telegram_support_chats (connection_id,chat_id,lease_token,lease_until)
  values (connection,peer,gen_random_uuid(),now()+interval '90 seconds')
  on conflict (connection_id,chat_id) do update
    set lease_token=excluded.lease_token, lease_until=excluded.lease_until
  where (telegram_support_chats.lease_until is null or telegram_support_chats.lease_until<now())
    and telegram_support_chats.last_message_id<incoming
  returning *;
$$;
revoke all on function public.claim_telegram_support_chat(text,bigint,bigint) from public,anon,authenticated;
grant execute on function public.claim_telegram_support_chat(text,bigint,bigint) to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('telegram-support-receipts','telegram-support-receipts',false,3145728,
  array['image/jpeg','image/png','image/webp','application/pdf']);

alter table public.notification_jobs add column support_proof_path text;
alter table public.notification_jobs drop constraint notification_jobs_kind_check;
alter table public.notification_jobs add constraint notification_jobs_kind_check
  check (kind in ('message','appointment','reminder','payment','admin_booking','admin_payment','application','telegram_support'));
