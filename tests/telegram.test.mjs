import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {randomUUID} from 'node:crypto';
import ts from 'typescript';

test('admin clients use verified Telegram identity and match bookings and purchases by account ID',async()=>{
 const source=stripTypeScriptTypes(readFileSync(new URL('../lib/admin-clients.ts',import.meta.url),'utf8'));
 const {adminClients,clientPurchases,paymentMatchesClient}=await import('data:text/javascript,'+encodeURIComponent(source));
 const users=[
  {id:'tg-client',email:'telegram.123@telegram.addis.invalid',user_metadata:{full_name:'Telegram member',telegram_id:999}},
  {id:'email-client',email:'client@example.com',user_metadata:{full_name:'Alem',telegram_id:123}},
  {id:'no-activity',email:'telegram.456@telegram.addis.invalid',user_metadata:{full_name:'Selam'}},
 ];
 const accounts=[{user_id:'tg-client',telegram_id:123,verified_phone:'+251900000001'},{user_id:'no-activity',telegram_id:456}];
 const bookings=[
  {client_id:'tg-client',client_name:'Alem',phone:'+251900000002',starts_at:'2026-12-10T10:00:00Z'},
  {client_id:'tg-client',client_name:'Alem New',phone:'+251900000003',starts_at:'2026-12-15T10:00:00Z'},
  {client_id:'email-client',client_name:'Alem',starts_at:'2026-12-15T10:00:00Z'}
 ];
 const clients=adminClients(users,accounts,bookings);
 assert.equal(clients.length,3,'booking names must not become extra phantom client accounts');
 assert.equal(clients[0].telegram_id,123,'editable metadata must not replace the verified Telegram ID');
 assert.equal(clients[0].email,undefined,'internal Telegram login email must not be shown as contact information');
 assert.equal(clients[0].name,'Alem New');assert.equal(clients[0].phone,'+251900000001');assert.equal(clients[0].booking_count,2);
 assert.equal(clients[1].telegram_id,null);assert.equal(clients[1].booking_count,1);
 assert.equal(clients[2].booking_count,0);assert.equal(clients[2].name,'Selam');
 const payments=[
  {user_id:'tg-client',kind:'text',status:'approved',principal_cents:30000,fee_cents:1500,source_telegram_id:123,reference:'UPLOAD-ONE'},
  {user_id:'tg-client',kind:'voice',status:'pending',principal_cents:72000,fee_cents:3600},
  {user_id:'tg-client',kind:'combined',status:'rejected',principal_cents:102000},
  {user_id:'tg-client',kind:'debt',status:'approved',principal_cents:300},
  {user_id:'email-client',kind:'text',status:'approved',principal_cents:30000,source_telegram_id:123},
 ];
 assert.deepEqual(clientPurchases(payments,'tg-client'),{total:4,approved:1,pending:1,verifiedCents:31800});
 assert.equal(paymentMatchesClient(payments[0],clients,' 123 '),true);
 assert.equal(paymentMatchesClient(payments[0],clients,'alem new'),true);
 assert.equal(paymentMatchesClient(payments[1],clients,'+251900000001'),true);
 assert.equal(paymentMatchesClient(payments[0],clients,'456'),false);
 assert.equal(paymentMatchesClient(payments[0],clients,'UPLOAD-ONE'),true);
});


