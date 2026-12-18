'use client';
import {useEffect} from 'react';
import {getSupabase,getSupabaseStorageKey} from '@/lib/supabase';
import {nativeApp,notifyNative} from '@/lib/native-app';
import {usePlatform} from './Platform';
export default function NativeAppBridge(){
 const {viewedConversation}=usePlatform();
 useEffect(()=>{if(!nativeApp())return;notifyNative({type:'viewed',conversation:viewedConversation});return()=>notifyNative({type:'viewed',conversation:''});},[viewedConversation]);
 useEffect(()=>{
  if(!nativeApp())return;const db=getSupabase();if(!db)return;let alive=true,lastToken='',nativeToken='',signingOut=false,resyncRequested=false;
  const clearWebSession=()=>{const key=getSupabaseStorageKey();if(!key)return;try{for(const name of Object.keys(window.localStorage)){if(name===key||name.startsWith(key+'-'))window.localStorage.removeItem(name);}}catch{}};
  const explicitSignOut=()=>{signingOut=true;lastToken='';clearWebSession();};
  const receive=(event:Event)=>{
   const session=(event as CustomEvent).detail;
   if(signingOut||typeof session?.access_token!=='string'||typeof session?.refresh_token!=='string'||lastToken===session.access_token)return;
   lastToken=session.access_token;
   void db.auth.getSession().then(async({data})=>{if(!alive||signingOut||data.session?.user.id===session.user?.id&&(data.session?.expires_at||0)>(session.expires_at||0))return;if(nativeToken&&nativeToken!==session.access_token)resyncRequested=false;nativeToken=session.access_token;if(data.session?.access_token===session.access_token)return;const {error}=await db.auth.setSession({access_token:session.access_token,refresh_token:session.refresh_token});if(signingOut)clearWebSession();if(error)throw error;}).catch(()=>{lastToken='';if(alive&&!signingOut)notifyNative({type:'authError'});});
  };
  window.addEventListener('addis-native-session',receive);
  window.addEventListener('addis-native-signout',explicitSignOut);
  const {data}=db.auth.onAuthStateChange((event,session)=>{
   if(signingOut)return;
   if(session)notifyNative({type:'session',session});
   else if(event==='SIGNED_OUT'){
    // The embedded browser may lose its own token while Android still has a
    // valid session. Recover once per native token; only a user action logs
    // the whole app out. Bound retries to avoid an auth-request loop.
    lastToken='';
    if(resyncRequested)notifyNative({type:'authError'});
    else{resyncRequested=true;notifyNative({type:'ready'});}
   }
  });
  // Android's pre-document WebView injection is best effort. This handshake
  // installs the listener before the native app supplies its own session.
  notifyNative({type:'ready'});
  return()=>{alive=false;window.removeEventListener('addis-native-session',receive);window.removeEventListener('addis-native-signout',explicitSignOut);data.subscription.unsubscribe();};
 },[]);
 return null;
}
