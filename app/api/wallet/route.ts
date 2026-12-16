import {after} from 'next/server';
import {deliverNotifications} from '@/lib/notifications';
import { authorize } from '@/lib/server-auth';
import { serviceDb, apiError } from '@/lib/server-services';
import { birrCents } from '@/lib/payment-policy';
import { requireTerms } from '@/lib/require-terms';
import { MAX_PROOF_BYTES } from '@/lib/payment-proof';
import {submitPaymentReceipt} from '@/lib/submit-payment';
import {isCheckoutKind} from '@/lib/packages';
import {isLivePackage} from '@/lib/live-audio';
import {relayAvailable} from '@/lib/call-relay';
export const maxDuration=60;
export async function GET(request: Request) {
 try {
  const {db,user} = await authorize(request);
  const tables=['wallets','credit_lots','payment_requests','session_funds','refund_requests','wallet_ledger','terms_acceptances'];
  const rows=await Promise.all(tables.map(table=>db.from(table).select('*').eq('user_id',user.id).limit(500)));
  if(rows.some(r=>r.error)) throw new Error('Your wallet is temporarily unavailable.');
  return Response.json(Object.fromEntries(tables.map((table,i)=>[table,rows[i].data])),{headers:{'Cache-Control':'no-store'}});
 }catch(error){return apiError(error)}
}
export async function POST(request: Request) {
 try {
  const {user}=await authorize(request); await requireTerms(user.id);
  if (Number(request.headers.get('content-length')) > MAX_PROOF_BYTES + 65536) throw new Error('Receipt must be under 3 MB. Large photos can be resized automatically in checkout.');
  const form = request.headers.get('content-type')?.includes('multipart/form-data') ? await request.formData() : null;
  const input = form ? Object.fromEntries(form.entries()) : await request.json();const db=serviceDb();
  if(input.action==='fund-session') {
   throw new Error('Pay your therapist directly after Addis Psychology confirms your booking. Wallet funds are not required.');
  } else if(input.action==='refund') {
   if(!['telebirr','cbe'].includes(input.method) || typeof input.destination!=='string' || !/^[0-9+ ()-]{7,30}$/.test(input.destination)) throw new Error('Enter the account or phone number to receive your refund.');
   const {error}=await db.rpc('request_refund',{client:user.id,credit_id:input.lotId||null,cents:input.lotId?null:birrCents(input.amount),payout_method:input.method,payout_destination:input.destination.trim()});if(error)throw new Error(error.message);
  } else if(input.action==='payment') {
   if(!isCheckoutKind(input.kind) || !['telebirr','cbe'].includes(input.method)) throw new Error('Select a package and payment method.');
   if(isLivePackage(input.kind)&&!await relayAvailable())throw new Error('Live-call purchases are paused while the audio network is unavailable. Please do not transfer money for this package yet.');
   const expectedDebt=Number(input.expectedDebt ?? 0);
   if(!Number.isSafeInteger(expectedDebt)||expectedDebt<0) throw new Error('Refresh Wallet and try again.');
   const file = form?.get('screenshot');
   if (!(file instanceof File) || !file.size || file.size > MAX_PROOF_BYTES) throw new Error('Attach an image or PDF receipt under 3 MB.');
   const bytes = new Uint8Array(await file.arrayBuffer());
   const data=await submitPaymentReceipt(db,user.id,{kind:String(input.kind),method:String(input.method),expectedDebt},bytes);
   after(()=>deliverNotifications().then(()=>{}).catch(()=>{}));
   return Response.json(data,{headers:{'Cache-Control':'no-store'}});
  } else throw new Error('Unknown wallet action.');
  after(()=>deliverNotifications().then(()=>{}).catch(()=>{}));
  return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return apiError(error)}
}

