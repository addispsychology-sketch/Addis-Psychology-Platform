'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { usePlatform } from '@/components/Platform';
import { Header, Footer } from '@/components/Shell';
import TherapySession from '@/components/TherapySession';
import { getSupabase } from '@/lib/supabase';
import { normalizePhone } from '@/lib/booking-validation';
import { motion, useReducedMotion } from 'framer-motion';

export default function OnboardingFlow() {
  const { t } = usePlatform();
  const reduced=useReducedMotion();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [concerns, setConcerns] = useState<string[]>([]);
  const [medium, setMedium] = useState('online');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [signupBusy, setSignupBusy] = useState(false);
  const [signupNotice, setSignupNotice] = useState('');

  const labels = [t('Welcome', 'እንኳን ደህና መጡ'), t('Your needs', 'ፍላጎትዎ'), t('Preferences', 'ምርጫዎች'), t('Account', 'መለያ')];
  const options: [string, string][] = [
    [t('Anxiety & stress', 'ጭንቀትና ውጥረት'), 'anxiety'],
    [t('Low mood & depression', 'ድብርትና ድካም'), 'depression'],
    [t('Relationships & couples', 'ግንኙነትና ጋብቻ'), 'relationships'],
    [t('Grief & heavy loss', 'ሐዘንና ማጣት'), 'grief'],
    [t('Self-confidence', 'በራስ መተማመን'), 'confidence'],
    [t('Something else', 'ሌላ ጉዳይ'), 'other'],
  ];

  async function handleOnboardingSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (step < 3) {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('addis_onboarding');
      }
      setStep(step + 1);
      return;
    }

    if (email.trim() && password) {
      setSignupBusy(true);
      setSignupNotice('');
      try {
        const db = getSupabase();
        if (!db) throw new Error(t('Account service is currently unavailable. Please try again.', 'የመለያ አገልግሎት ለጊዜው አልተገኘም።'));

        const signUpData: Record<string, string> = {
          full_name: name.trim() || 'Client',
          onboarding_medium: medium,
        };
        if (phone.trim()) {
          signUpData.contact_phone = normalizePhone(phone);
        }

        const result = await db.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: signUpData,
            emailRedirectTo: window.location.origin + '/account',
          },
        });
        if (result.error) throw result.error;

        if (typeof window !== 'undefined') {
          localStorage.removeItem('addis_onboarding');
        }
        if (result.data.session) window.location.href = '/therapists';
        else setSignupNotice(t('Check your email to confirm your account, then sign in. You can browse therapists while you wait.', 'መለያዎን ለማረጋገጥ ኢሜይልዎን ይመልከቱ።'));
      } catch (err) {
        setSignupNotice(err instanceof Error ? err.message : t('Sign up could not be completed. Please try again.', 'ምዝገባ አልተሳካም። እባክዎ እንደገና ይሞክሩ።'));
      } finally {
        setSignupBusy(false);
      }
    } else {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('addis_onboarding');
      }
      window.location.href = '/therapists';
    }
  }

  return (
    <>
      <Header />

      {/* ── HERO & ONBOARDING ── */}
      <motion.main className="home-layout" initial={reduced?false:{opacity:1,y:16}} animate={{opacity:1,y:0}} transition={{duration:.5}}>
        {/* Left: RawBlock Manifesto */}
        <section className="home-manifesto">
          <div className="reference-welcome"><span className="reference-status-dot"/>{t('Welcome to your space','ወደ እርስዎ ቦታ እንኳን ደህና መጡ')}</div>
          <span className="eyebrow">{t('01 / YOUR SPACE TO BEGIN', '01 / መጀመሪያዎ')}</span>
          <h1>
            {t('You don’t have to', 'ሁሉንም ነገር')}<br />
            {t('figure it out', 'መፍታት')}<br />
            <span>{t('alone.', 'ብቻዎን አይጠበቅብዎትም።')}</span>
          </h1>
          <p>
            {t(
              'Support should feel human, confidential, and unhurried. Find a licensed therapist who understands you — on your schedule, in your language.',
              'ድጋፍ ሰብዓዊ፣ ሚስጥራዊና ያልተጣደፈ መሆን አለበት። በሚመችዎት ጊዜና በቋንቋዎ የሚረዳዎትን ፈቃድ ያለው ባለሙያ ያግኙ።'
            )}
          </p>

          <div className="home-hero-actions">
            <Link href="/therapists" className="solid">
              {t('Explore Therapists →', 'ባለሙያዎችን ይመልከቱ →')}
            </Link>
            <Link href="/packages" style={{ fontSize: '13px', fontWeight: 600 }}>
              {t('Browse Chat Packages', 'የቻት ጥቅሎችን ይመልከቱ')}
            </Link>
          </div>
          <div className="reference-hero-art"><Image src="/reference-connection.svg" alt="" width={580} height={390} priority/><span className="reference-art-caption">{t('A real connection. A little more room to grow.','እውነተኛ ግንኙነት። ለማደግ ተጨማሪ ቦታ።')}</span></div>
        </section>

        {/* Right: Focused Onboarding Card */}
        <section className="onboarding-box">
          <div className="section-line">
            <span>{t("LET'S START SMALL", 'በቀላሉ እንጀምር')}</span>
            <span>0{step + 1} / 04</span>
          </div>

          <ol className="onboarding-progress">
            {labels.map((l, i) => (
              <li key={l} aria-current={step === i ? 'step' : undefined} className={i <= step ? 'active' : ''}>{l}</li>
            ))}
          </ol>

          <form onSubmit={handleOnboardingSubmit}>
            {step === 0 ? (
              <>
                <h2>{t('Good to have you here.', 'እዚህ በመምጣትዎ ደስ ብሎናል።')}</h2>
                <p>{t('A few simple questions to understand how best to support you. You can browse completely anonymously.', 'ለመጀመር የሚያግዙ ጥቂት ጥያቄዎች። ማንነትዎን ሳይገልጹ መመልከት ይችላሉ።')}</p>
                <label>
                  {t('What should we call you? (optional)', 'በምን ስም እንጥራዎት? (አማራጭ)')}
                  <input
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder={t('Your first name or preferred alias', 'የመጀመሪያ ስምዎ')}
                    autoComplete="given-name"
                    maxLength={60}
                  />
                </label>
              </>
            ) : step === 1 ? (
              <>
                <h2>{t('What brings you here?', 'ምን አመጣዎት?')}</h2>
                <p>{t('Select whatever applies right now. There are no right or wrong answers.', 'የሚመለከትዎትን ይምረጡ። ትክክል ወይም ስህተት የሆነ መልስ የለም።')}</p>
                <div className="choice-grid">
                  {options.map(([label, id]) => (
                    <button
                      type="button"
                      aria-pressed={concerns.includes(id)}
                      key={id}
                      onClick={() => setConcerns(c => c.includes(id) ? c.filter(n => n !== id) : [...c, id])}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </>
            ) : step === 2 ? (
              <>
                <h2>{t('Choose how you connect.', 'እንዴት መገናኘት እንደሚፈልጉ ይምረጡ።')}</h2>
                <p>{t('Select your preferred medium. You can adjust this whenever booking.', 'የሚመርጡትን መንገድ ይምረጡ። ቀጠሮ ሲይዙ መቀየር ይችላሉ።')}</p>
                <div className="choice-grid">
                  {([
                    ['online', t('💻 Video session', '💻 የቪዲዮ ቀጠሮ')],
                    ['inperson', t('🏥 In-person session', '🏥 በአካል ቀጠሮ')],
                    ['chat', t('💬 Text & voice chat', '💬 የጽሑፍና የድምፅ ቻት')],
                  ] as [string, string][]).map(([id, label]) => (
                    <button key={id} type="button" aria-pressed={medium === id} onClick={() => setMedium(id)}>
                      {label}
                    </button>
                  ))}
                </div>
                <p className="muted" style={{ fontSize: '13px' }}>
                  {t(
                    'Prepaid text & voice packages let you message at your own pace without scheduled video calls.',
                    'የቅድመ ክፍያ ቻት ጥቅሎች ቀጠሮ ሳያስፈልግ በራስዎ ፍጥነት መልዕክት ለመላክ ያስችሉዎታል።'
                  )}
                </p>
              </>
            ) : (
              <>
                <h2>{t('Save your space & needs.', 'ምርጫዎን ያስቀምጡ።')}</h2>
                <p>
                  {t(
                    'Create a private account to save your answers, appointments, and care history. Or skip to explore anonymously.',
                    'ምርጫዎችዎና ቀጠሮዎችዎ እንዲቀመጡ ነጻ መለያ ይፍጠሩ። ወይም ሳይመዘገቡ በነጻነት ይመልከቱ።'
                  )}
                </p>
                <label>
                  {t('Email address', 'ኢሜይል አድራሻ')}
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    maxLength={200}
                  />
                </label>
                <label>
                  {t('Phone number (optional)', 'ስልክ ቁጥር (አማራጭ)')}
                  <input
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="+251 … or 09…"
                    maxLength={30}
                  />
                  <small style={{ color: 'var(--muted-text)', fontSize: '11px', textTransform: 'none', display: 'block', marginTop: '4px' }}>
                    {t('Used for appointment confirmations. Only shared with your therapist.', 'ለቀጠሮ ማረጋገጫ ብቻ የሚያገለግል።')}
                  </small>
                </label>
                <label>
                  {t('Password', 'የሚስጥር ቁጥር')}
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder={t('At least 12 characters', 'ቢያንስ 12 ቁምፊዎች')}
                    minLength={12}
                    maxLength={128}
                  />
                </label>
                {signupNotice && (
                  <p style={{ fontSize: '13px', color: 'var(--danger, #c00)', border: '2px solid currentColor', padding: '10px 14px', marginTop: '12px' }}>
                    {signupNotice}
                  </p>
                )}
                <div style={{ marginTop: '14px', textAlign: 'center' }}>
                  <button
                    type="button"
                    style={{
                      background: 'none',
                      border: 'none',
                      textDecoration: 'underline',
                      color: 'var(--muted-text)',
                      cursor: 'pointer',
                      fontSize: '11px',
                      fontFamily: 'Space Mono, monospace',
                      textTransform: 'uppercase',
                      letterSpacing: '0.5px',
                    }}
                    onClick={() => {
                      localStorage.removeItem('addis_onboarding');
                      window.location.href = '/therapists';
                    }}
                  >
                    {t('Skip — explore anonymously without account →', 'ዝለል — ሳይመዘገቡ በነጻነት ይመልከቱ →')}
                  </button>
                </div>
              </>
            )}

            <div className="form-actions">
              <button type="button" disabled={step === 0} onClick={() => setStep(step - 1)}>
                {t('Back', 'ተመለስ')}
              </button>
              <button className="solid" type="submit" disabled={signupBusy}>
                {signupBusy
                  ? t('Saving…', 'በማስቀመጥ ላይ…')
                  : step === 3
                  ? (email.trim() && password ? t('Save & Find Therapist →', 'መለያ ፍጠርና ባለሙያ ፈልግ →') : t('Find my therapist →', 'ባለሙያ ፈልግ →'))
                  : t('Continue', 'ቀጥል')}
              </button>
            </div>
          </form>
          <small>{t('Your selections stay private on your device.', 'ምርጫዎችዎ በግል ይቀመጣሉ፤ አይላኩም።')}</small>
        </section>
      </motion.main>

      {/* ── ONE COHESIVE ANIMATED THERAPY SESSION ── */}
      <section className="editorial-gallery-section">
        <div className="editorial-gallery-header">
          <div>
            <span className="eyebrow">{t('02 / ART & REFLECTION', '02 / እውነታዎቻችን')}</span>
            <h2>{t('The realities we carry.', 'የምንሸከማቸው ስሜቶች።')}</h2>
          </div>
          <p>
            {t(
              'Therapy is not just for crises — it is a sanctuary for solitude, relationships, unspoken tension, and untangling heavy thoughts.',
              'ሳይኮሎጂ ለአስቸኳይ ችግር ብቻ አይደለም፤ ለብቸኝነት፣ ለግንኙነቶችና ውስብስብ ስሜቶችን ለመፍታት የታመነ መጠጊያ ነው።'
            )}
          </p>
        </div>

        <TherapySession />
      </section>

      {/* ── FAST BOOKING & PACKAGES ACTION STRIP ── */}
      <section className="quick-action-strip">
        <div>
          <span className="eyebrow" style={{ color: 'var(--muted-text)' }}>{t('ACCESSIBLE CARE / Addis Ababa', 'ቀጥታ እንክብካቤ / አዲስ አበባ')}</span>
          <h3>{t('Ready to begin? Choose your rhythm.', 'ለመጀመር ዝግጁ ነዎት? የሚመችዎትን ይምረጡ።')}</h3>
          <p>{t('Book an online video session, meet in person at an Addis clinic, or exchange confidential text & voice notes.', 'የቪዲዮ ቀጠሮ ይያዙ፣ በአካል በአዲስ አበባ ክሊኒክ ይገናኙ፣ ወይም በድምፅና በጽሑፍ መልዕክት ይወያዩ።')}</p>
        </div>
        <div className="quick-action-buttons">
          <Link href="/therapists" className="solid">
            ⚡ {t('View All Therapists', 'ባለሙያዎችን ይመልከቱ')}
          </Link>
          <Link href="/packages" className="outline">
            💬 {t('Voice & Text Packages', 'የቻት ጥቅሎች')}
          </Link>
        </div>
      </section>

      <Footer />
    </>
  );
}
