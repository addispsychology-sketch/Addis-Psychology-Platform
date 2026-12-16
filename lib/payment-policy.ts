import { TEXT_RATE, VOICE_MINUTE_RATE } from './commerce';
export const TERMS_VERSION = '2026-10-03.2';
export const PAYMENT_DESTINATIONS = { telebirr: '0990171738', cbe: '1000605180519' } as const;
export const PAYEE = 'Dawit Aynalem';
export const PACKAGE_PRINCIPAL = { text: 100 * TEXT_RATE * 100, voice: 60 * VOICE_MINUTE_RATE * 100, comprehensive: (250 * TEXT_RATE + 15 * VOICE_MINUTE_RATE) * 100, combined: (100 * TEXT_RATE + 60 * VOICE_MINUTE_RATE) * 100,live30:90000,live60:165000 } as const;
export function birrCents(value: unknown) {
 const text = String(value ?? '');
 if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(text)) throw new Error('Enter an amount with at most two decimal places.');
 const [whole, fraction = ''] = text.split('.');
 const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
 if (!Number.isSafeInteger(cents) || cents < 100 || cents > 100000000) throw new Error('Amount must be between 1 and 1,000,000 ETB.');
 return cents;
}
export const serviceFee = (cents: number) => Math.ceil(cents * 5 / 100);
export function refundableCents(lot: { principal_cents: number; texts: number; voice_seconds: number; initial_texts: number; initial_voice_seconds: number;live_seconds?:number;initial_live_seconds?:number }) {
 if(lot.initial_live_seconds)return Math.floor(lot.principal_cents*Number(lot.live_seconds||0)/lot.initial_live_seconds);
 // Keep the purchase-time allocation for older lots; never revalue paid credits.
 const current = lot.principal_cents * 60 === lot.initial_texts * TEXT_RATE * 6000 + lot.initial_voice_seconds * VOICE_MINUTE_RATE * 100;
 const textWeight=current?TEXT_RATE*6000:9000,voiceWeight=current?VOICE_MINUTE_RATE*100:700;
 const initial=lot.initial_texts*textWeight+lot.initial_voice_seconds*voiceWeight;
 return initial>0?Math.floor(lot.principal_cents*(lot.texts*textWeight+lot.voice_seconds*voiceWeight)/initial):0;
}
export const moneyCents = (cents: number) => (cents / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ETB';
export const canCancel = (startsAt: string, now = Date.now()) => Date.parse(startsAt) - now >= 86400000;
