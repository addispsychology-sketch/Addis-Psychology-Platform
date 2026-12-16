begin;
grant usage on schema private to service_role;

-- Live audio is a separate balance: a recorded voice note can never spend it.
alter table public.credit_lots
 add column live_seconds integer not null default 0 check(live_seconds>=0),
 add column initial_live_seconds integer not null default 0 check(initial_live_seconds>=0);
alter table public.payment_requests drop constraint payment_requests_kind_check;
alter table public.payment_requests add constraint payment_requests_kind_check
 check(kind in ('wallet','text','voice','combined','comprehensive','debt','live30','live60'));

create table public.live_calls (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.conversations(id),
 client_id uuid not null references auth.users(id),
 therapist_id bigint not null references public.practitioners(id),
 therapist_user_id uuid not null references auth.users(id),
 caller_id uuid not null references auth.users(id),
 client_device uuid,
 therapist_device uuid,
 state text not null default 'ringing' check(state in ('ringing','accepted','connected','ended')),
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp()+interval '45 seconds',
 accepted_at timestamptz,
 client_seen timestamptz,
 therapist_seen timestamptz,
 client_connected boolean not null default false,
 therapist_connected boolean not null default false,
 metered_at timestamptz,
 billed_seconds integer not null default 0 check(billed_seconds>=0),
 ended_at timestamptz,
 end_reason text,
 client_relay_requests smallint not null default 0,
 therapist_relay_requests smallint not null default 0,
 check(caller_id=client_id or caller_id=therapist_user_id),
 check(client_id<>therapist_user_id)
);
create unique index one_live_call_per_client on public.live_calls(client_id) where state<>'ended';
create unique index one_live_call_per_therapist on public.live_calls(therapist_id) where state<>'ended';
create index live_calls_by_conversation on public.live_calls(conversation_id,created_at desc);
create index live_calls_by_caller on public.live_calls(caller_id,created_at desc);
alter table public.live_calls enable row level security;
revoke all on public.live_calls from public,anon,authenticated;
grant select,insert,update on public.live_calls to service_role;
grant select on public.conversations to service_role;

create table public.live_call_earnings (
 id bigint generated always as identity primary key,
 call_id uuid not null references public.live_calls(id),
 conversation_id uuid not null references public.conversations(id),
 payment_id uuid not null references public.payment_requests(id),
 therapist_id bigint not null references public.practitioners(id),
 units integer not null check(units>0),
 gross_cents bigint not null check(gross_cents>=0),
 occurred_at timestamptz not null default clock_timestamp()
);
create unique index live_earnings_per_call_payment on public.live_call_earnings(call_id,payment_id);
create index live_earnings_by_payment on public.live_call_earnings(payment_id);
create index live_earnings_by_therapist on public.live_call_earnings(therapist_id,conversation_id);
alter table public.live_call_earnings enable row level security;
revoke all on public.live_call_earnings from public,anon,authenticated;
grant select,insert,update on public.live_call_earnings to service_role;
grant usage,select on sequence public.live_call_earnings_id_seq to service_role;

create view public.billable_chat_usage with (security_invoker=true) as
 select conversation_id,payment_id,therapist_id,service,units,gross_cents,occurred_at from public.chat_usage_earnings
 union all
 select conversation_id,payment_id,therapist_id,'live'::text,units,gross_cents,occurred_at from public.live_call_earnings;
revoke all on public.billable_chat_usage from public,anon,authenticated;
grant select on public.billable_chat_usage to service_role;
create or replace view public.chat_earnings_summary with (security_invoker=true) as
 select e.therapist_id,e.conversation_id,
  sum(e.gross_cents) filter(where p.status='approved' or p.recovered_at is not null) as verified_gross_cents,
  sum(e.gross_cents) filter(where p.status='pending') as pending_gross_cents,
  sum(e.gross_cents) filter(where p.status='rejected' and p.recovered_at is null) as unpaid_gross_cents,
  sum(e.units) filter(where e.service='text') as text_count,
  sum(e.units) filter(where e.service='voice') as voice_seconds,
  max(e.occurred_at) as latest,
  sum(e.units) filter(where e.service='live') as live_seconds
 from public.billable_chat_usage e join public.payment_requests p on p.id=e.payment_id
 group by e.therapist_id,e.conversation_id;