test('admin receipt inbox joins both upload paths, opens private previews, and protects payment linking',async()=>{
 const source=readFileSync(new URL('../app/api/admin/telegram-receipts/route.ts',import.meta.url),'utf8')
  .replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'');
 const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/^export \{\};\s*$/m,'');
 const ref='a'.repeat(24), otherRef='b'.repeat(24), paymentID='00000000-0000-4000-8000-000000000401';
 let authorized=true, signed=0, linked=0, uploads=0;
 const payment={id:paymentID,user_id:'client',kind:'text',method:'cbe',status:'pending',proof_path:'private/payment',created_at:'2026-12-15T00:00:00Z'};
 const rows=[
  {reference:ref,telegram_id:123,package_kind:'text',review_note:'Manual review',status:'pending',created_at:'2026-12-15T01:00:00Z',payment_id:paymentID,proof_path:'support/first',mime_type:'application/pdf'},
  {reference:otherRef,telegram_id:123,package_kind:null,review_note:'Manual review',status:'pending',created_at:'2026-12-15T02:00:00Z',payment_id:null,proof_path:'support/second',mime_type:'image/png'}
 ];
 const db={
  from(table){
   let filter=null;
   const data=()=>table==='telegram_support_receipts'?rows:table==='payment_requests'?[payment]:table==='telegram_accounts'?[{telegram_id:123,user_id:'client'}]:[];
   const q={select:()=>q,not:()=>q,order:()=>q,limit:()=>q,in:()=>q,
    eq:(_column,value)=>{filter=value;return q;},
    single:async()=>({data:table==='telegram_support_receipts'?rows.find(row=>row.reference===filter):payment,error:null}),
    maybeSingle:async()=>({data:{user_id:'client'},error:null}),
    insert:()=>q,throwOnError:async()=>({error:null}),
    then:resolve=>resolve({data:data(),error:null})};return q;
  },
  storage:{from:()=>({
   createSignedUrl:async()=>{signed++;return {data:{signedUrl:'https://private.example/signed'},error:null};},
   info:async()=>({data:{contentType:'application/pdf'},error:null}),
   download:async()=>({data:new Blob([new Uint8Array([137,80,78,71,13,10,26,10])]),error:null}),
   upload:async()=>{uploads++;return {error:null};},remove:async()=>({error:null})
  })},
  rpc:async(_name,args)=>{linked++;return {data:args.receipt_id,error:null};}
 };
 const deps={authorizeAdmin:async()=>{if(!authorized)throw new Error('Unauthorized');return {db,user:{id:'admin'}};},
  apiError:error=>Response.json({error:error.message},{status:400}),after:()=>{},deliverNotifications:async()=>{},
  SUPPORT_RECEIPT_BUCKET:'telegram-support-receipts',PROOF_BUCKET:'payment-proofs',MAX_PROOF_BYTES:3145728,
  proofType:()=> 'image/png',createHash:(await import('node:crypto')).createHash,randomUUID};
 const module=await import('data:text/javascript,'+encodeURIComponent('export function create(deps){const {'+Object.keys(deps).join(',')+'}=deps;'+compiled+'\nreturn {GET,POST};}'));
 const route=module.create(deps);
 let result=await route.GET(new Request('https://example.com/api/admin/telegram-receipts'));
 const body=await result.json();
 assert.equal(body.receipts.length,2,'linked checkout receipts must not be duplicated');
 assert.equal(body.receipts[0].reference,otherRef);
 assert.equal(body.receipts[1].payment.id,paymentID);
 result=await route.GET(new Request('https://example.com/api/admin/telegram-receipts?reference='+ref));
 assert.equal((await result.json()).mimeType,'application/pdf');assert.equal(signed,1);
 result=await route.GET(new Request('https://example.com/api/admin/telegram-receipts?payment='+paymentID));
 assert.equal((await result.json()).mimeType,'application/pdf');assert.equal(signed,2,'checkout PDFs must use private storage metadata for their preview');
 const post=input=>route.POST(new Request('https://example.com/api/admin/telegram-receipts',{method:'POST',body:JSON.stringify(input)}));
 result=await post({action:'link',reference:ref,kind:'text',method:'cbe'});
 assert.equal((await result.json()).paymentId,paymentID);assert.equal(uploads,0,'retry of a linked receipt must not upload again');
 result=await post({action:'link',reference:otherRef,kind:'text',method:'cbe'});
 assert.equal(result.status,200);assert.equal(linked,1);assert.equal(uploads,1);
 result=await post({action:'link',reference:otherRef,kind:'invented',method:'cbe'});
 assert.equal(result.status,400);assert.equal(linked,1);
 authorized=false;
 result=await route.GET(new Request('https://example.com/api/admin/telegram-receipts?reference='+ref));
 assert.equal(result.status,400);assert.equal(signed,2,'unauthorized callers must not obtain file links');
});


