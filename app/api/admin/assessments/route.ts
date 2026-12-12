import { authorizeAdmin } from '@/lib/admin-auth';
import { apiError } from '@/lib/server-services';
import { validateDefinition,validateMetadata } from '@/lib/assessments';
const headers={'Cache-Control':'no-store'};
export async function GET(request:Request){try{
 const {db,user}=await authorizeAdmin(request);
 const [library,records]=await Promise.all([db.from('assessment_instruments').select('*').order('slug').order('version',{ascending:false}),db.from('assessment_records').select('id,instrument_id,status,origin,created_at,completed_at').order('created_at',{ascending:false}).limit(2000)]);
 if(library.error||records.error)throw new Error('Assessment administration is awaiting database setup.');
 await db.from('assessment_audit').insert({actor_id:user.id,action:'admin_library_usage_read'}).throwOnError();
 return Response.json({instruments:library.data,usage:records.data,usageLimit:2000},{headers});
 }catch(error){return apiError(error);}}
export async function POST(request:Request){try{
 const {db,user}=await authorizeAdmin(request),input=await request.json();
 if(JSON.stringify(input).length>100000)throw new Error('Instrument data is too large.');
 if(input.action==='create'){
  if(typeof input.slug!=='string'||!/^[a-z0-9-]{2,60}$/.test(input.slug))throw new Error('Use a short, lowercase instrument identifier.');
  validateMetadata(input.metadata);validateDefinition(input.definition);
  const previous=await db.from('assessment_instruments').select('version').eq('slug',input.slug).order('version',{ascending:false}).limit(1).maybeSingle();
  if(previous.error)throw new Error('Library unavailable.');
  const {data,error}=await db.from('assessment_instruments').insert({slug:input.slug,version:(previous.data?.version||0)+1,metadata:input.metadata,definition:input.definition,status:'draft'}).select('id').single();
  if(error)throw new Error('Could not create this version. Refresh and try again.');
  await db.from('assessment_audit').insert({actor_id:user.id,instrument_id:data.id,action:'instrument_version_created'}).throwOnError();
  return Response.json({id:data.id},{headers});
 }
 const current=await db.from('assessment_instruments').select('*').eq('id',input.id).single();if(current.error||!current.data)throw new Error('Instrument unavailable.');
 let patch:Record<string,unknown>;
 if(input.action==='approve'){
  if(input.reviewed!==true||typeof input.reviewNote!=='string'||input.reviewNote.trim().length<20||input.reviewNote.length>1500)throw new Error('An authorized clinical reviewer must document their source, language, licensing, scoring, and population review.');
  validateMetadata(current.data.metadata);validateDefinition(current.data.definition);
  if(current.data.definition.requiresSafetyProtocol)throw new Error('Tools requiring a safety-response protocol cannot be approved in this release.');
  if(input.publicEnabled!==true&&input.assignedEnabled!==true)throw new Error('Choose at least one reviewed use.');
  patch={status:'approved',approved_at:new Date().toISOString(),approved_by:user.id,review_note:input.reviewNote.trim(),public_enabled:input.publicEnabled===true,assigned_enabled:input.assignedEnabled===true};
 }else if(input.action==='disable')patch={status:'retired',public_enabled:false,assigned_enabled:false};
 else if(input.action==='metadata'){
  // Descriptive changes only. Scientific evidence, questions, scoring, and languages need a new version.
  if(typeof input.description!=='string'||!input.description.trim()||input.description.length>1200||typeof input.category!=='string'||!input.category.trim()||input.category.length>100)throw new Error('Enter a description and category.');
  patch={metadata:{...current.data.metadata,description:input.description.trim(),category:input.category.trim()}};
 }else throw new Error('Unsupported library action.');
 await db.from('assessment_instruments').update(patch).eq('id',current.data.id).throwOnError();
 await db.from('assessment_audit').insert({actor_id:user.id,instrument_id:current.data.id,action:'instrument_'+input.action}).throwOnError();
 return Response.json({ok:true},{headers});
 }catch(error){return apiError(error);}}
