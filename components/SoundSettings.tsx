'use client';
import {useEffect,useState} from 'react';
import {uiSounds} from '@/lib/ui-sounds';
const key='addis-sounds-enabled';
export function SoundUnlock(){
 useEffect(()=>{
  try{uiSounds.enable(localStorage.getItem(key)!=='false');}catch{}
  const unlock=()=>{void uiSounds.unlock();};const storage=()=>{try{uiSounds.enable(localStorage.getItem(key)!=='false');}catch{}};
  window.addEventListener('pointerdown',unlock,{passive:true});window.addEventListener('keydown',unlock);window.addEventListener('storage',storage);
  return()=>{window.removeEventListener('pointerdown',unlock);window.removeEventListener('keydown',unlock);window.removeEventListener('storage',storage);uiSounds.dispose();};
 },[]);return null;
}
export default function SoundSettings(){
 const [enabled,setEnabled]=useState(true);
 useEffect(()=>{const timer=setTimeout(()=>setEnabled(uiSounds.isEnabled),0);return()=>clearTimeout(timer);},[]);
 return <fieldset className="account-notifications"><legend>Call & message sounds</legend><label><input type="checkbox" checked={enabled} onChange={event=>{const value=event.target.checked;setEnabled(value);uiSounds.enable(value);try{localStorage.setItem(key,String(value));}catch{}if(value)void uiSounds.unlock();}}/> Gentle ringtones and notification sounds</label><button type="button" className="account-text-button" disabled={!enabled} onClick={()=>void uiSounds.unlock().then(()=>uiSounds.test())}>Test sound</button><small>Your device volume and silent settings still apply. Browsers need a tap before they can play sound.</small></fieldset>;
}
