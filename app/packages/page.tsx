'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import {
  ArrowDown,
  ArrowRight,
  AudioLines,
  Check,
  MessageCircle,
  Mic,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Page } from '@/components/Shell';
import { usePlatform } from '@/components/Platform';
import PaymentCheckout from '@/components/PaymentCheckout';
import PackageArtwork from '@/components/PackageArtwork';
import { PACKAGE_PRINCIPAL, moneyCents, serviceFee } from '@/lib/payment-policy';

type PackageKind = 'text' | 'voice' | 'comprehensive' | 'combined';

const packages = [
  {
    kind: 'comprehensive',
    title: 'Comprehensive Care.',
    detail: '250 texts + 15 voice min',
    rate: 'Best balance of text & voice',
    note: 'Deep reflective texting with voice notes whenever speaking feels right.',
    icon: Sparkles,
    recommended: true,
  },
  {
    kind: 'combined',
    title: 'A little of both.',
    detail: '100 texts + 60 voice min',
    rate: '3 ETB/text · 12 ETB/voice min',
    note: 'Full flexibility between written thoughts and longer voice conversations.',
    icon: AudioLines,
    recommended: false,
  },
  {
    kind: 'text',
    title: 'Write it out.',
    detail: '100 text messages',
    rate: '3.00 ETB / message',
    note: 'Quiet space to put your thoughts into words at your own rhythm.',
    icon: MessageCircle,
    recommended: false,
  },
  {
    kind: 'voice',
    title: 'Say it your way.',
    detail: '60 voice minutes',
    rate: '12.00 ETB / minute',
    note: 'Send private voice notes billed strictly by the recorded second.',
    icon: Mic,
    recommended: false,
  },
] as const;

function isPackageKind(value: string | null): value is PackageKind {
  return value === 'text' || value === 'voice' || value === 'comprehensive' || value === 'combined';
}

function PackagesInner() {
  const searchParams = useSearchParams();
  const initialKindParam = searchParams.get('kind');
  const initialKind: PackageKind = isPackageKind(initialKindParam) ? initialKindParam : 'comprehensive';
  const [selected, setSelected] = useState<PackageKind>(initialKind);
  const { balance } = usePlatform();
  const credits = balance(0);

  useEffect(() => {
    if (searchParams.get('checkout') === '1') {
      const target = document.getElementById('express-checkout');
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [searchParams]);

  const selectedPkg = packages.find(p => p.kind === selected) || packages[0];
  const selectedTotal = PACKAGE_PRINCIPAL[selected] + serviceFee(PACKAGE_PRINCIPAL[selected]);

  return (
    <Page wide>
      <div className="care-page care-modern packages-modern packages-wide">
        <div className="care-brand-emblem"><Image src="/addis-mark.png" alt="Addis Psychology" width={100} height={100} priority unoptimized/><span>A LITTLE ROOM TO GROW</span></div>
        <header className="care-page-heading packages-hero-heading">
          <div>
            <span className="eyebrow">A LITTLE SUPPORT / AT YOUR PACE</span>
            <h1>More room<br />to talk.</h1>
            <p>Choose your way to connect. One simple purchase, no recurring subscription, works with every approved therapist.</p>
          </div>
          <div className="care-strip packages-balance-pill">
            <div>
              <span className="eyebrow">ALREADY IN YOUR WALLET</span>
              <p>
                <strong>{credits.texts}</strong> texts · <strong>{(credits.voiceSeconds / 60).toFixed(1)}</strong> voice min
              </p>
            </div>
            <Link href="/wallet">
              View wallet <ArrowRight size={15} />
            </Link>
          </div>
        </header>

        <div className="packages-purchase-layout">
          <div className="packages-list-col">
            <div className="package-options" role="group" aria-label="Choose a messaging package">
              {packages.map(({ kind, title, detail, rate, note, recommended }) => {
                const total = PACKAGE_PRINCIPAL[kind] + serviceFee(PACKAGE_PRINCIPAL[kind]);
                const active = selected === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={active}
                    className={`package-option ${recommended ? 'package-recommended' : ''}`}
                    onClick={() => { setSelected(kind); requestAnimationFrame(()=>{ const checkout=document.getElementById('express-checkout'); checkout?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'}); checkout?.focus({preventScroll:true}); }); }}
                  >
                    {recommended && (
                      <span className="package-recommended-badge">★ Recommended</span>
                    )}
                    <span className="package-symbol">
                      <PackageArtwork kind={kind}/>
                    </span>
                    <span className="package-copy">
                      <strong>{title}</strong>
                      <span>{detail}</span>
                      <small>{note}</small>
                    </span>
                    <span className="package-selection" aria-hidden="true">
                      {active && <Check size={15} />}
                    </span>
                    <span className="package-price">
                      <b>{moneyCents(total)}</b>
                      <small>{rate} · 5% fee included</small>
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              className="solid package-continue packages-mobile-jump"
              onClick={() => {
                document.getElementById('express-checkout')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            >
              <span>
                Pay for {selectedPkg.title.replace('.', '')} · {moneyCents(selectedTotal)}
              </span>
              <ArrowDown size={18} />
            </button>

            <article className="live-consultation-package"><span className="eyebrow">LIVE / TOGETHER IN THE MOMENT</span><h2>A voice on the other end.</h2><p>A scheduled 30-minute audio consultation. 30 ETB per minute · 900 ETB per session. Separate from recorded voice notes.</p><p>No online payment at booking. Arrange payment directly with your therapist after confirmation.</p><Link className="solid" href="/therapists?session=live_call">Choose a therapist <ArrowRight size={16}/></Link></article><div className="packages-trust-row">
              <span><ShieldCheck size={15} /> Credits never expire</span>
              <span><Sparkles size={15} /> Replies don’t use your credits</span>
            </div>

            <details className="care-details">
              <summary>Good to know before you buy</summary>
              <p>
                Credits work with any approved therapist. Each text allows up to 2,000 characters; voice notes use
                recorded seconds rounded up once. Replies from your therapist never deduct from your balance.
              </p>
              <p>
                Messages are asynchronous. A package does not guarantee an immediate reply.{' '}
                <Link href="/therapists">Find your therapist first</Link> if you prefer.
              </p>
              <p>
                Unused package value is refundable; the 5% fee is retained.{' '}
                <Link href="/terms#refunds">Read the refund policy</Link>.
              </p>
            </details>

            <p className="care-caption">
              Booking a live 60-minute video or office session? Pay your therapist directly after Addis Psychology
              confirms your request. Messaging packages are separate.
            </p>
          </div>

          <div id="express-checkout" className="packages-checkout-col" tabIndex={-1} aria-label="Package checkout">
            <PaymentCheckout kind={selected} />
          </div>
        </div>
      </div>
    </Page>
  );
}

export default function Packages() {
  return (
    <Suspense>
      <PackagesInner />
    </Suspense>
  );
}
