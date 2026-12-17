'use client';
import {useEffect} from 'react';
import {getSupabase} from '@/lib/supabase';
import {nativeApp,notifyNative} from '@/lib/native-app';
import {usePlatform} from './Platform';
export default function NativeAppBridge(){
 const {viewedConversation}=usePlatform();
 useEffect(()=>{if(!nativeApp())return;notifyNative({type:'viewed',conversation:viewedConversation});return()=>notifyNative({type:'viewed',conversation:''});},[viewedConversation]);
 useEffect(()=>{if(!nativeApp())return;const db=getSupabase();if(!db)return;const {data}=db.auth.onAuthStateChange((event,session)=>{if(session)notifyNative({type:'session',session});else if(event==='SIGNED_OUT')notifyNative({type:'signedOut'});});return()=>data.subscription.unsubscribe();},[]);
 return null;
}
