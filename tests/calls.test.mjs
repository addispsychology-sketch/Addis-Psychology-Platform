import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
function load(path,deps={},globals={}){
 const code=ts.transpileModule(readFileSync(new URL('../'+path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const mod={exports:{}};new Function('require','module','exports',...Object.keys(globals),code)(name=>{if(name==='server-only')return {};if(name in deps)return deps[name];throw new Error(name);},mod,mod.exports,...Object.values(globals));return mod.exports;
}
const lifecycle=load('lib/realtime-lifecycle.ts');
const {LiveCallSession}=load('lib/live-call-session.ts',{'./realtime-lifecycle':lifecycle});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function settle(){for(let i=0;i<24;i++)await tick();}
function harness(){
 const topics=new Map(),people={},calls=[],signals=[],requests=[],peers=[];let record=null;
 function notify(){if(!record)return;for(const who of ['client','therapist'])for(const channel of topics.get('call-inbox:'+who)||[])channel.events.get('call')?.({payload:{id:record.id}});}
 function participant(user){
  const view=[],tracks=[],removed=[];let denied=false,mediaRequests=0;
  const db={realtime:{setAuth:async()=>{}},channel(topic,options){assert.equal(options.config.private,true);const events=new Map();const channel={topic,events,on(_type,{event},fn){events.set(event,fn);return channel;},subscribe(fn){const set=topics.get(topic)||new Set();set.add(channel);topics.set(topic,set);queueMicrotask(()=>fn('SUBSCRIBED'));return channel;},async send(message){signals.push({user,...message});for(const other of topics.get(topic)||[]){if(other!==channel)other.events.get(message.event)?.({payload:message.payload});}return 'ok';}};return channel;},async removeChannel(channel){topics.get(channel.topic)?.delete(channel);removed.push(channel);}};
  const request=async(path,init)=>{
   const input=init?.body?JSON.parse(init.body):{},url=new URL(path,'https://local.test');requests.push({user,path,...input});
   if(path==='/api/calls/ice'){assert.ok(record.state!=='ringing');return {iceServers:[{urls:'turn:local.test',username:'temporary',credential:'temporary'}]};}
   const device=input.device||url.searchParams.get('device');
   if(init?.method==='POST'){
    if(input.action==='start'){record={id:crypto.randomUUID(),conversation:input.conversation,caller:user,client:'client',therapist:'therapist',state:'ringing',billedSeconds:0,remainingSeconds:1800,expiresAt:new Date(Date.now()+45000).toISOString(),devices:{[user]:device}};calls.push(record);queueMicrotask(notify);}
    else if(input.action==='accept'){record.state='accepted';record.devices[user]=device;queueMicrotask(notify);}
    else if(input.action==='end'){record.state='ended';queueMicrotask(notify);}
   }
   return {call:record?{...record,hasControl:record.devices[user]===device}:null};
  };
  class Peer{
   connectionState='new';signalingState='stable';localDescription=null;remoteDescription=null;closed=false;offers=[];candidates=[];
   constructor(){this.user=user;peers.push(this);}addTrack(){}getSenders(){return [{getParameters:()=>({encodings:[]}),setParameters:async params=>assert.equal(params.encodings[0].maxBitrate,32000)}];}
   async createOffer(options){this.offers.push(options);return {type:'offer',sdp:'offer-'+user};}async createAnswer(){return {type:'answer',sdp:'answer-'+user};}
   async setLocalDescription(value){this.localDescription={...value,toJSON:()=>value};this.signalingState=value.type==='offer'?'have-local-offer':'stable';}
   async setRemoteDescription(value){this.remoteDescription=value;this.signalingState='stable';}async addIceCandidate(value){this.candidates.push(value);}close(){this.closed=true;}
   state(value){this.connectionState=value;this.onconnectionstatechange?.();}
  }
  const session=new LiveCallSession({db,user,request,media:async()=>{mediaRequests++;if(denied)throw new Error('Microphone permission denied');const track={enabled:true,stopped:0,stop(){this.stopped++;}};tracks.push(track);return {getAudioTracks:()=>[track],getTracks:()=>[track]};},peer:()=>new Peer(),play:async()=>{},view:value=>view.push(value),finished(){}});
  const result={session,view,tracks,removed,denied:()=>{denied=true;},get mediaRequests(){return mediaRequests;}};people[user]=result;return result;
 }
 return {participant,peers,signals,requests,calls,get record(){return record;},dispose(){Object.values(people).forEach(p=>p.session.dispose());}};
}

test('live audio rings without using a microphone, answers through private signaling, mutes and releases both peers',async()=>{
 const h=harness(),a=h.participant('client'),b=h.participant('therapist');
 try{
  await a.session.listen();await b.session.listen();await settle();
  await a.session.start('room');await settle();
  assert.equal(b.view.at(-1).incoming,true);assert.equal(a.mediaRequests,0);assert.equal(b.mediaRequests,0);
  await b.session.answer();await settle();
  assert.equal(h.peers.length,2);assert.equal(h.peers.find(p=>p.user==='client').remoteDescription.type,'answer');assert.equal(h.peers.find(p=>p.user==='therapist').remoteDescription.type,'offer');
  h.peers.forEach(peer=>peer.state('connected'));await settle();
  assert.equal(a.view.at(-1).connected,true);assert.equal(b.view.at(-1).connected,true);
  assert.equal(h.requests.filter(r=>r.path==='/api/calls/ice').length,2,'mint relay credentials once per participant');
  a.session.mute();assert.equal(a.tracks[0].enabled,false);assert.equal(b.tracks[0].enabled,true);
  await a.session.end();await settle();
  assert.ok(h.peers.every(p=>p.closed));assert.ok([...a.tracks,...b.tracks].every(t=>t.stopped===1));
  assert.equal(h.record.state,'ended');
 }finally{h.dispose();await settle();}
});

test('simultaneous network failures use one caller restart offer and pause billing while reconnecting',async()=>{
 const h=harness(),a=h.participant('client'),b=h.participant('therapist');
 try{
  await a.session.listen();await b.session.listen();await settle();await a.session.start('room-reconnect');await settle();await b.session.answer();await settle();
  h.peers.forEach(p=>p.state('connected'));await settle();h.peers.forEach(p=>p.state('failed'));
  await new Promise(resolve=>setTimeout(resolve,30));await settle();
  assert.equal(h.peers.find(p=>p.user==='client').offers.filter(o=>o?.iceRestart).length,1);
  assert.equal(h.peers.find(p=>p.user==='therapist').offers.length,0,'the answerer must not create competing restart offers');
  assert.equal(h.requests.filter(r=>r.action==='disconnected').length,2);
  h.peers.forEach(p=>p.state('connected'));await settle();assert.equal(a.view.at(-1).connected,true);
 }finally{h.dispose();await settle();}
});

test('microphone refusal ends the call cleanly and does not start a connected-time heartbeat',async()=>{
 const h=harness(),a=h.participant('client'),b=h.participant('therapist');
 try{
  await a.session.listen();await b.session.listen();await settle();await a.session.start('room-permission');await settle();b.denied();await b.session.answer();await settle();
  assert.equal(h.record.state,'ended');assert.equal(h.requests.filter(r=>r.action==='connected'||r.action==='heartbeat').length,0);assert.equal(h.peers.length,0);
 }finally{h.dispose();await settle();}
});

test('hidden idle pages release the call inbox and return to the same private topic cleanly',async()=>{
 const h=harness(),a=h.participant('client');
 try{await a.session.listen();await settle();a.session.setVisible(false);await settle();assert.equal(a.removed.length,1);a.session.setVisible(true);await settle();a.session.setVisible(false);await settle();assert.equal(a.removed.length,2);}finally{h.dispose();await settle();}
});

test('relay credentials stay server-side, expire, and no-card free usage gates fail closed',async()=>{
 let body,authorization;
 const env={TURNIX_API_TOKEN:'private-provider-key',LIVE_AUDIO_ENABLED:'true'};
 const relay=load('lib/call-relay.ts',{}, {process:{env},fetch:async(url,options)=>{
  authorization=options.headers.Authorization;
  if(url.endsWith('/usage/current'))return Response.json({current_plan:'FREE',current_period_usage_gb:1,limit_before_avarage_gb:10,is_overage_available:false});
  body=JSON.parse(options.body);return Response.json({iceServers:[{urls:'turns:relay.test:443',username:'ephemeral-user',credential:'ephemeral-password'}]});
 }});
 assert.equal(await relay.relayAvailable(),true);
 const result=await relay.issueCallRelay('random-call');assert.equal(body.ttl,7200);assert.equal(authorization,'Bearer private-provider-key');assert.equal(JSON.stringify(result).includes('private-provider-key'),false);
 const exhausted=load('lib/call-relay.ts',{}, {process:{env},fetch:async()=>Response.json({current_plan:'FREE',current_period_usage_gb:9.9,limit_before_avarage_gb:10,is_overage_available:false})});
 assert.equal(await exhausted.relayAvailable(),false);
 const paid=load('lib/call-relay.ts',{}, {process:{env},fetch:async()=>Response.json({current_plan:'BASIC',current_period_usage_gb:0,limit_before_avarage_gb:40,is_overage_available:true})});
 assert.equal(await paid.relayAvailable(),false,'paid overage must not be enabled under the no-money requirement');
});

test('a staged migration keeps original wallet credits readable without hiding authorization errors',async()=>{
 const wallet=load('lib/useWallet.ts',{react:{},'./supabase':{},'./usePageVisible':{},'./realtime-lifecycle':{}});
 const selected=[];let denied=false;
 const db={from(table){assert.equal(table,'credit_lots');let columns='';const query={select(value){columns=value;selected.push(value);return query;},eq(key,value){assert.equal(key,'user_id');assert.equal(value,'client');return query;},or(){return query;},async limit(){return denied?{data:null,error:{code:'42501',message:'denied'}}:columns.includes('live_seconds')?{data:null,error:{code:'42703',message:'column does not exist'}}:{data:[{texts:17,voice_seconds:90}],error:null};}};return query;}};
 assert.deepEqual((await wallet.walletRows(db,'credit_lots','client')).data,[{texts:17,voice_seconds:90}]);
 assert.equal(selected.length,2);assert.equal(selected.at(-1).includes('live_seconds'),false);
 denied=true;assert.equal((await wallet.walletRows(db,'credit_lots','client')).error.code,'42501');
});
