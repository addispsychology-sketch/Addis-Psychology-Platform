import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { after } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { telegram, telegramSession, miniLink } from './telegram-server';
import { siteUrl } from './server-services';
import { supportHtml } from './telegram-text';
import { localize, packageLines, PACKAGE_LABELS, type PackageKind, type SupportLanguage } from './telegram-support-policy';
import { dateKey, shiftDate } from './calendar';
import { availableBookingSlots } from './booking-slots';
import { normalizePhone, validateBooking } from './booking-validation';
import { discountedPrice } from './commerce';
import { TERMS_VERSION, moneyCents } from './payment-policy';
import { deliverNotifications } from './notifications';
export type CareFlow = {
    token: string;
    step: 'directory' | 'packages' | 'medium' | 'day' | 'time' | 'name' | 'phone' | 'confirm' | 'purchase';
    therapist?: number;
    medium?: 'online' | 'inperson';
    day?: string;
    time?: string;
    name?: string;
    phone?: string;
    kind?: PackageKind;
    method?: 'telebirr' | 'cbe';
    offset?: number;
    expiresAt: number;
};
export type CareContext = {
    db: SupabaseClient;
    connection: string;
    peer: number;
    clientName?: string;
    language: SupportLanguage;
    flow: CareFlow | null;
};
type Action = {
    text: string;
    value?: string;
    path?: string;
};
const languages = (lang: SupportLanguage) => (en: string, am: string) => localize(lang, en, am);
const newFlow = (step: CareFlow['step']): CareFlow => ({ token: randomUUID().replaceAll('-', '').slice(0, 16), step, expiresAt: Date.now() + 2 * 60 * 60 * 1000 });
const clock = (time: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Addis_Ababa', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date('2030-01-01T' + time + ':00+03:00'));
export async function sendCareMessage(ctx: CareContext, text: string, actions: Action[][] = [], photo?: string) {
    const rows = actions.map(row => row.map(action => action.value
        ? { text: action.text, callback_data: `care:${ctx.flow?.token}:${action.value}` }
        : { text: action.text, url: action.path?.startsWith('https://') ? action.path : miniLink(action.path || '/') }));
    const base = { business_connection_id: ctx.connection, chat_id: ctx.peer, parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } };
    if (photo && text.length < 950) {
        try {
            return await telegram('sendPhoto', { ...base, photo, caption: supportHtml(text) });
        }
        catch { /* A profile image failure still leaves the client with a usable card. */ }
    }
    return telegram('sendMessage', { ...base, text: supportHtml(text), link_preview_options: { is_disabled: true } });
}
async function practice(ctx: CareContext, id: number) {
    const { data, error } = await ctx.db.from('practitioners').select('id,user_id,profile,settings,last_seen_at').eq('approved', true).eq('id', id).maybeSingle();
    if (error)
        throw error;
    return data;
}
function profilePhoto(settings: Record<string, unknown> | null) {
    try {
        const url = new URL(String(settings?.photo || ''));
        const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://invalid.local').hostname;
        return url.protocol === 'https:' && url.hostname === host && url.pathname.startsWith('/storage/v1/object/public/profile-photos/') ? url.href : undefined;
    }
    catch {
        return undefined;
    }
}
export async function careDirectoryFacts(ctx:CareContext) {
    const {data,error}=await ctx.db.from('practitioners').select('id,profile,settings,last_seen_at').eq('approved',true).order('id').limit(100);
    if(error)throw error;
    return (data||[]).map(p=>({id:p.id,name:String(p.profile?.name||'').slice(0,90),gender:p.profile?.gender||'Unspecified',
        languages:p.profile?.languages||[],specialties:p.profile?.specialties||[],
        onlineNow:p.settings?.presence==='available'&&!!p.last_seen_at&&Date.now()-Date.parse(p.last_seen_at)<120000,
        onlineRateETB:discountedPrice(Number(p.settings?.online??p.profile?.priceOnline??1200),Number(p.settings?.discount||0)),
        inpersonRateETB:discountedPrice(Number(p.settings?.inperson??p.profile?.priceInPerson??1600),Number(p.settings?.discount||0)),
    }));
}
export async function beginCareBooking(ctx:CareContext,therapist:number,medium?:'online'|'inperson') {
    const p=await practice(ctx,therapist);
    if(!p)throw new Error('This therapist is unavailable.');
    const flow={...newFlow(medium?'day':'directory'),therapist,medium};
    if(medium)return bookingDays(ctx,flow);
    return (await handleCareFlow({...ctx,flow},'',`care:${flow.token}:book:${therapist}`)).flow;
}
export async function showTherapistCards(ctx: CareContext, onlineOnly: boolean, offset = 0,languageFilter?:string,genderFilter?:'Female'|'Male') {
    const t = languages(ctx.language);
    const { data, error } = await ctx.db.from('practitioners').select('id,profile,settings,last_seen_at').eq('approved', true).order('id').limit(100);
    if (error)
        throw error;
    const online = (p: NonNullable<typeof data>[number]) => p.settings?.presence === 'available' && !!p.last_seen_at && Date.now() - Date.parse(p.last_seen_at) < 120000;
    const people = (data || []).filter(p => (!onlineOnly || online(p))&&(!genderFilter||p.profile?.gender===genderFilter)&&(!languageFilter||p.profile?.languages?.some?.((language:unknown)=>typeof language==='string'&&language.toLowerCase()===languageFilter.toLowerCase()))).sort((a, b) => Number(online(b)) - Number(online(a)));
    const flow = newFlow('directory');
    flow.offset = offset;
    const next = { ...ctx, flow };
    if (!people.length) {
        await sendCareMessage(next, t(genderFilter||languageFilter?'There isn’t a listed therapist matching that preference right now. You can browse everyone if you’d like.':'No therapist is showing as online just now. You can still request a session or leave a message.', 'የሚፈልጉትን መስፈርት የሚያሟላ ባለሙያ አሁን አልተገኘም። ሁሉንም ባለሙያዎች መመልከት ይችላሉ።'), [[{ text: t('Browse therapists', 'ባለሙያዎችን ይመልከቱ'), value: 'browse:0' }]]);
        return flow;
    }
    for (const p of people.slice(offset, offset + 3)) {
        const profile = p.profile || {}, settings = p.settings || {};
        const rate = (key: 'online' | 'inperson', fallback: string) => Number(settings[key] ?? profile[fallback] ?? 0);
        const caption = `**${String(profile.name || 'Therapist').slice(0, 90)}**\n${String(profile.title || '').slice(0, 80)}\n\n${(profile.specialties || []).slice(0, 3).join(' · ')}\n${(profile.languages || []).join(' · ')}\n\n${t('Online session', 'የኦንላይን ቀጠሮ')} · ${moneyCents(discountedPrice(rate('online', 'priceOnline'), Number(settings.discount || 0)) * 100)}\n${t('In person', 'በአካል')} · ${moneyCents(discountedPrice(rate('inperson', 'priceInPerson'), Number(settings.discount || 0)) * 100)}\n*${online(p) ? t('Online now · reply times may vary', 'አሁን በመስመር ላይ') : t('Offline · you can leave a message', 'ከመስመር ውጭ · መልዕክት መተው ይችላሉ')}*`;
        await sendCareMessage(next, caption, [[{ text: t('📅 Book here', '📅 እዚህ ቀጠሮ ይያዙ'), value: `book:${p.id}` }, { text: t('💬 Chat', '💬 ውይይት'), path: `/chat?therapist=${p.id}` }], [{ text: t('About this therapist', 'ስለ ባለሙያው'), value: `bio:${p.id}` }]], profilePhoto(settings));
    }
    if (offset + 3 < people.length)
        await sendCareMessage(next, t('Want to see a few more?', 'ተጨማሪ ማየት ይፈልጋሉ?'), [[{ text: t('More therapists', 'ተጨማሪ ባለሙያዎች'), value: `browse:${offset + 3}` }]]);
    return flow;
}
export async function showPackageCards(ctx: CareContext, kind?: PackageKind | null) {
    const t = languages(ctx.language);
    const flow = newFlow('packages');
    const kinds = kind ? [kind] : ['text', 'voice', 'combined', 'comprehensive'] as PackageKind[];
    const caption = t('**A little support, your way 🌿**\nChoose what fits your rhythm. These ETB totals include the 5% service fee.', '**በሚመችዎት መንገድ ድጋፍ ያግኙ 🌿**\nየሚመችዎትን ፓኬጅ ይምረጡ። ዋጋዎቹ 5% ክፍያን ያካትታሉ።') + '\n\n' + kinds.map(k => packageLines(ctx.language, k)).join('\n\n');
    await sendCareMessage({ ...ctx, flow }, caption, kinds.map(k => [{ text: PACKAGE_LABELS[k], value: `pack:${k}` }]), siteUrl('/telegram-packages.png'));
    return flow;
}
export async function telegramAccountActive(db:SupabaseClient,userID:string) {
    const {data,error}=await db.from('account_status').select('status').eq('user_id',userID).maybeSingle();
    if(error)throw error;
    return !data||data.status==='active';
}
async function account(ctx: CareContext, name: string, create = false) {
    const lookup = () => ctx.db.from('telegram_accounts').select('user_id,verified_phone').eq('telegram_id', ctx.peer).maybeSingle();
    let found = await lookup();
    if (found.error)
        throw found.error;
    if (!found.data && create) {
        await telegramSession({ id: ctx.peer, name }, undefined, true);
        found = await lookup();
    }
    if(found.data&&!await telegramAccountActive(ctx.db,found.data.user_id))return null;
    return found.data;
}
export async function telegramWallet(ctx: CareContext) {
    const t = languages(ctx.language);
    const linked = await account(ctx, '');
    if (!linked)
        return t('I can look up your balance once this Telegram account is linked to Addis. Open Account and sign in with this same Telegram account.', 'በዚህ የቴሌግራም መለያ ወደ አዲስ ከገቡ ቀሪ ሂሳብዎን ማየት እችላለሁ።');
    const [wallet, lots] = await Promise.all([ctx.db.from('wallets').select('debt_cents').eq('user_id', linked.user_id).maybeSingle(),
        ctx.db.from('credit_lots').select('texts,voice_seconds,payment_requests!inner(status,provisional)').eq('user_id', linked.user_id)]);
    if (wallet.error || lots.error)
        throw new Error('Wallet is temporarily unavailable.');
    const usable = (lots.data || []).filter(l => { const p = l.payment_requests as unknown as {
        status: string;
        provisional: boolean;
    }; return p.status === 'approved' || p.status === 'pending' && p.provisional; });
    const texts = usable.reduce((sum, row) => sum + Number(row.texts), 0), seconds = usable.reduce((sum, row) => sum + Number(row.voice_seconds), 0);
    return `**${t('Your Addis wallet', 'የአዲስ ቀሪ ሂሳብዎ')}**\n${texts} ${t('texts', 'የጽሑፍ መልዕክቶች')} · ${Math.floor(seconds / 60)}m ${seconds % 60}s ${t('voice notes', 'የድምጽ መልዕክቶች')}${Number(wallet.data?.debt_cents) > 0 ? '\n' + t('Messaging is paused until this balance is repaid: ', 'ይህ ቀሪ ክፍያ እስኪከፈል ውይይት ቆሟል፦ ') + moneyCents(Number(wallet.data?.debt_cents)) : ''}`;
}
async function bookingDays(ctx: CareContext, flow: CareFlow, offset = 0) {
    const t = languages(ctx.language), p = await practice(ctx, flow.therapist!);
    if (!p)
        throw new Error('This therapist is no longer available.');
    const conf = p.settings || {};
    const start = shiftDate(dateKey(), offset);
    const { data, error } = await ctx.db.from('appointments').select('therapist_id,starts_at,status').eq('therapist_id', p.id).neq('status', 'cancelled').gte('starts_at', start + 'T00:00:00+03:00').lt('starts_at', shiftDate(start, 14) + 'T00:00:00+03:00');
    if (error)
        throw error;
    const booked = (data || []).map(a => { const local = new Date(Date.parse(a.starts_at) + 10800000).toISOString(); return { therapist: p.id, date: local.slice(0, 10), time: local.slice(11, 16), status: a.status }; });
    const schedule = { days: conf.days || [1, 2, 3, 4, 5], start: conf.start || '09:00', end: conf.end || '17:00' };
    const days = Array.from({ length: 14 }, (_, i) => shiftDate(start, i)).filter(day => availableBookingSlots(p.id, day, schedule, booked).length).slice(0, 7);
    const next = { ...flow, step: 'day' as const, offset };
    await sendCareMessage({ ...ctx, flow: next }, t('**Choose a day**\nLet’s find a time that works. All times are Addis Ababa time.', '**ቀን ይምረጡ**\nየሚመችዎትን ሰዓት እንፈልግ። ሰዓቶች በአዲስ አበባ አቆጣጠር ናቸው።'), [
        ...days.map(day => [{ text: new Intl.DateTimeFormat(ctx.language === 'am' ? 'am-ET' : 'en-GB', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'Africa/Addis_Ababa' }).format(new Date(day + 'T12:00:00+03:00')), value: `day:${day}` }]),
        ...(offset < 42 ? [[{ text: t('Later dates →', 'ቀጣይ ቀናት →'), value: `later:${offset + 14}` }]] : []), [{ text: t('Cancel', 'ሰርዝ'), value: 'cancel' }],
    ]);
    return next;
}
export async function handleCareFlow(ctx: CareContext, text: string, callback?: string): Promise<{
    flow: CareFlow | null;
    handled: boolean;
}> {
    const t = languages(ctx.language);
    let flow = ctx.flow;
    const send = (value: string, rows: Action[][] = []) => sendCareMessage({ ...ctx, flow }, value, rows);
    let command = '', value = '';
    if (callback) {
        const [prefix, token, action, ...rest] = callback.split(':');
        if (prefix !== 'care' || !flow || token !== flow.token || flow.expiresAt < Date.now()) {
            await send(t('That choice belongs to an earlier step. Ask me for therapists or packages to start again.', 'ይህ ምርጫ ከቀደመው እርምጃ ነው። እንደገና ለመጀመር ስለ ባለሙያዎች ወይም ፓኬጆች ይጠይቁ።'));
            return { flow, handled: true };
        }
        command = action;
        value = rest.join(':');
    }
    if (command === 'cancel' || /^(?:cancel|stop booking|ሰርዝ)$/iu.test(text)) {
        await send(t('All good, I’ve closed this step. What would you like help with?', 'እሺ፣ ይህን እርምጃ ዘግቻለሁ። ሌላ በምን ልርዳዎት?'));
        return { flow: null, handled: true };
    }
    if (flow && flow.expiresAt < Date.now()) {
        await send(t('This step expired. Ask for therapists or packages to start again.', 'ይህ እርምጃ ጊዜው አልፏል። እንደገና ይጀምሩ።'));
        return { flow: null, handled: true };
    }
    if (command === 'browse')
        return { flow: await showTherapistCards(ctx, false, Math.max(0, Math.min(99, Number(value) || 0))), handled: true };
    if (command === 'bio') {
        const p = await practice(ctx, Number(value));
        await send(p ? `**${p.profile?.name}**\n\n${String(p.profile?.bio || '').slice(0, 700)}` : t('This profile is unavailable.', 'ይህ መገለጫ አይገኝም።'));
        return { flow, handled: true };
    }
    if (command === 'book') {
        const p = await practice(ctx, Number(value));
        if (!p)
            throw new Error('This therapist is unavailable.');
        flow = { ...newFlow('medium'), therapist: p.id };
        await send(`**${t('Let’s book with', 'ቀጠሮ እንያዝ ከ')} ${p.profile?.name}**\n${t('Would you prefer online or in person?', 'በኦንላይን ወይስ በአካል ይፈልጋሉ?')}`, [[{ text: t('Online', 'በኦንላይን'), value: 'medium:online' }, { text: t('In person', 'በአካል'), value: 'medium:inperson' }], [{ text: t('Cancel', 'ሰርዝ'), value: 'cancel' }]]);
        return { flow, handled: true };
    }
    if (command === 'pack' && ['text', 'voice', 'combined', 'comprehensive'].includes(value)) {
        flow = { ...newFlow('purchase'), kind: value as PackageKind };
        await send(`**${PACKAGE_LABELS[flow.kind!]}**\n${packageLines(ctx.language, flow.kind)}\n\n${t('Checkout shows Telebirr and CBE instructions. Use this same Telegram account so credits go to your wallet. If you already paid, choose the method below and send your receipt here.', 'Checkout የቴሌብርና CBE መመሪያዎችን ያሳያል። ክሬዲቶች ወደ መለያዎ እንዲገቡ በዚሁ ቴሌግራም ይግቡ። አስቀድመው ከከፈሉ ዘዴውን ይምረጡና ደረሰኝዎን ይላኩ።')}`, [[{ text: t('Open checkout', 'Checkout ይክፈቱ'), path: `/packages?kind=${flow.kind}&checkout=1` }], [{ text: t('Paid with Telebirr', 'በቴሌብር ከፍያለሁ'), value: 'method:telebirr' }, { text: t('Paid with CBE', 'በCBE ከፍያለሁ'), value: 'method:cbe' }]]);
        return { flow, handled: true };
    }
    if (command === 'method' && flow?.step === 'purchase' && ['telebirr', 'cbe'].includes(value)) {
        flow = { ...flow, method: value as 'telebirr' | 'cbe' };
        await send(t('Before attaching your receipt, please read the client terms and confirm you’re 18+. This links the purchase to your Telegram account.', 'ደረሰኝ ከመላክዎ በፊት የደንበኛ ውሎችን ያንብቡና 18 ዓመት እንደሞላዎት ያረጋግጡ።'), [[{ text: t('Read client terms', 'የደንበኛ ውሎች'), path: siteUrl('/terms') }], [{ text: t('I’m 18+ and accept the terms', '18 ዓመት ሞልቶኛል፣ በውሎቹ ተስማምቻለሁ'), value: 'accept:purchase' }]]);
        return { flow, handled: true };
    }
    if (command === 'accept' && value === 'purchase' && flow?.step === 'purchase' && flow.method) {
        const linked = await account(ctx, ctx.clientName || 'Telegram client', true);
        if (!linked) {
            await send(t('This account can’t continue right now. Reply PERSON so our team can help.', 'ይህ መለያ አሁን መቀጠል አይችልም። ለእርዳታ ሰው ብለው ይጠይቁ።'));
            return {flow:null,handled:true};
        }
        await ctx.db.from('terms_acceptances').upsert({ user_id: linked.user_id, audience: 'client', version: TERMS_VERSION }, { onConflict: 'user_id,audience,version', ignoreDuplicates: true }).throwOnError();
        await send(t('You’re ready 🌿 Send a clear JPG, PNG or WebP receipt up to 3 MB. If it’s accepted for review, provisional credits can start right away. Our team verifies the transfer; an unverified receipt can pause messaging and leave a balance due for credits used.', 'ተዘጋጅተዋል 🌿 እስከ 3 ሜባ የሆነ ግልጽ JPG፣ PNG ወይም WebP ደረሰኝ ይላኩ። ለምርመራ ሲቀበል ጊዜያዊ ክሬዲት ሊያገኙ ይችላሉ። ዝውውሩ ካልተረጋገጠ ውይይት ሊቆምና ለተጠቀሙት ክሬዲት ክፍያ ሊኖር ይችላል።'));
        return { flow, handled: true };
    }
    if (command === 'medium' && flow?.step === 'medium' && (value === 'online' || value === 'inperson'))
        return { flow: await bookingDays(ctx, { ...flow, medium: value }), handled: true };
    if (command === 'later' && flow?.step === 'day')
        return { flow: await bookingDays(ctx, flow, Math.max(0, Math.min(42, Number(value) || 0))), handled: true };
    if (command === 'day' && flow?.step === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const p = await practice(ctx, flow.therapist!);
        if (!p)
            throw new Error('Therapist unavailable.');
        const { data, error } = await ctx.db.from('appointments').select('starts_at,status').eq('therapist_id', p.id).neq('status', 'cancelled').gte('starts_at', value + 'T00:00:00+03:00').lt('starts_at', shiftDate(value, 1) + 'T00:00:00+03:00');
        if (error)
            throw error;
        const conf = p.settings || {};
        const booked = (data || []).map(a => ({ therapist: p.id, date: value, time: new Date(Date.parse(a.starts_at) + 10800000).toISOString().slice(11, 16), status: a.status }));
        const times = availableBookingSlots(p.id, value, { days: conf.days || [1, 2, 3, 4, 5], start: conf.start || '09:00', end: conf.end || '17:00' }, booked);
        flow = { ...flow, step: 'time', day: value };
        await send('**' + t('Choose a time', 'ሰዓት ይምረጡ') + '**\n' + value + ' · ' + t('Addis Ababa time', 'የአዲስ አበባ ሰዓት'), times.map(time => [{ text: clock(time), value: `time:${time}` }]).concat([[{ text: t('Other dates', 'ሌላ ቀን'), value: 'dates' }]]));
        return { flow, handled: true };
    }
    if (command === 'dates' && flow?.therapist && flow.medium)
        return { flow: await bookingDays(ctx, flow), handled: true };
    if (command === 'time' && flow?.step === 'time' && /^\d{2}:00$/.test(value)) {
        flow = { ...flow, step: 'name', time: value };
        await send(t('Lovely. What name should we put on your booking?', 'እሺ። ቀጠሮዎን በማን ስም እንያዝ?'));
        return { flow, handled: true };
    }
    if (!callback && flow?.step === 'name') {
        if (text.length < 2 || text.length > 100) {
            await send(t('Please send your name in 2–100 characters.', 'እባክዎ ስምዎን በ2–100 ፊደላት ይላኩ።'));
            return { flow, handled: true };
        }
        flow = { ...flow, step: 'phone', name: text };
        await send(t('And your phone number? We’ll share your name and number with the therapist for this booking. You can type CANCEL to stop.', 'ስልክ ቁጥርዎን ይላኩ። ስምዎንና ስልክዎን ለዚህ ቀጠሮ ከባለሙያው ጋር እናጋራለን። ለማቆም ሰርዝ ይበሉ።'));
        return { flow, handled: true };
    }
    if (!callback && flow?.step === 'phone') {
        try {
            flow = { ...flow, phone: normalizePhone(text), step: 'confirm' };
        }
        catch {
            await send(t('Please use a valid phone number, such as 09… or +2519…', 'እባክዎ ትክክለኛ የስልክ ቁጥር ይላኩ።'));
            return { flow, handled: true };
        }
        const p = await practice(ctx, flow.therapist!);
        const conf = p?.settings || {};
        const base = Number(flow.medium === 'online' ? conf.online ?? p?.profile?.priceOnline : conf.inperson ?? p?.profile?.priceInPerson);
        await send(`**${t('One last check', 'የመጨረሻ ማረጋገጫ')}**\n${p?.profile?.name}\n${flow.day} · ${clock(flow.time!)} · ${flow.medium}\n${flow.name} · ${flow.phone}\n${moneyCents(discountedPrice(base, Number(conf.discount || 0)) * 100)}\n\n${t('No payment is taken to request this appointment. Confirming accepts the client terms, confirms you are 18+, and permits sharing these details with the therapist. Addis will confirm availability.', 'ለዚህ ቀጠሮ ጥያቄ ክፍያ አይሰበሰብም። በማረጋገጥ ውሎቹን፣ 18 ዓመት እንደሞላዎትና መረጃዎን ለባለሙያው ማጋራትን ይቀበላሉ። አዲስ ቀጠሮውን ያረጋግጣል።')}`, [[{ text: t('Read terms', 'ውሎቹን ያንብቡ'), path: siteUrl('/terms') }], [{ text: t('Confirm booking request', 'የቀጠሮ ጥያቄ ያረጋግጡ'), value: 'confirm' }], [{ text: t('Cancel', 'ሰርዝ'), value: 'cancel' }]]);
        return { flow, handled: true };
    }
    if (command === 'confirm' && flow?.step === 'confirm') {
        const input = validateBooking({ therapist: flow.therapist, date: flow.day, time: flow.time, name: flow.name, phone: flow.phone, medium: flow.medium, language: ctx.language, consent: true });
        const p = await practice(ctx, input.therapist);
        if (!p)
            throw new Error('Therapist unavailable.');
        const conf = p.settings || {};
        const allowed = availableBookingSlots(p.id, input.date, { days: conf.days || [1, 2, 3, 4, 5], start: conf.start || '09:00', end: conf.end || '17:00' }, []);
        if (!allowed.includes(input.time))
            return { flow: await bookingDays(ctx, flow), handled: true };
        const client = await account(ctx, input.name, true);
        if (!client || client.user_id === p.user_id) {
            await send(t('This account can’t request this booking. Reply PERSON so our team can help.', 'በዚህ መለያ ይህን ቀጠሮ መጠየቅ አይቻልም። ለእርዳታ ሰው ብለው ይጠይቁ።'));
            return {flow:null,handled:true};
        }
        await ctx.db.from('terms_acceptances').upsert({ user_id: client.user_id, audience: 'client', version: TERMS_VERSION }, { onConflict: 'user_id,audience,version', ignoreDuplicates: true }).throwOnError();
        const price = discountedPrice(Number(input.medium === 'online' ? conf.online ?? p.profile?.priceOnline : conf.inperson ?? p.profile?.priceInPerson), Number(conf.discount || 0));
        if (!Number.isFinite(price) || price < 0)
            throw new Error('The therapist needs to update this rate.');
        const key = createHash('sha256').update(ctx.connection + ':' + ctx.peer + ':' + flow.token).digest('hex');
        const { data: existing } = await ctx.db.from('appointments').select('id').eq('telegram_request_key', key).maybeSingle();
        if (!existing) {
            const { error } = await ctx.db.from('appointments').insert({ client_id: client.user_id, therapist_id: p.id, starts_at: input.starts_at, medium: input.medium, session_kind: 'standard', duration_minutes: 60, client_name: input.name, phone: input.phone, language: input.language, consent_at: new Date().toISOString(), price, source_telegram_id: ctx.peer, telegram_request_key: key });
            if (error?.code === '23505') {
                await send(t('That time was just taken. Let’s choose another day.', 'ያ ሰዓት አሁን ተይዟል። ሌላ ቀን እንምረጥ።'));
                return { flow: await bookingDays(ctx, flow), handled: true };
            }
            if (error)
                throw error;
        }
        after(() => deliverNotifications().catch(() => { }));
        await send(t('**Your request is in 🌿**\nThe Addis team has been notified. We’ll confirm the appointment after reviewing availability. Your booking is linked to this Telegram account.', '**ጥያቄዎ ደርሷል 🌿**\nለአዲስ ቡድን ተነግሯል። ተደራሽነቱ ከተረጋገጠ በኋላ ቀጠሮዎን እናረጋግጣለን።'), [[{ text: t('View my appointments', 'ቀጠሮዎቼን ይመልከቱ'), path: '/appointments' }]]);
        return { flow: null, handled: true };
    }
    return { flow, handled: !!callback };
}
