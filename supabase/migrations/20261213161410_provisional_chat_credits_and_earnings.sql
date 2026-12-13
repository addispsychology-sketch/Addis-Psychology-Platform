begin;

alter table public.wallets add column debt_cents bigint not null default 0 check (debt_cents >= 0);
alter table public.payment_requests
 add column provisional boolean not null default false,
 add column debt_component_cents bigint not null default 0 check (debt_component_cents >= 0),
 add column recovered_at timestamptz,
 add column bank_reference text;
create unique index verified_transfer_reference on public.payment_requests(method,bank_reference) where bank_reference is not null;
alter table public.payment_requests drop constraint payment_requests_kind_check;
alter table public.payment_requests add constraint payment_requests_kind_check
 check (kind in ('wallet','text','voice','combined','comprehensive','debt'));
alter table public.payment_requests drop constraint payment_requests_principal_cents_check;
alter table public.payment_requests add constraint payment_requests_principal_cents_check
 check (principal_cents between 1 and 100000000 and (kind='debt' or principal_cents>=100));
alter table public.payment_requests drop constraint payment_requests_check;
alter table public.payment_requests add constraint payment_requests_fee_cents_check
 check (fee_cents=case when kind='debt' then 0 else ceil(principal_cents::numeric*5/100) end);

create table public.chat_usage_earnings (
 message_id uuid not null references public.messages(id) deferrable initially deferred,
 conversation_id uuid not null references public.conversations(id),
 payment_id uuid not null references public.payment_requests(id),
 therapist_id bigint not null references public.practitioners(id),
 service text not null check (service in ('text','voice')),
 units integer not null check (units > 0),
 gross_cents bigint not null check (gross_cents >= 0),
 occurred_at timestamptz not null,
 primary key(message_id,payment_id)
);
create index chat_usage_by_therapist on public.chat_usage_earnings(therapist_id,conversation_id);
create index chat_usage_by_payment on public.chat_usage_earnings(payment_id);

create table public.therapist_cashouts (
 id uuid primary key default gen_random_uuid(),
 therapist_id bigint not null references public.practitioners(id),
 amount_cents bigint not null check (amount_cents >= 50000),
 method text not null check (method in ('telebirr','cbe')),
 destination text not null,
 status text not null default 'requested' check (status in ('requested','paid','declined')),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id),
 transfer_reference text,
 unique (method,transfer_reference)
);
create index therapist_cashouts_by_practice on public.therapist_cashouts(therapist_id,created_at desc);
alter table public.chat_usage_earnings enable row level security;
alter table public.therapist_cashouts enable row level security;
revoke all on public.chat_usage_earnings,public.therapist_cashouts from public,anon,authenticated;
grant select,insert on public.chat_usage_earnings to service_role;
grant select,insert,update on public.therapist_cashouts to service_role;
grant select(id,approved) on public.practitioners to service_role;

-- Split the purchase price using its original weights. Differences between
-- remaining values keep even legacy fractional voice prices exact in total.
create function private.remaining_credit_value(lot public.credit_lots, text_count integer, seconds_count integer)
returns bigint language sql immutable set search_path='' as $$
 select coalesce(floor(lot.principal_cents::numeric * (text_count::bigint*weights.text_weight + seconds_count::bigint*weights.voice_weight)
  / nullif(lot.initial_texts::bigint*weights.text_weight+lot.initial_voice_seconds::bigint*weights.voice_weight,0)),0)::bigint
 from (select
  case when lot.principal_cents*60=lot.initial_texts::bigint*18000+lot.initial_voice_seconds::bigint*1200 then 18000 else 9000 end text_weight,
  case when lot.principal_cents*60=lot.initial_texts::bigint*18000+lot.initial_voice_seconds::bigint*1200 then 1200 else 700 end voice_weight
 ) weights;
$$;
revoke all on function private.remaining_credit_value(public.credit_lots,integer,integer) from public,anon,authenticated;

create or replace function private.charge_message() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 client uuid;
 practitioner bigint;
 remaining integer;
 lot public.credit_lots;
 used integer;
 texts_left integer;
 voice_left integer;
 is_text boolean := new.audio_url is null;
