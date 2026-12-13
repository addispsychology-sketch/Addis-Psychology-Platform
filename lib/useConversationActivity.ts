'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabase } from './supabase';
import { usePageVisible } from './usePageVisible';

type Activity = 'typing' | 'recording' | 'idle';
const REFRESH_INTERVAL = 10_000;
const REMOTE_EXPIRY = 15_000;
// Supabase reuses a channel with the same topic until its asynchronous leave completes.
const closingChannels=new Map<string,Promise<unknown>>();
export function useConversationActivity(conversationId: string | undefined, userId: string | null, recording: boolean) {
  const visible = usePageVisible();
  const [received, setReceived] = useState<{conversation:string;state:Activity}>({conversation:'',state:'idle'});
  const channel = useRef<RealtimeChannel | null>(null);
  const subscribed = useRef(false);
  const lastSent = useRef(0);
  const local = useRef<Activity>('idle');
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sendActivity = useCallback((state: Activity) => {
    const changed=local.current!==state;
    local.current=state;
    if (!changed || !subscribed.current || !userId) return;
    if (state !== 'idle' && document.visibilityState !== 'visible') return;
    lastSent.current = Date.now();
    void channel.current?.send({type:'broadcast',event:'activity',payload:{user:userId,state}});
  }, [userId]);
  useEffect(() => {
    const db=getSupabase();
    subscribed.current=false;local.current='idle';lastSent.current=0;
    if(!db || !conversationId || !userId || !visible) return;
    let disposed=false;
    let timeout:ReturnType<typeof setTimeout>;
    const topicName=`typing:${conversationId}`;
    let topic:RealtimeChannel | null=null;
    const publish=(requested = false)=>{
      if (!disposed && subscribed.current && local.current !== 'idle' && document.visibilityState === 'visible'
        && (requested || Date.now() - lastSent.current >= REFRESH_INTERVAL)) {
        lastSent.current=Date.now();
        void topic?.send({type:'broadcast',event:'activity',payload:{user:userId,state:local.current}});
      }
    };
    const join=async()=>{
      await db.realtime.setAuth();
      await closingChannels.get(topicName);
      if(disposed) return;
      topic=db.channel(topicName,{config:{private:true,broadcast:{self:false}}});
      channel.current=topic;
      topic.on('broadcast',{event:'activity'},({payload})=>{
        if(disposed || payload?.user===userId || !['typing','recording','idle'].includes(payload?.state)) return;
        setReceived({conversation:conversationId,state:payload.state});
        clearTimeout(timeout);
        if (payload.state !== 'idle') {
          timeout=setTimeout(()=>setReceived({conversation:conversationId,state:'idle'}),REMOTE_EXPIRY);
        }
      }).on('broadcast',{event:'activity-request'},({payload})=>{
        if(payload?.user!==userId) publish(true);
      });
      // Flush input that started while joining, and ask for the participant's current state.
      topic.subscribe(status=>{
        if(disposed) return;
        subscribed.current=status==='SUBSCRIBED';
        if(subscribed.current) {
          publish(true);
          void topic?.send({type:'broadcast',event:'activity-request',payload:{user:userId}});
        }
      });
    };
    void join().catch(()=>{});
    // The local timer checks elapsed time; only active composition sends a refresh.
    const pulse=setInterval(publish,1000);
    return ()=>{
      disposed=true;
      if(subscribed.current && local.current!=='idle') void topic?.send({type:'broadcast',event:'activity',payload:{user:userId,state:'idle'}});
      subscribed.current=false;channel.current=null;clearTimeout(timeout);clearInterval(pulse);
      setReceived(current => current.conversation === conversationId ? {conversation:'',state:'idle'} : current);
      if(idleTimer.current) clearTimeout(idleTimer.current);
      if(topic) {
        const closing=db.removeChannel(topic);
        closingChannels.set(topicName,closing);
        const forget=()=>{if(closingChannels.get(topicName)===closing) closingChannels.delete(topicName);};
        void closing.then(forget,forget);
      }
    };
  },[conversationId,userId,visible]);
  useEffect(()=>{
    if(idleTimer.current) clearTimeout(idleTimer.current);
    if(!recording) {sendActivity('idle');return;}
    sendActivity('recording');
    return ()=>{sendActivity('idle');};
  },[recording,conversationId,visible,sendActivity]);
  const typing=useCallback((hasText=true)=>{
    sendActivity(hasText?'typing':'idle');
    if(idleTimer.current) clearTimeout(idleTimer.current);
    if(hasText) idleTimer.current=setTimeout(()=>sendActivity('idle'),2500);
  },[sendActivity]);
  return {remote:received.conversation===conversationId?received.state:'idle',typing,stop:()=>{if(idleTimer.current) clearTimeout(idleTimer.current);sendActivity('idle');}};
}
