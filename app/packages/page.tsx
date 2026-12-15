'use client';
import { Suspense, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams,useRouter } from 'next/navigation';
import {
  ArrowRight,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Page } from '@/components/Shell';
import { usePlatform } from '@/components/Platform';
import {packageOptions as packages,isCheckoutKind,checkoutPath} from '@/lib/packages';
import './checkout/checkout.css';
import PackageArtwork from '@/components/PackageArtwork';
import { PACKAGE_PRINCIPAL, moneyCents, serviceFee } from '@/lib/payment-policy';

function PackagesInner() {
  const searchParams = useSearchParams();
  const router=useRouter();
  const initialKindParam = searchParams.get('kind');
  const { balance } = usePlatform();
  const credits = balance(0);

  useEffect(() => {
    if (searchParams.get('checkout') === '1') {
      router.replace(checkoutPath(isCheckoutKind(initialKindParam)?initialKindParam:'comprehensive'));
    }
  }, [searchParams,router,initialKindParam]);


  return (
    <Page wide>
      <div className="care-page care-modern packages-modern packages-wide packages-index">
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
                return (
                  <Link
                    key={kind}
                    href={checkoutPath(kind)}
                    className={`package-option ${recommended ? 'package-recommended' : ''}`}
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
                      <ArrowRight size={15} />
                    </span>
                    <span className="package-price">
                      <b>{moneyCents(total)}</b>
                      <small>{rate} · 5% fee included</small>
                    </span>
                  </Link>
                );
              })}
            </div>


            <div className="packages-trust-row">
              <span><Sparkles size={15} /> Start chatting while we verify your receipt</span>
              <span><ShieldCheck size={15} /> Credits never expire</span>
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
