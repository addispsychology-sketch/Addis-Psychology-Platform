begin;
create function public.assign_assessment(instrument_key uuid,conversation_key uuid,actor uuid,personal_note text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.conversations;p public.practitioners;i public.assessment_instruments;r public.assessment_records;
begin
 select * into c from public.conversations where id=conversation_key for update;
 if not found then raise exception 'Conversation unavailable';end if;
 select * into p from public.practitioners where id=c.therapist_id and user_id=actor and approved;
 if not found then raise exception 'Only the approved therapist in this conversation can assign an assessment';end if;
 select * into i from public.assessment_instruments where id=instrument_key and status='approved' and assigned_enabled;
 if not found or (i.definition->>'requiresSafetyProtocol')::boolean then raise exception 'Instrument is not available for assignment';end if;
 if length(coalesce(personal_note,''))>600 then raise exception 'Keep the note within 600 characters';end if;
 if (select count(*) from public.assessment_records where client_id=c.client_id and created_at>now()-interval '1 day')>=20 then raise exception 'Too many recent assessments';end if;
 insert into public.assessment_records(instrument_id,client_id,therapist_id,conversation_id,origin,message) values(i.id,c.client_id,p.id,c.id,'assigned',coalesce(personal_note,'')) returning * into r;
 insert into public.messages(conversation_id,sender_id,text) values(c.id,actor,'Your therapist sent a private screening invitation. Open the assessment card in this conversation to review it.');
 insert into public.assessment_audit(actor_id,record_id,instrument_id,action) values(actor,r.id,i.id,'assessment_assigned');
 return to_jsonb(r);
end $$;
revoke all on function public.assign_assessment(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.assign_assessment(uuid,uuid,uuid,text) to service_role;
create function public.purge_expired_assessments() returns integer language plpgsql security invoker set search_path='' as $$
declare count_removed integer;
begin
 delete from public.assessment_records where expires_at<now();get diagnostics count_removed=row_count;
 if count_removed>0 then insert into public.assessment_audit(action) values('expired_assessment_records_purged');end if;
 delete from public.assessment_audit where at<now()-interval '2 years';
 return count_removed;
end $$;
revoke all on function public.purge_expired_assessments() from public,anon,authenticated;
grant execute on function public.purge_expired_assessments() to service_role;
commit;
