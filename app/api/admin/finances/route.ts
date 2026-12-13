import { authorizeAdmin } from '@/lib/admin-auth';
import { apiError } from '@/lib/server-services';

export async function GET(request:Request){
 try {
  const {db}=await authorizeAdmin(request);
  const [finance,cashouts]=await Promise.all([
   db.rpc('admin_chat_finances'),
   db.from('therapist_cashouts').select('id,amount_cents,method,destination,status,created_at,transfer_reference,practitioners(profile)')
    .order('status',{ascending:false}).order('created_at',{ascending:false}).limit(80),
  ]);
  if(finance.error||cashouts.error) throw new Error('Finance data unavailable.');
  return Response.json({finance:finance.data,cashouts:cashouts.data},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return apiError(error);}
}

export async function POST(request:Request){
 try {
  const {db,user}=await authorizeAdmin(request);
  const {id,action,reference}=await request.json();
  if(typeof id!=='string'||!/^[a-f0-9-]{36}$/i.test(id)||!['paid','declined'].includes(action)) throw new Error('Invalid cashout action.');
  if(action==='paid'&&(typeof reference!=='string'||reference.trim().length<5||reference.trim().length>100)) throw new Error('Enter the reference from the completed transfer.');
  const {error}=await db.rpc('review_therapist_cashout',{payout_id:id,actor:user.id,paid:action==='paid',bank_reference:action==='paid'?reference:null});
  if(error) throw new Error(error.code==='23505'?'This transfer was already recorded.':error.code==='P0001'?error.message:'Could not update the cashout.');
  return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return apiError(error);}
}
