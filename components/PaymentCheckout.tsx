'use client';
/* eslint-disable @next/next/no-img-element -- Receipt previews use temporary local blob URLs before upload. */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ImagePlus,
  Landmark,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { authenticatedFetch } from '@/lib/supabase';
import { usePlatform } from './Platform';
import { PACKAGE_PRINCIPAL, PAYEE, PAYMENT_DESTINATIONS, moneyCents, serviceFee } from '@/lib/payment-policy';

type PackageKind = 'text' | 'voice' | 'comprehensive' | 'combined';
type CheckoutKind = PackageKind | 'debt';

const PACKAGE_META: Record<PackageKind, { label: string; credits: string }> = {
  text: { label: 'Text Package', credits: '100 text messages' },
  voice: { label: 'Voice Package', credits: '60 voice minutes' },
  comprehensive: { label: 'Comprehensive Care', credits: '250 texts + 15 voice min' },
  combined: { label: 'Text + Voice Bundle', credits: '100 texts + 60 voice min' },
};

const MAX_BYTES = 3 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export default function PaymentCheckout({
  kind = 'text',
  returnPath,
  onSuccess,
  onContinue,
}: {
  kind?: CheckoutKind;
  returnPath?: string;
  onSuccess?: (activated: boolean) => void;
  onContinue?: () => void;
}) {
  const { userId, wallet, refreshWallet } = usePlatform();
  const [method, setMethod] = useState<'telebirr' | 'cbe'>('telebirr');
  const [screenshot, setScreenshot] = useState<{ file: File; url: string } | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [submittedResult, setSubmittedResult] = useState<{kind:CheckoutKind;activated:boolean} | null>(null);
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
  const submitted = submittedResult?.kind === kind ? submittedResult : null;
  const alreadyPending = wallet?.payment_requests.some(payment => payment.status==='pending');

  function chooseFile(file: File | null | undefined) {
    setNotice('');
    if (!file) return;
    if (!ALLOWED_TYPES.has(file.type)) {
      setNotice('Please choose a PNG, JPEG, or WebP screenshot image.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setNotice('Screenshot is over 3 MB. Please crop or choose a smaller image.');
      return;
    }
    setScreenshot({ file, url: URL.createObjectURL(file) });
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
    return (
      <section className="care-card payment-success" role="status">
        <div className="payment-success-badge">
          <CheckCircle2 size={32} />
        </div>
        <h2>{submitted.activated ? 'Your credits are ready.' : 'Repayment receipt received.'}</h2>
        <p>
          {submitted.activated
            ? 'You can start messaging now while we verify your transfer. If the receipt is rejected, we remove unused credits and only charge for what you used.'
            : 'Messaging will reopen once we confirm the repayment. Any package included in this transfer will be added at the same time.'}
        </p>
        <div className="payment-success-steps">
          <span className="done"><Check size={13} /> Receipt uploaded</span>
          <span className="active">Transfer in review</span>
        </div>
        <div className="payment-success-actions">
          {submitted.activated&&onContinue?<button type="button" className="solid" onClick={onContinue}>Back to conversation <ArrowRight size={16}/></button>:
          <Link className="solid" href={submitted.activated?(returnPath?.startsWith('/chat')?returnPath:'/chat'):'/wallet'}>
            {submitted.activated ? 'Start chatting' : 'Track in my wallet'} <ArrowRight size={16} />
          </Link>}
          {submitted.activated&&<Link className="outline" href="/wallet">View wallet <ArrowRight size={15} /></Link>}
        </div>
      </section>
    );
  }

  const nextTarget = returnPath || (isRepayment?'/wallet':`/packages?kind=${kind}&checkout=1`);

  return (
    <section className="care-card payment-checkout" aria-label="Express package checkout">
      <div className="checkout-top-header">
        <div>
          <span className="eyebrow">EXPRESS CHECKOUT · {meta.label.toUpperCase()}</span>
          <h2>{isRepayment ? 'Clear your balance' : 'Pay, upload, and start chatting'}</h2>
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
      ) : alreadyPending ? (
        <p role="status">You already have a receipt in review. <Link href="/wallet">View payment status</Link></p>
      ) : isRepayment && debt===0 ? (
        <p role="status">There is no outstanding balance to repay.</p>
      ) : (
        <form
          onSubmit={async e => {
            e.preventDefault();
            if (busy) return;
            setNotice('');
            if (!screenshot) {
              setNotice('Please attach a screenshot of your Telebirr or CBE transfer receipt.');
              return;
            }
            if (screenshot.file.size > MAX_BYTES) {
              setNotice('Choose a payment screenshot under 3 MB.');
              return;
            }
            setBusy(true);
            try {
              const form = new FormData();
              form.set('action', 'payment');
              form.set('kind', kind);
              form.set('method', method);
              form.set('expectedDebt', String(debt));
              form.set('screenshot', screenshot.file);
              const result=await authenticatedFetch('/api/wallet', { method: 'POST', body: form });
              setSubmittedResult({kind,activated:result.activated===true});
              await refreshWallet();
              onSuccess?.(result.activated===true);
            } catch (error) {
              setNotice(error instanceof Error ? error.message : 'Please try again.');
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
            <span className="checkout-step">02 / UPLOAD PAYMENT SCREENSHOT</span>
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
                chooseFile(e.dataTransfer.files?.[0]);
              }}
            >
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                aria-label="Upload payment screenshot"
                onChange={e => {
                  chooseFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              {screenshot ? (
                <div className="checkout-preview">
                  <img src={screenshot.url} alt="Uploaded payment receipt preview" />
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
                  <strong>Tap or drop your receipt screenshot</strong>
                  <small>PNG, JPEG or WebP · Max 3 MB · Show recipient, amount & date</small>
                </div>
              )}
            </label>

            {screenshot && (
              <button
                type="button"
                className="checkout-clear-file"
                onClick={() => setScreenshot(null)}
              >
                <Trash2 size={14} /> Remove screenshot
              </button>
            )}
          </div>

          <p className="checkout-confirmation">
            By submitting you confirm you sent <strong>{totalFormatted}</strong> to {PAYEE}.
            {debt>0?' Chat access resumes after we verify your repayment.':' Chat credits are available immediately while we review. If a receipt is rejected, only credits already used become a balance due.'}
            {' '}Your receipt is sent to the administrator in Telegram for review.
          </p>

          <button className="solid" disabled={busy||!screenshot||!wallet}>
            {busy ? 'Uploading receipt…' : debt>0 ? 'Submit repayment receipt' : 'Submit receipt and unlock credits'} <ArrowRight size={16} />
          </button>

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
