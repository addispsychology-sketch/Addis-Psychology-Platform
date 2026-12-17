import {authorize} from '@/lib/server-auth';
import {apiError,serviceDb} from '@/lib/server-services';
import {nativePushConfigured} from '@/lib/mobile-push';
export const runtime='nodejs';
const valid=(id:unknown):id is string=>typeof id==='string'&&/^[a-f0-9-]{36}$/i.test(id);
export async function GET(){return Response.json({available:nativePushConfigured()},{headers:{'Cache-Control':'no-store'}});}
export async function POST(request:Request){try{
 const {user}=await authorize(request);if(!nativePushConfigured())return Response.json({error:'Push notifications are awaiting Firebase setup.'},{status:503});
 const {installation,token,enabled}=await request.json();
 if(!valid(installation)||typeof token!=='string'||token.length<20||token.length>2048||!/^[\w:-]+$/.test(token)||typeof enabled!=='boolean')throw new Error('Invalid device registration.');
 const {error}=await serviceDb().rpc('register_push_device',{actor:user.id,installation,fcm_token:token,opted_in:enabled});
 if(error)throw new Error('Could not register this device.');return Response.json({ok:true});
}catch(error){return apiError(error);}}
export async function DELETE(request:Request){try{const {user}=await authorize(request);const {installation}=await request.json();if(!valid(installation))throw new Error('Invalid device.');await serviceDb().from('push_devices').delete().eq('id',installation).eq('user_id',user.id).throwOnError();return Response.json({ok:true});}catch(error){return apiError(error);}}
