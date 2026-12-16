import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url);
function load(path,deps={}){
 const code=ts.transpileModule(readFileSync(new URL('../'+path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 const module={exports:{}};new Function('require','module','exports',code)(name=>name in deps?deps[name]:require(name),module,module.exports);return module.exports;
}
const proof=load('lib/payment-proof.ts');
const prepare=load('lib/prepare-payment-proof.ts',{'./payment-proof':proof});
const submission=load('lib/submit-payment.ts',{'./payment-proof':proof});
const png=new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]);
const pdf=new TextEncoder().encode('%PDF-1.7\nlocal test fixture');

test('checkout accepts terms in place, keeps a failed upload selected, and restores chat access from saved status',async()=>{
 const state=[],h={cursor:0};const react={useState(initial){const index=h.cursor++;if(!(index in state))state[index]=initial;return [state[index],next=>{state[index]=typeof next==='function'?next(state[index]):next;}];},useRef(initial){return react.useState({current:initial})[0];},useEffect(){}};
 const policy=load('lib/payment-policy.ts',{'./commerce':{TEXT_RATE:3,VOICE_MINUTE_RATE:12}});
 const packages=load('lib/packages.ts');
 const fixture={userId:'client',wallet:{wallets:[{debt_cents:0}],payment_requests:[],terms_acceptances:[]},refreshWallet:async()=>{}};
 const calls=[];let interrupt=true,receiptId;
 const Checkout=load('components/PaymentCheckout.tsx',{
  react,'next/link':{default:'a'},'lucide-react':new Proxy({},{get:(_target,name)=>name}),
  '@/lib/supabase':{authenticatedFetch:async(path,init)=>{calls.push(path);if(path==='/api/wallet'){assert.equal(init.body.get('kind'),'text');assert.equal(init.body.get('method'),'telebirr');if(interrupt)throw new TypeError('Failed to fetch');return {receiptId:'saved-receipt',activated:true,status:'pending'};}return {ok:true};}},
  './Platform':{usePlatform:()=>fixture},'@/lib/payment-policy':policy,'@/lib/packages':packages,'@/lib/prepare-payment-proof':prepare,'./TermsConsent':{default:'TermsConsent'},'@/lib/live-audio':load('lib/live-audio.ts'),'@/lib/useCallAvailability':{useCallAvailability:()=>false}
 }).default;
 const walk=node=>!node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(walk)];
 const text=node=>node==null?'':typeof node==='object'?[node.props?.children].flat(Infinity).map(text).join(''):String(node);
 const props={kind:'text',onReceiptSaved:id=>{receiptId=id;}};
 const render=(extra={})=>{h.cursor=0;return Checkout({...props,...extra});};
 let tree=render(),nodes=walk(tree);
 const file=new File([png],'receipt',{type:''});
 nodes.find(node=>node.props?.type==='file').props.onChange({target:{files:[file],value:'selected'}});
 await new Promise(resolve=>setImmediate(resolve));
 tree=render();nodes=walk(tree);assert.ok(text(tree).includes('Ready to submit'));
 await nodes.find(node=>node.type==='form').props.onSubmit({preventDefault(){}});
 assert.equal(calls.length,0,'terms must be explicitly accepted before any purchase request');
 nodes.find(node=>node.type==='TermsConsent').props.onChange(true);
 tree=render();await walk(tree).find(node=>node.type==='form').props.onSubmit({preventDefault(){}});
 tree=render();assert.match(text(tree),/connection was interrupted/);assert.match(text(tree),/Ready to submit/);
 interrupt=false;await walk(tree).find(node=>node.type==='form').props.onSubmit({preventDefault(){}});
 tree=render();assert.match(text(tree),/Your credits are ready/);assert.equal(receiptId,'saved-receipt');
 assert.ok(walk(tree).some(node=>node.props?.href==='/chat'));
 state.length=0;fixture.wallet.payment_requests=[{id:'saved-receipt',kind:'text',status:'pending',provisional:true}];
 tree=render({receiptId:'saved-receipt'});assert.match(text(tree),/Your credits are ready/);assert.equal(walk(tree).some(node=>node.type==='form'),false,'reopening a pending receipt must not invite another upload');
 tree=render({kind:'live30',receiptId:undefined});assert.match(text(tree),/Your earlier receipt is in review/);assert.match(text(tree),/selected Live Audio · 30, but the receipt below is for Text Package/);assert.doesNotMatch(text(tree),/Your credits are ready/);assert.equal(walk(tree).some(node=>node.type==='form'),false,'another pending package cannot be mistaken for live-call credit or invite a second transfer');
 state.length=0;fixture.wallet.payment_requests[0].status='rejected';fixture.wallet.wallets[0].debt_cents=300;
 tree=render({receiptId:'saved-receipt'});assert.match(text(tree),/Receipt not approved/);assert.equal(walk(tree).some(node=>node.props?.href==='/chat'),false);
});

