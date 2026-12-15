alter table public.telegram_support_receipts
 add column payment_id uuid unique references public.payment_requests(id),
 add column mime_type text;
update public.telegram_support_receipts r set mime_type=o.metadata->>'mimetype'
 from storage.objects o where o.bucket_id='telegram-support-receipts' and o.name=r.proof_path;
-- PDFs remain private. Website screenshot validation is unchanged.
update storage.buckets set allowed_mime_types=array['image/jpeg','image/png','image/webp','application/pdf'] where id='payment-proofs';
create function public.link_telegram_support_payment(receipt_reference text,purchase_kind text,payment_method text,storage_path text,image_hash text,receipt_id uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare r public.telegram_support_receipts; client uuid; debt bigint;
begin
 select * into r from public.telegram_support_receipts where reference=receipt_reference for update;
 if not found then raise exception 'Receipt not found.'; end if;
 if r.payment_id is not null then return r.payment_id; end if;
 if r.status<>'pending' then raise exception 'This receipt is already archived.'; end if;
 if purchase_kind not in ('text','voice','combined','comprehensive') or payment_method not in ('telebirr','cbe') then raise exception 'Choose the package and transfer method from the receipt.'; end if;
 select user_id into client from public.telegram_accounts where telegram_id=r.telegram_id;
 if client is null then raise exception 'The client must connect their Telegram account to Addis before credits can be assigned.'; end if;
 if exists(select 1 from public.account_status where user_id=client and status<>'active') then raise exception 'Resolve the client account restriction first.'; end if;
 if storage_path<>client::text||'/'||receipt_id::text then raise exception 'Invalid receipt storage path.'; end if;
 select coalesce(debt_cents,0) into debt from public.wallets where user_id=client;
 if coalesce(debt,0)>0 then raise exception 'The client has an outstanding balance. Use the Wallet repayment flow to confirm the correct total.'; end if;
 perform public.submit_chat_payment(client,receipt_id,purchase_kind,payment_method,storage_path,image_hash,0);
 update public.payment_requests set source_telegram_id=r.telegram_id where id=receipt_id;
 update public.telegram_support_receipts set payment_id=receipt_id,package_kind=purchase_kind where reference=receipt_reference;
 return receipt_id;
end $$;
revoke all on function public.link_telegram_support_payment(text,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.link_telegram_support_payment(text,text,text,text,text,uuid) to service_role;
