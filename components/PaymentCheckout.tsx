'use client';
/* eslint-disable @next/next/no-img-element -- Receipt previews use temporary local blob URLs before upload. */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ImagePlus,
  FileText,
  Landmark,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { authenticatedFetch } from '@/lib/supabase';
import { usePlatform } from './Platform';
import { PACKAGE_PRINCIPAL, PAYEE, PAYMENT_DESTINATIONS, moneyCents, serviceFee, TERMS_VERSION } from '@/lib/payment-policy';
import { checkoutPath,type CheckoutKind,type PackageKind } from '@/lib/packages';
import {isLivePackage} from '@/lib/live-audio';
import {useCallAvailability} from '@/lib/useCallAvailability';
import {preparePaymentProof} from '@/lib/prepare-payment-proof';
import TermsConsent from './TermsConsent';

const PACKAGE_META: Record<PackageKind, { label: string; credits: string }> = {
  live30:{label:'Live Audio · 30',credits:'30 live-call minutes'},
  live60:{label:'Live Audio · 60',credits:'60 live-call minutes'},
  text: { label: 'Text Package', credits: '100 text messages' },
  voice: { label: 'Voice Package', credits: '60 voice minutes' },
  comprehensive: { label: 'Comprehensive Care', credits: '250 texts + 15 voice min' },
  combined: { label: 'Text + Voice Bundle', credits: '100 texts + 60 voice min' },
};


