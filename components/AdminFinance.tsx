'use client';

import {useCallback,useEffect,useState} from 'react';
import {moneyCents} from '@/lib/payment-policy';

const metrics=[
 ['collected','Verified transfers received'],['refundsPaid','Refunds paid'],['verifiedUsage','Verified chat usage'],
 ['commission','Platform share of chat usage'],['fees','Service fees collected'],['therapistOwed','Total owed to therapists'],
 ['cashoutsQueued','Cashouts awaiting transfer'],['cashoutsPaid','Cashouts paid'],['clientDebt','Client balances due'],
] as const;
type Cashout={id:string;amount_cents:number;method:string;destination:string;status:string;transfer_reference?:string;practitioners?:{profile?:{name?:string}}};
type Data={finance:Record<(typeof metrics)[number][0],number>;cashouts:Cashout[]};
type Request=(init?:RequestInit,secret?:string,path?:string)=>Promise<Response>;

export default function AdminFinance({adminRequest}:{adminRequest:Request}){
 const [data,setData]=useState<Data|null>(null);
 const [notice,setNotice]=useState('');
 const [busy,setBusy]=useState(true);
 const [review,setReview]=useState<{id:string;action:'paid'|'declined'}|null>(null);
 const [reference,setReference]=useState('');
 const load=useCallback(async(signal?:AbortSignal)=>{
  const response=await adminRequest({signal},undefined,'/api/admin/finances');
  const next=await response.json();
  if(!response.ok)throw new Error(next.error||'Finance data unavailable.');
  return next as Data;
 },[adminRequest]);
 useEffect(()=>{
  const controller=new AbortController();
  void load(controller.signal).then(next=>{
   if(!controller.signal.aborted)setData(next);
  }).catch(cause=>{
   if(!controller.signal.aborted)setNotice(cause instanceof Error?cause.message:'Finance data unavailable.');
  }).finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  return ()=>controller.abort();
 },[load]);
 async function refresh(){
  setBusy(true);setNotice('');
  try{setData(await load());}catch(cause){setNotice(cause instanceof Error?cause.message:'Finance data unavailable.');}finally{setBusy(false);}
 }
 return <section className="earnings-workspace" aria-labelledby="admin-finance-heading">
  <header><div><h1 id="admin-finance-heading">Platform wallet</h1>
   <p>Track verified transfers, the platform’s 25% share of verified chat usage, and what remains payable to therapists.</p></div>
   <button type="button" className="outline" disabled={busy} onClick={()=>void refresh()}>{data?'Refresh':'Load balances'}</button>
  </header>
  {data&&<>
   <dl className="earnings-metrics">{metrics.map(([key,label])=><div key={key}><dt>{label}</dt><dd>{moneyCents(data.finance[key]||0)}</dd></div>)}</dl>
   <p>The platform share and service fees are shown before operating expenses. Unused client credits are excluded from chat usage revenue.</p>
   <h2>Therapist cashouts</h2>
   {!data.cashouts.length&&<p>No cashout requests yet.</p>}
   <ul className="earnings-list">{data.cashouts.map(c=>
    <li key={c.id}>
     <strong>{c.practitioners?.profile?.name||'Therapist'} · {moneyCents(c.amount_cents)}</strong>
     <span>{c.method.toUpperCase()} · {c.destination} · {c.status}{c.transfer_reference?' · '+c.transfer_reference:''}</span>
     {c.status==='requested'&&review?.id!==c.id&&<div className="earnings-actions">
      <button type="button" onClick={()=>{setReview({id:c.id,action:'paid'});setReference('');}}>Record transfer</button>
      <button type="button" onClick={()=>setReview({id:c.id,action:'declined'})}>Decline</button>
     </div>}
     {review?.id===c.id&&<form className="cashout-form" onSubmit={async event=>{
      event.preventDefault();if(busy)return;setBusy(true);setNotice('');
      try{
       const response=await adminRequest({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...review,reference})},undefined,'/api/admin/finances');
       const result=await response.json();if(!response.ok)throw new Error(result.error||'Could not update cashout.');
       setReview(null);setData(await load());setNotice('Cashout updated.');
      }catch(cause){setNotice(cause instanceof Error?cause.message:'Could not update cashout.');}finally{setBusy(false);}
     }}>
      {review.action==='paid'
       ? <><label>Completed bank transfer reference<input value={reference} onChange={e=>setReference(e.target.value)} minLength={5} maxLength={100} required /></label><button className="solid" disabled={busy}>Confirm transfer sent</button></>
       : <><p>Declining returns the reserved funds to the therapist’s available balance.</p><button className="solid" disabled={busy}>Confirm decline</button></>}
      <button type="button" disabled={busy} onClick={()=>setReview(null)}>Cancel</button>
     </form>}
    </li>)}</ul>
  </>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
