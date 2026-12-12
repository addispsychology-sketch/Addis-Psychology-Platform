import {authorize} from '@/lib/server-auth';
import {apiError,serviceDb} from '@/lib/server-services';
export async function GET(request:Request){try{const {db,user}=await authorize(request);
const conversation=new URL(request.url).searchParams.get('conversation');
if(conversation){
 if(!/^[a-f0-9-]{36}$/i.test(conversation))throw new Error('Conversation unavailable');
 const {data:c,error}=await db.from('conversations').select('id,client_id,therapist_id').eq('id',conversation).maybeSingle();
 if(error||!c)throw new Error('Conversation unavailable');
 const {data:p,error:pe}=await db.from('practitioners').select('user_id').eq('id',c.therapist_id).maybeSingle();
 if(pe||!p?.user_id||(c.client_id!==user.id&&p.user_id!==user.id))throw new Error('Conversation unavailable');
 const peer=c.client_id===user.id?p.user_id:c.client_id;
 const {data:r,error:re}=await serviceDb().from('conversation_reads').select('read_at').eq('conversation_id',conversation).eq('user_id',peer).maybeSingle();
 if(re)throw new Error('Read status unavailable');
 return Response.json({readAt:r?.read_at||null},{headers:{'Cache-Control':'no-store'}});
}
const {data:unread,error}=await db.rpc('unread_message_count');if(error)throw new Error('Inbox unavailable');return Response.json({unread:Number(unread)||0},{headers:{'Cache-Control':'no-store'}})}catch(error){return apiError(error)}}
export async function POST(request:Request){try{const {db,user}=await authorize(request);const {messageId}=await request.json();const {data}=await db.from('messages').select('conversation_id,created_at').eq('id',messageId).single();if(!data)throw new Error('Message unavailable');await serviceDb().from('conversation_reads').upsert({user_id:user.id,conversation_id:data.conversation_id,read_at:data.created_at}).throwOnError();return Response.json({ok:true})}catch(error){return apiError(error)}}
