alter table public.telegram_support_chats add column flow jsonb check (flow is null or (jsonb_typeof(flow)='object' and octet_length(flow::text)<=4096));
alter table public.appointments add column source_telegram_id bigint check (source_telegram_id>0), add column telegram_request_key text unique;
alter table public.payment_requests add column source_telegram_id bigint check (source_telegram_id>0);

create function public.claim_telegram_support_action(connection text, peer bigint)
returns setof public.telegram_support_chats language sql security invoker set search_path='' as $$
 update public.telegram_support_chats set lease_token=gen_random_uuid(),lease_until=now()+interval '90 seconds'
 where connection_id=connection and chat_id=peer and (lease_until is null or lease_until<now())
 returning *;
$$;
revoke all on function public.claim_telegram_support_action(text,bigint) from public,anon,authenticated;
grant execute on function public.claim_telegram_support_action(text,bigint) to service_role;

create table public.telegram_support_receipts (
 reference text primary key check (reference ~ '^[a-f0-9]{24}$'),
 telegram_id bigint not null check (telegram_id>0),
 proof_path text not null,
 package_kind text check (package_kind in ('text','voice','combined','comprehensive')),
 review_note text not null default '',
 status text not null default 'pending' check (status in ('pending','reviewed')),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz
);
alter table public.telegram_support_receipts enable row level security;
revoke all on public.telegram_support_receipts from public,anon,authenticated;
grant select,insert,update on public.telegram_support_receipts to service_role;
