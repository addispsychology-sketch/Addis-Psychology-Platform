alter table public.channel_posts
 add column media_items jsonb not null default '[]'::jsonb,
 add constraint channel_posts_media_items_array check (
  case when jsonb_typeof(media_items)='array' then jsonb_array_length(media_items)<=10 else false end
 );