begin
 select client_id,therapist_id into client,practitioner from public.conversations where id=new.conversation_id;
 if new.sender_id<>client then return new; end if;
 if not exists(select 1 from public.terms_acceptances where user_id=client and audience='client' and version='2026-10-03.2') then
  raise exception 'Accept the client terms in Account before messaging';
 end if;
 insert into public.wallets(user_id) values(client) on conflict do nothing;
 perform 1 from public.wallets where user_id=client for update;
 if exists(select 1 from public.wallets where user_id=client and debt_cents>0) then
  raise exception 'Messaging is paused. Open Wallet to clear your outstanding balance.';
 end if;
 remaining:=case when is_text then 1 else new.duration_seconds end;
 if remaining is null or remaining<1 or remaining>86400 then raise exception 'Invalid recording duration'; end if;
 for lot in
  select l.* from public.credit_lots l join public.payment_requests p on p.id=l.payment_id
  where l.user_id=client and (p.status='approved' or (p.status='pending' and p.provisional))
   and case when is_text then l.texts>0 else l.voice_seconds>0 end
  order by (p.status='approved') desc,l.created_at,l.id for update of l
 loop
  used:=least(remaining,case when is_text then lot.texts else lot.voice_seconds end);
  texts_left:=lot.texts-case when is_text then used else 0 end;
  voice_left:=lot.voice_seconds-case when is_text then 0 else used end;
  update public.credit_lots set texts=texts_left,voice_seconds=voice_left where id=lot.id;
  insert into public.chat_usage_earnings(message_id,conversation_id,payment_id,therapist_id,service,units,gross_cents,occurred_at)
   values(new.id,new.conversation_id,lot.payment_id,practitioner,case when is_text then 'text' else 'voice' end,used,
     private.remaining_credit_value(lot,lot.texts,lot.voice_seconds)-private.remaining_credit_value(lot,texts_left,voice_left),new.created_at);
  remaining:=remaining-used;
  exit when remaining=0;
 end loop;
 if remaining>0 then raise exception 'Not enough package credit. Open Packages to add credit.'; end if;
 return new;
end $$;

