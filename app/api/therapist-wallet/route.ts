import { authorize } from '@/lib/server-auth';
import { apiError, serviceDb } from '@/lib/server-services';

async function practiceFor(request:Request){
 const {user}=await authorize(request);
 const db=serviceDb();
 const {data,error}=await db.from('practitioners').select('id,approved').eq('user_id',user.id).maybeSingle();
 if(error||!data) throw new Error('Therapist wallet unavailable.');
 return {db,practice:data};
}

export async function GET(request:Request){
 try {
  const {db,practice}=await practiceFor(request);
  const conversation=new URL(request.url).searchParams.get('conversation');
  const columns='conversation_id,verified_gross_cents,pending_gross_cents,unpaid_gross_cents,text_count,voice_seconds,live_seconds,latest';
  const earnings=(includeLive=true)=>db.from('chat_earnings_summary').select(includeLive?columns:columns.replace(',live_seconds','')).eq('therapist_id',practice.id);
  if(conversation){
   if(!/^[a-f0-9-]{36}$/i.test(conversation)) throw new Error('Invalid conversation.');
   let result=await earnings().eq('conversation_id',conversation).maybeSingle();
   if(result.error?.code==='42703')result=await earnings(false).eq('conversation_id',conversation).maybeSingle();
   const {data,error}=result;
   if(error) throw new Error('Conversation earnings unavailable.');
   return Response.json({conversation:data},{headers:{'Cache-Control':'no-store'}});
  }
  const [wallet,lines,history]=await Promise.all([
   db.rpc('therapist_wallet_snapshot',{practice:practice.id}),
   (async()=>{const result=await earnings().order('latest',{ascending:false}).limit(40);return result.error?.code==='42703'?earnings(false).order('latest',{ascending:false}).limit(40):result;})(),
   db.from('therapist_cashouts').select('id,amount_cents,method,status,created_at,transfer_reference').eq('therapist_id',practice.id).order('created_at',{ascending:false}).limit(30),
  ]);
  if(wallet.error||lines.error||history.error) throw new Error('Therapist wallet unavailable.');
  return Response.json({wallet:wallet.data,conversations:lines.data,cashouts:history.data},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return apiError(error);}
}

export async function POST(request:Request){
 try {
  const {db,practice}=await practiceFor(request);
  if(!practice.approved) throw new Error('An approved practice is required to cash out.');
  const {method,destination,amount}=await request.json();
  if(!['telebirr','cbe'].includes(method)||typeof destination!=='string'||!/^[0-9+ ()-]{7,30}$/.test(destination.trim())||
    !Number.isSafeInteger(amount)||amount<50000) throw new Error('Enter a valid payout account and confirm an amount of at least 500 ETB.');
  const {data,error}=await db.rpc('request_therapist_cashout',{practice:practice.id,payout_method:method,payout_destination:destination.trim(),expected_amount:amount});
  if(error) throw new Error(error.code==='P0001'?error.message:'Unable to request a cashout. Refresh the wallet and try again.');
  return Response.json({id:data},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return apiError(error);}
}
