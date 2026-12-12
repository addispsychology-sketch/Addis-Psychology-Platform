import { authorize } from '@/lib/server-auth';
import { serviceDb,apiError } from '@/lib/server-services';
import { scoreAssessment, type AssessmentInstrument } from '@/lib/assessments';
const headers={'Cache-Control':'no-store'};
const uuid=(value:unknown)=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
async function audit(db:ReturnType<typeof serviceDb>,actor:string,action:string,record?:string,instrument?:string){await db.from('assessment_audit').insert({actor_id:actor,action,record_id:record||null,instrument_id:instrument||null}).throwOnError();}
async function readable(request:Request,id:string){
 if(!uuid(id))throw new Error('Assessment unavailable.');
 const {db,user}=await authorize(request);
 const record=await db.from('assessment_records').select('*').eq('id',id).gt('expires_at',new Date().toISOString()).maybeSingle();
 if(record.error||!record.data)throw new Error('Assessment unavailable.');
 return {db,user,record:record.data,service:serviceDb()};
}
export async function GET(request:Request){try{
 const params=new URL(request.url).searchParams,service=serviceDb();
 if(params.get('library')==='1'){
  const {data,error}=await service.from('assessment_instruments').select('*').neq('status','retired').order('slug').order('version',{ascending:false});
  if(error)throw new Error('The assessment library is awaiting database setup.');
  return Response.json({instruments:(data||[]).map(item=>({...item,definition:item.status==='approved'&&(item.public_enabled||item.assigned_enabled)?item.definition:null,approved_by:undefined,review_note:undefined}))},{headers});
 }
 const id=params.get('id');
 if(id){
  const {user,record}=await readable(request,id);
  const owner=record.client_id===user.id;
  if(!owner&&(!record.sharing_consent||!record.consent_at||record.status!=='completed'))throw new Error('The client has not shared a completed result.');
  await audit(service,user.id,owner?'client_result_read':'therapist_result_read',id,record.instrument_id);
  const [instrument,submission]=await Promise.all([service.from('assessment_instruments').select('*').eq('id',record.instrument_id).single(),service.from('assessment_submissions').select('*').eq('record_id',id).maybeSingle()]);
  if(instrument.error||submission.error)throw new Error('Assessment unavailable.');
  return Response.json({record:{...record,instrument:instrument.data,submission:submission.data},owner},{headers});
 }
 const {db,user}=await authorize(request);
 let query=db.from('assessment_records').select('*').gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false}).limit(200);
 const conversation=params.get('conversation');
 if(conversation){if(!uuid(conversation))throw new Error('Conversation unavailable.');query=query.eq('conversation_id',conversation);}
 else if(params.get('role')!=='therapist')query=query.eq('client_id',user.id);
 else {const practice=await db.from('practitioners').select('id').eq('user_id',user.id).eq('approved',true).maybeSingle();if(!practice.data)throw new Error('Approved therapist access required.');query=query.eq('therapist_id',practice.data.id);}
 const {data:records,error}=await query;if(error)throw new Error('Assessments unavailable.');
 const instrumentIds=[...new Set((records||[]).map(r=>r.instrument_id))];
 const instruments=instrumentIds.length?await service.from('assessment_instruments').select('id,slug,version,metadata,status').in('id',instrumentIds):{data:[],error:null};
 const allowed=(records||[]).filter(r=>r.client_id===user.id||(r.sharing_consent&&r.consent_at)).map(r=>r.id);
 const submissions=allowed.length?await service.from('assessment_submissions').select('record_id,score,result').in('record_id',allowed):{data:[],error:null};
 if(instruments.error||submissions.error)throw new Error('Assessments unavailable.');
 await audit(service,user.id,'assessment_history_read');
 return Response.json({records:(records||[]).map(r=>({...r,instrument:instruments.data?.find(i=>i.id===r.instrument_id),submission:submissions.data?.find(s=>s.record_id===r.id)||null}))},{headers});
 }catch(error){return apiError(error);}}

