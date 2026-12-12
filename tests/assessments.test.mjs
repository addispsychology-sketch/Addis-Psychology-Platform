import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
const {validateDefinition,scoreAssessment,validateMetadata}=await import('data:text/javascript,'+encodeURIComponent(stripTypeScriptTypes(readFileSync(new URL('../lib/assessments.ts',import.meta.url),'utf8'))));
const instruments=JSON.parse(readFileSync(new URL('../supabase/assessment-assets/initial-instruments.json',import.meta.url),'utf8'));
const moduleUrl=source=>'data:text/javascript,'+encodeURIComponent(stripTypeScriptTypes(source));
const additionalUrl=moduleUrl(readFileSync(new URL('../lib/assessment-additional-data.ts',import.meta.url),'utf8'));
const previewSource=readFileSync(new URL('../lib/assessment-preview-data.ts',import.meta.url),'utf8').replace("import initial from '@/supabase/assessment-assets/initial-instruments.json';",`const initial=${JSON.stringify(instruments)};`).replace("from './assessment-additional-data'",`from ${JSON.stringify(additionalUrl)}`);
const {previewInstruments}=await import(moduleUrl(previewSource));
const scoringUrl=moduleUrl(readFileSync(new URL('../lib/assessments.ts',import.meta.url),'utf8'));
const {previewQuestions,previewOutcome}=await import(moduleUrl(readFileSync(new URL('../lib/assessment-preview.ts',import.meta.url),'utf8').replace("from './assessments'",`from ${JSON.stringify(scoringUrl)}`)));
test('local preview preserves ASRS item thresholds, PHQ-9 bands, trauma/alcohol stop rules, and DASS score suppression',()=>{
 assert.equal(previewInstruments.length,14);
 for(const item of previewInstruments){validateDefinition(item.definition);validateMetadata(item.metadata);assert.equal(item.status,'draft');assert.equal(item.public_enabled,false);}
 const asrs=previewInstruments.find(i=>i.slug==='asrs-6');
 assert.equal(previewOutcome(asrs,{q1:2,q2:2,q3:2,q4:2,q5:2,q6:2}).score,3);
 assert.equal(previewOutcome(asrs,{q1:2,q2:2,q3:2,q4:3,q5:2,q6:2}).score,4);
 assert.match(previewOutcome(asrs,{q1:2,q2:2,q3:2,q4:3,q5:2,q6:2}).result.label,/fuller/);
 assert.throws(()=>previewOutcome(asrs,{q1:2}));
 const phq9=previewInstruments.find(i=>i.slug==='phq-9');
 assert.equal(previewOutcome(phq9,Object.fromEntries(phq9.definition.questions.map(q=>[q.id,3]))).score,27);
 for(const slug of ['pc-ptsd-5','audit-c']){const item=previewInstruments.find(i=>i.slug===slug),a={[item.gate.question]:item.gate.stopValue};assert.equal(previewQuestions(item,a).length,1);assert.equal(previewOutcome(item,a).score,0);assert.ok(previewQuestions(item,{[item.gate.question]:1}).length>1);}
 assert.equal(previewOutcome(previewInstruments.find(i=>i.slug==='dass-21'),{}),null);
});
test('new instruments retain mixed ranges, reverse keys, separate means and exact screening boundaries',()=>{
 const tool=slug=>previewInstruments.find(i=>i.slug===slug),fill=(i,v)=>Object.fromEntries(i.definition.questions.map(q=>[q.id,v]));
 const erq=tool('erq-10'),r=scoreAssessment(erq.definition,fill(erq,4));assert.equal(r.score,null);assert.deepEqual(r.result.profiles.map(p=>p.score),[4,4]);assert.deepEqual(r.result.profiles.map(p=>p.max),[7,7]);
 const wb=tool('ipip-wellbeing');assert.equal(scoreAssessment(wb.definition,fill(wb,5)).score,30);const positive=Object.fromEntries(wb.definition.questions.map((q,n)=>[q.id,n<5?5:1]));assert.equal(scoreAssessment(wb.definition,positive).score,50);
 const csi=tool('csi-4');assert.equal(scoreAssessment(csi.definition,{q1:4,q2:3,q3:3,q4:3}).result.min,0);assert.equal(scoreAssessment(csi.definition,{q1:5,q2:3,q3:3,q4:3}).result.min,14);assert.throws(()=>scoreAssessment(csi.definition,{q1:6,q2:6,q3:5,q4:5}));
 const oci=tool('oci-r');for(const total of [20,21,72]){let left=total;const a=Object.fromEntries(oci.definition.questions.map(q=>{const v=Math.min(left,4);left-=v;return[q.id,v];}));const s=scoreAssessment(oci.definition,a);assert.equal(s.result.min,total<21?0:21);assert.equal(s.result.profiles.length,6);assert.equal(s.result.profiles.reduce((n,p)=>n+p.score,0),total);}
 const k=tool('k10');for(const [total,min] of [[15,0],[16,16],[21,16],[22,22],[29,22],[30,30],[50,30]]){let left=total-10;const a=Object.fromEntries(k.definition.questions.map(q=>{const v=Math.min(left,4);left-=v;return[q.id,v+1];}));assert.equal(scoreAssessment(k.definition,a).result.min,min);}
 const sss=tool('sss');for(let n=1;n<=7;n++)assert.equal(scoreAssessment(sss.definition,{q1:n}).result.max,n);
});
test('full draft questionnaire preview endpoint is unavailable in production and for remote hostnames',async()=>{
 const source=readFileSync(new URL('../app/api/assessments/preview/route.ts',import.meta.url),'utf8').replace("import { previewInstruments } from '@/lib/assessment-preview-data';",`const previewInstruments=${JSON.stringify(previewInstruments)};`);
 const {GET}=await import(moduleUrl(source));const previous=process.env.NODE_ENV;
 try{process.env.NODE_ENV='development';assert.equal((await GET(new Request('http://localhost:3000/api/assessments/preview'))).status,200);assert.equal((await GET(new Request('https://example.com/api/assessments/preview'))).status,404);process.env.NODE_ENV='production';assert.equal((await GET(new Request('http://localhost:3000/api/assessments/preview'))).status,404);}finally{if(previous===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previous;}
});
test('official instrument boundaries, missing answers, and response validation remain exact',()=>{
 for(const i of instruments){validateDefinition(i.definition);validateMetadata(i.metadata);const answers=Object.fromEntries(i.definition.questions.map(q=>[q.id,0]));assert.equal(scoreAssessment(i.definition,answers).score,0);for(const q of i.definition.questions)answers[q.id]=3;assert.equal(scoreAssessment(i.definition,answers).score,i.definition.maxScore);assert.throws(()=>scoreAssessment(i.definition,{...answers,q1:9}));assert.throws(()=>scoreAssessment(i.definition,{...answers,q1:'3'}));assert.throws(()=>scoreAssessment(i.definition,{}));assert.equal(scoreAssessment(i.definition,{},false).score,null);assert.throws(()=>scoreAssessment(i.definition,{...answers,unknown:0}));}
 const phq=instruments[0].definition,gad=instruments[1].definition;
 assert.equal(scoreAssessment(phq,{q1:2,q2:0}).result.min,0);assert.equal(scoreAssessment(phq,{q1:2,q2:1}).result.min,3);
 for(const [total,min] of [[4,0],[5,5],[9,5],[10,10],[14,10],[15,15],[21,15]]){let remaining=total;const values=Object.fromEntries(gad.questions.map(q=>{const value=Math.min(3,remaining);remaining-=value;return[q.id,value];}));assert.equal(scoreAssessment(gad,values).result.min,min);}
 assert.throws(()=>validateDefinition({...gad,maxScore:20}));assert.throws(()=>validateMetadata({...instruments[0].metadata,minimumAge:14}));
});
test('assessment database enforces ownership, private responses, immutable versions, atomic scoring and revision checks',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema private;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;create function private.account_active(uuid) returns boolean language sql stable as $$ select true $$;grant usage on schema public,auth,private to anon,authenticated,service_role;grant execute on function private.account_active(uuid) to authenticated;create table public.practitioners(id bigint primary key,user_id uuid,approved boolean);create table public.conversations(id uuid primary key,client_id uuid,therapist_id bigint);grant select on public.practitioners,public.conversations to authenticated;grant all on public.practitioners,public.conversations to service_role;create table public.messages(id uuid default gen_random_uuid(),conversation_id uuid,sender_id uuid,text text);grant insert,select on public.messages to service_role;
 insert into auth.users values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003');insert into public.practitioners values(1,'00000000-0000-4000-8000-000000000002',true);`);
 await db.exec(readFileSync(new URL('../supabase/assessment-schema.sql',import.meta.url),'utf8'));
 await db.exec(readFileSync(new URL('../supabase/assessment-assets/seed.sql',import.meta.url),'utf8'));
 await db.exec(readFileSync(new URL('../supabase/assessment-delivery.sql',import.meta.url),'utf8'));
 await db.exec(readFileSync(new URL('../supabase/assessment-profile-scoring.sql',import.meta.url),'utf8'));
 const instrument=instruments[0];
 await db.exec(`set role anon;`);assert.equal((await db.query('select * from public.assessment_instruments')).rows.length,0);await db.exec('reset role;');
 await db.query("update public.assessment_instruments set status='approved',public_enabled=true,assigned_enabled=true,approved_at=now(),approved_by='00000000-0000-4000-8000-000000000003' where id=$1",[instrument.id]);
 await assert.rejects(()=>db.query("update public.assessment_instruments set definition='{}' where id=$1",[instrument.id]),/immutable/);
 const id='10000000-0000-4000-8000-000000000001';await db.query("insert into public.assessment_records(id,instrument_id,client_id,origin) values($1,$2,'00000000-0000-4000-8000-000000000001','self')",[id,instrument.id]);
 await db.exec("set role authenticated;select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);");assert.equal((await db.query('select * from public.assessment_records')).rows.length,0);
 await assert.rejects(()=>db.query('select * from public.assessment_submissions'),/permission denied/);
 await assert.rejects(()=>db.query("update public.assessment_instruments set public_enabled=false"),/permission denied/);
 await assert.rejects(()=>db.query("select public.save_assessment($1,'00000000-0000-4000-8000-000000000001','{}',0,false,true,true,false)",[id]),/permission denied/);
 await db.exec('reset role;set role service_role;');
 await assert.rejects(()=>db.query("select public.save_assessment($1,'00000000-0000-4000-8000-000000000002','{}',0,false,true,true,false)",[id]),/unavailable/);
 await assert.rejects(()=>db.query("select public.save_assessment($1,'00000000-0000-4000-8000-000000000001','{}',0,false,false,true,false)",[id]),/consent/);
 await db.query("select public.save_assessment($1,'00000000-0000-4000-8000-000000000001','{\"q1\":2}',0,false,true,true,false)",[id]);
 await assert.rejects(()=>db.query("select public.save_assessment($1,'00000000-0000-4000-8000-000000000001','{}',0,false,true,true,false)",[id]),/another window/);
 await assert.rejects(()=>db.query("select public.save_assessment($1,'00000000-0000-4000-8000-000000000001','{\"q1\":2}',1,true,true,true,false)",[id]),/every required/);
 await db.query("select public.save_assessment($1,'00000000-0000-4000-8000-000000000001','{\"q1\":2,\"q2\":1}',1,true,true,true,false)",[id]);
 assert.equal((await db.query('select score from public.assessment_submissions where record_id=$1',[id])).rows[0].score,3);
 await assert.rejects(()=>db.query("update public.assessment_submissions set responses='{}' where record_id=$1",[id]),/immutable/);
 assert.ok((await db.query('select * from public.assessment_audit')).rows.length>=2);
 await db.exec('reset role;');await db.exec("insert into public.conversations values('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',1);set role service_role;");
 await assert.rejects(()=>db.query("select public.assign_assessment($1,'20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','note')",[instrument.id]),/approved therapist/);
 const assigned=await db.query("select public.assign_assessment($1,'20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','A private invitation') as record",[instrument.id]);
 assert.equal(assigned.rows[0].record.origin,'assigned');assert.equal(assigned.rows[0].record.sharing_consent,false);assert.equal((await db.query('select * from public.messages')).rows.length,1);
 await assert.rejects(()=>db.query("select public.save_assessment($1,'00000000-0000-4000-8000-000000000001','{}',0,false,true,true,false)",[assigned.rows[0].record.id]),/require consent to share/);
 await db.query("update public.assessment_records set expires_at=now()-interval '1 day' where id=$1",[assigned.rows[0].record.id]);assert.equal((await db.query('select public.purge_expired_assessments() as count')).rows[0].count,1);
 await db.exec("reset role;set role authenticated;select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);");assert.equal((await db.query('select * from public.assessment_records')).rows.length,1);await assert.rejects(()=>db.query('select * from public.assessment_submissions'),/permission denied/);
 await db.exec('reset role;');const erq=previewInstruments.find(i=>i.slug==='erq-10'),profileId='a5500000-0000-4000-8000-000000000010';
 await db.query("insert into public.assessment_instruments(id,slug,version,status,public_enabled,assigned_enabled,metadata,definition,approved_at,approved_by) values($1,'erq-10',1,'approved',true,true,$2,$3,now(),'00000000-0000-4000-8000-000000000003')",[profileId,erq.metadata,erq.definition]);
 const profileRecord='10000000-0000-4000-8000-000000000010';await db.query("insert into public.assessment_records(id,instrument_id,client_id,origin) values($1,$2,'00000000-0000-4000-8000-000000000001','self')",[profileRecord,profileId]);await db.exec('set role service_role;');
 const profileAnswers=Object.fromEntries(erq.definition.questions.map(q=>[q.id,4]));const scored=(await db.query("select public.save_assessment($1,'00000000-0000-4000-8000-000000000001',$2,0,true,true,true,false) as result",[profileRecord,profileAnswers])).rows[0].result;
 assert.equal(scored.score,null);assert.deepEqual(scored.result.profiles.map(p=>p.score),[4,4]);assert.equal((await db.query('select score from public.assessment_submissions where record_id=$1',[profileRecord])).rows[0].score,null);
 }finally{await db.close();}
});

