alter table public.channel_posts
 add column show_branding boolean not null default true,
 add column bold_body boolean not null default false,
 add column telegram_chat_id text,
 add column edit_version timestamptz not null default '-infinity';

update public.channel_posts
set telegram_chat_id = (
 select value from public.platform_config where key = 'telegram_announcement_chat_id'
)
where status = 'published' and telegram_message_id is not null;
