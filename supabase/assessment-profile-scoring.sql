create or replace function public.save_assessment(record_key uuid,actor uuid,answers jsonb,expected_revision integer,submit_result boolean,consent boolean,adult boolean,share boolean) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare r public.assessment_records;i public.assessment_instruments;q jsonb;o jsonb;k text;v jsonb;found_option boolean;total integer:=0;band jsonb;max_total integer:=0; s jsonb; profiles jsonb:='[]'::jsonb; sub_total numeric; sub_max numeric; sub_count integer; result_score integer;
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
  for s in select value from jsonb_array_elements(coalesce(i.definition->'subscales','[]'::jsonb)) loop
   select sum((opt->>'score')::numeric),count(*),sum((select max((c->>'score')::numeric) from jsonb_array_elements(question->'choices') c))
   into sub_total,sub_count,sub_max from jsonb_array_elements(i.definition->'questions') question
   cross join lateral jsonb_array_elements(question->'choices') opt
   where question->>'id' in (select jsonb_array_elements_text(s->'items')) and opt->'value'=answers->(question->>'id');
   if sub_count<>jsonb_array_length(s->'items') or sub_count=0 then raise exception 'Incomplete subscale';end if;
   profiles:=profiles||jsonb_build_array(jsonb_build_object('id',s->>'id','label',s->>'label','score',round(sub_total/case when s->>'method'='mean' then sub_count else 1 end,2),'max',sub_max/case when s->>'method'='mean' then sub_count else 1 end));
  end loop;
  if jsonb_array_length(profiles)>0 then band:=band||jsonb_build_object('profiles',profiles);end if;

 end if;
 result_score:=case when submit_result and coalesce(i.definition->>'resultMode','sum')<>'profile' then total else null end;
 insert into public.assessment_submissions(record_id,responses,score,result) values(r.id,answers,result_score,band)
 on conflict(record_id) do update set responses=excluded.responses,score=excluded.score,result=excluded.result,updated_at=now();
 update public.assessment_records set status=case when submit_result then 'completed' else 'in_progress' end,consent_at=coalesce(consent_at,now()),consent_version='2026-12-12.1',adult_confirmed=true,
 sharing_consent=case when therapist_id is not null then share else false end,revision=revision+1,completed_at=case when submit_result then now() else null end,expires_at=now()+case when submit_result then interval '365 days' else interval '30 days' end where id=r.id returning * into r;
 insert into public.assessment_audit(actor_id,record_id,instrument_id,action) values(actor,r.id,i.id,case when submit_result then 'submitted' else 'draft_saved' end);
 return jsonb_build_object('record',to_jsonb(r),'score',result_score,'result',band);
end $$;
revoke all on function public.save_assessment(uuid,uuid,jsonb,integer,boolean,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function public.save_assessment(uuid,uuid,jsonb,integer,boolean,boolean,boolean,boolean) to service_role;
