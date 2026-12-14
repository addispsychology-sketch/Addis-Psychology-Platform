alter table public.telegram_support_chats add column last_topic text
  check (last_topic in (
    'packages','therapists','booking','appointments','payment','receipt','wallet','refund',
    'assessment','account','chat','live_call','apply','privacy','overview'
  ));
