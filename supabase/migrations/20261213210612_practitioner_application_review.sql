insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('practice-application-files', 'practice-application-files', false, 4999999,
 array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

alter table public.practice_applications
 add column submitted_at timestamptz,
 add column submitted_profile jsonb,
 add column documents jsonb,
 add column agreement_version text,
 add column appointment_fee_percent smallint;

revoke insert, update on public.practice_applications from authenticated;
revoke insert (user_id, profile, settings) on public.practitioners from authenticated;
grant select, insert, update on public.practice_applications to service_role;
grant select, insert, update on public.practitioners to service_role;
grant usage on sequence public.practitioners_id_seq to service_role;

alter table public.notification_jobs drop constraint notification_jobs_kind_check;
alter table public.notification_jobs add constraint notification_jobs_kind_check
 check (kind in ('message','appointment','reminder','payment','admin_booking','admin_payment','application'));

alter table public.telegram_browser_logins
 add column started_by_telegram_id bigint check (started_by_telegram_id > 0);

create function public.submit_practice_application(
 applicant uuid, contact_email text, contact_phone text, listing jsonb,
 initial_settings jsonb, files jsonb, accepted_version text,
 professional_reference text, confirm_by_telegram boolean, confirm_by_email boolean
) returns bigint
language plpgsql security invoker set search_path = ''
as $$
declare
 current_practice public.practitioners%rowtype;
 current_application public.practice_applications%rowtype;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(applicant::text, 0));
 select * into current_practice from public.practitioners where user_id = applicant for update;
 select * into current_application from public.practice_applications where user_id = applicant;

 if current_application.submitted_at is not null
    and current_application.documents = files
    and current_application.submitted_profile = listing
    and current_application.email = contact_email
    and current_application.phone = contact_phone
    and current_application.license = professional_reference
    and current_application.agreement_version = accepted_version
    and current_application.appointment_fee_percent = 50 then
  return current_practice.id;
 end if;
 if current_practice.approved or current_application.submitted_at is not null then
  raise exception 'A practice application already exists for this account.';
 end if;

 if current_practice.id is null then
  insert into public.practitioners(user_id, profile, settings)
  values (applicant, listing, initial_settings) returning id into current_practice.id;
 else
  update public.practitioners
  set profile = listing, settings = settings || initial_settings
  where id = current_practice.id;
 end if;

 insert into public.practice_applications(
  user_id, email, phone, license, submitted_profile, documents,
  submitted_at, agreement_version, appointment_fee_percent
 ) values (applicant, contact_email, contact_phone, professional_reference, listing, files, now(), accepted_version, 50)
 on conflict (user_id) do update set
  email = excluded.email, phone = excluded.phone, license = excluded.license,
  submitted_profile = excluded.submitted_profile,
  documents = excluded.documents, submitted_at = excluded.submitted_at,
  agreement_version = excluded.agreement_version, appointment_fee_percent = excluded.appointment_fee_percent;

 insert into public.notification_jobs (recipient, channel, kind, path, summary, dedupe_key)
 select applicant, destination.channel, 'application', '/portal',
  'We received your therapist application. Our team will review your profile and documents. You can check your status in the therapist portal.',
  'application:' || applicant::text || ':' || destination.channel
 from (values ('telegram', confirm_by_telegram), ('email', confirm_by_email)) as destination(channel, enabled)
 where destination.enabled
 on conflict (dedupe_key) do nothing;

 return current_practice.id;
end;
$$;
revoke all on function public.submit_practice_application(uuid,text,text,jsonb,jsonb,jsonb,text,text,boolean,boolean) from public, anon, authenticated;
grant execute on function public.submit_practice_application(uuid,text,text,jsonb,jsonb,jsonb,text,text,boolean,boolean) to service_role;
