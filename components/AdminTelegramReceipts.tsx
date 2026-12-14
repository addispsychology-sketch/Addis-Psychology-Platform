'use client';
import { useCallback, useEffect, useState } from 'react';
type Receipt = {
    reference: string;
    telegram_id: number;
    package_kind: string | null;
    review_note: string;
    status: string;
    created_at: string;
};
type Request = (init?: RequestInit, secret?: string, path?: string) => Promise<Response>;
export default function AdminTelegramReceipts({ adminRequest }: {
    adminRequest: Request;
}) {
    const [receipts, setReceipts] = useState<Receipt[]>([]), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [proof, setProof] = useState('');
    const load = useCallback(async () => {
        const response = await adminRequest({}, undefined, '/api/admin/telegram-receipts');
        const result = await response.json();
        if (!response.ok)
            throw new Error(result.error || 'Could not load Telegram receipts.');
        setReceipts(result.receipts);
    }, [adminRequest]);
    useEffect(() => { void load().catch(error => setNotice(error.message)); }, [load]);
    return <section className="care-card" style={{ margin: '24px 0', padding: 24 }}>
    <h2>Telegram receipt inbox</h2>
    <p>Files sent for manual review, including PDFs. These files do not grant credits. Package-linked image receipts appear in Payment Requests below.</p>
    <button type="button" className="outline" disabled={busy} onClick={() => void load().catch(error => setNotice(error.message))}>Refresh inbox</button>
    {receipts.length === 0 && <p>No Telegram receipts waiting here.</p>}
    <ul className="earnings-list">{receipts.map(row => <li key={row.reference}>
      <strong>Telegram {row.telegram_id} · {row.package_kind || 'Package unspecified'}</strong>
      <span>{new Date(row.created_at).toLocaleString()} · {row.status}</span><p>{row.review_note}</p>
      <div className="earnings-actions"><button type="button" disabled={busy} onClick={async () => {
                setBusy(true);
                try {
                    const response = await adminRequest({}, undefined, '/api/admin/telegram-receipts?reference=' + row.reference);
                    const result = await response.json();
                    if (!response.ok)
                        throw new Error(result.error);
                    setProof(result.url);
                }
                catch (error) {
                    setNotice(error instanceof Error ? error.message : 'Could not open file.');
                }
                finally {
                    setBusy(false);
                }
            }}>View receipt</button>
      {row.status === 'pending' && <button type="button" disabled={busy} onClick={async () => {
                    setBusy(true);
                    try {
                        const response = await adminRequest({ method: 'POST', body: JSON.stringify({ reference: row.reference, reviewed: true }) }, undefined, '/api/admin/telegram-receipts');
                        if (!response.ok)
                            throw new Error('Could not mark reviewed.');
                        await load();
                    }
                    catch (error) {
                        setNotice(error instanceof Error ? error.message : 'Could not save.');
                    }
                    finally {
                        setBusy(false);
                    }
                }}>Mark reviewed</button>}</div>
    </li>)}</ul>
    {proof && <p><a href={proof} target="_blank" rel="noreferrer">Open private receipt file ↗</a> · Link expires in five minutes.</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
