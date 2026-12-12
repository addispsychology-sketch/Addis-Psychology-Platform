-- New package rates: 3 ETB/text and 12 ETB/minute. Preserve earlier lots.
begin;
create or replace function public.request_refund(client uuid, credit_id uuid, cents bigint, payout_method text, payout_destination text) returns uuid language plpgsql security invoker set search_path='' as $$
declare amount bigint; lot public.credit_lots; rid uuid; begin
 insert into public.wallets(user_id) values(client) on conflict do nothing;
 perform 1 from public.wallets where user_id=client for update;
 if credit_id is null then
  amount:=cents;
  if amount is null or amount<=0 then raise exception 'Enter a positive refund amount'; end if;
  update public.wallets set available_cents=available_cents-amount where user_id=client and available_cents>=amount;
  if not found then raise exception 'Refund exceeds available funds. Cancel eligible sessions first'; end if;
 else
  select * into lot from public.credit_lots where id=credit_id and user_id=client for update;
  if not found then raise exception 'Package not found'; end if;
  if lot.principal_cents*60 = lot.initial_texts*18000 + lot.initial_voice_seconds*1200 then
   amount:=floor(lot.principal_cents::numeric*(lot.texts*18000+lot.voice_seconds*1200)/nullif(lot.initial_texts*18000+lot.initial_voice_seconds*1200,0));
  else
   amount:=floor(lot.principal_cents::numeric*(lot.texts*9000+lot.voice_seconds*700)/nullif(lot.initial_texts*9000+lot.initial_voice_seconds*700,0));
  end if;
  if amount is null or amount<=0 then raise exception 'No refundable package balance'; end if;
  update public.credit_lots set texts=0,voice_seconds=0 where id=credit_id;
 end if;
 insert into public.refund_requests(user_id,lot_id,amount_cents,method,destination) values(client,credit_id,amount,payout_method,payout_destination) returning id into rid;
 insert into public.wallet_ledger(user_id,kind,amount_cents,reference) values(client,'refund requested',-amount,'refund:'||rid);
 return rid;
end $$;

commit;