export async function POST(request:Request){try{
 const size=Number(request.headers.get('content-length')||0);if(size>60000)throw new Error('Request too large.');
 const {db,user}=await authorize(request),service=serviceDb(),input=await request.json();
 if(input.action==='create'||input.action==='assign'){
  if(!uuid(input.instrumentId))throw new Error('Choose an assessment.');
  const {data:instrument}=await service.from('assessment_instruments').select('*').eq('id',input.instrumentId).eq('status','approved').maybeSingle();
  const assigned=input.action==='assign';
  if(!instrument||!(assigned?instrument.assigned_enabled:instrument.public_enabled))throw new Error('This instrument is not approved for this use.');
  if(instrument.definition.requiresSafetyProtocol)throw new Error('This instrument needs an approved safety response pathway before use.');
  let client=user.id,therapist:number|null=null,conversation:string|null=null;
  if(assigned){
   if(!uuid(input.conversationId))throw new Error('Choose an existing client conversation.');
   const practice=await db.from('practitioners').select('id').eq('user_id',user.id).eq('approved',true).maybeSingle();
   const thread=await db.from('conversations').select('*').eq('id',input.conversationId).maybeSingle();
   if(!practice.data||!thread.data||thread.data.therapist_id!==practice.data.id)throw new Error('Only the therapist in this conversation can assign an assessment.');
   client=thread.data.client_id;therapist=practice.data.id;conversation=thread.data.id;
  }
  const recent=await service.from('assessment_records').select('id',{count:'exact',head:true}).eq('client_id',client).gte('created_at',new Date(Date.now()-86400000).toISOString());
  if(recent.error||Number(recent.count)>=20)throw new Error('There are already several recent assessments. Please return to an existing one.');
  if(typeof input.message!=='undefined'&&(typeof input.message!=='string'||input.message.length>600))throw new Error('Keep the optional note within 600 characters.');
  if(assigned){const result=await service.rpc('assign_assessment',{instrument_key:instrument.id,conversation_key:conversation,actor:user.id,personal_note:input.message||''});if(result.error)throw new Error(result.error.message);return Response.json({record:result.data},{headers});}
  const {data,error}=await service.from('assessment_records').insert({instrument_id:instrument.id,client_id:client,therapist_id:therapist,conversation_id:conversation,origin:assigned?'assigned':'self',message:assigned?(input.message||''):''}).select().single();
  if(error)throw new Error('Could not create the assessment.');
  await audit(service,user.id,assigned?'assessment_assigned':'self_screen_started',data.id,instrument.id);
  return Response.json({record:data},{headers});
 }
 if(!uuid(input.id))throw new Error('Assessment unavailable.');
 const access=await readable(request,input.id),record=access.record;
 if(record.client_id!==user.id)throw new Error('Only the client can change this assessment.');
 if(input.action==='save'||input.action==='submit'){
  const {data:instrument}=await service.from('assessment_instruments').select('*').eq('id',record.instrument_id).single();
  if(!instrument)throw new Error('Instrument unavailable.');
  scoreAssessment((instrument as AssessmentInstrument).definition,input.responses,input.action==='submit');
  if(!Number.isInteger(input.revision)||input.revision<0)throw new Error('Reload this assessment before saving.');
  const {data,error}=await service.rpc('save_assessment',{record_key:record.id,actor:user.id,answers:input.responses,expected_revision:input.revision,submit_result:input.action==='submit',consent:input.consent===true,adult:input.adult===true,share:input.share===true});
  if(error)throw new Error(error.message);
  return Response.json(data,{headers});
 }
 if(input.action==='share'){
  if(record.origin!=='self'||record.status!=='completed'||input.consent!==true||!uuid(input.conversationId))throw new Error('Only a completed self-screening can be shared with your explicit consent.');
  const thread=await db.from('conversations').select('*').eq('id',input.conversationId).eq('client_id',user.id).maybeSingle();
  const practice=thread.data?await db.from('practitioners').select('id').eq('id',thread.data.therapist_id).eq('approved',true).maybeSingle():null;
  if(!thread.data||!practice?.data)throw new Error('Choose your existing conversation with an approved therapist.');
  await service.from('assessment_records').update({therapist_id:thread.data.therapist_id,conversation_id:thread.data.id,sharing_consent:true}).eq('id',record.id).throwOnError();
  await audit(service,user.id,'sharing_authorized',record.id,record.instrument_id);
 }else if(input.action==='unshare'){
  await service.from('assessment_records').update({sharing_consent:false}).eq('id',record.id).throwOnError();await audit(service,user.id,'sharing_withdrawn',record.id,record.instrument_id);
 }else if(input.action==='delete'){
  if(input.confirmation!=='DELETE')throw new Error('Confirm deletion by entering DELETE.');
  await audit(service,user.id,'client_deleted_record',record.id,record.instrument_id);await service.from('assessment_records').delete().eq('id',record.id).throwOnError();
 }else throw new Error('Unsupported assessment action.');
 return Response.json({ok:true},{headers});
 }catch(error){return apiError(error);}}
