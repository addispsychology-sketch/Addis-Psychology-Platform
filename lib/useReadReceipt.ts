'use client';
import {useEffect,useState} from 'react';
import {authenticatedFetch} from './supabase';
import {usePageVisible} from './usePageVisible';
export function wasMessageRead(sentAt:string,readAt:string|null){return !!readAt&&Date.parse(readAt)>=Date.parse(sentAt);}
export function useReadReceipt(conversation:string|undefined,lastOutgoing:string|undefined,enabled:boolean){
 const visible=usePageVisible();
 const [receipt,setReceipt]=useState<{conversation:string;readAt:string|null}>({conversation:'',readAt:null});
 useEffect(()=>{
  if (!enabled || !visible || !conversation || !/^[a-f0-9-]{36}$/i.test(conversation) || !lastOutgoing) return;
  let alive = true;
  let checking = false;
  let confirmed = false;
  let delay = 20_000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refresh = async () => {
   if (!alive || checking || confirmed || !documentIsVisible()) return;
   checking = true;
   try {
    const data = await authenticatedFetch('/api/inbox?conversation=' + encodeURIComponent(conversation));
    if (!alive) return;
    const readAt = typeof data.readAt === 'string' ? data.readAt : null;
    setReceipt({conversation,readAt});
    confirmed = wasMessageRead(lastOutgoing, readAt);
   } catch {
    // Keep the last confirmed status when a request fails.
   } finally {
    checking = false;
    if (alive && !confirmed && documentIsVisible()) {
     timer = setTimeout(refresh, delay);
     delay = Math.min(delay * 2, 120_000);
    }
   }
  };
  const onVisibility = () => {
   clearTimeout(timer);
   if (documentIsVisible()) void refresh();
  };
  void refresh();
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
   alive = false;
   clearTimeout(timer);
   document.removeEventListener('visibilitychange', onVisibility);
  };
 },[conversation,lastOutgoing,enabled,visible]);
 return receipt.conversation===conversation?receipt.readAt:null;
}
function documentIsVisible(){return typeof document!=='undefined'&&document.visibilityState==='visible';}
