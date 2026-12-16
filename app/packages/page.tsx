'use client';
import { Suspense, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams,useRouter } from 'next/navigation';
import {
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Headphones,
} from 'lucide-react';
import { Page } from '@/components/Shell';
import { usePlatform } from '@/components/Platform';
import {packageOptions as packages,livePackageOptions,isCheckoutKind,checkoutPath} from '@/lib/packages';
import {useCallAvailability} from '@/lib/useCallAvailability';
import './checkout/checkout.css';
import PackageArtwork from '@/components/PackageArtwork';
import { PACKAGE_PRINCIPAL, moneyCents, serviceFee } from '@/lib/payment-policy';

function PackagesInner() {
  const searchParams = useSearchParams();
  const router=useRouter();
  const initialKindParam = searchParams.get('kind');
  const { balance } = usePlatform();
  const credits = balance(0);
  const callAvailable=useCallAvailability();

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

            <section className="live-packages-section" aria-labelledby="live-packages-heading">
             <header className="live-packages-intro"><Headphones size={32}/><div><span className="eyebrow">LIVE AUDIO / TOGETHER IN THE MOMENT</span><h2 id="live-packages-heading">A voice beside you.</h2><p>Private, real-time audio with your therapist. Agree on a time in chat, then call when you’re both here.</p></div></header>
             <div className="package-options">{livePackageOptions.map(item=>{
              const content=<><span className="package-symbol"><PackageArtwork kind={item.kind}/></span><span className="package-copy"><strong>{item.title}</strong><span>{item.detail}</span><small>{item.note}</small></span><span className="package-selection" aria-hidden="true"><ArrowRight size={15}/></span><span className="package-price"><b>{moneyCents(PACKAGE_PRINCIPAL[item.kind]+serviceFee(PACKAGE_PRINCIPAL[item.kind]))}</b><small>{item.rate} · 5% fee included</small></span></>;
              return callAvailable===true?<Link key={item.kind} className="package-option" href={checkoutPath(item.kind)}>{content}</Link>:<div key={item.kind} className="package-option live-package-disabled" aria-disabled="true">{content}</div>;
             })}</div>
             <p className="live-packages-status" role="status">{callAvailable===true?'Only connected seconds use your balance. Ringing and reconnect gaps use no minutes. Unused minutes stay in Wallet. Calls are not recorded.':'Live-call purchases are not open yet. We’re preparing the audio network; please wait before sending a payment for these packages.'}</p>
             <p className="care-caption">These minutes are separate from recorded voice notes and scheduled video or office appointments. A live-call package does not guarantee that a therapist is immediately available. Each call can last up to 60 minutes.</p>
            </section>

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
