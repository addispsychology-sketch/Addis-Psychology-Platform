'use client';
import {useEffect} from 'react';
import {getSupabase} from '@/lib/supabase';
import {nativeApp,notifyNative} from '@/lib/native-app';
import {usePlatform} from './Platform';
export default function NativeAppBridge(){
 const {viewedConversation}=usePlatform();
 useEffect(()=>{if(!nativeApp())return;notifyNative({type:'viewed',conversation:viewedConversation});return()=>notifyNative({type:'viewed',conversation:''});},[viewedConversation]);
 useEffect(()=>{
  if(!nativeApp())return;const db=getSupabase();if(!db)return;let alive=true,lastToken='';
  const receive=(event:Event)=>{
   const session=(event as CustomEvent).detail;
   if(typeof session?.access_token!=='string'||typeof session?.refresh_token!=='string'||lastToken===session.access_token)return;
   lastToken=session.access_token;
   void db.auth.getSession().then(async({data})=>{if(!alive||data.session?.access_token===session.access_token||data.session?.user.id===session.user?.id&&(data.session?.expires_at||0)>(session.expires_at||0))return;const {error}=await db.auth.setSession({access_token:session.access_token,refresh_token:session.refresh_token});if(error)throw error;}).catch(()=>{lastToken='';if(alive)notifyNative({type:'authError'});});
  };
  window.addEventListener('addis-native-session',receive);
  const {data}=db.auth.onAuthStateChange((event,session)=>{if(session)notifyNative({type:'session',session});else if(event==='SIGNED_OUT')notifyNative({type:'signedOut'});});
  // Android's pre-document WebView injection is best effort. This handshake
  // installs the listener before the native app supplies its own session.
  notifyNative({type:'ready'});
  return()=>{alive=false;window.removeEventListener('addis-native-session',receive);data.subscription.unsubscribe();};
 },[]);
 return null;
}
