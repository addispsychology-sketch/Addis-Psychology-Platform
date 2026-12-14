create table public.telegram_support_owners (
  username text primary key check (username ~ '^[a-z0-9_]{4,32}$'),
  telegram_id bigint not null check (telegram_id > 0)
);

alter table public.telegram_support_owners enable row level security;
revoke all on public.telegram_support_owners from public,anon,authenticated;
grant select,insert on public.telegram_support_owners to service_role;
