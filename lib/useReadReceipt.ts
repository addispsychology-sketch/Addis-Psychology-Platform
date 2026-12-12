'use client';
import {useEffect,useState} from 'react';
import {authenticatedFetch} from './supabase';
import {usePageVisible} from './usePageVisible';
export function wasMessageRead(sentAt:string,readAt:string|null){return !!readAt&&Date.parse(readAt)>=Date.parse(sentAt);}
export function useReadReceipt(conversation:string|undefined,lastOutgoing:string|undefined,enabled:boolean){
 const visible=usePageVisible();
 const [receipt,setReceipt]=useState<{conversation:string;readAt:string|null}>({conversation:'',readAt:null});
 useEffect(()=>{
  if(!enabled||!visible||!conversation||!/^[a-f0-9-]{36}$/i.test(conversation)||!lastOutgoing||!documentIsVisible())return;
  let alive=true,timer:ReturnType<typeof setTimeout>;
  const refresh=async()=>{try{
   const data=await authenticatedFetch('/api/inbox?conversation='+encodeURIComponent(conversation));
   if(!alive)return;const readAt=typeof data.readAt==='string'?data.readAt:null;
   setReceipt({conversation,readAt});if(wasMessageRead(lastOutgoing,readAt))return;
  }catch{/* A failed request must never claim that a message was read. */}
  if(alive&&documentIsVisible())timer=setTimeout(refresh,20000);
  };
  void refresh();return()=>{alive=false;clearTimeout(timer);};
 },[conversation,lastOutgoing,enabled,visible]);
 return receipt.conversation===conversation?receipt.readAt:null;
}
function documentIsVisible(){return typeof document!=='undefined'&&document.visibilityState==='visible';}
