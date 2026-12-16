"use client";
import { useCallback,useEffect,useRef,useState } from 'react';
import { getSupabase } from './supabase';
import { usePageVisible } from './usePageVisible';
import { subscribePrivate } from './realtime-lifecycle';

export type PaymentRow={id:string;kind:string;principal_cents:number;fee_cents:number;debt_component_cents:number;method:string;reference:string;status:string;provisional?:boolean;created_at:string};
export type CreditLot={id:string;payment_id:string;texts:number;voice_seconds:number;principal_cents:number;initial_texts:number;initial_voice_seconds:number;live_seconds?:number;initial_live_seconds?:number};
export type RefundRow={id:string;amount_cents:number;status:string;due_at:string;transfer_reference?:string};
export type WalletData={wallets:{available_cents:number;debt_cents:number}[];credit_lots:CreditLot[];payment_requests:PaymentRow[];session_funds:{appointment_id:string;amount_cents:number;status:string}[];refund_requests:RefundRow[];wallet_ledger:{id:number;kind:string;amount_cents:number;created_at:string}[];terms_acceptances:{audience:string;version:string}[]};

const columns={wallets:'available_cents,debt_cents',credit_lots:'id,payment_id,texts,voice_seconds,principal_cents,initial_texts,initial_voice_seconds,live_seconds,initial_live_seconds',payment_requests:'id,kind,principal_cents,fee_cents,debt_component_cents,method,reference,status,provisional,created_at',session_funds:'appointment_id,amount_cents,status',refund_requests:'id,amount_cents,status,due_at,transfer_reference',wallet_ledger:'id,kind,amount_cents,created_at',terms_acceptances:'audience,version'};
type TableName = keyof typeof columns;

let liveColumnsAvailable=true;
export async function walletRows(db: NonNullable<ReturnType<typeof getSupabase>>, table: TableName, userId:string):Promise<{data:unknown[]|null;error:{code:string;message:string}|null}>{
 const selected=table==='credit_lots'&&!liveColumnsAvailable?columns[table].replace(',live_seconds,initial_live_seconds',''):columns[table];
 let query=db.from(table).select(selected).eq('user_id',userId);
 if(table==='credit_lots')query=query.or('texts.gt.0,voice_seconds.gt.0'+(liveColumnsAvailable?',live_seconds.gt.0':''));
 if(table==='payment_requests'||table==='wallet_ledger')query=query.order('created_at',{ascending:false});
 const result=await query.limit(50);
 // A staged release must keep existing balances readable before the additive
 // live-audio migration arrives. Authentication and other failures stay errors.
 if(table==='credit_lots'&&liveColumnsAvailable&&result.error?.code==='42703'){
  liveColumnsAvailable=false;return walletRows(db,table,userId);
 }
 return result;
}

export function useWallet(userId:string|null){
 const visiblePage=usePageVisible();
 const [snapshot,setSnapshot]=useState<{userId:string;data:WalletData}|null>(null);
 const [error,setError]=useState('');
 const pending=useRef<{userId:string;task:Promise<void>}|null>(null);

 const refresh=useCallback(async(specificTable?: TableName)=>{
  if(!userId)return;
  const db=getSupabase();
  if(!db)return;

  try {
   if (specificTable) {
    const { data, error } = await walletRows(db,specificTable,userId);
    if (error) throw new Error('Wallet unavailable');
    setSnapshot(prev => prev?.userId === userId ? { userId, data: { ...prev.data, [specificTable]: data } as WalletData } : prev);
    return;
   }

   if(pending.current?.userId===userId)return pending.current.task;
   const task=(async()=>{
    try{
     const tables=Object.keys(columns) as TableName[];
     const rows=await Promise.all(tables.map(table=>walletRows(db,table,userId)));
     if(rows.some(row=>row.error))throw new Error('Your wallet is temporarily unavailable.');
     const data=Object.fromEntries(tables.map((table,i)=>[table,rows[i].data])) as unknown as WalletData;
     setSnapshot({userId,data});
     setError('');
    }catch(e){setError(e instanceof Error?e.message:'Wallet unavailable');}
   })();
   pending.current={userId,task};
   try{await task;}finally{if(pending.current?.task===task)pending.current=null;}
  } catch (e) {
   setError(e instanceof Error?e.message:'Wallet unavailable');
  }
 },[userId]);

 useEffect(()=>{
  if(!userId || !visiblePage)return;
  let connected=false,lastRefresh=0;
  const visible=()=>{if(document.visibilityState==='visible'&&Date.now()-lastRefresh>(connected?300000:10000)){lastRefresh=Date.now();void refresh();}};
  const timer=setTimeout(visible,0);

  document.addEventListener('visibilitychange',visible);
  window.addEventListener('focus',visible);
  const db=getSupabase();

  const close=db ? subscribePrivate(db,'wallet:'+userId,channel=> {
   const c = channel;
   Object.keys(columns).forEach(t => {
     c.on('postgres_changes',{event:'*',schema:'public',table:t,filter:'user_id=eq.'+userId},()=>void refresh(t as TableName));
   });
   return c.subscribe(status=>{
    const reconnect=connected===false&&status==='SUBSCRIBED';
    connected=status==='SUBSCRIBED';
    if(reconnect)visible();
   });
  }) : null;

  return()=>{
   clearTimeout(timer);
   window.removeEventListener('focus',visible);
   document.removeEventListener('visibilitychange',visible);
   close?.();
  };
 },[refresh,userId,visiblePage]);

 return {data:snapshot?.userId===userId?snapshot.data:null,error,refresh: () => refresh()};
}
