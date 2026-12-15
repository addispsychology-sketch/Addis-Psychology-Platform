'use client';
import {Suspense} from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {useRouter,useSearchParams} from 'next/navigation';
import {ArrowLeft,ShieldCheck,MessageCircle,ReceiptText} from 'lucide-react';
import {Page} from '@/components/Shell';
import PaymentCheckout from '@/components/PaymentCheckout';
import PackageArtwork from '@/components/PackageArtwork';
import {packageOptions,isCheckoutKind,checkoutPath} from '@/lib/packages';
import './checkout.css';

export function CheckoutContent(){
 const params=useSearchParams(),router=useRouter();
 const kind=params.get('kind')||'comprehensive';
 if(!isCheckoutKind(kind))return <Page><div className="care-page care-modern"><h1>Choose your package.</h1><p>This package link is unavailable.</p><Link href="/packages">View all packages →</Link></div></Page>;
 const item=packageOptions.find(item=>item.kind===kind);
 return <Page wide><div className="care-page care-modern packages-modern package-checkout-page">
  <Link href="/packages" className="checkout-back"><ArrowLeft size={16}/>All packages</Link>
  <div className="checkout-page-layout"><aside className="checkout-package-summary">
   <Image src="/addis-mark.png" alt="Addis Psychology" width={66} height={66} priority unoptimized/>
   <span className="eyebrow">YOUR NEXT STEP / A LITTLE ROOM TO TALK</span>
   <div className="checkout-package-art">{kind==='debt'?<ShieldCheck size={70}/>:<PackageArtwork kind={kind}/>}</div>
   <h1>{item?.title||'A fresh start.'}</h1><p className="checkout-package-credits">{item?.detail||'Repay your outstanding chat balance'}</p><p>{item?.note||'Clear the amount owed to restore messaging after your transfer is verified.'}</p>
   <ol className="checkout-page-steps"><li><span>01</span>Choose Telebirr or CBE</li><li><span>02</span>Transfer, then attach your receipt</li><li><span>03</span>{kind==='debt'?'Track your repayment':'Start your conversation'}</li></ol>
   <div className="checkout-page-promise"><MessageCircle size={20}/><p>{kind==='debt'?'Your repayment status is saved in Wallet. Messaging resumes once the transfer is verified.':'New package credits are available as soon as your receipt is successfully submitted. You can chat while we verify the transfer.'}</p></div>
   <Link href="/wallet"><ReceiptText size={16}/>My payments & wallet →</Link>
  </aside><div className="checkout-page-payment"><PaymentCheckout key={kind} kind={kind} receiptId={params.get('receipt')||undefined} onReceiptSaved={id=>router.replace(checkoutPath(kind)+'&receipt='+encodeURIComponent(id),{scroll:false})}/></div></div>
 </div></Page>;
}
export default function PackageCheckoutPage(){return <Suspense fallback={<Page><p role="status">Opening checkout…</p></Page>}><CheckoutContent/></Suspense>;}