export default function PaymentCheckout({
  kind = 'text',
  returnPath,
  onSuccess,
  onContinue,
  receiptId,
  onReceiptSaved,
}: {
  kind?: CheckoutKind;
  returnPath?: string;
  onSuccess?: (activated: boolean) => void;
  onContinue?: () => void;
  receiptId?:string;
  onReceiptSaved?:(id:string)=>void;
}) {
  const { userId, wallet, refreshWallet } = usePlatform();
  const callAvailable=useCallAvailability();
  const [method, setMethod] = useState<'telebirr' | 'cbe'>('telebirr');
  const [screenshot, setScreenshot] = useState<{ file: File; url: string;resized:boolean } | null>(null);
  const [preparing,setPreparing]=useState(false),[agree,setAgree]=useState(false);
  const fileSelection=useRef(0);
  useEffect(()=>()=>{fileSelection.current++;},[]);
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [submittedResult, setSubmittedResult] = useState<{kind:CheckoutKind;activated:boolean;receiptId?:string;status:string} | null>(null);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);

  const previewUrl = screenshot?.url;
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const debt = Number(wallet?.wallets[0]?.debt_cents || 0);
  const isRepayment = kind === 'debt';
  const principal = isRepayment ? 0 : PACKAGE_PRINCIPAL[kind];
  const fee = serviceFee(principal);
  const totalCents = principal + fee + debt;
  const totalFormatted = moneyCents(totalCents);
  const plainAmount = (totalCents / 100).toFixed(2);
  const meta = isRepayment ? {label:'Balance repayment',credits:'Restore messaging access'} : PACKAGE_META[kind];
  const trackingId=receiptId||(submittedResult?.kind===kind?submittedResult.receiptId:undefined);
  const ownedReceipt=trackingId?wallet?.payment_requests.find(payment=>payment.id===trackingId&&payment.kind===kind):undefined;
  const pendingPayment=wallet?.payment_requests.find(payment=>payment.status==='pending');
  const tracked=ownedReceipt||(!trackingId?pendingPayment:undefined);
  const submitted = tracked?{kind:tracked.kind,receiptId:tracked.id,status:tracked.status,activated:debt===0&&(tracked.status==='approved'||tracked.status==='pending'&&tracked.provisional===true)}:submittedResult?.kind===kind?submittedResult:null;
  const needsTerms=wallet&&!wallet.terms_acceptances.some(terms=>terms.audience==='client'&&terms.version===TERMS_VERSION);

  async function chooseFile(file: File | null | undefined) {
    setNotice('');
    if (!file) return;
    const selection=++fileSelection.current;setPreparing(true);setScreenshot(null);
    try{const prepared=await preparePaymentProof(file);if(selection===fileSelection.current)setScreenshot({...prepared,url:URL.createObjectURL(prepared.file)});}
    catch(error){if(selection===fileSelection.current)setNotice(error instanceof Error?error.message:'Could not open this receipt. Please choose it again.');}
    finally{if(selection===fileSelection.current)setPreparing(false);}
  }

  async function copyText(value: string, which: 'account' | 'amount') {
    try {
      await navigator.clipboard.writeText(value);
      if (which === 'account') {
        setCopiedAccount(true);
        setTimeout(() => setCopiedAccount(false), 2400);
      } else {
        setCopiedAmount(true);
        setTimeout(() => setCopiedAmount(false), 2400);
      }
    } catch {
      setNotice('Could not copy automatically — please select and copy the value shown.');
    }
  }

  if (submitted) {
    const differentPackage=submitted.kind!==kind;
    const receiptLabel=submitted.kind==='debt'?'Balance repayment':PACKAGE_META[submitted.kind as PackageKind]?.label;
    return (
      <section className="care-card payment-success" role="status">
        <div className="payment-success-badge">
          {differentPackage?<FileText size={32}/>:<CheckCircle2 size={32} />}
        </div>
        <h2>{differentPackage?'Your earlier receipt is in review.':submitted.status==='rejected'?'Receipt not approved.':submitted.status==='approved'?'Payment approved.':submitted.activated?'Your credits are ready.':'Receipt received.'}</h2>
        <p>
          {differentPackage?`You selected ${meta.label}, but the receipt below is for ${receiptLabel}. We review one receipt at a time. Please wait for that review before paying for ${meta.label}. This receipt does not purchase the newly selected package. You can still use credits already in your wallet.`:submitted.status==='rejected'?'This receipt could not be verified. Check your wallet for any balance due, or contact the Addis team if you need help.':submitted.status==='approved'?'Your transfer has been verified. Your current credits and payment details are saved in your wallet.':submitted.activated
            ? isLivePackage(submitted.kind)?'Your live-call minutes are ready while we verify your transfer. Open a therapist conversation, agree on a time, then tap the phone icon when you are both here. If the receipt is rejected, unused minutes are removed and only connected time already used becomes a balance due.':'You can start messaging now while we verify your transfer. If the receipt is rejected, we remove unused credits and only charge for what you used.'
            : 'Messaging will reopen once we confirm the repayment. Any package included in this transfer will be added at the same time.'}
        </p>
        <div className="payment-success-steps">
          <span className="done"><Check size={13} /> Receipt uploaded</span>
          <span className="active">{submitted.status==='approved'?'Transfer verified':submitted.status==='rejected'?'Reviewed · not approved':'Transfer in review'}</span>
        </div>
        <div className="checkout-status-detail"><strong>{submitted.kind==='debt'?'Balance repayment':PACKAGE_META[submitted.kind as PackageKind]?.label}</strong><small>Receipt reference · {submitted.receiptId}</small><small>Your payment status is saved to your wallet. You do not need to upload the same receipt again.</small></div>
        <div className="payment-success-actions">
          {submitted.activated&&onContinue?<button type="button" className="solid" onClick={onContinue}>Back to conversation <ArrowRight size={16}/></button>:
          <Link className="solid" href={submitted.activated?(returnPath?.startsWith('/chat')?returnPath:'/chat'):'/wallet'}>
            {submitted.activated ? 'Start chatting' : 'Track in my wallet'} <ArrowRight size={16} />
          </Link>}
          {submitted.activated&&<Link className="outline" href="/wallet">View wallet <ArrowRight size={15} /></Link>}
        </div>
        <button type="button" className="outline" onClick={()=>void refreshWallet()}>Refresh payment status</button>
      </section>
    );
  }

  const nextTarget = returnPath || checkoutPath(kind)+(receiptId?'&receipt='+encodeURIComponent(receiptId):'');

  if(isLivePackage(kind)&&callAvailable!==true)return <section className="care-card payment-checkout"><span className="eyebrow">LIVE AUDIO / A VOICE BESIDE YOU</span><h2>{callAvailable===null?'Checking live audio…':'Live audio is being prepared.'}</h2><p>Call packages will open once our audio network is ready. Please wait before making a transfer for live-call minutes.</p><Link className="outline" href="/packages">Explore text & voice-note packages →</Link></section>;

  return (
    <section className="care-card payment-checkout" aria-label="Express package checkout">
      <div className="checkout-top-header">
        <div>
          <span className="eyebrow">EXPRESS CHECKOUT · {meta.label.toUpperCase()}</span>
          <h2>{isRepayment ? 'Clear your balance' : isLivePackage(kind)?'Make room for a real conversation':'Pay, upload, and start chatting'}</h2>
          <p>Send the exact total by Telebirr or CBE, then attach the transfer receipt.</p>
        </div>
        <span className="checkout-credit-pill">
          <Sparkles size={13} /> {meta.credits}
        </span>
      </div>

      <dl className="payment-breakdown">
        {!isRepayment&&<div>
          <dt>{meta.label}</dt>
          <dd>{moneyCents(principal)}</dd>
        </div>}
        {!isRepayment&&<div>
          <dt>Service fee · 5%</dt>
          <dd>{moneyCents(fee)}</dd>
        </div>}
        {debt>0&&<div><dt>Outstanding chat usage</dt><dd>{moneyCents(debt)}</dd></div>}
        <div className="payment-total">
          <dt>Total to pay</dt>
          <dd className="payment-total-value">
            <span>{totalFormatted}</span>
            <button
              type="button"
              className="checkout-mini-copy"
              onClick={() => void copyText(plainAmount, 'amount')}
              aria-label="Copy total amount"
            >
              {copiedAmount ? <Check size={13} /> : <Copy size={13} />}
              {copiedAmount ? 'Copied' : 'Copy'}
            </button>
          </dd>
        </div>
      </dl>

      {!userId ? (
        <div className="checkout-signin-box">
          <p>Sign in or create a free private account to keep your credits safely linked to your profile.</p>
          <Link className="solid" href={`/account?next=${encodeURIComponent(nextTarget)}`}>
            Sign in to complete purchase <ArrowRight size={16} />
          </Link>
        </div>
      ) : !wallet ? (
        <div className="checkout-loading" role="status"><p>Loading your wallet and payment status…</p><button type="button" onClick={()=>void refreshWallet()}>Retry loading wallet</button></div>
      ) : receiptId ? (
        <p role="status">This receipt is not listed for this package in your wallet. <Link href="/wallet">View my payments</Link></p>
      ) : isRepayment && debt===0 ? (
        <p role="status">There is no outstanding balance to repay.</p>
      ) : (
        <form
          onSubmit={async e => {
            e.preventDefault();
            if (busy||preparing) return;
            setNotice('');
            if (!screenshot) {
              setNotice('Please attach your Telebirr or CBE receipt as an image or PDF.');
              return;
            }
            if (needsTerms&&!agree) {
              setNotice('Please read and accept the client terms below before submitting.');
              return;
            }
            setBusy(true);
            try {
              if(needsTerms)await authenticatedFetch('/api/terms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({accepted:true,audience:'client',version:TERMS_VERSION})});
              const form = new FormData();
              form.set('action', 'payment');
              form.set('kind', kind);
              form.set('method', method);
              form.set('expectedDebt', String(debt));
              form.set('screenshot', screenshot.file);
              const result=await authenticatedFetch('/api/wallet', { method: 'POST', body: form });
              setSubmittedResult({kind,activated:result.activated===true,receiptId:result.receiptId,status:result.status||'pending'});
              await refreshWallet();
              if(typeof result.receiptId==='string')onReceiptSaved?.(result.receiptId);
              onSuccess?.(result.activated===true);
            } catch (error) {
              setNotice(error instanceof TypeError?'The connection was interrupted. Your receipt is still selected. Check Wallet or try submitting it again.':error instanceof Error ? error.message : 'Please try again.');
            } finally {
              setBusy(false);
            }
          }}
        >
          <span className="checkout-step">01 / CHOOSE PAYMENT METHOD</span>
          <div className="checkout-method-grid" role="group" aria-label="Payment method">
            <button
              type="button"
              className="checkout-method-card"
              disabled={busy}
              aria-pressed={method === 'telebirr'}
              onClick={() => {
                setMethod('telebirr');
                setCopiedAccount(false);
              }}
            >
              <span className="checkout-method-icon">
                <Smartphone size={18} />
              </span>
              <span>
                <strong>Telebirr</strong>
                <small>Instant mobile transfer</small>
              </span>
              <span className="checkout-method-check" aria-hidden="true">
                {method === 'telebirr' && <Check size={13} />}
              </span>
            </button>

            <button
              type="button"
              className="checkout-method-card"
              disabled={busy}
              aria-pressed={method === 'cbe'}
              onClick={() => {
                setMethod('cbe');
                setCopiedAccount(false);
              }}
            >
              <span className="checkout-method-icon">
                <Landmark size={18} />
              </span>
              <span>
                <strong>CBE</strong>
                <small>Commercial Bank</small>
              </span>
              <span className="checkout-method-check" aria-hidden="true">
                {method === 'cbe' && <Check size={13} />}
              </span>
            </button>
          </div>

          <div className="bank-detail">
            <div className="bank-detail-top">
              <span>{method === 'telebirr' ? 'TELEBIRR RECIPIENT' : 'CBE ACCOUNT RECIPIENT'}</span>
              <strong>{PAYEE}</strong>
            </div>
            <div className="bank-copy">
              <code>{PAYMENT_DESTINATIONS[method]}</code>
              <button
                type="button"
                aria-label="Copy payment account number"
                onClick={() => void copyText(PAYMENT_DESTINATIONS[method], 'account')}
              >
                {copiedAccount ? <Check size={15} /> : <Copy size={15} />}
                {copiedAccount ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <div className="checkout-steps-guide">
              <span>1. Open {method === 'telebirr' ? 'Telebirr' : 'CBE'}</span>
              <span>2. Send {totalFormatted}</span>
              <span>3. Screenshot receipt</span>
            </div>
          </div>

          <div className="checkout-upload-block">
            <span className="checkout-step">02 / ATTACH PAYMENT RECEIPT</span>
            <label
              className={`checkout-dropzone ${dragActive ? 'dragging' : ''} ${screenshot ? 'has-file' : ''}`}
              onDragOver={e => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={e => {
                e.preventDefault();
                setDragActive(false);
                if(!busy)void chooseFile(e.dataTransfer.files?.[0]);
              }}
            >
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf"
                aria-label="Upload payment receipt"
                disabled={busy}
                onChange={e => {
                  void chooseFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              {screenshot ? (
                <div className="checkout-preview">
                  {screenshot.file.type==='application/pdf'?<span className="checkout-file-pdf"><FileText size={44}/></span>:<img src={screenshot.url} alt="Uploaded payment receipt preview" />}
                  <div className="checkout-preview-meta">
                    <strong>{screenshot.file.name}</strong>
                    <small>{Math.max(1, Math.round(screenshot.file.size / 1024))} KB · Ready to submit</small>
                    <span className="checkout-replace-hint">Tap anywhere here to choose a different photo</span>
                  </div>
                </div>
              ) : (
                <div className="checkout-drop-prompt">
                  <span className="checkout-drop-icon">
                    <ImagePlus size={22} />
                  </span>
                  <strong>{preparing?'Preparing your receipt…':'Tap to attach your receipt'}</strong>
                  <small>Photo or PDF · Large photos are resized for upload · Show recipient, amount & date</small>
                </div>
              )}
            </label>

            {screenshot && (
              <button
                type="button"
                className="checkout-clear-file"
                disabled={busy}
                onClick={() => {fileSelection.current++;setScreenshot(null);}}
              >
                <Trash2 size={14} /> Remove receipt
              </button>
            )}
          </div>
          {screenshot?.resized&&<p className="checkout-file-note">Photo resized for a smoother upload. Please check that the amount and transaction details are still readable in the preview.</p>}
          {screenshot?.file.type==='application/pdf'&&<p className="checkout-file-note"><a href={screenshot.url} target="_blank" rel="noreferrer">Open selected PDF →</a></p>}
          {needsTerms&&<div className="checkout-terms"><TermsConsent checked={agree} onChange={setAgree}/></div>}

          <p className="checkout-confirmation">
            By submitting you confirm you sent <strong>{totalFormatted}</strong> to {PAYEE}.
            {debt>0?' Chat access resumes after we verify your repayment.':' Chat credits are available immediately while we review. If a receipt is rejected, only credits already used become a balance due.'}
            {' '}Your receipt is sent to the administrator in Telegram for review.
          </p>

          <button className="solid" disabled={busy||preparing||!screenshot||!wallet||!!needsTerms&&!agree}>
            {busy ? 'Saving your receipt…' : preparing?'Preparing receipt…':debt>0 ? 'Submit repayment receipt' : 'Submit receipt and start chatting'} <ArrowRight size={16} />
          </button>
          <small className="checkout-submit-note">Keep this page open until the receipt is saved. Your payment status will appear here and in Wallet.</small>

          <p className="care-caption checkout-security-note">
            <ShieldCheck size={14} />
            <span>
              No money is withdrawn automatically. Never share your PIN.{' '}
              <Link href="/terms#payments">Payment terms</Link>
            </span>
          </p>
        </form>
      )}
      {notice && (
        <p className="account-notice" role="alert">
          {notice}
        </p>
      )}
    </section>
  );
}
