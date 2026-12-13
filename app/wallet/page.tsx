'use client';
import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight,
  AudioLines,
  Clock3,
  MessageCircle,
  Mic,
  Plus,
  ReceiptText,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { Modal, Page } from '@/components/Shell';
import { usePlatform } from '@/components/Platform';
import PaymentCheckout from '@/components/PaymentCheckout';
import { authenticatedFetch } from '@/lib/supabase';
import { PACKAGE_PRINCIPAL, moneyCents, refundableCents, serviceFee } from '@/lib/payment-policy';

type PackageKind = 'text' | 'voice' | 'comprehensive' | 'combined';

const QUICK_PACKAGES: {
  kind: PackageKind;
  name: string;
  summary: string;
  icon: typeof Sparkles;
  recommended?: boolean;
}[] = [
  { kind: 'comprehensive', name: 'Comprehensive', summary: '250 texts · 15 min', icon: Sparkles, recommended: true },
  { kind: 'combined', name: 'Text + Voice', summary: '100 texts · 60 min', icon: AudioLines },
  { kind: 'text', name: 'Text Only', summary: '100 messages', icon: MessageCircle },
  { kind: 'voice', name: 'Voice Only', summary: '60 voice min', icon: Mic },
];

export default function WalletPage() {
  const { userId, wallet, refreshWallet, balance } = usePlatform();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [lot, setLot] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('telebirr');
  const [destination, setDestination] = useState('');
  const [quickBuyKind, setQuickBuyKind] = useState<PackageKind | 'debt' | null>(null);

  const credits = balance(0);
  const legacyFunds = wallet?.wallets[0]?.available_cents || 0;
  const debt = Number(wallet?.wallets[0]?.debt_cents||0);
  const payments = [...(wallet?.payment_requests || [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const pending = payments.filter(p => p.status === 'pending');
  const pendingIds=new Set(pending.map(payment=>payment.id));
  const refundableLots = (wallet?.credit_lots || []).filter(x => !pendingIds.has(x.payment_id)&&refundableCents(x) > 0);
  const totalRefund = legacyFunds + refundableLots.reduce((sum, x) => sum + refundableCents(x), 0);
  const selectedLot = refundableLots.find(x => x.id === lot);
  const selectedRefund = selectedLot
    ? refundableCents(selectedLot)
    : Math.min(legacyFunds, Math.max(0, Math.round(Number(amount || 0) * 100) || 0));

  return (
    <Page>
      <div className="care-page care-modern wallet-modern">
        <div className="care-brand-emblem"><Image src="/addis-mark.png" alt="Addis Psychology" width={100} height={100} priority unoptimized/><span>A LITTLE ROOM TO GROW</span></div>
        <header className="care-page-heading">
          <span className="eyebrow">YOUR WALLET / CLEAR AT A GLANCE</span>
          <h1>
            A little peace
            <br />
            of mind.
          </h1>
          <p>Your conversation credits, quick top-ups, and every payment receipt together.</p>
        </header>

        {!userId ? (
          <section className="care-card wallet-empty">
            <Wallet size={36} />
            <h2>Your support stays with you.</h2>
            <p>Sign in to view your remaining credits, top up in seconds, and track every receipt.</p>
            <Link className="solid" href="/account?next=/wallet">
              Open my wallet <ArrowRight size={16} />
            </Link>
          </section>
        ) : (
          <>
            {debt>0&&<section className="care-card wallet-debt" aria-labelledby="wallet-debt-heading">
              <h2 id="wallet-debt-heading">Messaging paused</h2>
              <strong>{moneyCents(-debt)}</strong>
              <p>This is the value of messages used from a receipt we could not verify. You can repay just that amount, or include it with a new package. Messaging reopens when we confirm payment.</p>
              <div className="earnings-actions">
               <button className="solid" type="button" onClick={()=>setQuickBuyKind('debt')}>Repay {moneyCents(debt)}</button>
               <Link href="/packages">Repay and add a package →</Link>
              </div>
            </section>}
            <section className="wallet-balance-card">
              <div className="wallet-card-header">
                <span className="eyebrow">READY WHEN YOU ARE</span>
                {pending.length > 0 ? (
                  <span className="wallet-pill pending">
                    <Clock3 size={12} /> {pending.length} in review
                  </span>
                ) : (
                  <span className="wallet-pill live">Active care balance</span>
                )}
              </div>

              <div className="wallet-credits">
                <div className="wallet-credit-tile">
                  <div className="wallet-credit-icon">
                    <MessageCircle size={22} />
                  </div>
                  <strong>{wallet ? credits.texts : '—'}</strong>
                  <span>text messages</span>
                  <small>Up to 2,000 characters each</small>
                </div>
                <div className="wallet-credit-tile">
                  <div className="wallet-credit-icon">
                    <Mic size={22} />
                  </div>
                  <strong>{wallet ? (credits.voiceSeconds / 60).toFixed(1) : '—'}</strong>
                  <span>voice minutes</span>
                  <small>Billed by recorded second</small>
                </div>
              </div>

              <div className="wallet-balance-actions">
                <button
                  type="button"
                  className="solid"
                  onClick={() => setQuickBuyKind('comprehensive')}
                >
                  <Plus size={16} /> Quick top up
                </button>
                <Link className="outline wallet-chat-btn" href="/chat">
                  Use my credits <ArrowRight size={15} />
                </Link>
                <Link className="wallet-chat-link" href="/packages">
                  Compare all packages →
                </Link>
              </div>
            </section>

            <section className="wallet-quick-section" aria-label="Quick package top up">
              <div className="wallet-quick-head">
                <div>
                  <span className="eyebrow">INSTANT TOP UP</span>
                  <h2>Add credits in one tap.</h2>
                </div>
                <Link href="/packages">Full details →</Link>
              </div>
              <div className="wallet-quick-grid">
                {QUICK_PACKAGES.map(({ kind, name, summary, icon: Icon, recommended }) => {
                  const total = PACKAGE_PRINCIPAL[kind] + serviceFee(PACKAGE_PRINCIPAL[kind]);
                  return (
                    <button
                      key={kind}
                      type="button"
                      className={`wallet-quick-tile ${recommended ? 'recommended' : ''}`}
                      onClick={() => setQuickBuyKind(kind)}
                    >
                      {recommended && <span className="wallet-quick-tag">★ Best value</span>}
                      <span className="wallet-quick-icon">
                        <Icon size={18} />
                      </span>
                      <strong>{name}</strong>
                      <small>{summary}</small>
                      <span className="wallet-quick-price">
                        {moneyCents(total)} <ArrowRight size={14} />
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {!wallet && (
              <p role="status" className="wallet-loading-note">
                Loading your wallet…{' '}
                <button type="button" className="care-back" onClick={() => void refreshWallet()}>
                  Retry
                </button>
              </p>
            )}

            {pending.length > 0 && (
              <div className="care-strip wallet-pending-strip">
                <div>
                  <span className="eyebrow">BEING REVIEWED</span>
                  <p>
                    {pending.length} {pending.length === 1 ? 'transfer is' : 'transfers are'} awaiting verification.
                    Credits appear automatically after approval.
                  </p>
                </div>
              </div>
            )}

            {legacyFunds > 0 && (
              <section className="care-card">
                <span className="eyebrow">EXISTING THERAPY FUNDS</span>
                <h2>{moneyCents(legacyFunds)}</h2>
                <p>You can request a return below. New appointment payments go directly to your therapist.</p>
              </section>
            )}

            <section className="wallet-activity">
              <div className="care-section-heading">
                <h2>Your activity.</h2>
                <ReceiptText size={21} />
              </div>

              {wallet && !payments.length && !wallet.refund_requests.length && (
                <div className="care-empty">
                  <ReceiptText size={30} />
                  <h3>A fresh start.</h3>
                  <p>Your package purchases and credit returns will appear neatly here.</p>
                  <button type="button" className="solid" onClick={() => setQuickBuyKind('comprehensive')}>
                    Buy your first package <ArrowRight size={15} />
                  </button>
                </div>
              )}

              {payments.map(p => (
                <article className="wallet-receipt" key={p.id}>
                  <span className={`receipt-icon ${p.status}`}>
                    <ReceiptText size={19} />
                  </span>
                  <div>
                    <strong>
                      {p.kind === 'debt' ? 'Chat balance repayment' : p.kind === 'wallet'
                        ? 'Previous therapy funds'
                        : p.kind === 'combined'
                        ? 'Text + voice package'
                        : p.kind === 'comprehensive'
                        ? 'Comprehensive Care package'
                        : `${p.kind === 'text' ? 'Text' : 'Voice'} package`}
                    </strong>
                    <small>
                      {new Date(p.created_at).toLocaleDateString('en-GB', {
                        timeZone: 'Africa/Addis_Ababa',
                        day: 'numeric',
                        month: 'short',
                      })}{' '}
                      · {p.method.toUpperCase()}
                    </small>
                    <details>
                      <summary>Receipt details</summary>
                      <p>
                        {p.reference.startsWith('UPLOAD-')
                          ? 'Payment screenshot submitted'
                          : `Reference: ${p.reference}`}
                        <br />
                        Service value: {moneyCents(p.principal_cents)}
                        <br />
                        Service fee: {moneyCents(p.fee_cents)}
                        {!!p.debt_component_cents&&<><br/>Balance repayment: {moneyCents(p.debt_component_cents)}</>}
                      </p>
                    </details>
                  </div>
                  <div className="receipt-end">
                    <strong>{moneyCents(p.principal_cents + p.fee_cents + (p.debt_component_cents||0))}</strong>
                    <span className={`payment-status ${p.status}`}>
                      {p.status === 'pending' ? 'In review' : p.status}
                    </span>
                  </div>
                </article>
              ))}

              {wallet?.refund_requests.map(r => (
                <article className="wallet-receipt" key={r.id}>
                  <span className="receipt-icon">
                    <ReceiptText size={19} />
                  </span>
                  <div>
                    <strong>Return of funds</strong>
                    <small>
                      {r.status === 'paid'
                        ? 'Transfer: ' + r.transfer_reference
                        : 'Target: ' +
                          new Date(r.due_at).toLocaleString('en-GB', { timeZone: 'Africa/Addis_Ababa' }) +
                          ' · Addis time'}
                    </small>
                  </div>
                  <div className="receipt-end">
                    <strong>{moneyCents(r.amount_cents)}</strong>
                    <span className="payment-status">{r.status}</span>
                  </div>
                </article>
              ))}
            </section>

            <details className="care-details">
              <summary>Need to return unused credit?</summary>
              <p>
                Request a return of unused package value or existing therapy funds. The 5% service fee is retained. We
                aim to process eligible returns within 24 hours; bank processing can affect arrival.
              </p>
              <p>
                <strong>Total eligible for refund: {moneyCents(totalRefund)}</strong>
                <br />
                This excludes the non-refundable service fee and refunds already requested.
              </p>
              <form
                onSubmit={async e => {
                  e.preventDefault();
                  if (busy) return;
                  setBusy(true);
                  setNotice('');
                  try {
                    await authenticatedFetch('/api/wallet', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'refund',
                        lotId: lot || null,
                        amount,
                        method,
                        destination,
                      }),
                    });
                    setNotice('Return requested. Track its progress in your activity above.');
                    await refreshWallet();
                  } catch (error) {
                    setNotice(error instanceof Error ? error.message : 'Please try again.');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <label>
                  Return from
                  <select value={lot} onChange={e => setLot(e.target.value)}>
                    <option value="">Existing therapy funds · {moneyCents(legacyFunds)}</option>
                    {refundableLots.map(x => (
                      <option key={x.id} value={x.id}>
                        Package · {x.texts} texts / {(x.voice_seconds / 60).toFixed(1)} minutes ·{' '}
                        {moneyCents(refundableCents(x))}
                      </option>
                    ))}
                  </select>
                </label>
                {!lot && (
                  <label>
                    Amount (ETB)
                    <input inputMode="decimal" required value={amount} onChange={e => setAmount(e.target.value)} />
                  </label>
                )}
                <p role="status">
                  <strong>Estimated refund for this request: {moneyCents(selectedRefund)}</strong>
                  <br />
                  The final amount uses your unused balance when you submit.
                </p>
                <label>
                  Return through
                  <select value={method} onChange={e => setMethod(e.target.value)}>
                    <option value="telebirr">Telebirr</option>
                    <option value="cbe">CBE</option>
                  </select>
                </label>
                <label>
                  Your receiving phone / account number
                  <input
                    required
                    minLength={7}
                    maxLength={30}
                    value={destination}
                    onChange={e => setDestination(e.target.value)}
                  />
                </label>
                <label className="terms-consent">
                  <input type="checkbox" required />
                  <span>
                    I checked my receiving details.{' '}
                    {lot
                      ? 'All unused credits in this package will be removed for a proportional refund.'
                      : 'This amount will be removed from my available funds.'}{' '}
                    The 5% fee is retained.
                  </span>
                </label>
                <button className="outline" disabled={busy}>
                  {busy ? 'Requesting…' : 'Request return of funds'} <ArrowRight size={16} />
                </button>
              </form>
              {notice && (
                <p role="status" className="account-notice">
                  {notice}
                </p>
              )}
            </details>
          </>
        )}

        <div className="care-footnote">
          <strong>Booked sessions are separate.</strong>
          <p>
            Addis Psychology confirms your booking. You pay your therapist directly; messaging packages are paid to
            Dawit Aynalem via Telebirr or CBE.
          </p>
          <Link href="/appointments">My bookings →</Link>
        </div>
      </div>

      {quickBuyKind && (
        <Modal
          title={quickBuyKind==='debt'?'Repay chat balance':'Quick package purchase'}
          close={() => setQuickBuyKind(null)}
        >
          <div className="care-modern wallet-modal-checkout">
            {quickBuyKind!=='debt'&&<div className="wallet-modal-switcher" role="tablist" aria-label="Switch package">
              {QUICK_PACKAGES.map(({ kind, name }) => (
                <button
                  key={kind}
                  type="button"
                  role="tab"
                  aria-selected={quickBuyKind === kind}
                  onClick={() => setQuickBuyKind(kind)}
                >
                  {name}
                </button>
              ))}
            </div>}
            <PaymentCheckout kind={quickBuyKind} returnPath="/wallet" />
          </div>
        </Modal>
      )}
    </Page>
  );
}
