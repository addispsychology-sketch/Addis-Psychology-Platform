begin;
create table public.assessment_instruments(
 id uuid primary key default gen_random_uuid(),slug text not null check(slug~'^[a-z0-9-]{2,60}$'),version integer not null check(version>0),
 status text not null default 'draft' check(status in ('draft','approved','retired')),
 public_enabled boolean not null default false,assigned_enabled boolean not null default false,
 metadata jsonb not null,definition jsonb not null,created_at timestamptz not null default now(),approved_at timestamptz,approved_by uuid references auth.users(id),review_note text,
 unique(slug,version),check(status='approved' or (not public_enabled and not assigned_enabled)),check(status<>'approved' or (approved_at is not null and approved_by is not null))
);
create table public.assessment_records(
 id uuid primary key default gen_random_uuid(),instrument_id uuid not null references public.assessment_instruments(id),client_id uuid not null references auth.users(id) on delete cascade,
 therapist_id bigint references public.practitioners(id),conversation_id uuid references public.conversations(id) on delete set null,origin text not null check(origin in ('self','assigned')),
 message text not null default '' check(length(message)<=600),status text not null default 'pending' check(status in ('pending','in_progress','completed')),
 consent_at timestamptz,consent_version text,adult_confirmed boolean not null default false,sharing_consent boolean not null default false,
 revision integer not null default 0,created_at timestamptz not null default now(),completed_at timestamptz,expires_at timestamptz not null default now()+interval '30 days',
 check((therapist_id is null and conversation_id is null and not sharing_consent) or (therapist_id is not null and conversation_id is not null)),
 check(origin<>'assigned' or therapist_id is not null)
);
create index assessment_records_client on public.assessment_records(client_id,created_at desc);
create index assessment_records_therapist on public.assessment_records(therapist_id,created_at desc);
create index assessment_records_conversation on public.assessment_records(conversation_id);
create index assessment_records_expiry on public.assessment_records(expires_at);
create table public.assessment_submissions(
 record_id uuid primary key references public.assessment_records(id) on delete cascade,responses jsonb not null default '{}',score integer,result jsonb,updated_at timestamptz not null default now()
);
create table public.assessment_audit(
 id bigint generated always as identity primary key,actor_id uuid references auth.users(id) on delete set null,record_id uuid references public.assessment_records(id) on delete set null,instrument_id uuid references public.assessment_instruments(id),action text not null,at timestamptz not null default now()
);
alter table public.assessment_instruments enable row level security;
alter table public.assessment_records enable row level security;
alter table public.assessment_submissions enable row level security;
alter table public.assessment_audit enable row level security;
revoke all on public.assessment_instruments,public.assessment_records,public.assessment_submissions,public.assessment_audit from anon,authenticated;
grant select on public.assessment_instruments to anon,authenticated;
grant select on public.assessment_records to authenticated;
grant all on public.assessment_instruments,public.assessment_records,public.assessment_submissions,public.assessment_audit to service_role;
grant usage,select on sequence public.assessment_audit_id_seq to service_role;
create policy approved_assessment_library on public.assessment_instruments for select to anon,authenticated using(status='approved' and (public_enabled or assigned_enabled));
create policy assessment_metadata_owner_or_assignee on public.assessment_records for select to authenticated using(
 private.account_active((select auth.uid())) and (client_id=(select auth.uid()) or exists(select 1 from public.practitioners p where p.id=therapist_id and p.user_id=(select auth.uid()) and p.approved))
);
-- Raw answers have no browser Data API grant. Every authorized read uses the audited server endpoint.
create function public.guard_assessment_version() returns trigger language plpgsql set search_path='' as $$ begin
 if new.slug<>old.slug or new.version<>old.version then raise exception 'Create a new instrument version instead';end if;
 if new.definition is distinct from old.definition and (old.status<>'draft' or exists(select 1 from public.assessment_records where instrument_id=old.id)) then raise exception 'Validated questions and scoring are immutable. Create a new version';end if;
 if old.status='approved' and (new.metadata->>'sourceUrl' is distinct from old.metadata->>'sourceUrl' or new.metadata->>'language' is distinct from old.metadata->>'language') then raise exception 'Source and language changes require a new version';end if;
 return new;
end $$;
create trigger immutable_assessment_version before update on public.assessment_instruments for each row execute function public.guard_assessment_version();
create function public.guard_assessment_submission() returns trigger language plpgsql set search_path='' as $$ begin
 if exists(select 1 from public.assessment_records where id=old.record_id and status='completed') then raise exception 'Completed answers are immutable';end if;return new;
