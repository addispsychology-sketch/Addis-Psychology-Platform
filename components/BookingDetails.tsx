'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { usePlatform } from './Platform';
import { authenticatedFetch, getSupabase } from '@/lib/supabase';
import { motion } from 'framer-motion';
import { validateBooking } from '@/lib/booking-validation';

export default function BookingDetails({ therapist, day, time, medium, available, onBooked, sessionKind='standard' }: { sessionKind?:'standard'|'live_call'; therapist: number; day: string; time: string; medium: 'online' | 'inperson'; available: boolean; onBooked?: () => void }) {
  const { userId, refreshAppointments } = usePlatform();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [language, setLanguage] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [booked, setBooked] = useState(false);
  const submitting = useRef(false);
  useEffect(() => {
    let alive = true;
    void getSupabase()?.auth.getUser().then(({ data }) => {
      if (!alive || !data.user) return;
      setName(String(data.user.user_metadata.full_name || ''));
      setPhone(data.user.phone ? '+' + data.user.phone.replace(/^\+/, '') : '');
      void authenticatedFetch('/api/bookings/contact').then(contact=>{if(alive){if(contact.name)setName(contact.name);if(contact.phone)setPhone(contact.phone);}}).catch(()=>{});
    });
    return () => { alive = false; };
  }, [userId]);
  if (booked) return <section className="booking-details booking-success" role="status"><ShieldCheck size={34} /><h2>Your request is in.</h2><p>Addis Psychology will review and confirm your appointment. Once confirmed, arrange payment directly with your therapist. No payment has been collected here.</p><Link className="solid" href="/appointments">View my appointments <ArrowRight size={17} /></Link></section>;
  if (!userId) return (
    <section className="booking-details">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        <span className="account-eyebrow">ONE SIMPLE STEP</span>
        <h2 style={{ fontSize: 'clamp(26px, 3vw, 38px)', margin: '10px 0 6px', letterSpacing: '-0.5px' }}>Your session,<br /><span style={{ display: 'inline-block', background: 'var(--accent)', color: 'var(--on-accent)', padding: '2px 12px', borderRadius: '10px' }}>secured.</span></h2>
        <p style={{ fontSize: '15px', borderTop: '1px solid var(--rule)', paddingTop: '16px', marginTop: '16px', maxWidth: '440px' }}>Create your free account to request this session and receive appointment updates. It takes under a minute.</p>
        <div className="booking-access-options" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: '14px', marginTop: '28px', maxWidth: '480px' }}>
          <motion.div className="booking-access-card"
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.15, duration: 0.35 }}
            style={{ border: '1px solid var(--rule)', borderRadius: '18px', padding: '20px 18px', background: 'linear-gradient(145deg, var(--accent), var(--accent-hover, #0d5236))', color: '#ffffff', display: 'flex', flexDirection: 'column' }}
          >
            <span style={{ fontSize: '22px', marginBottom: '10px' }}>🔑</span>
            <strong style={{ display: 'block', fontSize: '16px', marginBottom: '6px', color: '#ffffff' }}>Sign In</strong>
            <p style={{ fontSize: '12px', color: 'rgba(255,255,255,0.85)', margin: '0 0 16px', flex: 1 }}>Have an account? Sign in and book instantly.</p>
            <Link className="solid" style={{ background: 'rgba(255,255,255,0.92)', color: '#0e2b1e', borderColor: 'transparent', fontSize: '12px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '9px 14px' }} href={`/account?next=${encodeURIComponent(`/schedule/${therapist}?date=${day}&time=${time}&medium=${medium}&session=${sessionKind}`)}`}>Sign in <ArrowRight size={14} /></Link>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.25, duration: 0.35 }}
            style={{ border: '1px solid var(--rule)', borderRadius: '18px', padding: '20px 18px', background: 'var(--surface-soft)', display: 'flex', flexDirection: 'column' }}
          >
            <span style={{ fontSize: '22px', marginBottom: '10px' }}>🙋</span>
            <strong style={{ display: 'block', fontSize: '16px', marginBottom: '6px' }}>Join Free</strong>
            <p style={{ fontSize: '12px', color: 'var(--muted-text)', margin: '0 0 16px', flex: 1 }}>New here? Create your account in seconds.</p>
            <Link className="solid" style={{ fontSize: '12px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '9px 14px' }} href={`/account?next=${encodeURIComponent(`/schedule/${therapist}?date=${day}&time=${time}&medium=${medium}&session=${sessionKind}`)}`}>Create account <ArrowRight size={14} /></Link>
          </motion.div>
        </div>
        <p style={{ fontSize: '12px', marginTop: '20px', color: 'var(--muted-text)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ShieldCheck size={14} /> No medical history needed here. Discuss personal concerns privately with your therapist.
        </p>
      </motion.div>
    </section>
  );

  return <section className="booking-details"><span className="account-eyebrow">03 / YOUR DETAILS</span><h2>Let’s make it personal.</h2><p>Request your time. Addis Psychology confirms your booking, then you pay your therapist directly. Messaging package payments are separate.</p>
    <form onSubmit={async e => {
      e.preventDefault(); if (submitting.current) return;
      if (!available) { setNotice('Please choose an available date and time.'); return; }
      submitting.current = true;
      setBusy(true); setNotice('');
      try {
        const input = validateBooking({ therapist, date: day, time, medium, sessionKind, name, phone, language, consent });
        await authenticatedFetch('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
        setBooked(true); onBooked?.(); await refreshAppointments();
      } catch (error) { setNotice(error instanceof Error ? error.message : 'Please try again.'); }
      finally { submitting.current = false; setBusy(false); }
    }}>
      <div className="booking-contact-grid"><label>Your name<input required autoComplete="name" minLength={2} maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" /></label><label>Phone number<input required type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+251 … or 09…" /><small>Used by your therapist and Addis Psychology to arrange your appointment.</small></label></div>
      <label>Preferred language <span className="account-optional">optional</span><select value={language} onChange={e => setLanguage(e.target.value)}><option value="">No preference</option><option>Amharic</option><option>English</option><option>Afaan Oromo</option><option>Tigrinya</option><option>Other — please ask me</option></select></label>
      <label className="booking-consent"><input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)} /><span>I agree to share these contact details with my therapist and Addis Psychology to arrange this session.</span></label>
      {!available && <p className="account-notice" role="status">Choose an available date and time above to continue.</p>}
      <div className="booking-confirm-row"><p><ShieldCheck size={16} /> No medical history needed here. Discuss personal concerns privately with your therapist.</p><button type="submit" className="solid" disabled={!day || !time || !available || !consent || busy}>{busy ? 'Sending request…' : 'Confirm booking request'} <ArrowRight size={17} /></button></div>
      {notice && <p className="account-notice" role="alert">{notice}</p>}
    </form>
  </section>;
}