test('Secretary chat answers on arrival, follows package context, and routes files and urgent care safely',async()=>{
 const loadLibrary=async(file,names,deps)=>{
  const source=readFileSync(new URL('../lib/'+file+'.ts',import.meta.url),'utf8')
   .replace(/^import\s+(?:[\s\S]*?\sfrom\s+)?'[^']+';\r?\n/gm,'')
   .replace(/^export /gm,'');
  const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}})
   .outputText.replace(/^export \{\};\s*$/m,'');
  const url='data:text/javascript,'+encodeURIComponent('export function create(deps){const {'+Object.keys(deps).join(',')+
   '}=deps;'+compiled+'\nreturn {'+names+'};}');
  return (await import(url)).create(deps);
 };
 const policy=await loadLibrary('telegram-support-policy','localize,packageLines,PACKAGE_LABELS,publicSupportQuestion,SUPPORT_TOPICS,SUPPORT_RECEIPT_BUCKET,supportLanguage,supportQuestion,urgentSafety,needsHuman',{
  bundles:[{id:'text',texts:100,voiceSeconds:0},{id:'voice',texts:0,voiceSeconds:3600},{id:'comprehensive',texts:250,voiceSeconds:900},{id:'combined',texts:100,voiceSeconds:3600}],
  PACKAGE_PRINCIPAL:{text:30_000,voice:72_000,comprehensive:93_000,combined:102_000},
  serviceFee:principal=>principal*0.05,moneyCents:cents=>(cents/100).toFixed(2)+' ETB',
 });
 const content=await loadLibrary('telegram-support-replies','supportButton,topicReply,publicSupportFacts',{...policy,TEXT_RATE:3,VOICE_MINUTE_RATE:12});
 assert.match(content.topicReply('live_call','en',null).text,/currently off/);
 const enabledCall=content.topicReply('live_call','en',null,true);
 assert.match(enabledCall.text,/phone button/);
 assert.match(enabledCall.details,/945 ETB.*1,732.50 ETB/);
 assert.equal(enabledCall.button.path,'/packages');
 const liveFacts=JSON.parse(content.publicSupportFacts('en',[],null,null,true)).services.find(item=>item.topic==='live_call');
 assert.doesNotMatch(liveFacts.description,/currently off/);
 assert.match(liveFacts.details,/unanswered calls use none/);
 assert.equal(content.topicReply('live_call','am',null,true).button.path,'/packages');
 assert.ok(policy.supportQuestion('umm tell me about the platform').topics.includes('overview'));
 const state={mode:'new',language:'en',consent_until:null,package_kind:null,last_topic:null,lease_token:'test'};
 const calls=[],queued=[],uploads=[],drafts=[],ocr=[],purchases=[],sourceUpdates=[];
 const plans=[],shownGender=[],bookingChoices=[];
 let imageReceipt=false;
 let owner=999;
 let ownerUsername;
 let modelUnavailable=false;
 const bindings=new Map();
 const db={
  rpc:(name,args)=>name==='submit_chat_payment'?(purchases.push(args),Promise.resolve({data:{activated:true},error:null}))
    :{maybeSingle:async()=>({data:{...state},error:null})},
  from(table){
   if(table==='notification_jobs') return {upsert:async row=>{queued.push(row);return {error:null};}};
   if(table==='telegram_support_receipts')return {upsert:()=>({throwOnError:async()=>({error:null})})};
   if(['telegram_accounts','terms_acceptances','payment_requests','wallets'].includes(table)){
    const query={select:()=>query,eq:()=>query,maybeSingle:async()=>({data:table==='telegram_accounts'?{user_id:'synthetic-client'}:table==='terms_acceptances'?{version:'test'}:table==='wallets'?{debt_cents:0}:null,error:null}),
      update:row=>{sourceUpdates.push(row);return query;},throwOnError:async()=>({error:null})};return query;
   }
   if(table==='telegram_support_owners') return {
    select:()=>({eq:(_column,username)=>({maybeSingle:async()=>({data:bindings.get(username)||null})})}),
    upsert:async row=>{if(!bindings.has(row.username)) bindings.set(row.username,row);return {error:null};},
   };
   assert.equal(table,'telegram_support_chats');
   return {update(patch){
    const query={eq:()=>query,then(resolve){Object.assign(state,patch);resolve({error:null});}};
    return query;
   }};
  },
  storage:{from:()=>({upload:async (...args)=>{uploads.push(args);return {error:null};}})},
 };
 const {handleTelegramBusinessMessage:handle}=await loadLibrary('telegram-business-support','handleTelegramBusinessMessage',{
  ...policy,...content, createHash:(await import('node:crypto')).createHash, randomUUID, after:()=>{},
  supportHtml:text=>text, handleCareFlow:async()=>({handled:false,flow:null}),
  telegramAccountActive:async()=>true,
  relayAvailable:async()=>false,
  careDirectoryFacts:async()=>[{id:12,name:'Dawit',gender:'Male'}],
  showTherapistCards:async(_ctx,_online,_offset,_language,gender)=>{shownGender.push(gender);return {token:'profiles',step:'directory',expiresAt:Date.now()+60000};},
  beginCareBooking:async(_ctx,id,medium)=>{bookingChoices.push({id,medium});return {token:'booking',step:'day',therapist:id,medium,expiresAt:Date.now()+60000};},
  serviceDb:()=>db, getPublicSupabase:()=>null, siteUrl:path=>'https://example.com'+path,
  miniLink:path=>'https://t.me/test_bot?startapp='+Buffer.from(path).toString('base64url'),
  telegram:async(method,payload)=>{
   if(method==='getBusinessConnection')return {id:'connection',user:{id:owner,username:ownerUsername},is_enabled:true,rights:{can_reply:true}};
   if(method==='getFile')return {file_path:'documents/receipt.pdf'};
   calls.push([method,payload]);
  },
  deliverNotifications:async()=>{},
  understandSupportQuestion:async(question,_previous,_package,context)=>{
    plans.push({question,context});
    if(question.includes('female therapist'))return {topics:['therapists'],packageKind:null,care:'support',action:'therapists',genderFilter:'Female',reply:'There are no listed female therapists at the moment.'};
    if(question.includes('explain the difference'))return {topics:['packages'],packageKind:null,care:'support',action:'answer',reply:'Text is written. Voice notes are recordings you can send when speaking feels easier.'};
    if(question.includes('in person')&&question.includes('Dawit'))return {topics:['booking'],packageKind:null,care:'support',action:'book',therapistId:12,medium:'inperson',reply:'Let’s find a day for your in-person session with Dawit.'};
    return null;
  },
  composeSupportReply:async (language,brief,facts)=>{
   drafts.push({language,brief,facts});
   return modelUnavailable?null:facts;
  },
  extractReceiptClues:async file=>{ocr.push(file);return 'AI reading for review.';},
  TERMS_VERSION:'test',PROOF_BUCKET:'payment-proofs',MAX_PROOF_BYTES:3_145_728, proofType:()=>{assert.ok(imageReceipt);return 'image/png';},
  fetch:async()=>new Response(imageReceipt?'synthetic PNG':'%PDF-1.7 synthetic test receipt'),
 });
 const env={
  TELEGRAM_SUPPORT_OWNER_ID:'101',TELEGRAM_SUPPORT_OWNER_USERNAME:'@Test_Support',
  TELEGRAM_SUPPORT_ADMIN_CHAT_ID:'101',GEMINI_SUPPORT_RECEIPT_READING:'',TELEGRAM_BOT_TOKEN:'test',
 };
 const previous=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
 Object.assign(process.env,env);
 let messageId=0;
 const message=(text,extra={})=>({business_connection_id:'connection',message_id:++messageId,date:Math.floor(Date.now()/1000),
  chat:{id:123,type:'private'},from:{id:123},text,...extra});
 const latest=()=>calls.at(-1)[1];
 try {
  await handle(message('Hello'));
  assert.equal(calls.length,0);
  owner=101;
  await handle(message('Hello'));
  assert.equal(drafts.length,1);
  assert.match(drafts[0].facts,/Welcome/);
  assert.doesNotMatch(drafts[0].facts,/PRIVATE_CUSTOMER/);
  assert.match(latest().text,/Google Gemini|Gemini-assisted/);
  assert.equal(latest().business_connection_id,'connection');
  assert.ok(latest().reply_markup.inline_keyboard.flat().some(({url})=>url.endsWith(Buffer.from('/packages').toString('base64url'))));
  await handle(message('AI'));
  assert.equal(state.mode,'ai');
  assert.equal(drafts.length,2);
  state.last_topic='booking';
  const plansBeforeGreeting=plans.length;
  await handle(message('hello,'));
  assert.equal(plans.length,plansBeforeGreeting);assert.equal(shownGender.length,0);assert.match(latest().text,/Welcome/);
  await handle(message('find a female therapist'));
  assert.equal(shownGender.at(-1),'Female');assert.match(latest().text,/no listed female/);
  await handle(message('no, explain the difference between text and voice'));
  assert.match(latest().text,/Text is written/);assert.equal(shownGender.length,1);
  assert.ok(plans.at(-1).context.history.some(turn=>turn.role==='user'&&turn.text==='find a female therapist'));
  await handle(message('I want an in person session with Dawit'));
  // Resolve the named booking without a directory loop when the model selects it.
  assert.deepEqual(bookingChoices.at(-1),{id:12,medium:'inperson'});assert.equal(state.flow.step,'day');
  state.flow=null;
  modelUnavailable=true;
  await handle(message('What can I do here?'));
  assert.doesNotMatch(latest().text,/What would you like help with/);
  modelUnavailable=false;
  await handle(message('በአማርኛ፣ አዲስ ምን ያደርጋል?'));
  assert.equal(drafts.at(-1).language,'am');
  assert.match(latest().text,/አዲስ/);
  await handle(message('I already paid. How do I send my receipt?'));
  assert.equal(state.mode,'receipt');
  await handle(message(undefined,{document:{file_id:'synthetic'}}));
  assert.equal(ocr.length,0);
  assert.equal(uploads.length,1);
  assert.equal(queued[0].kind,'telegram_support');
  assert.equal(queued[0].admin_chat_id,101);
  assert.match(queued[0].support_proof_path,/\.pdf$/);
  assert.match(latest().text,/check the transfer and follow up/);
  assert.equal(state.mode,'ai');
  const replies=calls.length;
  await handle(message('anything else'));
  assert.equal(calls.length,replies+1);
  await handle(message('/resume_ai',{from:{id:101},sender_business_bot:{id:502}}));
  assert.equal(state.mode,'ai');
  await handle(message('I will help you here',{from:{id:101}}));
  assert.equal(state.mode,'human');
  const pausedReplies=calls.length;
  await handle(message('Hello'));
  assert.equal(calls.length,pausedReplies);
  await handle(message('AI'));
  assert.equal(state.mode,'ai');
  assert.match(latest().text,/I’m back/);
  await handle(message('/resume_ai',{from:{id:101}}));
  imageReceipt=true;
  state.mode='ai';state.package_kind='voice';state.flow={token:'purchase-test',step:'purchase',kind:'voice',method:'cbe',expiresAt:Date.now()+60000};
  await handle(message(undefined,{photo:[{file_id:'synthetic-image'}]}));
  assert.equal(purchases.length,1);assert.equal(purchases[0].client,'synthetic-client');assert.equal(purchases[0].purchase_kind,'voice');assert.equal(purchases[0].payment_method,'cbe');
  assert.equal(purchases[0].expected_debt,0);assert.equal(sourceUpdates.at(-1).source_telegram_id,123);
  assert.match(latest().text,/provisional credits/);assert.equal(state.flow,null);
  assert.ok(latest().reply_markup.inline_keyboard.flat().some(b=>b.url?.endsWith(Buffer.from('/chat').toString('base64url'))));
  const modelCalls=drafts.length;
  await handle(message('I want to kill myself'));
  assert.equal(drafts.length,modelCalls);
  assert.match(latest().text,/local emergency services|ድንገተኛ አገልግሎት/);
  assert.match(queued.at(-1).summary,/Urgent safety concern/);
  assert.equal(state.mode,'human');

  delete process.env.TELEGRAM_SUPPORT_OWNER_ID;
  owner=202;
  ownerUsername='different_account';
  state.mode='new';
  await handle(message('Hello'));
  assert.equal(state.mode,'new');
  assert.equal(bindings.size,0);
  ownerUsername='TEST_support';
  await handle(message('Hello'));
  assert.equal(state.mode,'offered');
  assert.equal(bindings.get('test_support').telegram_id,202);
  owner=303;
  state.mode='new';
  await handle(message('Hello'));
  assert.equal(state.mode,'new');
  assert.equal(bindings.get('test_support').telegram_id,202);
 } finally {
  for(const [key,value] of Object.entries(previous)) {
   if(value===undefined) delete process.env[key];else process.env[key]=value;
  }
 }
});