end $$;
create trigger immutable_completed_assessment before update on public.assessment_submissions for each row execute function public.guard_assessment_submission();

-- Service-only transaction: locks the record, checks revision/consent, validates answers, and scores from its immutable instrument version.
create function public.save_assessment(record_key uuid,actor uuid,answers jsonb,expected_revision integer,submit_result boolean,consent boolean,adult boolean,share boolean) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare r public.assessment_records;i public.assessment_instruments;q jsonb;o jsonb;k text;v jsonb;found_option boolean;total integer:=0;band jsonb;max_total integer:=0;
begin
 select * into r from public.assessment_records where id=record_key and client_id=actor for update;
 if not found or r.expires_at<=now() then raise exception 'Assessment unavailable';end if;
 if r.status='completed' then raise exception 'This assessment has already been submitted';end if;
 if r.revision<>expected_revision then raise exception 'This assessment changed in another window. Reload before saving';end if;
 select * into i from public.assessment_instruments where id=r.instrument_id;
 if i.status<>'approved' then raise exception 'This instrument is not currently approved';end if;
 if (r.consent_at is null and not consent) or (not r.adult_confirmed and not adult) then raise exception 'Adult eligibility and informed consent are required';end if;
 if r.origin='assigned' and not share then raise exception 'Assigned assessments require consent to share with the assigning therapist';end if;
 if jsonb_typeof(answers)<>'object' or length(answers::text)>20000 then raise exception 'Invalid answers';end if;
 for k,v in select * from jsonb_each(answers) loop
  select value into q from jsonb_array_elements(i.definition->'questions') where value->>'id'=k;
  if q is null then raise exception 'Unknown question';end if;
  select exists(select 1 from jsonb_array_elements(q->'choices') c where c->'value'=v) into found_option;
  if not found_option or jsonb_typeof(v)<>'number' then raise exception 'Invalid response option';end if;
 end loop;
 for q in select value from jsonb_array_elements(i.definition->'questions') loop
  v:=answers->(q->>'id');
  if submit_result and (q->>'required')::boolean and v is null then raise exception 'Answer every required question';end if;
  if v is not null and (q->>'scored')::boolean then
   select value into o from jsonb_array_elements(q->'choices') where value->'value'=v;
   total:=total+(o->>'score')::integer;
  end if;
 end loop;
 if submit_result then
  if total<0 or total>(i.definition->>'maxScore')::integer then raise exception 'Invalid total';end if;
  select value into band from jsonb_array_elements(i.definition->'bands') where total between (value->>'min')::integer and (value->>'max')::integer;
  if band is null then raise exception 'Interpretation range is missing';end if;
 end if;
 insert into public.assessment_submissions(record_id,responses,score,result) values(r.id,answers,case when submit_result then total else null end,band)
 on conflict(record_id) do update set responses=excluded.responses,score=excluded.score,result=excluded.result,updated_at=now();
 update public.assessment_records set status=case when submit_result then 'completed' else 'in_progress' end,consent_at=coalesce(consent_at,now()),consent_version='2026-12-12.1',adult_confirmed=true,
 sharing_consent=case when therapist_id is not null then share else false end,revision=revision+1,completed_at=case when submit_result then now() else null end,expires_at=now()+case when submit_result then interval '365 days' else interval '30 days' end where id=r.id returning * into r;
 insert into public.assessment_audit(actor_id,record_id,instrument_id,action) values(actor,r.id,i.id,case when submit_result then 'submitted' else 'draft_saved' end);
 return jsonb_build_object('record',to_jsonb(r),'score',case when submit_result then total else null end,'result',band);
