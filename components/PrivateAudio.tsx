'use client';
import { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, Mic, LoaderCircle, Volume2, VolumeX } from 'lucide-react';
import { authenticatedFetch } from '@/lib/supabase';
import './care-modern.css';

const signed = new Map<string,{url:string,expires:number}>();
function VoicePlayer({src}:{src:string}) {
  const audio=useRef<HTMLAudioElement>(null);
  const local=src.startsWith('blob:') || (process.env.NODE_ENV==='development' && src==='/audio/preview-tone.wav');
  const cached=signed.get(src);
  const [url,setUrl]=useState(()=>local?src:cached && cached.expires>Date.now()?cached.url:'');
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [playing,setPlaying]=useState(false);
  const [position,setPosition]=useState(0);
  const [duration,setDuration]=useState(0);
  const [speed,setSpeed]=useState(1);
  const [volume,setVolume]=useState(1);
  const busy=useRef(false);
  const playRequested=useRef(false);
  useEffect(()=>{
    if(url && playRequested.current) {playRequested.current=false;void audio.current?.play().catch(()=>{});}
  },[url]);
  async function prepare() {
    if(busy.current) return;
    busy.current=true;setLoading(true);setError('');
    try {
      if(!src.startsWith('/api/voice?')) throw new Error('This voice note has an invalid reference.');
      const data=await authenticatedFetch(src);
      if(!data.url) throw new Error('Playback is unavailable. Please try again.');
      signed.set(src,{url:data.url,expires:Date.now()+50*60*1000});
      playRequested.current=true;setUrl(data.url);
    } catch(err) {setError(err instanceof Error?err.message:'Playback is unavailable. Please try again.');}
    finally {busy.current=false;setLoading(false);}
  }
  const time=(seconds:number)=>`${Math.floor(seconds/60)}:${String(Math.floor(seconds%60)).padStart(2,'0')}`;
  async function toggle() {
    if(!url||error){await prepare();return;}
    if(!audio.current)return;
    if(playing)audio.current.pause();else try {await audio.current.play();}catch{setError('Playback could not start. Please retry.');}
  }
  return <div className="private-voice-player voice-modern">
    <audio ref={audio} preload="metadata" src={url||undefined} onLoadedMetadata={()=>{const d=audio.current?.duration;if(d && Number.isFinite(d))setDuration(d);}} onDurationChange={()=>{const d=audio.current?.duration;if(d&&Number.isFinite(d))setDuration(d);}} onTimeUpdate={()=>setPosition(audio.current?.currentTime||0)} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)} onError={()=>{signed.delete(src);setPlaying(false);setError('Could not play this voice note. Tap retry to reconnect.');}} />
    <div className="voice-modern-main"><button type="button" className="voice-modern-play" disabled={loading} aria-label={loading?'Preparing voice note':error?'Retry voice playback':playing?'Pause voice note':'Play voice note'} onClick={()=>void toggle()}>{loading?<LoaderCircle size={20} className="voice-loading"/>:error?<RotateCcw size={20}/>:playing?<Pause size={20} fill="currentColor"/>:<Play size={20} fill="currentColor"/>}</button>
      <div className="voice-modern-track"><div className="voice-waveform" aria-hidden="true">{Array.from({length:36},(_,i)=><i key={i} style={{height:`${9+(i*17%27)}px`,opacity:duration&&i/36<=position/duration?1:.36}}/>)}</div><input type="range" min={0} max={duration||1} step={0.1} value={Math.min(position,duration||1)} disabled={!url||!duration||Boolean(error)} aria-label="Seek voice note" aria-valuetext={`${time(position)} of ${time(duration)}`} onChange={e=>{if(audio.current){audio.current.currentTime=Number(e.target.value);setPosition(Number(e.target.value));}}}/></div>
      <button type="button" className="voice-speed" aria-label={`Playback speed ${speed} times. Change speed`} onClick={()=>{const next=speed===1?1.5:speed===1.5?2:1;setSpeed(next);if(audio.current)audio.current.playbackRate=next;}}>{speed}×</button>
      <details className="voice-volume-menu"><summary aria-label="Voice note volume" title="Volume">{volume===0?<VolumeX size={14}/>:<Volume2 size={14}/>}</summary><label>Volume<input type="range" min={0} max={1} step={0.05} value={volume} aria-label="Voice note volume level" onChange={e=>{const next=Number(e.target.value);setVolume(next);if(audio.current)audio.current.volume=next;}}/></label></details>
    </div><div className="voice-modern-caption"><span><Mic size={11}/>{loading?'Preparing audio…':'Voice note'}</span><span>{time(position)}{duration>0?` / ${time(duration)}`:''}</span></div>
    {error && <small className="voice-modern-error" role="alert">{error}</small>}
  </div>;
}
export default function PrivateAudio({src}:{src:string}) {return <VoicePlayer key={src} src={src}/>;}
