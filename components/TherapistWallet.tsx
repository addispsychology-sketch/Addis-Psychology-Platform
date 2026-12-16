'use client';

import {useCallback,useEffect,useState} from 'react';
import {authenticatedFetch} from '@/lib/supabase';
import {moneyCents} from '@/lib/payment-policy';
import {formatVoiceTime} from '@/lib/commerce';

type Earnings={conversation_id:string;verified_gross_cents:number|null;pending_gross_cents:number|null;unpaid_gross_cents:number|null;text_count:number|null;voice_seconds:number|null;live_seconds?:number|null};
type Cashout={id:string;amount_cents:number;status:string;method:string;transfer_reference?:string};
type Wallet={earned:number;available:number;pending:number;unpaid:number;paid:number;reserved:number};
type Snapshot={wallet:Wallet;conversations:Earnings[];cashouts:Cashout[]};
const share=(gross:number|null)=>moneyCents(Math.floor(Number(gross||0)*3/4));

export function ConversationEarnings({conversation,latest}:{conversation:string;latest?:string}) {
 const [open,setOpen]=useState(false);
 const [result,setResult]=useState<{id:string;earnings:Earnings|null}|null>(null);
 const [error,setError]=useState('');
 const [callRevision,setCallRevision]=useState(0);
 useEffect(()=>{const refresh=()=>setCallRevision(value=>value+1);window.addEventListener('addis-call-ended',refresh);return()=>window.removeEventListener('addis-call-ended',refresh);},[]);
 useEffect(()=>{
  if(!open||!conversation) return;
  const controller=new AbortController();
  const timer=setTimeout(()=>{
   authenticatedFetch('/api/therapist-wallet?conversation='+encodeURIComponent(conversation),{signal:controller.signal}).then(value=>{
    if(!controller.signal.aborted){setResult({id:conversation,earnings:value.conversation});setError('');}
   }).catch(()=>{
    if(!controller.signal.aborted) setError('Could not refresh conversation earnings.');
   });
  },450);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[conversation,latest,open,callRevision]);
 const earnings=result?.id===conversation?result.earnings:null;
 return <details className="thread-earnings" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>Earnings in this chat</summary>
  {open&&(error?<p role="alert">{error}</p>:result?.id!==conversation?<p role="status">Loading earnings…</p>:
   <p><strong>{share(earnings?.verified_gross_cents??null)}</strong> verified · {share(earnings?.pending_gross_cents??null)} in review
   {Number(earnings?.unpaid_gross_cents||0)>0&&<> · {share(earnings?.unpaid_gross_cents??null)} awaiting repayment</>}</p>)}
 </details>;
}

export default function TherapistWallet({canCashOut}:{canCashOut:boolean}){
 const [data,setData]=useState<Snapshot|null>(null);
 const [method,setMethod]=useState('telebirr');
 const [destination,setDestination]=useState('');
 const [notice,setNotice]=useState('');
 const [busy,setBusy]=useState(false);
 const refresh=useCallback(async()=>{
  try {setData(await authenticatedFetch('/api/therapist-wallet'));}
  catch(cause){setNotice(cause instanceof Error?cause.message:'Wallet unavailable.');}
 },[]);
 useEffect(()=>{
  const controller=new AbortController();
  void authenticatedFetch('/api/therapist-wallet',{signal:controller.signal}).then(value=>{
   if(!controller.signal.aborted)setData(value);
  }).catch(cause=>{
   if(!controller.signal.aborted)setNotice(cause instanceof Error?cause.message:'Wallet unavailable.');
  });
  return ()=>controller.abort();
 },[]);
 const wallet=data?.wallet;
 return <section className="earnings-workspace" aria-labelledby="therapist-wallet-heading">
  <header><div><h1 id="therapist-wallet-heading">Your earnings</h1><p>You earn 75% of the value of client texts, recorded voice notes, and connected live audio time. Live audio uses its own package balance. Earnings become available after payment verification.</p></div>
   <button type="button" className="outline" onClick={()=>void refresh()}>Refresh</button></header>
  {!wallet&&!notice&&<p role="status">Loading wallet…</p>}
  {wallet&&<>
   <dl className="earnings-metrics">
    <div><dt>Available to cash out</dt><dd>{moneyCents(wallet.available)}</dd></div>
    <div><dt>Receipts in review</dt><dd>{moneyCents(wallet.pending)}</dd></div>
    <div><dt>Awaiting client repayment</dt><dd>{moneyCents(wallet.unpaid)}</dd></div>
    <div><dt>Cashouts awaiting transfer</dt><dd>{moneyCents(wallet.reserved)}</dd></div>
    <div><dt>Total verified earnings</dt><dd>{moneyCents(wallet.earned)}</dd></div>
    <div><dt>Paid out</dt><dd>{moneyCents(wallet.paid)}</dd></div>
   </dl>
   <h2>Cash out</h2>
   {wallet.available<50000 || !canCashOut ? <p>{canCashOut?'Cashouts open when your verified balance reaches 500 ETB.':'An approved practice is required to request a cashout.'}</p> :
    <form className="cashout-form" onSubmit={async event=>{
     event.preventDefault();if(busy)return;setBusy(true);setNotice('');
     try{
      await authenticatedFetch('/api/therapist-wallet',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({amount:wallet.available,method,destination})});
      setDestination('');setNotice('Cashout requested. The administrator will review and transfer it manually.');
     }catch(cause){setNotice(cause instanceof Error?cause.message:'Unable to submit cashout.');}
     finally{await refresh();setBusy(false);}
    }}>
     <label>Transfer method<select value={method} onChange={e=>setMethod(e.target.value)}><option value="telebirr">Telebirr</option><option value="cbe">CBE</option></select></label>
     <label>Receiving account<input type="tel" value={destination} minLength={7} maxLength={30} required onChange={e=>setDestination(e.target.value)} /></label>
     <button className="solid" disabled={busy}>{busy?'Submitting…':`Request ${moneyCents(wallet.available)}`}</button>
    </form>}
   {!!data?.cashouts.length&&<><h2>Cashout history</h2><ul className="earnings-list">
    {data.cashouts.map(c=><li key={c.id}><strong>{moneyCents(c.amount_cents)}</strong><span>{c.method.toUpperCase()} · {c.status}{c.transfer_reference ? ' · '+c.transfer_reference : ''}</span></li>)}
   </ul></>}
   <h2>By conversation</h2>
   {data?.conversations.length?<ul className="earnings-list">{data.conversations.map(line=>
    <li key={line.conversation_id}>
     <a href={'/portal?conversation='+encodeURIComponent(line.conversation_id)}>Open conversation</a>
     <span>{Number(line.text_count||0)} texts · {formatVoiceTime(Number(line.voice_seconds||0))} voice</span>
     {!!line.live_seconds&&<span>{formatVoiceTime(Number(line.live_seconds))} live audio</span>}
     <strong>{share(line.verified_gross_cents)}</strong>
     {Number(line.pending_gross_cents||0)>0&&<span>{share(line.pending_gross_cents)} in review</span>}
    </li>)}</ul>:<p>Earnings will appear as clients send messages.</p>}
  </>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
