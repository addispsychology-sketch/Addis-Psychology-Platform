import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url);
const parserOutput=ts.transpileModule(readFileSync(new URL('../lib/message-text.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const parserModule={exports:{}};new Function('require','module','exports',parserOutput)(require,parserModule,parserModule.exports);

function load(path,dependencies={}){const compiled=ts.transpileModule(readFileSync(new URL('../'+path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;const loaded={exports:{}};new Function('require','module','exports',compiled)(name=>dependencies[name]||(name==='@/lib/message-text'?parserModule.exports:require(name)),loaded,loaded.exports);return loaded.exports;}
const {serializeMessage}=load('components/RichMessageEditor.tsx');
const text=value=>({nodeType:3,textContent:value,childNodes:[]});
const el=(tag,...children)=>({nodeType:1,tagName:tag.toUpperCase(),childNodes:children});
test('visual editor stores supported formatting and preserves browser paragraph breaks without HTML',()=>{
 assert.equal(serializeMessage(el('div',text('Hello '),el('b',text('there')))),'Hello **there**');
 assert.equal(serializeMessage(el('div',el('b',el('i',text('both'))))),'***both***');
 assert.equal(serializeMessage(el('div',text('first'),el('div',text('second')))),'first\nsecond');
 assert.equal(serializeMessage(el('div',text('first'),el('br'),text('second'))),'first\nsecond');
 assert.equal(serializeMessage(el('div',el('img'),el('a',text('plain link')))),'plain link');
});
const {wasMessageRead}=load('lib/useReadReceipt.ts',{'./supabase':{},'./usePageVisible':{usePageVisible:()=>true}});
test('one check stays until a saved read timestamp reaches the sent message',()=>{
 const sent='2026-12-12T09:00:00Z';assert.equal(wasMessageRead(sent,null),false);assert.equal(wasMessageRead(sent,'invalid'),false);assert.equal(wasMessageRead(sent,'2026-12-12T08:59:59Z'),false);assert.equal(wasMessageRead(sent,sent),true);assert.equal(wasMessageRead(sent,'2026-12-12T09:01:00Z'),true);
});
test('read receipt endpoint exposes only the other participant timestamp, after ownership checks',async()=>{
 const conversation='11111111-1111-4111-8111-111111111111';let actor='client',serviceCalls=0,readFilter=[];
 const scoped={from(table){return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:table==='conversations'?{id:conversation,client_id:'client',therapist_id:5}:{user_id:'therapist'},error:null};}};}};
 const privileged={from(table){serviceCalls++;assert.equal(table,'conversation_reads');return {select(){return this;},eq(key,value){readFilter.push([key,value]);return this;},async maybeSingle(){return {data:{read_at:'2026-12-12T09:01:00Z'},error:null};}};}};
 const route=load('app/api/inbox/route.ts',{'@/lib/server-auth':{authorize:async()=>{if(actor==='guest')throw new Error('Unauthorized');return {db:scoped,user:{id:actor}};}},'@/lib/server-services':{serviceDb:()=>privileged,apiError:error=>Response.json({error:error.message},{status:400})}});
 const request=()=>new Request('https://example.test/api/inbox?conversation='+conversation);
 let response=await route.GET(request());assert.deepEqual(await response.json(),{readAt:'2026-12-12T09:01:00Z'});assert.deepEqual(readFilter,[['conversation_id',conversation],['user_id','therapist']]);assert.equal(response.headers.get('cache-control'),'no-store');
 actor='therapist';readFilter=[];response=await route.GET(request());assert.equal(response.status,200);assert.deepEqual(readFilter,[['conversation_id',conversation],['user_id','client']]);
 const before=serviceCalls;actor='outsider';assert.equal((await route.GET(request())).status,400);assert.equal(serviceCalls,before);actor='guest';assert.equal((await route.GET(request())).status,400);assert.equal(serviceCalls,before);
});
