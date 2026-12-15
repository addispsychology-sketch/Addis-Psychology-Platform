import {Suspense} from 'react';
import {Page} from '@/components/Shell';
import CheckoutContent from '@/components/PackageCheckoutPage';
export default function PackageCheckoutPage(){return <Suspense fallback={<Page><p role="status">Opening checkout…</p></Page>}><CheckoutContent/></Suspense>;}