test('Telegram cards keep photos, captions and choices together and booking only saves after explicit confirmation',async()=>{
 const load=async(file,names,deps={})=>{
  const raw=readFileSync(new URL('../lib/'+file+'.ts',import.meta.url),'utf8').replace(/^import\s+(?:[\s\S]*?\sfrom\s+)?'[^']+';\r?\n/gm,'').replace(/^export /gm,'');
  const compiled=ts.transpileModule(raw,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/^export \{\};\s*$/m,'');
  return (await import('data:text/javascript,'+encodeURIComponent('export function create(d){const {'+Object.keys(deps).join(',')+'}=d;'+compiled+';return {'+names+'};}'))).create(deps);
 };
 const calendar=await load('calendar','dateKey,shiftDate,slots,isFutureSlot');
 const bookingSlots=await load('booking-slots','availableBookingSlots',calendar);
 const validation=await load('booking-validation','normalizePhone,validateBooking');
 const commerce=await load('commerce','discountedPrice');
 const payments=await load('payment-policy','TERMS_VERSION,moneyCents',{TEXT_RATE:3,VOICE_MINUTE_RATE:12});
 const profile={id:12,user_id:'therapist',profile:{name:'Test therapist',gender:'Male',title:'Psychologist',specialties:['Stress'],languages:['English'],bio:'Test bio',priceOnline:600,priceInPerson:800},settings:{presence:'available',photo:'https://test.supabase.co/storage/v1/object/public/profile-photos/test.png',days:[0,1,2,3,4,5,6],start:'09:00',end:'12:00'},last_seen_at:new Date().toISOString()};
 const sent=[],saved=[],accepted=[],createdIdentities=[];let accountCreated=false;
 const db={from(table){
   let operation='read',row,filters={};
   const q={select:()=>q,eq:(key,value)=>{filters[key]=value;return q;},neq:()=>q,gte:()=>q,lt:()=>q,order:()=>q,limit:()=>q,
    insert:value=>{operation='insert';row=value;return q;},upsert:value=>{operation='upsert';row=value;return q;},
    maybeSingle:async()=>({data:table==='practitioners'?profile:table==='telegram_accounts'&&accountCreated?{user_id:'client'}:table==='appointments'&&filters.telegram_request_key?saved.find(a=>a.telegram_request_key===filters.telegram_request_key)||null:null,error:null}),
    throwOnError:async()=>{if(table==='terms_acceptances')accepted.push(row);return {data:null,error:null};},
    then(resolve){if(table==='appointments'&&operation==='insert')saved.push(row);resolve({data:table==='practitioners'?[profile]:[],error:null});},
   };return q;
 }};
 const core=await load('telegram-care-flow','showTherapistCards,showPackageCards,handleCareFlow',{
  ...calendar,...bookingSlots,...validation,...commerce,...payments,createHash:(await import('node:crypto')).createHash,randomUUID,
  after:()=>{},deliverNotifications:async()=>{},localize:(_lang,en)=>en,packageLines:(_lang,kind)=>kind+' · test package',
  PACKAGE_LABELS:{text:'Write it out',voice:'Say it your way',combined:'A little of both',comprehensive:'Comprehensive Care'},
  siteUrl:path=>'https://example.com'+path,miniLink:path=>'https://t.me/test_bot?startapp='+Buffer.from(path).toString('base64url'),supportHtml:text=>text,
  telegram:async(method,payload)=>{sent.push({method,...payload});},telegramSession:async identity=>{assert.equal(identity.id,123);createdIdentities.push(identity);accountCreated=true;},
 });
 const previous=process.env.NEXT_PUBLIC_SUPABASE_URL;process.env.NEXT_PUBLIC_SUPABASE_URL='https://test.supabase.co';
 let ctx={db,connection:'inbox',peer:123,language:'en',flow:null};
 try {
  await core.showTherapistCards(ctx,false,0,undefined,'Female');
  assert.equal(sent.at(-1).method,'sendMessage');assert.match(sent.at(-1).text,/matching that preference/);sent.length=0;
  ctx.flow=await core.showTherapistCards(ctx,true);
  assert.equal(sent[0].method,'sendPhoto');assert.match(sent[0].caption,/Test therapist/);
  assert.ok(sent[0].reply_markup.inline_keyboard.flat().find(b=>b.callback_data?.endsWith(':book:12')));
  const run=async action=>{const result=await core.handleCareFlow(ctx,'','care:'+ctx.flow.token+':'+action);ctx.flow=result.flow;return result;};
  const original=ctx.flow;
  await core.handleCareFlow(ctx,'','care:invalid-token:cancel');assert.equal(ctx.flow,original);
  await run('book:12');assert.equal(ctx.flow.step,'medium');
  await run('medium:online');assert.equal(ctx.flow.step,'day');
  const day=sent.at(-1).reply_markup.inline_keyboard.flat().find(b=>/:day:/.test(b.callback_data)).callback_data.split(':').at(-1);
  await run('day:'+day);assert.equal(ctx.flow.step,'time');
  const timeButton=sent.at(-1).reply_markup.inline_keyboard.flat().find(b=>/:time:/.test(b.callback_data));assert.match(timeButton.text,/AM|PM/);
  await run('time:'+timeButton.callback_data.split(':').slice(-2).join(':'));
  ctx.flow=(await core.handleCareFlow(ctx,'Client test')).flow;
  ctx.flow=(await core.handleCareFlow(ctx,'0912345678')).flow;
  assert.equal(ctx.flow.step,'confirm');assert.equal(saved.length,0);assert.equal(accountCreated,false);
  assert.match(sent.at(-1).text,/No payment is taken/);
  await run('confirm');assert.equal(saved.length,1);assert.equal(ctx.flow,null);
  assert.equal(saved[0].source_telegram_id,123);assert.equal(saved[0].client_id,'client');
  assert.equal(saved[0].phone,'+251912345678');assert.equal(saved[0].price,600);assert.equal(accepted.length,1);
  assert.match(sent.at(-1).text,/team has been notified/);
  accountCreated=false;ctx.clientName='Selam Package';
  ctx.flow=await core.showPackageCards({...ctx,flow:null},'voice');
  assert.equal(sent.at(-1).method,'sendPhoto');assert.match(sent.at(-1).photo,/telegram-packages\.png$/);
  await run('pack:voice');assert.ok(sent.at(-1).reply_markup.inline_keyboard.flat().find(b=>b.url?.includes('startapp=')));
  await run('method:cbe');assert.equal(ctx.flow.method,'cbe');
  assert.equal(createdIdentities.length,1,'choosing a package must not create an account before consent');
  await run('accept:purchase');assert.equal(accepted.length,2);assert.match(sent.at(-1).text,/provisional credits/);
  assert.deepEqual(createdIdentities.at(-1),{id:123,name:'Selam Package'});
 }finally{if(previous===undefined)delete process.env.NEXT_PUBLIC_SUPABASE_URL;else process.env.NEXT_PUBLIC_SUPABASE_URL=previous;}
});

