'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Mic, Send, Square, ArrowUpRight } from 'lucide-react';
import { Modal } from './Shell';
import PrivateAudio from './PrivateAudio';
import {AssessmentChatDemo} from './AssessmentPreview';
import RichMessageEditor from './RichMessageEditor';
import {MessageText} from './MessageFormatting';
import { createVoiceRecorder } from '@/lib/voice';

export default function GuestChatDemo({close,therapist}:{close:()=>void;therapist:number}) {
  const [text,setText]=useState('');
  const [notes,setNotes]=useState<{id:string;text?:string;audio?:string}[]>([]);
  const [recording,setRecording]=useState(false);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState('');
  const [seconds,setSeconds]=useState(0);
  const recorder=useRef<MediaRecorder|null>(null);
  const stream=useRef<MediaStream|null>(null);
  const urls=useRef<string[]>([]);
  const mounted=useRef(true);
  const busy=useRef(false);
  const stopTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const end=useRef<HTMLDivElement>(null);
  useEffect(()=>{mounted.current=true;const createdUrls=urls.current;return()=>{mounted.current=false;if(stopTimer.current)clearTimeout(stopTimer.current);if(recorder.current?.state==='recording')recorder.current.stop();stream.current?.getTracks().forEach(track=>track.stop());createdUrls.forEach(url=>URL.revokeObjectURL(url));};},[]);
  useEffect(()=>{if(!recording)return;const timer=setInterval(()=>setSeconds(value=>value+1),1000);return()=>clearInterval(timer);},[recording]);
  useEffect(()=>{end.current?.scrollIntoView({block:'nearest'});},[notes]);
  async function startRecording() {
    if(busy.current||recorder.current)return;
    busy.current=true;
    setPending(true);setError('');
    try {
      if(!navigator.mediaDevices?.getUserMedia)throw new Error('This browser does not support microphone recording. You can still try text.');
      const media=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!mounted.current){media.getTracks().forEach(track=>track.stop());return;}
      stream.current=media;
      const active=createVoiceRecorder(media);recorder.current=active;
      const chunks:Blob[]=[];
      active.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
      active.onstop=()=>{if(stopTimer.current)clearTimeout(stopTimer.current);media.getTracks().forEach(track=>track.stop());recorder.current=null;if(!mounted.current)return;setRecording(false);if(chunks.length){const url=URL.createObjectURL(new Blob(chunks,{type:active.mimeType}));urls.current.push(url);setNotes(current=>[...current,{id:crypto.randomUUID(),audio:url}]);}};
      active.onerror=()=>{media.getTracks().forEach(track=>track.stop());if(mounted.current){setError('Recording stopped. Please try again.');setRecording(false);}recorder.current=null;};
      active.start();setSeconds(0);setRecording(true);
      stopTimer.current=setTimeout(()=>{if(active.state==='recording')active.stop();},60000);
    }catch(cause){stream.current?.getTracks().forEach(track=>track.stop());if(mounted.current)setError(cause instanceof Error&&cause.name==='NotAllowedError'?'Microphone permission was not granted. You can still try text.':cause instanceof Error?cause.message:'Could not start recording.');}
    finally{busy.current=false;if(mounted.current)setPending(false);}
  }
  function send(){if(!text.trim()||recording)return;setNotes(current=>[...current,{id:crypto.randomUUID(),text:text.trim()}]);setText('');}
  return <Modal title="Try the conversation" close={close}>
    <div className="guest-demo-notice"><strong>LOCAL DEMO · NOT SENT TO A THERAPIST</strong><p>Try text and a voice note without signing in. Nothing is uploaded or charged. Your demo disappears when you close it. Please use a short sample, not personal information.</p></div>
    <AssessmentChatDemo compact/><div className="guest-demo-history" role="log" aria-label="Local demo messages"><p className="guest-demo-intro">Your words, your pace. Try a hello below.</p>{notes.map(note=><div className="guest-demo-message" key={note.id}>{note.text?<p><MessageText text={note.text}/></p>:note.audio?<PrivateAudio src={note.audio}/>:null}</div>)}<div ref={end}/></div>
    {error&&<p role="alert" className="guest-demo-error">{error}</p>}
    <div className="guest-demo-composer">{recording?<p className="demo-recording" role="status">Recording · 0:{String(seconds).padStart(2,'0')}</p>:<RichMessageEditor label="Demo message" placeholder="Try a hello…" value={text} disabled={recording} onChange={setText} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();send();}}}/> }<button onClick={()=>recording?recorder.current?.stop():void startRecording()} aria-label={recording?'Stop and keep demo voice note':'Record demo voice note'} disabled={pending}>{recording?<Square size={18}/>:<Mic size={19}/>}</button><button className={recording?'composer-hidden':undefined} onClick={send} disabled={!text.trim()||recording} aria-label="Send demo message"><Send size={18}/></button></div>
    <Link className="guest-demo-signin" href={'/account?next='+encodeURIComponent('/chat?therapist='+therapist)}>Ready to talk to your therapist? Sign in <ArrowUpRight size={15}/></Link>
  </Modal>;
}

