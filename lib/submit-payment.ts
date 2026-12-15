import type {SupabaseClient} from '@supabase/supabase-js';
import {createHash,randomUUID} from 'node:crypto';
import {PROOF_BUCKET,receiptType} from './payment-proof';

export async function submitPaymentReceipt(db:SupabaseClient,userId:string,input:{kind:string;method:string;expectedDebt:number},bytes:Uint8Array){
 const contentType=receiptType(bytes),hash=createHash('sha256').update(bytes).digest('hex');
 const existing=async()=>{
  const {data,error}=await db.from('payment_requests').select('id,user_id,kind,status,provisional').eq('proof_hash',hash).maybeSingle();
  if(error)throw new Error('Could not check receipt status. Please check Wallet before retrying.');
  if(!data)return null;
  if(data.user_id!==userId||data.kind!==input.kind)throw new Error('This receipt has already been submitted. Check Wallet or contact the Addis team.');
  const balance=await db.from('wallets').select('debt_cents').eq('user_id',userId).maybeSingle();
  if(balance.error)throw new Error('Your receipt is saved. Open Wallet to check the payment status.');
  return {ok:true,receiptId:data.id,status:data.status,activated:Number(balance.data?.debt_cents||0)===0&&(data.status==='approved'||data.status==='pending'&&data.provisional===true)};
 };
 const prior=await existing();if(prior)return prior;
 const id=randomUUID(),path=userId+'/'+id;
 const upload=await db.storage.from(PROOF_BUCKET).upload(path,bytes,{contentType,upsert:false});
 if(upload.error){console.error('Receipt submission failed.',{stage:'storage',code:upload.error.name});throw new Error('Your receipt could not be uploaded. It is still selected here. Check your connection and try again.');}
 const result=await db.rpc('submit_chat_payment',{client:userId,receipt_id:id,purchase_kind:input.kind,payment_method:input.method,storage_path:path,image_hash:hash,expected_debt:input.expectedDebt});
 if(result.error){
  // The request may have committed even if its response was interrupted. Recover it first.
  const saved=await existing().catch(()=>null);
  if(saved){if(saved.receiptId!==id)await db.storage.from(PROOF_BUCKET).remove([path]);return saved;}
  if(result.error.code&&/^[0-9A-Z]{5}$/.test(result.error.code)&&!result.error.code.startsWith('PGRST'))await db.storage.from(PROOF_BUCKET).remove([path]);
  console.error('Receipt submission failed.',{stage:'payment',code:result.error.code});
  throw new Error(result.error.code==='P0001'?result.error.message:result.error.code==='23505'?'This receipt is already in use. Check Wallet before submitting again.':'Could not confirm this upload. Check Wallet before trying again.');
 }
 return {ok:true,receiptId:id,status:'pending',activated:result.data?.activated===true};
}
