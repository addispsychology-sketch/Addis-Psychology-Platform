import {authorize} from '@/lib/server-auth';
import {apiError} from '@/lib/server-services';
export async function GET(request:Request){try{
 const {db}=await authorize(request),params=new URL(request.url).searchParams,conversation=params.get('conversation'),before=params.get('before'),id=params.get('id');
 if(!conversation||!/^[a-f0-9-]{36}$/i.test(conversation))throw new Error('Choose a conversation.');
 let query=db.from('messages').select('id,conversation_id,sender_id,text,audio_url,duration_seconds,created_at,edited_at').eq('conversation_id',conversation).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(50);
 if(before||id){if(!before||!id||!/^[a-f0-9-]{36}$/i.test(id)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(before)||!Number.isFinite(Date.parse(before)))throw new Error('Invalid history cursor.');query=query.or(`created_at.lt.${before},and(created_at.eq.${before},id.lt.${id})`);}
 const {data,error}=await query;if(error)throw new Error('Messages unavailable.');return Response.json({messages:data},{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