create function public.submit_chat_payment(
 client uuid, receipt_id uuid, purchase_kind text, payment_method text, storage_path text, image_hash text, expected_debt bigint
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 debt bigint;
 principal bigint;
 texts integer;
 seconds integer;
 unlock boolean;
begin
 insert into public.wallets(user_id) values(client) on conflict do nothing;
 select debt_cents into debt from public.wallets where user_id=client for update;
 if debt<>expected_debt then raise exception 'Your balance changed. Refresh your wallet and check the total before submitting.'; end if;
 if exists(select 1 from public.payment_requests where user_id=client and status='pending') then
  raise exception 'You already have a receipt under review. Check Wallet for its status.';
 end if;
 if purchase_kind='debt' and debt<=0 then raise exception 'There is no outstanding balance to repay.'; end if;
 texts:=case purchase_kind when 'text' then 100 when 'voice' then 0 when 'combined' then 100 when 'comprehensive' then 250 when 'debt' then 0 end;
 seconds:=case purchase_kind when 'text' then 0 when 'voice' then 3600 when 'combined' then 3600 when 'comprehensive' then 900 when 'debt' then 0 end;
 if texts is null then raise exception 'Choose a valid package.'; end if;
 principal:=case when purchase_kind='debt' then debt else texts*300+seconds*20 end;
 unlock:=debt=0;
 insert into public.payment_requests(id,user_id,kind,principal_cents,fee_cents,method,reference,proof_path,proof_hash,provisional,debt_component_cents)
  values(receipt_id,client,purchase_kind,principal,case when purchase_kind='debt' then 0 else ceil(principal::numeric*5/100) end,
   payment_method,'UPLOAD-'||receipt_id,storage_path,image_hash,unlock,case when purchase_kind='debt' then 0 else debt end);
 if unlock then
  insert into public.credit_lots(user_id,payment_id,texts,voice_seconds,initial_texts,initial_voice_seconds,principal_cents)
   values(client,receipt_id,texts,seconds,texts,seconds,principal);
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
   texts:=case p.kind when 'comprehensive' then 250 when 'voice' then 0 else 100 end;
   seconds:=case p.kind when 'comprehensive' then 900 when 'text' then 0 else 3600 end;
   insert into public.credit_lots(user_id,payment_id,texts,voice_seconds,initial_texts,initial_voice_seconds,principal_cents)
    values(p.user_id,p.id,texts,seconds,texts,seconds,p.principal_cents);
  end if;
  insert into public.wallet_ledger(user_id,kind,amount_cents,reference)
   values(p.user_id,case when p.kind='debt' then 'outstanding balance repaid' else 'payment verified' end,
    p.principal_cents+p.debt_component_cents,'payment:'||p.id);
 elsif p.provisional then
  select coalesce(sum(gross_cents),0) into spent from public.chat_usage_earnings where payment_id=p.id;
  update public.credit_lots set texts=0,voice_seconds=0 where payment_id=p.id;
  if spent>0 then
   update public.wallets set debt_cents=debt_cents+spent where user_id=p.user_id;
   insert into public.wallet_ledger(user_id,kind,amount_cents,reference)
    values(p.user_id,'credits used from rejected receipt',-spent,'debt:'||p.id);
  end if;
 end if;
 update public.payment_requests set status=case when approve then 'approved' else 'rejected' end,reviewed_at=now(),reviewed_by=actor where id=p.id;
 insert into public.admin_audit(actor,action,target) values(actor,case when approve then 'approve payment' else 'reject payment' end,p.id::text);
end $$;

create function public.review_chat_payment(request_id uuid, actor uuid, approve boolean, transfer_reference text) returns void
language plpgsql security invoker set search_path='' as $$
declare normalized text:=upper(regexp_replace(trim(transfer_reference),'[[:space:]]+','','g'));
begin
 if approve and coalesce(length(normalized),0) not between 5 and 100 then raise exception 'Enter the matching bank transaction reference.'; end if;
 perform public.review_payment(request_id,actor,approve);
 if approve then update public.payment_requests set bank_reference=normalized where id=request_id; end if;
end $$;

-- Refunds cannot turn credits from an unverified receipt into a cash balance.
create function private.require_verified_refund() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.lot_id is not null and not exists(
  select 1 from public.credit_lots l join public.payment_requests p on p.id=l.payment_id
   where l.id=new.lot_id and l.user_id=new.user_id and p.status='approved'
 ) then raise exception 'Wait for the original receipt to be verified before requesting a refund.'; end if;
 return new;
end $$;
revoke all on function private.require_verified_refund() from public,anon,authenticated;
create trigger verified_package_refund before insert on public.refund_requests for each row execute function private.require_verified_refund();

create view public.chat_earnings_summary with (security_invoker=true) as
 select e.therapist_id,e.conversation_id,
  sum(e.gross_cents) filter(where p.status='approved' or p.recovered_at is not null) as verified_gross_cents,
  sum(e.gross_cents) filter(where p.status='pending') as pending_gross_cents,
  sum(e.gross_cents) filter(where p.status='rejected' and p.recovered_at is null) as unpaid_gross_cents,
  sum(e.units) filter(where e.service='text') as text_count,
  sum(e.units) filter(where e.service='voice') as voice_seconds,
  max(e.occurred_at) as latest
 from public.chat_usage_earnings e join public.payment_requests p on p.id=e.payment_id
 group by e.therapist_id,e.conversation_id;
revoke all on public.chat_earnings_summary from public,anon,authenticated;
grant select on public.chat_earnings_summary to service_role;

create function public.therapist_wallet_snapshot(practice bigint) returns jsonb
language sql stable security invoker set search_path='' as $$
 with totals as (
  select coalesce(sum(verified_gross_cents),0) verified,coalesce(sum(pending_gross_cents),0) pending,
   coalesce(sum(unpaid_gross_cents),0) unpaid from public.chat_earnings_summary where therapist_id=practice
 ), withdrawn as (
  select coalesce(sum(amount_cents) filter(where status='paid'),0) paid,
   coalesce(sum(amount_cents) filter(where status='requested'),0) reserved from public.therapist_cashouts where therapist_id=practice
 )
 select jsonb_build_object('earned',floor(verified*3/4),'pending',floor(pending*3/4),'unpaid',floor(unpaid*3/4),
  'available',floor(verified*3/4)-paid-reserved,'reserved',reserved,'paid',paid)
 from totals,withdrawn;
$$;

create function public.request_therapist_cashout(practice bigint, payout_method text, payout_destination text, expected_amount bigint) returns uuid
language plpgsql security invoker set search_path='' as $$
declare amount bigint; payout_id uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended('therapist-cashout:'||practice,0));
 if not exists(select 1 from public.practitioners where id=practice and approved) then raise exception 'An approved practice is required.'; end if;
 if payout_method not in ('telebirr','cbe') or payout_destination !~ '^[0-9+ ()-]{7,30}$' then raise exception 'Enter a valid Telebirr number or CBE account.'; end if;
 amount:=(public.therapist_wallet_snapshot(practice)->>'available')::bigint;
 if amount<50000 then raise exception 'At least 500 ETB in verified funds is required to request a cashout.'; end if;
 if amount is distinct from expected_amount then raise exception 'Your available earnings changed. Review the updated amount and try again.'; end if;
 insert into public.therapist_cashouts(therapist_id,amount_cents,method,destination)
  values(practice,amount,payout_method,payout_destination) returning id into payout_id;
 return payout_id;