test('phone receipt preparation reads bytes rather than MIME labels and accepts PDFs',async()=>{
 const image=await prepare.preparePaymentProof(new File([png],'receipt',{type:''}));
 assert.equal(image.file.type,'image/png');assert.equal(image.resized,false);
 assert.equal((await prepare.preparePaymentProof(new File([pdf],'bank.pdf',{type:'application/octet-stream'}))).file.type,'application/pdf');
 await assert.rejects(prepare.preparePaymentProof(new File(['<html>'],'fake.png',{type:'image/png'})),/PNG, JPEG, WebP.*PDF/);
 await assert.rejects(prepare.preparePaymentProof(new File([],'empty.jpg')),/empty/);
 await assert.rejects(prepare.preparePaymentProof(new File([pdf,new Uint8Array(proof.MAX_PROOF_BYTES)],'large.pdf')),/PDF is over 3 MB/);
});
test('large mobile photos are resized below the upload limit and temporary URLs are released',async()=>{
 const previous={Image:globalThis.Image,document:globalThis.document},urls={create:URL.createObjectURL,revoke:URL.revokeObjectURL};
 let revoked=0,drawn=0;
 try{
  URL.createObjectURL=()=> 'blob:local-test';URL.revokeObjectURL=()=>revoked++;
  globalThis.Image=class {naturalWidth=4000;naturalHeight=6000;set src(_value){queueMicrotask(()=>this.onload());}};
  globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},drawImage(){drawn++;},fillStyle:''}),toBlob:callback=>callback(new Blob([new Uint8Array([255,216,255]),new Uint8Array(1000)],{type:'image/jpeg'}))})};
  const result=await prepare.preparePaymentProof(new File([new Uint8Array([255,216,255]),new Uint8Array(proof.MAX_PROOF_BYTES)],'large.jpg'));
  assert.equal(result.resized,true);assert.equal(result.file.type,'image/jpeg');assert.ok(result.file.size<proof.MAX_PROOF_BYTES);assert.equal(drawn,1);assert.equal(revoked,1);
 }finally{globalThis.Image=previous.Image;globalThis.document=previous.document;URL.createObjectURL=urls.create;URL.revokeObjectURL=urls.revoke;}
});
function database(){
 const rows=new Map(),uploads=[],removed=[],calls=[];
 let debt=0,failure=null,uploadFailure=false;
 const db={from(table){const query={select:()=>query,eq:(_field,value)=>{query.value=value;return query;},maybeSingle:async()=>({data:table==='payment_requests'?rows.get(query.value)||null:{debt_cents:debt},error:null})};return query;},
 storage:{from:()=>({upload:async(path,bytes,options)=>{uploads.push({path,bytes,options});return {error:uploadFailure?{name:'StorageError'}:null};},remove:async paths=>{removed.push(...paths);return {error:null};}})},
 rpc:async(name,args)=>{calls.push({name,args});if(failure==='validation')return {error:{code:'P0001',message:'You already have a receipt under review.'}};
  rows.set(args.image_hash,{id:args.receipt_id,user_id:args.client,kind:args.purchase_kind,status:'pending',provisional:debt===0});
  return failure==='interrupted'?{error:{code:'PGRST000'}}:{data:{activated:debt===0},error:null};}
 };
 return {db,rows,uploads,removed,calls,setDebt:value=>debt=value,setFailure:value=>failure=value,setUploadFailure:value=>uploadFailure=value};
}
test('receipt submission grants provisional credits once and recovers an interrupted successful response',async()=>{
 const fixture=database();fixture.setFailure('interrupted');
 const input={kind:'text',method:'cbe',expectedDebt:0};
 const first=await submission.submitPaymentReceipt(fixture.db,'client-a',input,png);
 assert.equal(first.activated,true);assert.equal(first.status,'pending');assert.equal(fixture.removed.length,0,'a committed proof must not be removed');
 const retry=await submission.submitPaymentReceipt(fixture.db,'client-a',input,png);
 assert.equal(retry.receiptId,first.receiptId);assert.equal(fixture.calls.length,1);assert.equal(fixture.uploads.length,1);
 await assert.rejects(submission.submitPaymentReceipt(fixture.db,'client-b',input,png),/already been submitted/);
 await assert.rejects(submission.submitPaymentReceipt(fixture.db,'client-a',{...input,kind:'voice'},png),/already been submitted/);
 fixture.setDebt(300);assert.equal((await submission.submitPaymentReceipt(fixture.db,'client-a',input,png)).activated,false);
});
test('PDFs stay private, invalid files never upload, and definite payment failures remove unused uploads',async()=>{
 const fixture=database();
 const input={kind:'voice',method:'telebirr',expectedDebt:0};
 await assert.rejects(submission.submitPaymentReceipt(fixture.db,'client',input,new TextEncoder().encode('<script>')),/Choose a/);
 assert.equal(fixture.uploads.length,0);
 await submission.submitPaymentReceipt(fixture.db,'client',input,pdf);
 assert.equal(fixture.uploads[0].options.contentType,'application/pdf');assert.equal(fixture.uploads[0].options.upsert,false);
 const failed=database();failed.setFailure('validation');
 await assert.rejects(submission.submitPaymentReceipt(failed.db,'client',input,png),/receipt under review/);
 assert.equal(failed.removed.length,1);
 const storage=database();storage.setUploadFailure(true);
 await assert.rejects(submission.submitPaymentReceipt(storage.db,'client',input,png),/could not be uploaded/);assert.equal(storage.calls.length,0);
});
test('wallet endpoint requires account terms, validates files, and schedules admin delivery only after saving',async()=>{
 let terms=true,saved=0,notified=0;
 const route=load('app/api/wallet/route.ts',{
 'next/server':{after:callback=>callback()},'@/lib/notifications':{deliverNotifications:async()=>notified++},
 '@/lib/server-auth':{authorize:async()=>({user:{id:'verified-client'}})},'@/lib/server-services':{serviceDb:()=>({}),apiError:error=>Response.json({error:error.message},{status:400})},
 '@/lib/payment-policy':{birrCents:()=>0},'@/lib/require-terms':{requireTerms:async()=>{if(!terms)throw new Error('Accept terms first');}},
 '@/lib/packages':load('lib/packages.ts'),'@/lib/live-audio':load('lib/live-audio.ts'),'@/lib/call-relay':{relayAvailable:async()=>false},
 '@/lib/payment-proof':proof,'@/lib/submit-payment':{submitPaymentReceipt:async(_db,user,input,bytes)=>{assert.equal(user,'verified-client');assert.deepEqual(input,{kind:'text',method:'cbe',expectedDebt:0});assert.deepEqual(bytes,png);saved++;return {ok:true,receiptId:'saved-receipt',status:'pending',activated:true};}}
 });
 const request=(file=new File([png],'receipt.png'))=>{const form=new FormData();for(const [key,value] of Object.entries({action:'payment',kind:'text',method:'cbe',expectedDebt:'0'}))form.set(key,value);form.set('screenshot',file);return new Request('https://example.test/api/wallet',{method:'POST',body:form});};
 terms=false;assert.equal((await route.POST(request())).status,400);assert.equal(saved,0);
 terms=true;const response=await route.POST(request());assert.equal(response.status,200);assert.equal((await response.json()).activated,true);assert.equal(saved,1);assert.equal(notified,1);
 assert.equal((await route.POST(request(new File([],'empty.png')))).status,400);assert.equal(saved,1);
});