test('Telegram support formatting escapes HTML and preserves only bold and italic',async()=>{
 const source=ts.transpileModule(readFileSync(new URL('../lib/telegram-text.ts',import.meta.url),'utf8').replace(/^import .*;\r?\n/m,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 const module=await import('data:text/javascript,'+encodeURIComponent('const escapeTelegram=s=>s.replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));'+source));
 assert.equal(module.supportHtml('**Welcome** *back* <script> & me'),'<b>Welcome</b> <i>back</i> &lt;script&gt; &amp; me');
});

test('Gemini retries one unavailable model and respects a quota rejection',async()=>{
 const source=ts.transpileModule(readFileSync(new URL('../lib/gemini-support.ts',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 const code='export function create(fetch){const SUPPORT_TOPICS=[];'+source.replace(/^export /gm,'').replace(/^\{\};/gm,'')+';return composeSupportReply;}';
 const create=(await import('data:text/javascript,'+encodeURIComponent(code))).create;
 const previous=process.env.GEMINI_API_KEY;process.env.GEMINI_API_KEY='synthetic-test-key';const calls=[];
 try {
   const reply=create(async url=>{calls.push(url);return calls.length===1?new Response('',{status:503}):Response.json({candidates:[{content:{parts:[{text:'Welcome!'}]}}]});});
   assert.equal(await reply('en','Welcome them.','Welcome!'),'Welcome!');assert.equal(calls.length,2);assert.match(calls[1],/gemini-3\.1-flash-lite/);
   const limitedCalls=[];const limited=create(async url=>{limitedCalls.push(url);return new Response('',{status:429});});
   assert.equal(await limited('en','Welcome them.','Welcome!'),null);assert.equal(limitedCalls.length,1);
 }finally{if(previous===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=previous;}
});

test('broadcasts keep the media, Mini App row, and direct discussion button in one post',async()=>{
 const source=stripTypeScriptTypes(readFileSync(new URL('../lib/channel-post.ts',import.meta.url),'utf8'));
 const {telegramChannelPost,telegramChannelEdit,postKeyboard}=await import('data:text/javascript,'+encodeURIComponent(source));
 const link=path=>'https://t.me/test_bot?startapp='+encodeURIComponent(path);
 const discussion='https://t.me/+test-invite';
 const photos=['https://example.com/first.png?token=abc&download=true','https://example.com/second.png','https://example.com/third.png'].map(url=>({type:'photo',url}));
 const compose=(media,therapist=null)=>telegramChannelPost('-1001234567',media,'Support & care','A shared caption\n<Keep reading>',therapist,link,undefined,discussion);
 const {method,payload}=compose(photos);
 assert.equal(method,'sendRichMessage');
 assert.equal(payload.chat_id,'-1001234567');
 assert.deepEqual(Array.from(payload.rich_message.html.matchAll(/<img src="([^"]+)"/g),match=>match[1]),
  photos.map(({url})=>url.replace('&','&amp;')));
 assert.equal(payload.rich_message.html.match(/<p>/g).length,1);
 assert.match(payload.rich_message.html,/<\/tg-collage><p>/);
 assert.match(payload.rich_message.html,/<b>Support &amp; care<\/b>/);
 assert.match(payload.rich_message.html,/A shared caption<br>&lt;Keep reading&gt;/);
 assert.doesNotMatch(payload.rich_message.html,/<a\b|startapp=/);
 assert.deepEqual(payload.reply_markup.inline_keyboard,[
  [{text:'Open Addis Platform',url:link('/')},{text:'Find your psychologist',url:link('/therapists')}],
  [{text:'Discussion',url:discussion}],
 ]);
 assert.deepEqual(compose(photos,23).payload.reply_markup.inline_keyboard.flat().map(button=>button.url),
  [link('/chat?therapist=23'),link('/chat?therapist=23'),link('/schedule/23'),discussion]);
 assert.deepEqual(postKeyboard(null,link,'https://t.me.evil.example/+invalid'),[payload.reply_markup.inline_keyboard[0]]);
 assert.deepEqual(postKeyboard(null,link,'https://t.me/group_name?startapp=mini'),[payload.reply_markup.inline_keyboard[0]]);
 for(const [media,expectedMethod] of [[[],'sendMessage'],[photos.slice(0,1),'sendPhoto'],[[{type:'video',url:'https://example.com/one.mp4'}],'sendVideo']]){
  const post=compose(media);
  assert.equal(post.method,expectedMethod);
  assert.deepEqual(post.payload.reply_markup,payload.reply_markup);
 }
 assert.throws(()=>compose(Array(11).fill(photos[0])),/up to 10 photos/);
 assert.throws(()=>compose([...photos,{type:'video',url:'https://example.com/one.mp4'}]),/up to 10 photos/);
 const style={showBranding:false,boldBody:true};
 const edit=telegramChannelEdit(507,'-1001234567',photos,'Headline','First passage\n\nSecond passage',null,link,style,discussion);
 assert.equal(edit.method,'editMessageText');
 assert.equal(edit.payload.message_id,507);
 assert.deepEqual(edit.payload.reply_markup,payload.reply_markup);
 assert.match(edit.payload.rich_message.html,/<\/tg-collage><p><b>Headline<\/b><br><br><b>First passage<br><br>Second passage<\/b><br><br><b>Professional support/);
 assert.doesNotMatch(edit.payload.rich_message.html,/ADDIS PSYCHOLOGY|ድጋፍ/);
 for(const single of [photos.slice(0,1),[{type:'video',url:'https://example.com/one.mp4'}]]){
  const captionEdit=telegramChannelEdit(506,'-1001234567',single,'Headline','New caption',null,link,style,discussion);
  assert.equal(captionEdit.method,'editMessageCaption');
  assert.equal(captionEdit.payload.message_id,506);
  assert.equal('photo' in captionEdit.payload||'video' in captionEdit.payload,false);
  assert.deepEqual(captionEdit.payload.reply_markup,payload.reply_markup);
 }
});

test('bot launch buttons preserve destinations and media-first drafts keep their attachment',async()=>{
 const pure=async name=>import('data:text/javascript,'+encodeURIComponent(stripTypeScriptTypes(readFileSync(new URL(`../lib/${name}.ts`,import.meta.url),'utf8'))));
 const {miniAppLink}=await pure('telegram-links');
 const {postText,postActions,postCaptionLength}=await pure('channel-post');
 const calls=[],tables=new Map();
 const db={from(table){
  let mode='select',value,filters=[],single=false;
  const query={select(){return query;},eq(k,v){filters.push([k,v]);return query;},contains(){return query;},maybeSingle(){single=true;return query;},upsert(v){mode='upsert';value=v;return query;},update(v){mode='update';value=v;return query;},insert(v){mode='insert';value=v;return query;},delete(){mode='delete';return query;},throwOnError(){return query;},then(resolve,reject){
   try{
    let rows=tables.get(table)||[];
    const matches=row=>filters.every(([k,v])=>row[k]===v);
    if(mode==='upsert'){rows=[value];tables.set(table,rows);}
    if(mode==='insert'){rows.push(value);tables.set(table,rows);}
    if(mode==='update'){rows=rows.map(row=>matches(row)?{...row,...value}:row);tables.set(table,rows);}
    if(mode==='delete'){rows=rows.filter(row=>!matches(row));tables.set(table,rows);}
    resolve({data:single?rows.find(matches)||null:rows.filter(matches),error:null});
   }catch(error){reject(error);}
  }};return query;
 }};
 let source=stripTypeScriptTypes(readFileSync(new URL('../lib/telegram-bot.ts',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'');
 source=source.replace('export async function handleBotUpdate','async function handleBotUpdate');
 const create=await import('data:text/javascript,'+encodeURIComponent(`export function create({randomUUID,serviceDb,siteUrl,miniLink,privateAppButton,telegram,TelegramRejectedError,requireDirectMiniApp,normalizePhone,announcementChannel,postText,postActions,postCaptionLength,MEDIA_CAPTION_LIMIT}) {\n${source}\nreturn handleBotUpdate;}`));
 const origin='https://example.com';
 let configured=false;
 const handler=create.create({randomUUID,serviceDb:()=>db,siteUrl:path=>origin+path,miniLink:path=>miniAppLink('test_bot',path),privateAppButton:(text,path)=>({text,web_app:{url:origin+path}}),telegram:async(method,payload)=>{calls.push({method,payload});return {message_id:42};},TelegramRejectedError:class extends Error{},requireDirectMiniApp:async()=>{if(!configured)throw new Error('Main app missing');},normalizePhone:()=>{},announcementChannel:async()=>'-1001234567',postText,postActions,postCaptionLength,MEDIA_CAPTION_LIMIT:1024});
 const prior=process.env.TELEGRAM_ADMIN_IDS;process.env.TELEGRAM_ADMIN_IDS='123456';
 const previousDiscussion=process.env.TELEGRAM_DISCUSSION_URL;process.env.TELEGRAM_DISCUSSION_URL='https://t.me/discussion_group';
 const message=fields=>({update_id:1,message:{chat:{id:123456,type:'private'},from:{id:123456},...fields}});
 try{
  await handler(message({text:'/start'}));
  assert.deepEqual(calls.at(-1).payload.reply_markup.inline_keyboard.flat().map(b=>b.web_app.url),['/','/chat','/appointments','/therapists','/account'].map(path=>origin+path));
  await handler(message({text:'/announce'}));
  await handler(message({video:{file_id:'private-test-video'}}));
  assert.match(calls.at(-1).payload.text,/caption next/);
  await handler(message({text:'Community check-in\nA calm, confidential space to be heard.'}));
  const preview=calls.findLast(call=>call.method==='sendVideo');
  assert.equal(preview.payload.video,'private-test-video');assert.equal(preview.payload.supports_streaming,true);
  assert.ok(preview.payload.caption.includes('<b>Community check-in</b>'));
  assert.equal(preview.payload.reply_markup.inline_keyboard[0][0].web_app.url,origin+'/');
  assert.deepEqual(preview.payload.reply_markup.inline_keyboard.at(-1),[{text:'Discussion',url:'https://t.me/discussion_group'}]);
  const draft=tables.get('telegram_admin_drafts')[0].draft;
  await handler({update_id:2,callback_query:{id:'callback',from:{id:123456},data:'publish:'+draft.id,message:{chat:{id:123456,type:'private'},from:{id:1,is_bot:true}}}});
  assert.equal(calls.filter(call=>call.method==='sendVideo'&&call.payload.chat_id==='-1001234567').length,0);
  assert.equal(tables.get('telegram_admin_drafts')[0].draft.stage,'ready');
  configured=true;
  await handler({update_id:3,callback_query:{id:'callback2',from:{id:123456},data:'publish:'+draft.id,message:{chat:{id:123456,type:'private'},from:{id:1,is_bot:true}}}});
  const published=calls.findLast(call=>call.method==='sendVideo');
  assert.equal(published.payload.chat_id,'-1001234567');
  assert.deepEqual(published.payload.reply_markup.inline_keyboard.map(row=>row.map(button=>button.url)),[
   [miniAppLink('test_bot','/'),miniAppLink('test_bot','/therapists')],['https://t.me/discussion_group'],
  ]);
 }finally{
  if(prior===undefined)delete process.env.TELEGRAM_ADMIN_IDS;else process.env.TELEGRAM_ADMIN_IDS=prior;
  if(previousDiscussion===undefined)delete process.env.TELEGRAM_DISCUSSION_URL;else process.env.TELEGRAM_DISCUSSION_URL=previousDiscussion;
 }
});

test('payment attachment and booking notifications use the private admin chat',async()=>{
 const id='c1a5dc78-789b-4c5e-9633-52f8c86346ca';
 const deliveries=[];
 const acknowledgements=[];
 const jobs=[
  {id:1,lease_token:'test',kind:'admin_payment',channel:'telegram',admin_chat_id:12345,
   dedupe_key:'admin_payment:'+id+':pending:12345',path:'/admin',summary:'Receipt for review'},
  {id:2,lease_token:'test',kind:'admin_booking',channel:'telegram',admin_chat_id:12345,
   appointment_id:id,path:'/admin',summary:'Booking for review'},
 ];
 const db={
  rpc:async()=>({data:jobs}),
  storage:{from(bucket){assert.equal(bucket,'payment-proofs');return {download:async path=>{
   assert.equal(path,'fixture/receipt');
   return {data:new Blob([Uint8Array.from([137,80,78,71,13,10,26,10])],{type:'image/png'})};
  }};}},
  from(table){
   const query={select(){return query;},eq(){return query;},async single(){
    return {data:table==='appointments'?{starts_at:'2026-12-16T09:00:00Z'}:{
     proof_path:'fixture/receipt',kind:'text',method:'cbe',principal_cents:30000,fee_cents:1500,debt_component_cents:120,
    }};
   },update(row){acknowledgements.push(row);return query;}};
   return query;
  },
 };
 const dependencies={
  'server-only':{},nodemailer:{createTransport:()=>({})},
  '@/lib/server-services':{serviceDb:()=>db,siteUrl:path=>'https://example.com'+path},
  '@/lib/telegram-server':{privateAppButton:(text,path)=>({text,web_app:{url:'https://example.com'+path}}),
   telegram:async(method,body)=>deliveries.push({method,body})},
  '@/lib/email-templates':{},'@/lib/payment-proof':{PROOF_BUCKET:'payment-proofs'},
  '@/lib/payment-policy':{moneyCents:cents=>cents+' santim'},
 };
 const source=ts.transpileModule(readFileSync(new URL('../lib/notifications.ts',import.meta.url),'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true},
 }).outputText;
 const loaded={exports:{}};
 new Function('require','module','exports',source)(name=>dependencies[name],loaded,loaded.exports);
 assert.deepEqual(await loaded.exports.deliverNotifications(),{deliveredOrSkipped:2,failed:0});
 const receipt=deliveries.find(call=>call.method==='sendDocument').body;
 assert.equal(receipt.get('chat_id'),'12345');
 assert.equal(receipt.get('document').type,'image/png');
 assert.equal(receipt.get('document').size,8);
 assert.match(receipt.get('caption'),/31620 santim/);
 const booking=deliveries.find(call=>call.method==='sendMessage').body;
 assert.equal(booking.chat_id,12345);
 assert.match(booking.text,/Addis Ababa time/);
 assert.equal(acknowledgements.filter(row=>row.delivered_at&&!row.last_error).length,2);
});
