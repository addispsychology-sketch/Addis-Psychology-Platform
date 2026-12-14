import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {randomUUID} from 'node:crypto';
import ts from 'typescript';

test('business messages require the configured owner and consent, with deterministic receipts and human handoff',async()=>{
 const source=readFileSync(new URL('../lib/telegram-business-support.ts',import.meta.url),'utf8')
  .replace(/^import\s+(?:[\s\S]*?\sfrom\s+)?'[^']+';\r?\n/gm,'');
 const js=ts.transpileModule(source.replace('export async function handleTelegramBusinessMessage','async function handleTelegramBusinessMessage'),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},
 }).outputText.replace(/^export \{\};\s*$/m,'');
 const module=await import('data:text/javascript,'+encodeURIComponent(`export function create(d){const {createHash,after,serviceDb,siteUrl,telegram,deliverNotifications,classifySupportQuestion,extractReceiptClues,MAX_PROOF_BYTES,proofType,exactIntent,localize,needsHuman,packageLines,PACKAGE_LABELS,SUPPORT_RECEIPT_BUCKET,supportLanguage,fetch}=d; ${js}\nreturn handleTelegramBusinessMessage;}`));
 const state={mode:'new',language:'en',consent_until:null,package_kind:null,lease_token:'test'};
 const calls=[], queued=[], uploads=[], classified=[], ocr=[];
 let owner=999;
 let ownerUsername;
 const bindings=new Map();
 const db={
  rpc:()=>({maybeSingle:async()=>({data:{...state},error:null})}),
  from(table){
   if(table==='notification_jobs') return {upsert:async row=>{queued.push(row);return {error:null};}};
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
 const handle=module.create({
  createHash:(await import('node:crypto')).createHash, after:()=>{}, serviceDb:()=>db, siteUrl:path=>'https://example.com'+path,
  telegram:async(method,payload)=>{
   if(method==='getBusinessConnection')return {id:'connection',user:{id:owner,username:ownerUsername},is_enabled:true,rights:{can_reply:true}};
   if(method==='getFile')return {file_path:'documents/receipt.pdf'};
   calls.push([method,payload]);
  },
  deliverNotifications:async()=>{}, classifySupportQuestion:async question=>{classified.push(question);return {intent:'package_text',languageFilter:''};},
  extractReceiptClues:async file=>{ocr.push(file);return 'AI reading for review.';},
  MAX_PROOF_BYTES:3_145_728, proofType:()=>{throw new Error('Expected PDF');},
  exactIntent:text=>text==='receipt'?'receipt':null, localize:(lang,en)=>en, needsHuman:()=>false, packageLines:()=> 'Write it out · 100 texts · 315.00 ETB',
  PACKAGE_LABELS:{text:'Write it out'}, SUPPORT_RECEIPT_BUCKET:'telegram-support-receipts', supportLanguage:()=> 'en',
  fetch:async()=>new Response('%PDF-1.7 synthetic test receipt'),
 });
 const previous=process.env.TELEGRAM_SUPPORT_OWNER_ID;
 const previousUsername=process.env.TELEGRAM_SUPPORT_OWNER_USERNAME;
 const previousAdmin=process.env.TELEGRAM_SUPPORT_ADMIN_CHAT_ID;
 const previousToken=process.env.TELEGRAM_BOT_TOKEN;
 process.env.TELEGRAM_SUPPORT_OWNER_ID='101';
 process.env.TELEGRAM_SUPPORT_ADMIN_CHAT_ID='101';
 process.env.TELEGRAM_BOT_TOKEN='test';
 let messageId=0;
 const message=(text,extra={})=>({business_connection_id:'connection',message_id:++messageId,date:Math.floor(Date.now()/1000),
  chat:{id:123,type:'private'},from:{id:123},text,...extra});
 try {
  await handle(message('Hello'));
  assert.equal(calls.length,0);
  owner=101;
  await handle(message('Would like help finding a text plan'));
  assert.equal(classified.length,0);
  assert.match(calls.at(-1)[1].text,/Google Gemini/);
  assert.equal(calls.at(-1)[1].business_connection_id,'connection');
  await handle(message('AI'));
  assert.equal(state.mode,'ai');
  await handle(message('Would like help finding a text plan'));
  assert.equal(classified.length,1);
  assert.match(calls.at(-1)[1].text,/315\.00 ETB/);
  await handle(message('receipt'));
  assert.equal(state.mode,'receipt');
  await handle(message(undefined,{document:{file_id:'synthetic'}}));
  assert.equal(ocr.length,1);
  assert.equal(uploads.length,1);
  assert.equal(queued[0].kind,'telegram_support');
  assert.equal(queued[0].admin_chat_id,101);
  assert.match(queued[0].support_proof_path,/\.pdf$/);
  assert.match(calls.at(-1)[1].text,/follow up.*checked/);
  assert.equal(state.mode,'human');
  await handle(message('anything else'));
  assert.equal(classified.length,1);
  await handle(message('/resume_ai',{from:{id:101},sender_business_bot:{id:502}}));
  assert.equal(state.mode,'human');
  await handle(message('/resume_ai',{from:{id:101}}));
  assert.equal(state.mode,'new');
  await handle(message('receipt'));
  await handle(message(undefined,{document:{file_id:'synthetic-human-only'}}));
  assert.equal(ocr.length,1);
  assert.equal(queued.length,2);

  delete process.env.TELEGRAM_SUPPORT_OWNER_ID;
  process.env.TELEGRAM_SUPPORT_OWNER_USERNAME='@Test_Support';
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
  for(const [key,value] of Object.entries({TELEGRAM_SUPPORT_OWNER_ID:previous,TELEGRAM_SUPPORT_OWNER_USERNAME:previousUsername,TELEGRAM_SUPPORT_ADMIN_CHAT_ID:previousAdmin,TELEGRAM_BOT_TOKEN:previousToken})) {
   if(value===undefined) delete process.env[key];else process.env[key]=value;
  }
 }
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
