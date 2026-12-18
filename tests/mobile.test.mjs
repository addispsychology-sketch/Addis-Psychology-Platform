import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import ts from 'typescript';

function load(path,deps,globals={}){
 const mod={exports:{}};const source=ts.transpileModule(readFileSync(new URL('../'+path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('require','module','exports',...Object.keys(globals),source)(name=>{if(name in deps)return deps[name];throw Error('Unexpected dependency '+name);},mod,mod.exports,...Object.values(globals));return mod.exports;
}
function database(tables={}){
 const queries=[];return {tables,queries,from(table){let update,remove=false,insert,single=false;const filters=[],entry={table,filters};const q={
  select(columns){entry.columns=columns;return q;},eq(k,v){filters.push([k,v]);return q;},is(k,v){filters.push([k,v]);return q;},gt(k,v){filters.push([k,v,'gt']);return q;},limit(n){entry.limit=n;return q;},order(k,v){(entry.orders||=[]).push([k,v]);return q;},or(value){entry.or=value;return q;},
  update(value){update=value;return q;},delete(){remove=true;return q;},insert(value){insert=value;return q;},maybeSingle(){single=true;return q;},throwOnError(){return q;},
  then(resolve){queries.push(entry);const rows=tables[table]||=[];if(insert)rows.push({...insert});const found=rows.filter(row=>filters.every(([k,v,op])=>op==='gt'?row[k]>v:(row[k]??null)===v));if(update)found.forEach(row=>Object.assign(row,update));if(remove)tables[table]=rows.filter(row=>!found.includes(row));resolve({data:single?found[0]?{...found[0]}:null:found.slice(0,entry.limit).map(row=>({...row})),error:null});}
 };return q;}};
}
const apiError=error=>Response.json({error:error.message},{status:error.message==='Unauthorized'?401:400});
const post=(path,body)=>new Request('https://example.com/api/mobile/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});

test('Supabase auxiliary storage cannot replace or erase the encrypted Android session',async()=>{
 const {sessionStorage,SESSION_KEY}=load('mobile/src/lib/session-storage.ts',{});let current='signed-in-session',cleared=0;const auxiliary=new Map();
 const store=sessionStorage({getSession:async()=>current,setSession:async value=>{current=value;if(value===null)cleared++;}},{getItemAsync:async key=>auxiliary.get(key)??null,setItemAsync:async(key,value)=>{auxiliary.set(key,value);},deleteItemAsync:async key=>{auxiliary.delete(key);}});
 const verifier=SESSION_KEY+'-flow-aBcDeFgH-code-verifier';await store.setItem(verifier,'private-verifier');await store.setItem(SESSION_KEY+'-user','user-metadata');
 assert.equal(await store.getItem(SESSION_KEY),'signed-in-session');assert.equal(await store.getItem(verifier),'private-verifier');assert.equal(await store.getItem(SESSION_KEY+'-missing'),null);
 await store.removeItem(verifier);await store.removeItem(SESSION_KEY+'-user');assert.equal(current,'signed-in-session');assert.equal(cleared,0,'metadata cleanup must not sign the user out');
 await store.setItem(SESSION_KEY,'refreshed-session');assert.equal(current,'refreshed-session');await store.removeItem(SESSION_KEY);assert.equal(current,null);assert.equal(cleared,1);
});

test('device registration binds the verified account, validates input, and deletes only its own device',async()=>{
 const id=randomUUID(),db=database({push_devices:[{id,user_id:'other',token:'other-token'}]});const calls=[];let signedIn=true;
 db.rpc=async(name,input)=>{calls.push({name,input});return {error:null};};
 const route=load('app/api/mobile/devices/route.ts',{'@/lib/server-auth':{authorize:async()=>{if(!signedIn)throw Error('Unauthorized');return {user:{id:'verified-account'}};}},'@/lib/server-services':{apiError,serviceDb:()=>db},'@/lib/mobile-push':{nativePushConfigured:()=>true}});
 signedIn=false;assert.equal((await route.POST(post('devices',{installation:id,token:'x'.repeat(32),enabled:true}))).status,401);signedIn=true;
 assert.equal((await route.POST(post('devices',{installation:id,token:'x'.repeat(32),enabled:true,user_id:'other'}))).status,200);
 assert.deepEqual(calls[0],{name:'register_push_device',input:{actor:'verified-account',installation:id,fcm_token:'x'.repeat(32),opted_in:true}});
 assert.equal((await route.POST(post('devices',{installation:id,token:'bad token',enabled:true}))).status,400);assert.equal(calls.length,1);
 assert.equal((await route.DELETE(post('devices',{installation:id}))).status,200);assert.equal(db.tables.push_devices.length,1,'another account device must survive');
});

test('native Telegram handoff requires the original verifier, approval, expiry, and single consumption',async()=>{
 const db=database(),sessions=[];db.rpc=async()=>({data:true,error:null});const hash=value=>createHash('sha256').update(value).digest('hex');
 const route=load('app/api/mobile/telegram/route.ts',{'node:crypto':{randomUUID},'@/lib/server-services':{apiError,serviceDb:()=>db},'@/lib/telegram-browser-login':{loginSecretHash:hash,browserLoginId:value=>typeof value==='string'&&/^[\da-f-]{36}$/.test(value)},'@/lib/telegram-server':{telegramSession:async(identity,_link,create)=>{sessions.push({identity,create});return {session:{access_token:'private-access',refresh_token:'private-refresh'}};}}});
 const previous=process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME='test_bot';
 try{
  const verifier='a'.repeat(64);const response=await route.POST(post('telegram',{challenge:hash(verifier)}));const {id,url}=await response.json();assert.equal(response.status,200);assert.equal(url,'https://t.me/test_bot?start=login_'+id);assert.ok(!url.includes(verifier));
  const check=value=>route.POST(post('telegram',{id,verifier:value}));assert.equal((await check('b'.repeat(64))).status,400);assert.deepEqual(await (await check(verifier)).json(),{pending:true});
  db.tables.telegram_browser_logins[0].telegram_id=123456789;assert.equal((await check(verifier)).status,200);assert.equal((await check(verifier)).status,400);assert.deepEqual(sessions,[{identity:{id:123456789,name:'Telegram member'},create:true}]);
  assert.ok(!JSON.stringify(db.tables).includes('private-access'));assert.ok(!JSON.stringify(db.tables).includes(verifier));
  db.tables.telegram_browser_logins[0].consumed_at=null;db.tables.telegram_browser_logins[0].expires_at='2000-01-01T00:00:00Z';assert.equal((await check(verifier)).status,400);assert.equal(sessions.length,1);
 }finally{if(previous===undefined)delete process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;else process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME=previous;}
});

test('Android pushes contain only routing data, prune stale tokens, retry transient errors and discard old ringing',async()=>{
 const db=database({push_devices:[{id:'device-a',user_id:'recipient',enabled:true,token:'good'},{id:'device-b',user_id:'recipient',enabled:true,token:'stale'}],live_calls:[{id:'call',state:'ended',expires_at:new Date(Date.now()-1000).toISOString()}]});const sends=[];let transient=false;
 const previous=process.env.FIREBASE_SERVICE_ACCOUNT_JSON;process.env.FIREBASE_SERVICE_ACCOUNT_JSON='{}';
 const {deliverMobilePush}=load('lib/mobile-push.ts',{'server-only':{},'./server-services':{serviceDb:()=>db},'firebase-admin/app':{cert:value=>value,getApps:()=>[{name:'addis-push'}]},'firebase-admin/messaging':{getMessaging:()=>({sendEachForMulticast:async input=>{sends.push(input);return {responses:input.tokens.map(token=>token==='stale'?{success:false,error:{code:'messaging/registration-token-not-registered'}}:transient?{success:false,error:{code:'messaging/server-unavailable'}}:{success:true})};}})}});
 try{
  const job={id:7,recipient:'recipient',path:'/chat',kind:'message',push_data:{messageId:'m',conversationId:'c',text:'private clinical message',recipient:'wrong-account'}};
  await deliverMobilePush(job);assert.deepEqual(sends[0].data,{type:'message',eventId:'7',recipient:'recipient',path:'/chat',messageId:'m',conversationId:'c'});assert.equal(sends[0].notification,undefined);assert.equal(sends[0].android.priority,'high');assert.equal(db.tables.push_devices.length,1);
  await deliverMobilePush({...job,kind:'call',push_data:{callId:'call',state:'ringing',expiresAt:new Date(Date.now()+30000).toISOString()}});assert.equal(sends.length,1,'stale call state must never ring');
  await deliverMobilePush({...job,kind:'call',push_data:{callId:'call',state:'ended',expiresAt:db.tables.live_calls[0].expires_at}});assert.equal(sends[1].android.ttl,15000,'hangup pushes need time to cancel an old ring');
  transient=true;await assert.rejects(()=>deliverMobilePush(job),/retry/);assert.equal(db.tables.push_devices.length,1,'transient errors must not delete a valid token');
 }finally{if(previous===undefined)delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;else process.env.FIREBASE_SERVICE_ACCOUNT_JSON=previous;}
});

test('message history keeps PostgreSQL microseconds and rejects injected cursor filters',async()=>{
 const db=database({messages:[]});const route=load('app/api/mobile/messages/route.ts',{'@/lib/server-auth':{authorize:async()=>({db})},'@/lib/server-services':{apiError}});const room=randomUUID(),id=randomUUID(),before='2026-12-17T10:00:00.123456+00:00';
 const get=cursor=>route.GET(new Request('https://example.com/api/mobile/messages?'+new URLSearchParams({conversation:room,id,before:cursor})));
 assert.equal((await get(before)).status,200);assert.equal(db.queries[0].limit,50);assert.equal(db.queries[0].or,`created_at.lt.${before},and(created_at.eq.${before},id.lt.${id})`);
 assert.equal((await get(before+',id.gt.anything')).status,400);assert.equal(db.queries.length,1);
});

test('native backgrounding immediately pauses browser subscriptions without waiting for the tab grace period',()=>{
 const browser=Object.assign(new EventTarget(),{addisNativeVisible:true}),document=Object.assign(new EventTarget(),{visibilityState:'visible'});let subscribe,snapshot,scheduled=0;
 const {usePageVisible}=load('lib/usePageVisible.ts',{react:{useSyncExternalStore(sub,get){subscribe=sub;snapshot=get;return get();}}},{window:browser,document,setTimeout:()=>++scheduled,clearTimeout:()=>{}});
 assert.equal(usePageVisible(),true);const close=subscribe(()=>{});browser.addisNativeVisible=false;browser.dispatchEvent(new Event('addis-native-visibility'));assert.equal(snapshot(),false);assert.equal(scheduled,0);browser.addisNativeVisible=true;browser.dispatchEvent(new Event('addis-native-visibility'));assert.equal(snapshot(),true);close();
});

test('native workspace handoff works after hydration, ignores duplicates and older sessions, and cleans up on exit',async()=>{
 const window=Object.assign(new EventTarget(),{localStorage:{'sb-test-auth-token':'cached-session','sb-test-auth-token-user':'cached-user','sb-test-auth-token-flow-test-code-verifier':'verifier',theme:'dark',removeItem(key){delete this[key];}}}),notifications=[],cleanups=[];let current=null,subscribe,updates=0,unsubscribed=false;
 const db={auth:{getSession:async()=>({data:{session:current}}),setSession:async value=>{updates++;current={...value,expires_at:200,user:{id:'client'}};subscribe('SIGNED_IN',current);return {error:null};},onAuthStateChange(fn){subscribe=fn;return {data:{subscription:{unsubscribe(){unsubscribed=true;}}}};}}};
 const component=load('components/NativeAppBridge.tsx',{react:{useEffect(fn){cleanups.push(fn());}},'@/lib/supabase':{getSupabase:()=>db,getSupabaseStorageKey:()=> 'sb-test-auth-token'},'@/lib/native-app':{nativeApp:()=>true,notifyNative:value=>notifications.push(value)},'./Platform':{usePlatform:()=>({viewedConversation:'room'})}},{window}).default;
 component();assert.ok(notifications.some(item=>item.type==='ready'),'native session is requested only after the listener is mounted');
 const send=detail=>window.dispatchEvent(new CustomEvent('addis-native-session',{detail}));
 send({access_token:'native-token',refresh_token:'native-refresh',expires_at:200,user:{id:'client'}});await new Promise(resolve=>setImmediate(resolve));assert.equal(updates,1);assert.ok(notifications.some(item=>item.type==='session'&&item.session.access_token==='native-token'));
 send({access_token:'native-token',refresh_token:'native-refresh',expires_at:200,user:{id:'client'}});send({access_token:'old-web-token',refresh_token:'old-refresh',expires_at:100,user:{id:'client'}});await new Promise(resolve=>setImmediate(resolve));assert.equal(updates,1,'late startup events must not roll a refreshed session backwards');
 current=null;subscribe('SIGNED_OUT',null);assert.equal(notifications.at(-1).type,'ready','a browser session loss must request Android recovery');assert.ok(!notifications.some(item=>item.type==='signedOut'));
 send({access_token:'native-token',refresh_token:'native-refresh',expires_at:200,user:{id:'client'}});await new Promise(resolve=>setImmediate(resolve));assert.equal(updates,2,'the same native token can restore a lost browser session');
 current=null;subscribe('SIGNED_OUT',null);assert.equal(notifications.at(-1).type,'authError','recovery must stop rather than loop with the same token');
 window.ReactNativeWebView={postMessage:value=>notifications.push(JSON.parse(value))};const {requestNativeSignOut}=load('lib/native-app.ts',{}, {window});assert.equal(requestNativeSignOut(),true);assert.equal(notifications.at(-1).type,'signedOut');assert.equal(window.localStorage['sb-test-auth-token'],undefined);assert.equal(window.localStorage['sb-test-auth-token-user'],undefined);assert.equal(window.localStorage['sb-test-auth-token-flow-test-code-verifier'],undefined);assert.equal(window.localStorage.theme,'dark');
 send({access_token:'ignored-after-signout',refresh_token:'ignored-refresh'});await new Promise(resolve=>setImmediate(resolve));assert.equal(updates,2,'an explicit sign-out must never restore the old session');
 cleanups.reverse().forEach(fn=>fn?.());assert.equal(unsubscribed,true);send({access_token:'late-token',refresh_token:'late-refresh'});await new Promise(resolve=>setImmediate(resolve));assert.equal(updates,2);
});
