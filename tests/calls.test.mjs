import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

test('live audio sends private offers, handles reconnect answers, and releases microphone and private channels',async()=>{
 let cursor=0;const values=[],effects=[];
 const react={useState(value){const i=cursor++;values[i]??=value;return [values[i],next=>{values[i]=typeof next==='function'?next(values[i]):next;}];},useRef(value){const i=cursor++;return values[i]??={current:value};},useEffect(fn,deps){const i=cursor++;if(!effects[i])effects[i]={fn,deps};}};
 const window=new EventTarget(),sent=[],handlers=new Map(),removed=[];let stopped=0,peer;const peers=[];
 const track={enabled:true,stop(){stopped++;}},stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
 const channels=new Map();
 const db={realtime:{setAuth:async()=>{}},channel(id,options){assert.equal(options.config.private,true);const channel={on(type,{event},fn){handlers.set(id+':'+event,fn);return channel;},subscribe(fn){fn('SUBSCRIBED');return channel;},async send(message){sent.push(message);return 'ok';}};channels.set(id,channel);return channel;},async removeChannel(channel){removed.push(channel);}};
 class Peer{connectionState='new';signalingState='stable';localDescription=null;remoteDescription=null;closed=false;
  constructor(){peers.push(this);} addTrack(){} async createOffer(){return {type:'offer',sdp:'qa-offer'};} async createAnswer(){return {type:'answer',sdp:'qa-answer'};}
  async setLocalDescription(value){this.localDescription={...value,toJSON:()=>value};this.signalingState=value.type==='offer'?'have-local-offer':'stable';}
  async setRemoteDescription(value){this.remoteDescription=value;this.signalingState='stable';}async addIceCandidate(){}close(){this.closed=true;}
 }
 const source=ts.transpileModule(readFileSync(new URL('../components/AudioCalls.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 const mod={exports:{}};const jsx={jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})};
 new Function('require','module','exports','window','navigator','RTCPeerConnection',source)(name=>{if(name==='react')return react;if(name==='react/jsx-runtime')return jsx;if(name==='next/image')return {default:'img'};if(name==='lucide-react')return {};if(name==='@/lib/supabase')return {getSupabase:()=>db,authenticatedFetch:async()=>({iceServers:[]})};throw new Error(name);},mod,mod.exports,window,{mediaDevices:{getUserMedia:async()=>stream}},Peer);
 cursor=0;mod.exports.default({userId:'client',conversations:[{id:'room'}]});const cleanups=effects.map(e=>e?.fn());
 const tick=()=>new Promise(resolve=>setImmediate(resolve));await tick();
 window.dispatchEvent(new CustomEvent('addis-call',{detail:'room'}));await tick();
 peer=peers[0];assert.equal(sent[0].event,'offer');assert.equal(sent[0].payload.sender,'client');
 await handlers.get('call:room:answer')({payload:{callId:sent[0].payload.callId,sender:'therapist',description:{type:'answer',sdp:'qa-answer'}}});
 peer.connectionState='connected';peer.onconnectionstatechange();
 peer.connectionState='failed';peer.onconnectionstatechange();await tick();assert.equal(sent.at(-1).event,'restart-offer');
 await handlers.get('call:room:restart-answer')({payload:{callId:sent[0].payload.callId,sender:'therapist',description:{type:'answer',sdp:'reconnected'}}});
 assert.equal(peer.remoteDescription.sdp,'reconnected');
 // Unmounting must release the private channel and microphone.
 cleanups.filter(fn=>typeof fn==='function').reverse().forEach(fn=>fn());await tick();
 assert.equal(peer.closed,true);assert.equal(stopped,1);assert.equal(removed.length,1);assert.equal(sent.at(-1).event,'hangup');
});
