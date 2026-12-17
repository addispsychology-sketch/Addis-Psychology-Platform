'use client';
import {useEffect,useRef,useState} from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {Mic,MicOff,Phone,PhoneOff,Volume2,ShieldCheck,X,ArrowRight} from 'lucide-react';
import {authenticatedFetch,getSupabase} from '@/lib/supabase';
import {LiveCallSession,type CallView} from '@/lib/live-call-session';
import {callTime} from '@/lib/live-audio';
import {useCallAvailability} from '@/lib/useCallAvailability';
import {usePageVisible} from '@/lib/usePageVisible';
import './live-audio.css';
import {uiSounds} from '@/lib/ui-sounds';
import {nativeApp,notifyNative} from '@/lib/native-app';

export function requestCall(conversation:string){if(nativeApp()){notifyNative({type:'call',conversation});return;}window.dispatchEvent(new CustomEvent('addis-call',{detail:conversation}));}
const initial:CallView={call:null,label:'',incoming:false,connected:false,muted:false,needsPlayback:false};
export default function AudioCalls({userId,onFinished}:{userId:string|null;onFinished:()=>Promise<void>}){
 const [view,setView]=useState<CallView>(initial),[clock,setClock]=useState({id:'',seconds:0});
 const audio=useRef<HTMLAudioElement>(null),manager=useRef<LiveCallSession|null>(null),finishRef=useRef(onFinished);
 const available=useCallAvailability();
 const visible=usePageVisible();
 useEffect(()=>{finishRef.current=onFinished;},[onFinished]);
 useEffect(()=>{
  const db=getSupabase();if(!userId||!db||available!==true||nativeApp())return;
  let alive=true;
  const session=new LiveCallSession({db,user:userId,request:(path,init)=>authenticatedFetch(path,{...init,signal:AbortSignal.timeout(12000)}),
   media:()=>{if(!navigator.mediaDevices?.getUserMedia)throw new Error('Microphone access is unavailable here. Open this conversation in your browser to call.');return navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});},
   peer:config=>new RTCPeerConnection(config),
   play:async stream=>{if(!audio.current)return;audio.current.srcObject=stream;if(stream)await audio.current.play();else audio.current.pause();},
   view:value=>{if(alive)setView(value);},finished:()=>{void finishRef.current();window.dispatchEvent(new Event('addis-call-ended'));},
  });manager.current=session;
  void session.listen().catch(()=>{});
  const start=(event:Event)=>{const id=(event as CustomEvent<string>).detail;if(typeof id==='string')void session.start(id);};
  const end=()=>void session.end();window.addEventListener('addis-call',start);window.addEventListener('pagehide',end);
  return()=>{alive=false;session.dispose();manager.current=null;window.removeEventListener('addis-call',start);window.removeEventListener('pagehide',end);};
 },[userId,available]);
 useEffect(()=>{manager.current?.setVisible(visible);},[visible,available,userId]);
 const id=view.call?.id;
 useEffect(()=>{const call=view.call;uiSounds.call(call?{id:call.id,phase:call.state==='ended'?'ended':view.incoming?'incoming':view.connected?'connected':call.caller===userId&&call.state!=='connected'?'outgoing':'connecting'}:null);},[view.call,view.incoming,view.connected,userId]);
 useEffect(()=>()=>uiSounds.call(null),[]);
 useEffect(()=>{if(!view.connected||!id)return;const timer=setInterval(()=>setClock(value=>({id,seconds:value.id===id?value.seconds+1:1})),1000);return()=>clearInterval(timer);},[view.connected,id]);
 return <><audio ref={audio} autoPlay playsInline/><CallPanel view={view} clientSide={view.call?.client===userId} elapsed={clock.id===id?clock.seconds:0} onAnswer={()=>void manager.current?.answer()} onEnd={()=>void manager.current?.end(view.incoming?'Call declined. No minutes used.':undefined)} onMute={()=>manager.current?.mute()} onClose={()=>setView(initial)} onPlay={()=>void audio.current?.play().then(()=>manager.current?.playbackSucceeded())}/></>;
}
export function CallPanel({view,elapsed,clientSide=true,onAnswer,onEnd,onMute,onClose,onPlay}:{view:CallView;elapsed:number;clientSide?:boolean;onAnswer:()=>void;onEnd:()=>void;onMute:()=>void;onClose:()=>void;onPlay:()=>void}){
 const active=!!view.call&&view.call.state!=='ended';
 return view.label?<section className={'audio-call-panel live-audio-panel'+(view.connected?' is-connected':'')} role="dialog" aria-label={view.incoming?'Incoming live audio call':'Live audio call'}>
  <header><Image src="/addis-mark.png" alt="" width={35} height={35} unoptimized/><div><small>ADDIS / LIVE AUDIO</small><strong>{view.call?.peerName||'A little room to talk'}</strong></div>{!active&&<button className="live-audio-close" aria-label="Close call summary" onClick={onClose}><X size={18}/></button>}</header>
  <div className={'call-orbit'+(view.connected?' connected':'')}><Phone size={32}/></div>
  <h2>{view.incoming?'A voice on the other end.':view.connected?'Right here, with you.':active?'Making a connection.':'Until next time.'}</h2>
  <p role="status">{view.label}</p>
  {view.connected&&<time aria-label="Connected duration">{callTime(elapsed)}</time>}
  {view.call&&<div className="live-audio-balance"><span>{callTime(view.call.billedSeconds)} used</span><span>{callTime(view.call.remainingSeconds)} remaining</span></div>}
  {view.incoming&&<p className="live-audio-consent">{clientSide?'Answering uses your live-call minutes. Ringing is free.':'Call time comes from your client’s live audio package.'}</p>}
  {active&&view.call&&view.call.remainingSeconds<=120&&<p className="live-audio-low">About {Math.ceil(view.call.remainingSeconds/60)} minutes left. Your call ends automatically when they run out.</p>}
  <div className="call-actions">{view.incoming?<><button className="call-accept" onClick={onAnswer}><Phone size={23}/><span>Answer</span></button><button className="call-end" onClick={onEnd}><PhoneOff size={23}/><span>Decline</span></button></>:active?<><button aria-pressed={view.muted} onClick={onMute}>{view.muted?<MicOff size={22}/>:<Mic size={22}/>}<span>{view.muted?'Unmute':'Mute'}</span></button><button className="call-end" onClick={onEnd}><PhoneOff size={23}/><span>End call</span></button></>:<Link href="/wallet">View my wallet <ArrowRight size={15}/></Link>}</div>
  {view.needsPlayback&&<button className="outline live-audio-play" onClick={onPlay}><Volume2 size={18}/>Hear audio</button>}
  <small className="call-privacy"><ShieldCheck size={13}/>{active?'Audio is encrypted and is not recorded. Keep this app open.':'Only confirmed connected time uses call minutes.'}</small>
 </section>:null;
}
