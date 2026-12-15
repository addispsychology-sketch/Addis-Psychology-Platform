import { createHash, randomUUID } from 'node:crypto';
import { after } from 'next/server';
import { authorizeAdmin } from '@/lib/admin-auth';
import { apiError } from '@/lib/server-services';
import { SUPPORT_RECEIPT_BUCKET } from '@/lib/telegram-support-policy';
import { MAX_PROOF_BYTES, PROOF_BUCKET, proofType } from '@/lib/payment-proof';
import { deliverNotifications } from '@/lib/notifications';

const paymentFields='id,user_id,kind,method,status,principal_cents,fee_cents,debt_component_cents,source_telegram_id,proof_path,created_at,bank_reference';
export async function GET(request: Request) {
    try {
        const { db } = await authorizeAdmin(request);
        const params = new URL(request.url).searchParams;
        const reference = params.get('reference'), payment = params.get('payment');
        if (reference || payment) {
            if (reference && !/^[a-f0-9]{24}$/.test(reference) || payment && !/^[a-f0-9-]{36}$/.test(payment)) throw new Error('Invalid receipt reference.');
            const { data, error } = reference
                ? await db.from('telegram_support_receipts').select('proof_path,mime_type').eq('reference', reference!).single()
                : await db.from('payment_requests').select('proof_path').eq('id', payment!).single();
            if (error || !data?.proof_path) throw new Error('Receipt file unavailable.');
            const signed = await db.storage.from(reference ? SUPPORT_RECEIPT_BUCKET : PROOF_BUCKET).createSignedUrl(data.proof_path, 300);
            if (signed.error) throw signed.error;
            const metadata=payment?await db.storage.from(PROOF_BUCKET).info(data.proof_path):null;
            return Response.json({ url: signed.data.signedUrl, mimeType: 'mime_type' in data ? data.mime_type : metadata?.data?.contentType||null }, { headers: { 'Cache-Control': 'no-store' } });
        }
        const [inbox, payments, accounts] = await Promise.all([
            db.from('telegram_support_receipts').select('reference,telegram_id,package_kind,review_note,status,created_at,payment_id,mime_type').order('created_at', { ascending: false }).limit(200),
            db.from('payment_requests').select(paymentFields).not('proof_path','is',null).order('created_at', { ascending: false }).limit(200),
            db.from('telegram_accounts').select('telegram_id,user_id').limit(1000),
        ]);
        if (inbox.error || payments.error || accounts.error) throw new Error('Could not load receipt inbox.');
        const linkedIds = (inbox.data || []).map(row => row.payment_id).filter((id): id is string => !!id);
        const older = linkedIds.length ? await db.from('payment_requests').select(paymentFields).in('id',linkedIds) : { data: [], error: null };
        if (older.error) throw older.error;
        const paymentMap = new Map([...(payments.data || []),...(older.data || [])].map(row => [row.id,row]));
        const receiptPayments = new Set(linkedIds);
        const accountMap = new Map((accounts.data || []).map(row => [String(row.telegram_id), row.user_id]));
        const receipts = [
            ...(inbox.data || []).map(row => ({...row, id: row.reference, user_id: accountMap.get(String(row.telegram_id)) || null, payment: row.payment_id ? paymentMap.get(row.payment_id) || null : null})),
            ...(payments.data || []).filter(row => !receiptPayments.has(row.id)).map(row => ({id:row.id,reference:null,telegram_id:row.source_telegram_id || (accounts.data || []).find(account => account.user_id===row.user_id)?.telegram_id || null,package_kind:row.kind,review_note:'Submitted through package checkout',status:row.status,created_at:row.created_at,user_id:row.user_id,payment:row,mime_type:null})),
        ].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
        return Response.json({ receipts }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
    try {
        const { db, user } = await authorizeAdmin(request);
        const input = await request.json();
        if (typeof input.reference !== 'string' || !/^[a-f0-9]{24}$/.test(input.reference)) throw new Error('Choose a receipt.');
        if (input.action === 'archive') {
            const {data,error}=await db.from('telegram_support_receipts').update({status:'reviewed',reviewed_at:new Date().toISOString()}).eq('reference',input.reference).is('payment_id',null).eq('status','pending').select('reference');
            if(error || !data?.length) throw new Error('Receipt changed. Refresh the inbox.');
            await db.from('admin_audit').insert({actor:user.id,action:'archive support receipt',target:input.reference}).throwOnError();
            return Response.json({ok:true});
        }
        if (input.action !== 'link' || !['text','voice','combined','comprehensive'].includes(input.kind) || !['telebirr','cbe'].includes(input.method)) throw new Error('Choose the package and transfer method.');
        const {data:receipt,error}=await db.from('telegram_support_receipts').select('telegram_id,proof_path,payment_id').eq('reference',input.reference).single();
        if(error || !receipt) throw new Error('Receipt unavailable.');
        if(receipt.payment_id) return Response.json({ok:true,paymentId:receipt.payment_id});
        const {data:account,error:accountError}=await db.from('telegram_accounts').select('user_id').eq('telegram_id',receipt.telegram_id).maybeSingle();
        if(accountError || !account) throw new Error('Ask this client to sign in with Telegram first so credits reach their own wallet.');
        const download=await db.storage.from(SUPPORT_RECEIPT_BUCKET).download(receipt.proof_path);
        if(download.error || !download.data || download.data.size>MAX_PROOF_BYTES) throw new Error('Receipt file unavailable.');
        const bytes=Buffer.from(await download.data.arrayBuffer());
        const type=bytes.subarray(0,5).toString()==='%PDF-'?'application/pdf':proofType(bytes);
        const hash=createHash('sha256').update(bytes).digest('hex');
        const receiptId=randomUUID(), path=account.user_id+'/'+receiptId;
        const upload=await db.storage.from(PROOF_BUCKET).upload(path,bytes,{contentType:type,upsert:false});
        if(upload.error) throw new Error('Could not prepare the receipt for payment review.');
        const result=await db.rpc('link_telegram_support_payment',{receipt_reference:input.reference,purchase_kind:input.kind,payment_method:input.method,storage_path:path,image_hash:hash,receipt_id:receiptId});
        if(result.error || result.data!==receiptId) await db.storage.from(PROOF_BUCKET).remove([path]);
        if(result.error) throw new Error(result.error.code==='23505'?'This receipt is already submitted for payment review. Check existing requests.':result.error.message);
        await db.from('admin_audit').insert({actor:user.id,action:'link support payment',target:input.reference}).throwOnError();
        after(()=>deliverNotifications().then(()=>{}).catch(()=>{}));
        return Response.json({ok:true,paymentId:result.data});
    } catch (error) { return apiError(error); }
}