-- Only charge elapsed time confirmed by BOTH peers. An unanswered call, a
-- reconnect gap, a duplicated heartbeat, or a lost browser cannot run up a bill.
create function private.settle_live_call(cid uuid) returns void
language plpgsql security invoker set search_path='' as $$
declare c public.live_calls; lot public.credit_lots; horizon timestamptz; remaining integer; used integer; total_used integer:=0;
begin
 perform 1 from public.wallets w where w.user_id=(select client_id from public.live_calls where id=cid) for update;
 select * into c from public.live_calls where id=cid for update;
 if not found or c.state='ended' or c.metered_at is null then return; end if;
 horizon:=least(c.client_seen,c.therapist_seen,clock_timestamp());
 remaining:=greatest(0,floor(extract(epoch from horizon-c.metered_at)))::integer;
 if remaining=0 then return; end if;
 for lot in select l.* from public.credit_lots l join public.payment_requests p on p.id=l.payment_id
  where l.user_id=c.client_id and l.live_seconds>0 and (p.status='approved' or p.status='pending' and p.provisional)
  order by (p.status='approved') desc,l.created_at,l.id for update of l
 loop
  used:=least(remaining,lot.live_seconds);
  update public.credit_lots set live_seconds=live_seconds-used where id=lot.id;
  insert into public.live_call_earnings(call_id,conversation_id,payment_id,therapist_id,units,gross_cents)
   values(c.id,c.conversation_id,lot.payment_id,c.therapist_id,used,
    floor(lot.principal_cents::numeric*lot.live_seconds/lot.initial_live_seconds)
    -floor(lot.principal_cents::numeric*(lot.live_seconds-used)/lot.initial_live_seconds))
   on conflict(call_id,payment_id) do update set units=public.live_call_earnings.units+excluded.units,
    gross_cents=public.live_call_earnings.gross_cents+excluded.gross_cents,occurred_at=excluded.occurred_at;
  remaining:=remaining-used; total_used:=total_used+used;
  exit when remaining=0;
 end loop;
 update public.live_calls set billed_seconds=billed_seconds+total_used,metered_at=metered_at+make_interval(secs=>total_used) where id=cid;
 if remaining>0 or not exists(select 1 from public.credit_lots where user_id=c.client_id and live_seconds>0) then
  update public.live_calls set state='ended',ended_at=clock_timestamp(),end_reason='minutes_used' where id=cid;
 end if;
end $$;
revoke all on function private.settle_live_call(uuid) from public,anon,authenticated;
grant execute on function private.settle_live_call(uuid) to service_role;