end $$;

create function public.review_therapist_cashout(payout_id uuid, actor uuid, paid boolean, bank_reference text) returns void
language plpgsql security invoker set search_path='' as $$
declare practice bigint;
begin
 select therapist_id into practice from public.therapist_cashouts where id=payout_id;
 if not found then raise exception 'Cashout not found.'; end if;
 perform pg_advisory_xact_lock(hashtextextended('therapist-cashout:'||practice,0));
 if paid and coalesce(length(trim(bank_reference)),0) not between 5 and 100 then raise exception 'Enter the completed transfer reference.'; end if;
 update public.therapist_cashouts set status=case when paid then 'paid' else 'declined' end,
  reviewed_at=now(),reviewed_by=actor,transfer_reference=case when paid then upper(trim(bank_reference)) end
  where id=payout_id and status='requested';
 if not found then raise exception 'Cashout has already been reviewed.'; end if;
 insert into public.admin_audit(actor,action,target) values(actor,case when paid then 'cashout paid' else 'cashout declined' end,payout_id::text);
end $$;

create function public.admin_chat_finances() returns jsonb language sql stable security invoker set search_path='' as $$
 with usage as (
  select coalesce(sum(verified_gross_cents),0) gross,coalesce(sum(pending_gross_cents),0) pending
  from public.chat_earnings_summary
 ), shares as (
  select coalesce(sum(earned),0) earned from (
   select floor(sum(verified_gross_cents)*3/4) earned from public.chat_earnings_summary group by therapist_id
  ) t
 ), payouts as (
  select coalesce(sum(amount_cents) filter(where status='paid'),0) paid,
   coalesce(sum(amount_cents) filter(where status='requested'),0) queued from public.therapist_cashouts
 ), transfers as (
  select coalesce(sum(principal_cents+fee_cents+debt_component_cents) filter(where status='approved'),0) collected,
   coalesce(sum(fee_cents) filter(where status='approved'),0) fees from public.payment_requests
 )
 select jsonb_build_object('collected',collected,'fees',fees,'verifiedUsage',gross,'pendingUsage',pending,
  'commission',gross-earned,'therapistOwed',earned-paid,'cashoutsQueued',queued,'cashoutsPaid',paid,
  'clientDebt',(select coalesce(sum(debt_cents),0) from public.wallets),
  'refundsPaid',(select coalesce(sum(amount_cents),0) from public.refund_requests where status='paid'))
 from usage,shares,payouts,transfers;
$$;

revoke all on function public.submit_chat_payment(uuid,uuid,text,text,text,text,bigint),
 public.review_payment(uuid,uuid,boolean),public.review_chat_payment(uuid,uuid,boolean,text),public.therapist_wallet_snapshot(bigint),
 public.request_therapist_cashout(bigint,text,text,bigint),public.review_therapist_cashout(uuid,uuid,boolean,text),
 public.admin_chat_finances() from public,anon,authenticated;
grant execute on function public.submit_chat_payment(uuid,uuid,text,text,text,text,bigint),
 public.review_payment(uuid,uuid,boolean),public.review_chat_payment(uuid,uuid,boolean,text),public.therapist_wallet_snapshot(bigint),
 public.request_therapist_cashout(bigint,text,text,bigint),public.review_therapist_cashout(uuid,uuid,boolean,text),
 public.admin_chat_finances() to service_role;
commit;
