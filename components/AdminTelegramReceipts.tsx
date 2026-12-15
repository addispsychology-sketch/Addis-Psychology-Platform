'use client';
import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import { FileCheck2, Inbox, RefreshCw, ArrowUpRight, Check, X, FileText } from 'lucide-react';
import { PACKAGE_PRINCIPAL, moneyCents, serviceFee } from '@/lib/payment-policy';
import './admin-receipts.css';
type Payment = {id:string;kind:string;method:string;status:string;principal_cents:number;fee_cents:number;debt_component_cents:number;bank_reference?:string};
type Receipt = {id:string;reference:string|null;telegram_id:number|null;user_id:string|null;package_kind:string|null;review_note:string;status:string;created_at:string;mime_type:string|null;payment:Payment|null};
type Request = (init?:RequestInit,secret?:string,path?:string)=>Promise<Response>;
const labels:Record<string,string>={text:'Text · 100 messages',voice:'Voice · 60 minutes',combined:'Combined · 100 texts + 60 voice minutes',comprehensive:'Comprehensive · 250 texts + 15 voice minutes'};
const statusOf=(receipt:Receipt)=>receipt.payment?.status || (receipt.status==='reviewed'?'archived':'unmatched');
export default function AdminTelegramReceipts({adminRequest,onPendingChange,onPaymentChange,focusReference}:{adminRequest:Request;onPendingChange?:(count:number)=>void;onPaymentChange?:()=>void;focusReference?:string}) {
    const [receipts,setReceipts]=useState<Receipt[]>([]),[selected,setSelected]=useState(focusReference||''),[filter,setFilter]=useState('pending'),[query,setQuery]=useState('');
    const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
    const [proof,setProof]=useState<{id:string;url:string;mime:string|null}|null>(null),[proofError,setProofError]=useState(''),[previewVersion,setPreviewVersion]=useState(0);
    const [kind,setKind]=useState(''),[method,setMethod]=useState(''),[bankReference,setBankReference]=useState(''),[verified,setVerified]=useState(false);
    const load=useCallback(async(signal?:AbortSignal)=>{
        const response=await adminRequest({signal},undefined,'/api/admin/telegram-receipts');
        const result=await response.json();
        if(!response.ok)throw new Error(result.error || 'Could not load receipt inbox.');
        const rows:Receipt[]=result.receipts;
        if(signal?.aborted)return;
        setReceipts(rows);onPendingChange?.(rows.filter(row=>['pending','unmatched'].includes(statusOf(row))).length);
        setSelected(current=>{
            if(current && rows.some(row=>row.id===current))return current;
            const params=new URLSearchParams(window.location.search);
            const receiptLink=params.get('receipt'),paymentLink=params.get('payment');
            return rows.find(row=>receiptLink&&row.reference===receiptLink || paymentLink&&row.payment?.id===paymentLink)?.id
                || rows.find(row=>['pending','unmatched'].includes(statusOf(row)))?.id || rows[0]?.id || '';
        });
    },[adminRequest,onPendingChange]);
    useEffect(()=>{
        const controller=new AbortController();
        void load(controller.signal).catch(error=>{if(!controller.signal.aborted)setNotice(error.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
        const timer=setInterval(()=>{if(document.visibilityState==='visible')void load(controller.signal).catch(()=>{});},60000);
        return ()=>{controller.abort();clearInterval(timer);};
    },[load]);
    const row=receipts.find(receipt=>receipt.id===selected);
    useEffect(()=>{
        setProof(null);setProofError('');setBankReference('');setVerified(false);setKind(row?.package_kind || '');setMethod(row?.payment?.method || '');
        if(!row)return;
        const controller=new AbortController();
        const path='/api/admin/telegram-receipts?'+(row.reference?'reference='+row.reference:'payment='+row.payment?.id);
        void adminRequest({signal:controller.signal},undefined,path).then(async response=>{
            const result=await response.json();if(!response.ok)throw new Error(result.error || 'Could not open receipt.');
            if(!controller.signal.aborted)setProof({id:row.id,url:result.url,mime:result.mimeType || row.mime_type});
        }).catch(error=>{if(!controller.signal.aborted)setProofError(error.message);});
        return ()=>controller.abort();
    },[row?.id,adminRequest,previewVersion]); // Refreshing metadata must not discard an in-progress bank review.
    async function act(action:'link'|'archive'|'approve'|'reject'){
        if(!row)return;
        if(action==='archive' && !window.confirm('Archive this unmatched file without adding credits?'))return;
        if(action==='reject' && !window.confirm('Reject this payment? Unused provisional credits will be removed. Used credits become an outstanding balance.'))return;
        setBusy(true);setNotice('');
        try{
            const paymentAction=action==='approve'||action==='reject';
            const response=await adminRequest({method:'POST',body:JSON.stringify(paymentAction
                ?{action:'payment',id:row.payment?.id,approve:action==='approve',verified,reference:bankReference}
                :{action,reference:row.reference,kind,method})},undefined,paymentAction?'/api/admin':'/api/admin/telegram-receipts');
            const result=await response.json();if(!response.ok)throw new Error(result.error || 'Could not save review.');
            setNotice(action==='link'?'Added to payment review. Provisional credits are available. Verify the transfer below before approval.':action==='approve'?'Transfer verified. The client’s wallet is updated.':action==='reject'?'Payment rejected and wallet balance updated.':'File archived without adding credits.');
            await load();onPaymentChange?.();
        }catch(error){setNotice(error instanceof Error?error.message:'Could not save review.');}
        finally{setBusy(false);}
    }
    const filtered=receipts.filter(receipt=>(filter==='all' || (filter==='pending'?['pending','unmatched'].includes(statusOf(receipt)):statusOf(receipt)===filter))
        && (!query || [receipt.telegram_id,receipt.reference,receipt.payment?.id,receipt.package_kind].join(' ').toLowerCase().includes(query.toLowerCase())));
    const total=row?.payment?row.payment.principal_cents+row.payment.fee_cents+(row.payment.debt_component_cents||0):kind in PACKAGE_PRINCIPAL?PACKAGE_PRINCIPAL[kind as keyof typeof PACKAGE_PRINCIPAL]+serviceFee(PACKAGE_PRINCIPAL[kind as keyof typeof PACKAGE_PRINCIPAL]):null;
    return <section className="receipt-workspace">
        <div className="receipt-heading"><div><span className="eyebrow">PAYMENTS / RECEIPT INBOX</span><h1>Every transfer, in view.</h1><p>Telegram uploads and package payments, together. Open the receipt, check your bank, then approve.</p></div><button type="button" disabled={busy} onClick={()=>{setPreviewVersion(version=>version+1);void load().catch(error=>setNotice(error.message));}}><RefreshCw size={16}/>Refresh</button></div>
        <div className="receipt-toolbar"><label><span className="sr-only">Search receipts</span><input type="search" placeholder="Search Telegram ID, package or reference" value={query} onChange={event=>setQuery(event.target.value)}/></label><select aria-label="Filter receipt status" value={filter} onChange={event=>setFilter(event.target.value)}><option value="pending">Needs review</option><option value="all">All receipts</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="archived">Archived</option></select></div>
        {notice&&<p className="receipt-notice" role="status">{notice}</p>}
        {loading?<p role="status">Loading private receipt inbox…</p>:<div className="receipt-columns">
            <div className="receipt-list" aria-label="Receipts">{filtered.length===0?<div className="receipt-empty"><Inbox size={32}/><p>No receipts in this view.</p></div>:filtered.map(receipt=><button className={'receipt-list-item '+(selected===receipt.id?'selected':'')} type="button" key={receipt.id} onClick={()=>setSelected(receipt.id)} aria-pressed={selected===receipt.id}><span className="receipt-list-symbol"><FileText size={21}/></span><span><strong>{receipt.telegram_id?'Telegram '+receipt.telegram_id:'Client '+receipt.user_id?.slice(0,8)}</strong><small>{labels[receipt.package_kind||'']||receipt.package_kind||'Package not selected'}</small><small>{new Date(receipt.created_at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',hour12:true})}</small></span><span className={'receipt-state '+statusOf(receipt)}>{statusOf(receipt)==='unmatched'?'Match package':statusOf(receipt)}</span></button>)}</div>
            {row?<article className="receipt-detail"><header><div><span className="eyebrow">{row.reference?'TELEGRAM SUPPORT UPLOAD':'PACKAGE CHECKOUT'}</span><h2>{row.telegram_id?'Telegram '+row.telegram_id:'Payment receipt'}</h2><p>{row.review_note}</p><small>Reference {row.reference||row.payment?.id}</small></div><span className="receipt-state">{statusOf(row)}</span></header>
                <div className="receipt-file">{proof?.id===row.id?<>
                    {proof.mime==='application/pdf'?<iframe title="Private PDF payment receipt" src={proof.url}/>:<Image src={proof.url} alt="Payment receipt submitted by the client" width={1000} height={1300} unoptimized onError={()=>setProofError('Preview unavailable. Open the original file below.')} />}
                    <a href={proof.url} target="_blank" rel="noreferrer">Open original receipt <ArrowUpRight size={16}/></a><small>Private preview link expires in five minutes. Refresh to renew it.</small>
                </>:!proofError?<p role="status">Opening private receipt…</p>:null}{proofError&&<p role="alert">{proofError}</p>}</div>
                {!row.payment&&statusOf(row)==='unmatched'?<div className="receipt-review">
                    <h3>Match this receipt to a package</h3><p>Select the package and payment method the client used. This adds a normal payment request with provisional credits. Approval still requires a bank check.</p>
                    {!row.user_id&&<p className="receipt-notice">This Telegram ID has no linked Addis account yet. Ask the client to open the Mini App and sign in with Telegram first.</p>}
                    <label>Package<select value={kind} onChange={event=>setKind(event.target.value)}><option value="">Choose package</option>{Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
                    <label>Paid through<select value={method} onChange={event=>setMethod(event.target.value)}><option value="">Choose payment method</option><option value="telebirr">Telebirr</option><option value="cbe">CBE</option></select></label>
                    {total!==null&&<p className="receipt-total">Expected total, including 5% fee <strong>{moneyCents(total)}</strong></p>}
                    <div className="receipt-actions"><button className="solid" type="button" disabled={busy||!row.user_id||!kind||!method} onClick={()=>void act('link')}><FileCheck2 size={18}/>Add to payment review</button><button type="button" disabled={busy} onClick={()=>void act('archive')}>Archive without credits</button></div>
                </div>:row.payment?<div className="receipt-review"><div className="receipt-total"><span>{labels[row.payment.kind]||row.payment.kind} · {row.payment.method.toUpperCase()}</span><strong>{moneyCents(total||0)}</strong></div>
                    {row.payment.status==='pending'?<><p>Check the amount, recipient and transaction in your bank records. A receipt image alone does not confirm a transfer.</p><label>Bank transaction reference<input value={bankReference} maxLength={100} placeholder="Reference from your bank records" onChange={event=>setBankReference(event.target.value)}/></label><label className="receipt-confirm"><input type="checkbox" checked={verified} onChange={event=>setVerified(event.target.checked)}/><span>I matched the amount, recipient and transaction in my bank records.</span></label><div className="receipt-actions"><button type="button" className="solid" disabled={busy||!verified||bankReference.trim().length<5} onClick={()=>void act('approve')}><Check size={18}/>Approve transfer</button><button type="button" disabled={busy} onClick={()=>void act('reject')}><X size={18}/>Reject payment</button></div></>:<p>{row.payment.status==='approved'?'Verified transfer. Credits are in the client’s wallet.':'Payment rejected. The wallet reflects any credits already used.'}{row.payment.bank_reference&&' Bank reference: '+row.payment.bank_reference}</p>}
                </div>:<p>Archived without adding credits.</p>}
            </article>:<div className="receipt-empty"><Inbox size={44}/><h2>A clear view of every receipt.</h2><p>Select a submission to review its file and payment details.</p></div>}
        </div>}
    </section>;
}
