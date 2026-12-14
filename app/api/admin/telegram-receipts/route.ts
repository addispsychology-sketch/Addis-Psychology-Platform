import { authorizeAdmin } from '@/lib/admin-auth';
import { apiError } from '@/lib/server-services';
import { SUPPORT_RECEIPT_BUCKET } from '@/lib/telegram-support-policy';
export async function GET(request: Request) {
    try {
        const { db } = await authorizeAdmin(request);
        const reference = new URL(request.url).searchParams.get('reference');
        if (reference) {
            if (!/^[a-f0-9]{24}$/.test(reference))
                throw new Error('Invalid receipt reference.');
            const { data, error } = await db.from('telegram_support_receipts').select('proof_path').eq('reference', reference).single();
            if (error)
                throw error;
            const signed = await db.storage.from(SUPPORT_RECEIPT_BUCKET).createSignedUrl(data.proof_path, 300);
            if (signed.error)
                throw signed.error;
            return Response.json({ url: signed.data.signedUrl }, { headers: { 'Cache-Control': 'no-store' } });
        }
        const { data, error } = await db.from('telegram_support_receipts').select('reference,telegram_id,package_kind,review_note,status,created_at').order('created_at', { ascending: false }).limit(100);
        if (error)
            throw error;
        return Response.json({ receipts: data }, { headers: { 'Cache-Control': 'no-store' } });
    }
    catch (error) {
        return apiError(error);
    }
}
export async function POST(request: Request) {
    try {
        const { db } = await authorizeAdmin(request);
        const input = await request.json();
        if (typeof input.reference !== 'string' || !/^[a-f0-9]{24}$/.test(input.reference) || input.reviewed !== true)
            throw new Error('Choose a receipt to mark reviewed.');
        await db.from('telegram_support_receipts').update({ status: 'reviewed', reviewed_at: new Date().toISOString() }).eq('reference', input.reference).throwOnError();
        return Response.json({ ok: true });
    }
    catch (error) {
        return apiError(error);
    }
}