create function public.live_call_action(actor uuid,call_id uuid,action text,room_id uuid default null,device_id uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.live_calls; conv public.conversations; practice public.practitioners; old public.live_calls; minutes_left integer; stamp timestamptz:=clock_timestamp();
begin
 -- Serializing the small control transactions also prevents simultaneous calls
 -- from two tabs spending the same seconds. Media never passes through Postgres.
 perform pg_advisory_xact_lock(hashtextextended('live-call-control',0));
 if actor is null or not private.account_active(actor) then raise exception 'This account cannot call.'; end if;
 if action='start' then
  select * into conv from public.conversations where id=room_id;
  select * into practice from public.practitioners where id=conv.therapist_id;
  if conv.id is null or not practice.approved or actor not in (conv.client_id,practice.user_id) or conv.client_id=practice.user_id
   or not private.account_active(conv.client_id) or not private.account_active(practice.user_id) then raise exception 'This conversation is unavailable.'; end if;
  if device_id is null then raise exception 'Reload this page to prepare the call.'; end if;
  if not exists(select 1 from public.terms_acceptances where user_id=conv.client_id and audience='client' and version='2026-10-03.2') then raise exception 'Accept the client terms in Account before calling.'; end if;
  for old in select * from public.live_calls where state<>'ended' and (client_id=conv.client_id or therapist_id=conv.therapist_id) order by client_id loop
   if old.expires_at<=stamp then
    perform private.settle_live_call(old.id);
    update public.live_calls set state='ended',ended_at=stamp,end_reason='connection_lost' where id=old.id and state<>'ended';
   else raise exception 'There is already a call in progress. End it before starting another.'; end if;
  end loop;
  if exists(select 1 from public.live_calls where caller_id=actor and created_at>stamp-interval '15 seconds') then raise exception 'Wait a moment before calling again.'; end if;
  if (select count(*) from public.live_calls where caller_id=actor and created_at>stamp-interval '15 minutes')>=12 then raise exception 'Too many call attempts. Please leave a message and try again later.'; end if;
  insert into public.wallets(user_id) values(conv.client_id) on conflict do nothing;
  perform 1 from public.wallets where user_id=conv.client_id for update;
  if exists(select 1 from public.wallets where user_id=conv.client_id and debt_cents>0) then raise exception 'Clear the outstanding balance in Wallet before calling.'; end if;
  select coalesce(sum(l.live_seconds),0) into minutes_left from public.credit_lots l join public.payment_requests p on p.id=l.payment_id
   where l.user_id=conv.client_id and (p.status='approved' or p.status='pending' and p.provisional);
  if minutes_left<1 then raise exception 'Add live-call minutes in Packages before calling. Recorded voice-note credits are separate.'; end if;
  if (select count(*) from public.live_calls where state<>'ended' and expires_at>stamp)>=4 then raise exception 'All live audio lines are busy. Please try again shortly.'; end if;
  insert into public.live_calls(conversation_id,client_id,therapist_id,therapist_user_id,caller_id,client_device,therapist_device)
   values(conv.id,conv.client_id,conv.therapist_id,practice.user_id,actor,case when actor=conv.client_id then device_id end,case when actor=practice.user_id then device_id end) returning * into c;
 else
  select * into c from public.live_calls where id=call_id;
  if not found or actor not in (c.client_id,c.therapist_user_id) then raise exception 'Call unavailable.'; end if;
  perform 1 from public.wallets where user_id=c.client_id for update;
  perform private.settle_live_call(c.id);
  select * into c from public.live_calls where id=c.id for update;
  if c.state<>'ended' and action<>'get' and not (c.state='ringing' and actor<>c.caller_id) and
   (device_id is null or device_id is distinct from case when actor=c.client_id then c.client_device else c.therapist_device end) then raise exception 'This call is already open on another device.'; end if;
  if c.state<>'ended' and c.expires_at<=stamp then
   update public.live_calls set state='ended',ended_at=stamp,end_reason='connection_lost' where id=c.id;
  elsif c.state<>'ended' then
   if action='accept' and c.state='ringing' and actor<>c.caller_id then
    if device_id is null then raise exception 'Reload this page to answer.'; end if;
    update public.live_calls set state='accepted',accepted_at=stamp,expires_at=stamp+interval '45 seconds',client_device=case when actor=c.client_id then device_id else client_device end,therapist_device=case when actor=c.therapist_user_id then device_id else therapist_device end where id=c.id;
   elsif action in ('connected','heartbeat','disconnected') then
    if c.state='ringing' then raise exception 'The other person has not answered yet.'; end if;
    if action<>'disconnected' and (not private.account_active(c.client_id) or not private.account_active(c.therapist_user_id) or not exists(select 1 from public.practitioners where id=c.therapist_id and approved)
     or exists(select 1 from public.wallets where user_id=c.client_id and debt_cents>0)) then
     update public.live_calls set state='ended',ended_at=stamp,end_reason='account_unavailable' where id=c.id;
    else
     update public.live_calls set
      client_seen=case when actor=c.client_id then stamp else client_seen end,
      therapist_seen=case when actor=c.therapist_user_id then stamp else therapist_seen end,
      client_connected=case when actor=c.client_id then action<>'disconnected' else client_connected end,
      therapist_connected=case when actor=c.therapist_user_id then action<>'disconnected' else therapist_connected end
      where id=c.id returning * into c;
     -- A disconnect discards the unconfirmed tail. A reconnection starts a new
     -- shared interval instead of charging for the time spent reconnecting.
     if c.client_connected and c.therapist_connected then
      update public.live_calls set state='connected',metered_at=coalesce(metered_at,stamp),expires_at=least(least(client_seen,therapist_seen)+interval '40 seconds',created_at+interval '60 minutes') where id=c.id;
      perform private.settle_live_call(c.id);
     else
      update public.live_calls set state='accepted',metered_at=null,
       expires_at=least(stamp+interval '40 seconds',case when client_seen is null or therapist_seen is null then accepted_at+interval '45 seconds' else least(client_seen,therapist_seen)+interval '40 seconds' end,created_at+interval '60 minutes') where id=c.id;
     end if;
    end if;
   elsif action in ('end','decline') then
    update public.live_calls set state='ended',ended_at=stamp,end_reason=case when c.state='ringing' then 'unanswered' else 'completed' end where id=c.id;
   elsif action<>'get' then raise exception 'Invalid call action.';
   end if;
  end if;
 end if;
 select * into c from public.live_calls where id=c.id;
 select coalesce(sum(l.live_seconds),0) into minutes_left from public.credit_lots l join public.payment_requests p on p.id=l.payment_id
  where l.user_id=c.client_id and (p.status='approved' or p.status='pending' and p.provisional);
 return jsonb_build_object('id',c.id,'conversation',c.conversation_id,'caller',c.caller_id,'client',c.client_id,'therapist',c.therapist_user_id,
  'state',c.state,'billedSeconds',c.billed_seconds,'remainingSeconds',minutes_left,'expiresAt',c.expires_at,'reason',c.end_reason,
  'hasControl',device_id is not null and device_id=case when actor=c.client_id then c.client_device else c.therapist_device end);
end $$;
revoke all on function public.live_call_action(uuid,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.live_call_action(uuid,uuid,text,uuid,uuid) to service_role;

create function public.claim_live_call_relay(actor uuid,cid uuid,device_id uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 update public.live_calls set
  client_relay_requests=client_relay_requests+case when actor=client_id then 1 else 0 end,
  therapist_relay_requests=therapist_relay_requests+case when actor=therapist_user_id then 1 else 0 end
 where id=cid and state<>'ended' and expires_at>clock_timestamp() and private.account_active(actor)
  and (actor=caller_id or state<>'ringing')
  and device_id=case when actor=client_id then client_device else therapist_device end
  and (actor=client_id and client_relay_requests<3 or actor=therapist_user_id and therapist_relay_requests<3);
 return found;
end $$;
revoke all on function public.claim_live_call_relay(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_live_call_relay(uuid,uuid,uuid) to service_role;

create function private.notify_live_call() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' or old.state is distinct from new.state then
  perform realtime.send(jsonb_build_object('id',new.id),'call','call-inbox:'||new.client_id::text,true);
  perform realtime.send(jsonb_build_object('id',new.id),'call','call-inbox:'||new.therapist_user_id::text,true);
 end if;
 return new;
end $$;
revoke all on function private.notify_live_call() from public,anon,authenticated;
create trigger live_call_notification after insert or update of state on public.live_calls for each row execute function private.notify_live_call();
create policy call_inbox_receive on realtime.messages for select to authenticated using (
 extension='broadcast' and private.account_active((select auth.uid())) and realtime.topic()='call-inbox:'||(select auth.uid())::text
);
drop policy call_receive on realtime.messages;
drop policy call_send on realtime.messages;
create policy call_receive on realtime.messages for select to authenticated using (
 extension='broadcast' and exists(select 1 from public.conversations c where 'call:'||c.id::text=realtime.topic() and private.is_participant(c.id))
);
create policy call_send on realtime.messages for insert to authenticated with check (
 extension='broadcast' and exists(select 1 from public.conversations c where 'call:'||c.id::text=realtime.topic() and private.is_participant(c.id))
);

-- Payment/refund extensions below retain the existing messaging rates and rules.

create or replace function public.submit_chat_payment(
 client uuid, receipt_id uuid, purchase_kind text, payment_method text, storage_path text, image_hash text, expected_debt bigint
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 debt bigint;
 principal bigint;
 texts integer;
 seconds integer;
 unlock boolean;
 live integer;
begin
 insert into public.wallets(user_id) values(client) on conflict do nothing;
 select debt_cents into debt from public.wallets where user_id=client for update;
 if debt<>expected_debt then raise exception 'Your balance changed. Refresh your wallet and check the total before submitting.'; end if;
 if exists(select 1 from public.payment_requests where user_id=client and status='pending') then
  raise exception 'You already have a receipt under review. Check Wallet for its status.';
 end if;
 if purchase_kind='debt' and debt<=0 then raise exception 'There is no outstanding balance to repay.'; end if;
 texts:=case purchase_kind when 'text' then 100 when 'voice' then 0 when 'combined' then 100 when 'comprehensive' then 250 when 'debt' then 0 when 'live30' then 0 when 'live60' then 0 end;
 seconds:=case purchase_kind when 'text' then 0 when 'voice' then 3600 when 'combined' then 3600 when 'comprehensive' then 900 when 'debt' then 0 when 'live30' then 0 when 'live60' then 0 end;
 if texts is null then raise exception 'Choose a valid package.'; end if;
 live:=case purchase_kind when 'live30' then 1800 when 'live60' then 3600 else 0 end;
 principal:=case purchase_kind when 'debt' then debt when 'live30' then 90000 when 'live60' then 165000 else texts*300+seconds*20 end;
 unlock:=debt=0;
 insert into public.payment_requests(id,user_id,kind,principal_cents,fee_cents,method,reference,proof_path,proof_hash,provisional,debt_component_cents)
  values(receipt_id,client,purchase_kind,principal,case when purchase_kind='debt' then 0 else ceil(principal::numeric*5/100) end,
   payment_method,'UPLOAD-'||receipt_id,storage_path,image_hash,unlock,case when purchase_kind='debt' then 0 else debt end);
 if unlock then
  insert into public.credit_lots(user_id,payment_id,texts,voice_seconds,initial_texts,initial_voice_seconds,principal_cents,live_seconds,initial_live_seconds)
   values(client,receipt_id,texts,seconds,texts,seconds,principal,live,live);
 end if;
 return jsonb_build_object('activated',unlock,'receiptId',receipt_id);
end $$;


create or replace function public.review_payment(request_id uuid, actor uuid, approve boolean) returns void
language plpgsql security invoker set search_path='' as $$
declare
 p public.payment_requests;
 debt bigint;
 repayment bigint;
 spent bigint;
 texts integer;
 seconds integer;
 live integer;
 active_call record;
begin
 select * into p from public.payment_requests where id=request_id;
 if not found then raise exception 'Payment not found'; end if;
 insert into public.wallets(user_id) values(p.user_id) on conflict do nothing;
 select debt_cents into debt from public.wallets where user_id=p.user_id for update;
 select * into p from public.payment_requests where id=request_id for update;
 if p.status<>'pending' then raise exception 'Payment has already been reviewed'; end if;
 if approve then
  repayment:=case when p.kind='debt' then p.principal_cents else p.debt_component_cents end;
  if repayment>0 then
   if debt<>repayment then raise exception 'Outstanding balance changed. Confirm the exact payment before settling it.'; end if;
   update public.wallets set debt_cents=0 where user_id=p.user_id;
   update public.payment_requests set recovered_at=now()
    where user_id=p.user_id and status='rejected' and provisional and recovered_at is null;
  end if;
  if p.kind='wallet' then
   update public.wallets set available_cents=available_cents+p.principal_cents where user_id=p.user_id;
  elsif p.kind<>'debt' and not p.provisional then
   texts:=case p.kind when 'comprehensive' then 250 when 'voice' then 0 when 'live30' then 0 when 'live60' then 0 else 100 end;
   seconds:=case p.kind when 'comprehensive' then 900 when 'text' then 0 when 'live30' then 0 when 'live60' then 0 else 3600 end;
   live:=case p.kind when 'live30' then 1800 when 'live60' then 3600 else 0 end;
   insert into public.credit_lots(user_id,payment_id,texts,voice_seconds,initial_texts,initial_voice_seconds,principal_cents,live_seconds,initial_live_seconds)
    values(p.user_id,p.id,texts,seconds,texts,seconds,p.principal_cents,live,live);
  end if;
  insert into public.wallet_ledger(user_id,kind,amount_cents,reference)
   values(p.user_id,case when p.kind='debt' then 'outstanding balance repaid' else 'payment verified' end,
    p.principal_cents+p.debt_component_cents,'payment:'||p.id);
 elsif p.provisional then
  for active_call in select id from public.live_calls where client_id=p.user_id and state<>'ended' loop
   perform private.settle_live_call(active_call.id);
   update public.live_calls set state='ended',ended_at=clock_timestamp(),end_reason='payment_review' where id=active_call.id;
  end loop;
  select coalesce(sum(gross_cents),0) into spent from public.billable_chat_usage where payment_id=p.id;
  update public.credit_lots set texts=0,voice_seconds=0,live_seconds=0 where payment_id=p.id;
  if spent>0 then
   update public.wallets set debt_cents=debt_cents+spent where user_id=p.user_id;
   insert into public.wallet_ledger(user_id,kind,amount_cents,reference)
    values(p.user_id,'credits used from rejected receipt',-spent,'debt:'||p.id);
  end if;
 end if;
 update public.payment_requests set status=case when approve then 'approved' else 'rejected' end,reviewed_at=now(),reviewed_by=actor where id=p.id;
 insert into public.admin_audit(actor,action,target) values(actor,case when approve then 'approve payment' else 'reject payment' end,p.id::text);
end $$;


create or replace function public.request_refund(client uuid, credit_id uuid, cents bigint, payout_method text, payout_destination text) returns uuid language plpgsql security invoker set search_path='' as $$
declare amount bigint; lot public.credit_lots; rid uuid; active_call record; begin
 insert into public.wallets(user_id) values(client) on conflict do nothing;
 perform 1 from public.wallets where user_id=client for update;
 if credit_id is null then
  amount:=cents;
  if amount is null or amount<=0 then raise exception 'Enter a positive refund amount'; end if;
  update public.wallets set available_cents=available_cents-amount where user_id=client and available_cents>=amount;
  if not found then raise exception 'Refund exceeds available funds. Cancel eligible sessions first'; end if;
 else
  for active_call in select id,expires_at from public.live_calls where client_id=client and state<>'ended' loop
   if active_call.expires_at>clock_timestamp() then raise exception 'End your live call before requesting a package refund.'; end if;
   perform private.settle_live_call(active_call.id);
   update public.live_calls set state='ended',ended_at=clock_timestamp(),end_reason='connection_lost' where id=active_call.id;
  end loop;
  select * into lot from public.credit_lots where id=credit_id and user_id=client for update;
  if not found then raise exception 'Package not found'; end if;
  if lot.initial_live_seconds>0 then
   amount:=floor(lot.principal_cents::numeric*lot.live_seconds/lot.initial_live_seconds);
  elsif lot.principal_cents*60 = lot.initial_texts*18000 + lot.initial_voice_seconds*1200 then
   amount:=floor(lot.principal_cents::numeric*(lot.texts*18000+lot.voice_seconds*1200)/nullif(lot.initial_texts*18000+lot.initial_voice_seconds*1200,0));
  else
   amount:=floor(lot.principal_cents::numeric*(lot.texts*9000+lot.voice_seconds*700)/nullif(lot.initial_texts*9000+lot.initial_voice_seconds*700,0));
  end if;
  if amount is null or amount<=0 then raise exception 'No refundable package balance'; end if;
  update public.credit_lots set texts=0,voice_seconds=0,live_seconds=0 where id=credit_id;
 end if;
 insert into public.refund_requests(user_id,lot_id,amount_cents,method,destination) values(client,credit_id,amount,payout_method,payout_destination) returning id into rid;
 insert into public.wallet_ledger(user_id,kind,amount_cents,reference) values(client,'refund requested',-amount,'refund:'||rid);
 return rid;
end $$;


commit;
