import {authorize} from '@/lib/server-auth';
import {serviceDb,apiError} from '@/lib/server-services';
import {relayAvailable} from '@/lib/call-relay';
import type {LiveCall} from '@/lib/live-audio';
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
async function control(actor:string,id:string|null,action:string,room:string|null=null,device:string|null=null){
 const db=serviceDb();
 const {data,error}=await db.rpc('live_call_action',{actor,call_id:id,action,room_id:room,device_id:device});
 if(error)throw new Error(error.code==='P0001'?error.message:'Could not update this call. Please try again.');
 const call=data as LiveCall;
 if(actor===call.client){const {data:person}=await db.from('practitioners').select('profile').eq('user_id',call.therapist).maybeSingle();call.peerName=String(person?.profile?.name||'Your therapist');}
 else call.peerName='Your client';
 return call;
}
export async function GET(request:Request){
 try{
  const {user}=await authorize(request),params=new URL(request.url).searchParams,id=params.get('id');
  const device=params.get('device');if(device&&!uuid(device))throw new Error('Invalid call device.');
  if(id){if(!uuid(id))throw new Error('Invalid call.');return Response.json({call:await control(user.id,id,'get',null,device)},{headers:{'Cache-Control':'no-store'}});}
  const {data,error}=await serviceDb().from('live_calls').select('id').or('client_id.eq.'+user.id+',therapist_user_id.eq.'+user.id).neq('state','ended').order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(error)throw new Error('Could not check incoming calls.');
  const call=data?await control(user.id,data.id,'get',null,device):null;
  return Response.json({call:call?.state==='ended'?null:call},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return apiError(error);}
}
export async function POST(request:Request){
 try{
  const {user}=await authorize(request);const {id,action,conversation,device}=await request.json();
  if(!uuid(device))throw new Error('Reload the page to prepare your call.');
  if(!['start','accept','connected','heartbeat','disconnected','end','decline'].includes(action))throw new Error('Invalid call action.');
  if(action==='start'){if(!uuid(conversation))throw new Error('Choose a conversation.');if(!await relayAvailable())throw new Error('Live audio is currently unavailable. No minutes have been used.');}
  else if(!uuid(id))throw new Error('Invalid call.');
  return Response.json({call:await control(user.id,id||null,action,conversation||null,device)},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return apiError(error);}
}