end $$;
revoke all on function public.save_assessment(uuid,uuid,jsonb,integer,boolean,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function public.save_assessment(uuid,uuid,jsonb,integer,boolean,boolean,boolean,boolean) to service_role;
revoke all on function public.guard_assessment_version(),public.guard_assessment_submission() from public,anon,authenticated;
commit;

begin;
insert into public.assessment_instruments(id,slug,version,metadata,definition) values('a5500000-0000-4000-8000-000000000002','phq-2',1,'{"developer":"Robert L. Spitzer, Janet B.W. Williams, Kurt Kroenke and colleagues; educational grant from Pfizer Inc.","population":"Adults aged 18 years and older in this platform.","minimumAge":18,"language":"English","license":"Public domain. No permission is required to reproduce, translate, display, or distribute (developer instruction manual, page 8).","licenseUrl":"https://manual.jointcommission.org/pub/BHCInstruments/RomInstr00054/instructions_PHQ.pdf","languageLimitation":"This release supplies the original English questionnaire only. The Amharic interface is not an Amharic instrument validation. No local translation is supplied without verification of its wording and evidence.","name":"PHQ-2","category":"Mood & depression","description":"A brief check-in about interest and mood during the last two weeks.","minutes":1,"sourceUrl":"https://www.nih.gov/node/19936","ethiopianEvidence":"Hanlon et al. (2015) culturally evaluated PHQ-2 with 306 adult primary-care attendees in Ethiopia. PHQ-2 AUC was 0.78; no threshold combined acceptable sensitivity with adequate positive predictive value. This does not establish accuracy for every Ethiopian population or this English digital format.","scoringNote":"Sum two responses (0–3), total 0–6. At 3 or above, the developer manual recommends further assessment and a clinical interview. PHQ-2 has no established mild/moderate/severe bands.","references":[{"title":"Developer instruction manual: scoring and public-domain notice","url":"https://manual.jointcommission.org/pub/BHCInstruments/RomInstr00054/instructions_PHQ.pdf","note":"Pages 2 and 8 describe thresholds and permission-free use. Published screening thresholds are not diagnoses."},{"title":"Original PHQ-2 validation, Kroenke et al. (2003)","url":"https://pubmed.ncbi.nlm.nih.gov/14583691/","note":"Validated against structured interviews in primary-care and obstetrics/gynecology samples; performance depends on setting."},{"title":"Ethiopian primary-care criterion validation, Hanlon et al. (2015)","url":"https://pubmed.ncbi.nlm.nih.gov/26226431/","note":"Cultural and criterion validity evaluated; important limitations in threshold performance. Translation or use alone is not proof of validation."}]}'::jsonb,'{"instructions":"Over the last 2 weeks, how often have you been bothered by the following problems?","layout":"grouped","requiresSafetyProtocol":false,"maxScore":6,"questions":[{"id":"q1","text":"Little interest or pleasure in doing things","choices":[{"label":"Not at all","value":0,"score":0},{"label":"Several days","value":1,"score":1},{"label":"More than half the days","value":2,"score":2},{"label":"Nearly every day","value":3,"score":3}],"required":true,"scored":true,"format":"cards"},{"id":"q2","text":"Feeling down, depressed, or hopeless","choices":[{"label":"Not at all","value":0,"score":0},{"label":"Several days","value":1,"score":1},{"label":"More than half the days","value":2,"score":2},{"label":"Nearly every day","value":3,"score":3}],"required":true,"scored":true,"format":"cards"}],"bands":[{"min":0,"max":2,"label":"Below the follow-up threshold","summary":"You reported fewer mood-related symptoms on this brief screen. A low score does not rule out difficulties or a mental health condition.","next":"You can seek support at any score, especially if your experiences affect daily life."},{"min":3,"max":6,"label":"Further assessment recommended","summary":"Your responses reach the published threshold for a fuller discussion of mood-related symptoms. This is a screening indicator, not a diagnosis.","next":"Consider discussing these experiences with a qualified mental health professional. A clinical interview and appropriate further assessment can help."}]}'::jsonb);
insert into public.assessment_instruments(id,slug,version,metadata,definition) values('a5500000-0000-4000-8000-000000000007','gad-7',1,'{"developer":"Robert L. Spitzer, Janet B.W. Williams, Kurt Kroenke and colleagues; educational grant from Pfizer Inc.","population":"Adults aged 18 years and older in this platform.","minimumAge":18,"language":"English","license":"Public domain. No permission is required to reproduce, translate, display, or distribute (developer instruction manual, page 8).","licenseUrl":"https://manual.jointcommission.org/pub/BHCInstruments/RomInstr00054/instructions_PHQ.pdf","languageLimitation":"This release supplies the original English questionnaire only. The Amharic interface is not an Amharic instrument validation. No local translation is supplied without verification of its wording and evidence.","name":"GAD-7","category":"Anxiety","description":"Seven questions about anxiety-related experiences over the last two weeks.","minutes":3,"sourceUrl":"https://cdn.bad.org.uk/uploads/2023/10/19174000/GAD-7_English.pdf","ethiopianEvidence":"Manzar et al. (2021) studied 354 Mizan-Tepi University students (mean age 21.79). Internal consistency was 0.77 with supporting factorial and convergent evidence. These student findings do not establish diagnostic accuracy across Ethiopia or validate every language or digital delivery format.","scoringNote":"Sum all seven responses (0–3), total 0–21. Published ranges: 0–4 minimal, 5–9 mild, 10–14 moderate, 15–21 severe reported anxiety symptoms. These ranges do not diagnose generalized anxiety disorder.","references":[{"title":"Developer instruction manual: scoring and public-domain notice","url":"https://manual.jointcommission.org/pub/BHCInstruments/RomInstr00054/instructions_PHQ.pdf","note":"Pages 2 and 8 describe thresholds and permission-free use. Published screening thresholds are not diagnoses."},{"title":"Original GAD-7 validation, Spitzer et al. (2006)","url":"https://pubmed.ncbi.nlm.nih.gov/16717171/","note":"Original development and criterion validation in primary care."},{"title":"Ethiopian university-student psychometrics, Manzar et al. (2021)","url":"https://pubmed.ncbi.nlm.nih.gov/34851681/","note":"354 students; alpha 0.77; evidence for internal structure and convergent validity, not national diagnostic cut-offs."}]}'::jsonb,'{"instructions":"Over the last 2 weeks, how often have you been bothered by the following problems?","layout":"step","requiresSafetyProtocol":false,"maxScore":21,"questions":[{"id":"q1","text":"Feeling nervous, anxious or on edge","choices":[{"label":"Not at all","value":0,"score":0},{"label":"Several days","value":1,"score":1},{"label":"More than half the days","value":2,"score":2},{"label":"Nearly every day","value":3,"score":3}],"required":true,"scored":true,"format":"frequency"},{"id":"q2","text":"Not being able to stop or control worrying","choices":[{"label":"Not at all","value":0,"score":0},{"label":"Several days","value":1,"score":1},{"label":"More than half the days","value":2,"score":2},{"label":"Nearly every day","value":3,"score":3}],"required":true,"scored":true,"format":"frequency"},{"id":"q3","text":"Worrying too much about different things","choices":[{"label":"Not at all","value":0,"score":0},{"label":"Several days","value":1,"score":1},{"label":"More than half the days","value":2,"score":2},{"label":"Nearly every day","value":3,"score":3}],"required":true,"scored":true,"format":"frequency"},{"id":"q4","text":"Trouble relaxing","choices":[{"label":"Not at all","value":0,"score":0},{"label":"Several days","value":1,"score":1},{"label":"More than half the days","value":2,"score":2},{"label":"Nearly every day","value":3,"score":3}],"required":true,"scored":true,"format":"frequency"},{"id":"q5","text":"Being so restless that it is hard to sit still","choices":[{"label":"Not at all","value":0,"score":0},{"label":"Several days","value":1,"score":1},{"label":"More than half the days","value":2,"score":2},{"label":"Nearly every day","value":3,"score":3}],"required":true,"scored":true,"format":"frequency"},{"id":"q6","text":"Becoming easily annoyed or irritable","choices":[{"label":"Not at all","value":0,"score":0},{"label":"Several days","value":1,"score":1},{"label":"More than half the days","value":2,"score":2},{"label":"Nearly every day","value":3,"score":3}],"required":true,"scored":true,"format":"frequency"},{"id":"q7","text":"Feeling afraid as if something awful might happen","choices":[{"label":"Not at all","value":0,"score":0},{"label":"Several days","value":1,"score":1},{"label":"More than half the days","value":2,"score":2},{"label":"Nearly every day","value":3,"score":3}],"required":true,"scored":true,"format":"frequency"}],"bands":[{"min":0,"max":4,"label":"Minimal reported anxiety symptoms","summary":"Your score falls in the published minimal range. This does not rule out anxiety or other difficulties.","next":"Seek support if your experiences concern you or affect daily life, regardless of this score."},{"min":5,"max":9,"label":"Mild reported anxiety symptoms","summary":"Your responses fall in the published mild range. They describe experiences you reported, not a diagnosis.","next":"Consider discussing symptoms that persist, increase, or interfere with daily life with a professional."},{"min":10,"max":14,"label":"Moderate reported anxiety symptoms","summary":"Your responses fall in the published moderate range. A professional assessment can explore their context and impact.","next":"Consider arranging a conversation with a qualified mental health professional."},{"min":15,"max":21,"label":"Severe reported anxiety symptoms","summary":"Your responses fall in the published severe symptom range. You deserve support; this questionnaire cannot determine a diagnosis or your immediate safety.","next":"Arrange professional support. If you feel unsafe or in immediate danger, seek in-person emergency help now rather than waiting for a platform reply."}]}'::jsonb);
commit;

