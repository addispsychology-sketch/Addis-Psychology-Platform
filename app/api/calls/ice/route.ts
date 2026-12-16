import {authorize} from '@/lib/server-auth';
import {serviceDb,apiError} from '@/lib/server-services';
import {issueCallRelay} from '@/lib/call-relay';
export async function POST(request:Request){
 try{
  const {user}=await authorize(request);const {id,device}=await request.json();
  if(typeof id!=='string'||!/^[a-f0-9-]{36}$/i.test(id))throw new Error('Invalid call.');
  if(typeof device!=='string'||!/^[a-f0-9-]{36}$/i.test(device))throw new Error('Invalid call device.');
  const {data,error}=await serviceDb().rpc('claim_live_call_relay',{actor:user.id,cid:id,device_id:device});
  if(error||data!==true)throw new Error('This call cannot request another relay connection.');
  return Response.json(await issueCallRelay(id),{headers:{'Cache-Control':'no-store'}});
 }catch(error){return apiError(error);}
}
