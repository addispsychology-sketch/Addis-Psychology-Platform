'use client';

import {useNarrowScreen} from '@/lib/useNarrowScreen';
import {useLatestMessage} from '@/lib/useLatestMessage';
import { Suspense, useState, useRef, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import NextLink from 'next/link';
import { usePlatform, statusLabel } from '@/components/Platform';
import { Header, Footer, Photo, Modal } from '@/components/Shell';
import PrivateAudio from '@/components/PrivateAudio';
import { createVoiceRecorder } from '@/lib/voice';

import WorkspaceBanner from '@/components/WorkspaceBanner';
import '@/components/workspaces.css';
import PortalCalendar from '@/components/PortalCalendar';
import PortalSettings from '@/components/PortalSettings';
import { dateKey } from '@/lib/calendar';
import { motion } from 'framer-motion';
import { useConversationActivity } from '@/lib/useConversationActivity';
import ConversationActivity from '@/components/ConversationActivity';
import EditableMessage from '@/components/EditableMessage';
import RichMessageEditor from '@/components/RichMessageEditor';
import MessageStamp from '@/components/MessageStamp';
import {MessageText} from '@/components/MessageFormatting';
import {useReadReceipt,wasMessageRead} from '@/lib/useReadReceipt';
import {messageClock,chatClock} from '@/lib/chat-time';
import {MessageCircle,CalendarDays,LayoutDashboard,SlidersHorizontal,UserRound,ClipboardList,Search,Mic,Send,WalletCards} from 'lucide-react';
import {AssessmentConversation,TherapistAssessments} from '@/components/AssessmentManagement';
import TherapistWallet,{ConversationEarnings} from '@/components/TherapistWallet';
import LiveCallButton from '@/components/LiveCallButton';

const CLINICAL_TEMPLATES = [
  {
    label: 'Warm Welcome',
    text: 'Hello. I have received your message and welcome you to our space. How are you holding up at this moment?',
  },
  {
    label: 'Grounding Technique',
    text: 'When overwhelm surfaces, remember the 4-7-8 breathing practice: inhale for 4 seconds, hold for 7, and exhale slowly for 8.',
  },
  {
    label: 'Session Preparation',
    text: 'I look forward to our upcoming appointment. Take a moment before we meet to write down any specific topics on your mind.',
  },
  {
    label: 'Check-in Encouragement',
    text: 'Thank you for reaching out so candidly. Acknowledging these feelings is a meaningful act of self-care.',
  },
];

function TherapistPortalInner() {
  const { t, people, markAsRead, unreadConversation, userId, ownTherapistId, conversations, activeConversation, setActiveConversation, setViewedConversation, state, messages, reply, money, date, clear, settings, updateSettings, messagesReady, error:cloudError, refreshDirectory } =
    usePlatform();
  const searchParams = useSearchParams();
  const linkedConversation = searchParams.get('conversation');
  const initialTherapist = Number(searchParams.get('therapist') || (people[0] ? people[0].id : 1));

  const id = ownTherapistId || initialTherapist;
  const [tab, setTab] = useState<'overview' | 'chat' | 'calendar' | 'rates' | 'profile' | 'assessments' | 'wallet'>(linkedConversation || searchParams.get('tab') === 'chat' ? 'chat' : searchParams.get('tab')==='wallet'?'wallet':'overview');
  const [showChatInfo, setShowChatInfo] = useState(false);
  const [clientSearch,setClientSearch]=useState(''),[unreadOnly,setUnreadOnly]=useState(false),[mobileInbox,setMobileInbox]=useState(true);
  const [replyText, setReplyText] = useState('');
  const [reset, setReset] = useState(false);

  // Voice recording state for therapist
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [draftAudio, setDraftAudio] = useState('');
  const [sendError,setSendError]=useState('');
  const recordStarted=useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const alive = useRef(true);
  const recordingPending = useRef(false);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  const person = people.find(p => p.id === ownTherapistId);
  const personSettings = settings(id);
  const appointments = state.appointments.filter(a => a.therapist === id);

  const thread = messages.filter(m => m.therapist === id && m.conversationId === activeConversation);
  const lastMessageId=thread.at(-1)?.id;
  const ownConversations=conversations.filter(c=>c.therapist_id===ownTherapistId);
  const inbox=ownConversations.map(c=>{const notes=messages.filter(m=>m.conversationId===c.id);return {...c,last:notes.at(-1),unread:unreadConversation(c.id)};}).sort((a,b)=>(b.last?.at||'').localeCompare(a.last?.at||''));
  const visibleInbox=inbox.filter(c=>(!unreadOnly||c.unread>0)&&('Client '+c.client_id.slice(0,8)+' '+(c.last?.text||'')).toLowerCase().includes(clientSearch.toLowerCase()));
  const selectedClient=ownConversations.find(c=>c.id===activeConversation);
  const narrow=useNarrowScreen(800);
  const roomVisible=tab==='chat'&&(!narrow||!mobileInbox);
  const activity=useConversationActivity(roomVisible ? selectedClient?.id : undefined,userId,recording);
  const lastOutgoing=thread.filter(m=>m.from==='therapist').at(-1)?.at;
  const peerReadAt=useReadReceipt(activeConversation,lastOutgoing,!!userId&&roomVisible);
  useEffect(()=>{if(!linkedConversation&&ownTherapistId&&!conversations.some(c=>c.id===activeConversation&&c.therapist_id===ownTherapistId)){const first=conversations.find(c=>c.therapist_id===ownTherapistId);if(first)setActiveConversation(first.id);}},[linkedConversation,ownTherapistId,conversations,activeConversation,setActiveConversation]);
  useEffect(()=>{
    const read=()=>{if(roomVisible && activeConversation && lastMessageId && document.visibilityState==='visible') void markAsRead(activeConversation,lastMessageId);};
    read();document.addEventListener('visibilitychange',read);
    return ()=>document.removeEventListener('visibilitychange',read);
  },[roomVisible,activeConversation,lastMessageId,markAsRead]);
  useEffect(()=>{
    setViewedConversation(roomVisible?activeConversation:'');
    return ()=>setViewedConversation('');
  },[roomVisible,activeConversation,setViewedConversation]);
  const pendingAppointments = appointments.filter(a => a.status === 'pending');
  const todayBookings = appointments.filter(a => a.date === dateKey() && a.status !== 'cancelled');

  useEffect(() => {
    if (!linkedConversation || !conversations.some(c => c.id === linkedConversation && c.therapist_id === ownTherapistId)) return;
    setActiveConversation(linkedConversation);
  }, [linkedConversation, conversations, ownTherapistId, setActiveConversation]);

  useLatestMessage(chatBottomRef,activeConversation||'',thread.at(-1)?.id||'',roomVisible&&!!person);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state === 'recording') {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach(t => t.stop());
    };
  }, []);

  async function startRecording() {
    if (!activeConversation || recordingPending.current || sendingRef.current || recorderRef.current?.state === 'recording') return;
    recordingPending.current = true;
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordingPending.current = false;
      if (!alive.current) { mediaStream.getTracks().forEach(t => t.stop()); return; }
      streamRef.current = mediaStream;
      const rec = createVoiceRecorder(mediaStream);
      recorderRef.current = rec;
      const chunks: BlobPart[] = [];
      rec.ondataavailable = e => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = () => {
        if (timerRef.current) clearInterval(timerRef.current);
        mediaStream.getTracks().forEach(t => t.stop());
        if (!alive.current) return;
        if (chunks.length) {
          setDraftAudio(URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })));
        }
        setRecordSeconds(Math.max(1,Math.ceil((Date.now()-recordStarted.current)/1000)));
        recorderRef.current=null;
        setRecording(false);
      };
      recordStarted.current=Date.now();
      rec.start();
      setRecording(true);
      setRecordSeconds(0);
      let sec = 0;
      timerRef.current = setInterval(() => {
        sec++;
        setRecordSeconds(sec);

      }, 1000);
    } catch {
      recordingPending.current = false;
      streamRef.current?.getTracks().forEach(t => t.stop());
      alert(t('Could not access microphone.', 'ማይክሮፎን ማግኘት አልተቻለም።'));
    }
  }

  useEffect(() => { return () => { if (draftAudio) URL.revokeObjectURL(draftAudio); }; }, [draftAudio]);

  async function handleSendVoice() {
    if (!draftAudio || sendingRef.current) return;
    sendingRef.current = true; setSending(true);
    const result=await reply(id, undefined, draftAudio, recordSeconds);
    setSendError(result.error||'');
    if(result.ok) setDraftAudio('');
    sendingRef.current = false; setSending(false);
  }

  async function handleSendText() {
    if (!replyText.trim() || sendingRef.current) return;
    sendingRef.current = true; setSending(true);
    activity.stop();
    const result=await reply(id, replyText.trim());
    setSendError(result.error||'');
    if(result.ok) setReplyText('');
    sendingRef.current = false; setSending(false);
  }

  function togglePresence(nextStatus: 'available' | 'busy' | 'offline') {
    updateSettings(id, { ...personSettings, presence: nextStatus });
  }

  const tabs: [typeof tab, string, string, number?][] = [
    ['overview', '📊', t('Overview', 'አጠቃላይ')],
    ['chat', '💬', t('Conversations', 'ውይይቶች'), conversations.reduce((n,c)=>n+unreadConversation(c.id),0)],
    ['calendar', '📅', t('Calendar & Bookings', 'የቀጠሮ ሰሌዳ'), pendingAppointments.length],
    ['rates', '⚙️', t('Rates & Schedule', 'ዋጋና የሥራ ሰዓት')],
    ['wallet', '💳', t('Earnings & Wallet','ገቢና ቦርሳ')],
    ['assessments','📋',t('Assessments','ግምገማዎች')],
    ['profile', '👤', t('Profile & Bio', 'መገለጫና ፎቶ')],
  ];

  if (!userId || !person) {
    return (
      <>
        <Header />
        <main className="platform-main">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            style={{ maxWidth: '660px', margin: '48px auto 0' }}
          >
            <span className="eyebrow">THERAPIST PORTAL</span>
            <h1 style={{ fontSize: 'clamp(32px, 4vw, 54px)', margin: '12px 0 8px', letterSpacing: '-1.5px', lineHeight: 1.05 }}>
              {!userId ? (
                <>Your practice.<br /><span style={{ display: 'inline-block', background: 'var(--ink)', color: 'var(--paper)', padding: '0 12px' }}>Awaits.</span></>
              ) : (
                <>Almost<br />there.</>
              )}
            </h1>
            <p style={{ fontSize: '16px', maxWidth: '520px', borderTop: '3px solid var(--ink)', paddingTop: '16px', marginTop: '20px', color: 'var(--muted-text)' }}>
              {!userId
                ? 'The therapist portal is your private clinical workspace — for client conversations, appointment management, and your public practice profile.'
                : 'Your Addis account is ready. Complete your practitioner registration to unlock your full clinical workspace.'}
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: !userId ? '1fr 1fr' : '1fr', gap: '16px', marginTop: '36px' }}>
              {!userId ? (
                <>
                  <motion.div
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2, duration: 0.4 }}
                    style={{ border: '4px solid var(--ink)', padding: '28px 24px', background: 'var(--ink)', color: 'var(--paper)', display: 'flex', flexDirection: 'column' }}
                  >
                    <div style={{ fontSize: '32px', marginBottom: '14px' }}>👤</div>
                    <strong style={{ display: 'block', fontFamily: 'Archivo Black, sans-serif', fontSize: '20px', marginBottom: '10px', color: 'var(--paper)' }}>Sign In</strong>
                    <p style={{ fontSize: '13px', color: '#bbb', margin: '0 0 24px', flex: 1 }}>Already a registered practitioner? Access your clinical workspace.</p>
                    <NextLink href="/account?next=/portal" className="solid" style={{ background: 'var(--paper)', color: 'var(--ink)', borderColor: 'var(--paper)', fontSize: '11px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', padding: '10px 18px' }}>Sign in →</NextLink>
                  </motion.div>
                  <motion.div
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.3, duration: 0.4 }}
                    style={{ border: '4px solid var(--ink)', padding: '28px 24px', display: 'flex', flexDirection: 'column' }}
                  >
                    <div style={{ fontSize: '32px', marginBottom: '14px' }}>🩺</div>
                    <strong style={{ display: 'block', fontFamily: 'Archivo Black, sans-serif', fontSize: '20px', marginBottom: '10px' }}>Join as Practitioner</strong>
                    <p style={{ fontSize: '13px', color: 'var(--muted-text)', margin: '0 0 24px', flex: 1 }}>Apply to list your practice and start receiving bookings through Addis Psychology.</p>
                    <NextLink href="/register" className="solid" style={{ fontSize: '11px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', padding: '10px 18px' }}>Apply now →</NextLink>
                  </motion.div>
                </>
              ) : (
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2, duration: 0.4 }}
                  style={{ border: '4px solid var(--ink)', padding: '32px 28px', background: 'var(--ink)', color: 'var(--paper)', display: 'flex', flexDirection: 'column' }}
                >
                  <div style={{ fontSize: '32px', marginBottom: '14px' }}>🩺</div>
                  <strong style={{ display: 'block', fontFamily: 'Archivo Black, sans-serif', fontSize: '24px', marginBottom: '10px', color: 'var(--paper)' }}>Register your practice</strong>
                  <p style={{ fontSize: '14px', color: '#bbb', margin: '0 0 28px', maxWidth: '480px' }}>Your Addis account is ready. Complete your practitioner profile to get listed and start receiving bookings from clients.</p>
                  <NextLink href="/register" className="solid" style={{ background: 'var(--paper)', color: 'var(--ink)', borderColor: 'var(--paper)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', padding: '12px 24px', width: 'fit-content' }}>Complete registration →</NextLink>
                </motion.div>
              )}
            </div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.6 }}
              style={{ marginTop: '40px', borderTop: '2px solid var(--rule-soft)', paddingTop: '20px', display: 'flex', gap: '20px', alignItems: 'center', flexWrap: 'wrap' }}
            >
              <span style={{ fontSize: '11px', fontFamily: 'Space Mono, monospace', color: 'var(--muted-text)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Questions?</span>
              <NextLink href="/register" style={{ fontSize: '12px', fontWeight: 700 }}>Learn about joining →</NextLink>
              <NextLink href="/therapists" style={{ fontSize: '12px' }}>Browse directory →</NextLink>
            </motion.div>
          </motion.div>
        </main>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Header />
      <main className={`platform-main wide therapist-portal ${tab === 'chat' ? 'portal-chat-open' : ''}`} style={{ paddingBottom: '80px' }}>
        <WorkspaceBanner label="ADDIS / YOUR PRACTICE" title={tab==='chat'?'A space to listen.':'Room for your work.'} description={tab==='chat'?'Your client inbox. Text, voice notes and assessments, together.':'Your conversations, appointments and clinical tools, thoughtfully in one place.'}><button onClick={()=>{setTab('chat');setMobileInbox(true);}}>Open conversations ↗</button><button onClick={()=>setTab('calendar')}>Your schedule</button><button onClick={()=>setTab('assessments')}>Assessments</button></WorkspaceBanner>

        {/* ── PRACTITIONER HERO BAR ── */}
        <section className="portal-hero-card">
          <div className="portal-hero-profile">
            <Photo id={id} name={person.name} src={personSettings.photo} />
            <div className="portal-hero-meta">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span className="eyebrow">{person.title}</span>
                {person.badge && <span className="admin-badge green">{person.badge}</span>}
              </div>
              <h1 style={{ fontSize: 'clamp(24px, 3.5vw, 36px)', margin: '4px 0 6px' }}>
                {person.name}
              </h1>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <div className="portal-presence-toggle">
                  <span style={{ fontSize: '11px', textTransform: 'uppercase', fontWeight: 700 }}>
                    {t('Status:', 'ሁኔታ:')}
                  </span>
                  {(['available', 'busy', 'offline'] as const).map(st => (
                    <button
                      key={st}
                      type="button"
                      className={`presence-btn ${personSettings.presence === st ? 'active ' + st : ''}`}
                      onClick={() => togglePresence(st)}
                    >
                      <span className={`chat-avail-dot ${st === 'available' ? 'live' : ''}`} />
                      {st === 'available' ? t('Available', 'ዝግጁ') : st === 'busy' ? t('In Session', 'በቀጠሮ ላይ') : t('Offline', 'ከመስመር ውጭ')}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Practitioner Switcher & Quick Register Link */}
          <div className="portal-hero-controls">
            <label style={{ margin: 0 }}>
              <span className="eyebrow" style={{ color: 'var(--ink)' }}>
                {t('CLIENT CONVERSATION', 'የደንበኛ ውይይት')}
              </span>
              <select
                disabled={recording || sending || Boolean(draftAudio)}
                value={activeConversation}
                onChange={e => {
                  setActiveConversation(e.target.value);setTab('chat');setMobileInbox(false);
                  setReplyText('');
                  setDraftAudio('');
                }}
                style={{ marginTop: '6px' }}
              >
                <option value="">Select a client conversation</option>
                {conversations.filter(c => c.therapist_id === id).map(c => <option key={c.id} value={c.id}>Client {c.client_id.slice(0, 8)}</option>)}
              </select>
            </label>

            <button className="portal-register-chip" onClick={()=>setTab('rates')}>Availability & hours ↗</button>
          </div>
        </section>

        {/* ── PORTAL NAVIGATION TABS ── */}
        <nav className="portal-tabs-upgraded" aria-label={t('Portal navigation', 'የፖርታል ማውጫ')}>
          {tabs.map(([key, , label, badgeCount]) => (
            <button
              key={key}
              aria-pressed={tab === key}
              onClick={() => setTab(key)}
              className="portal-tab-btn"
            >
              <span>{key==='overview'?<LayoutDashboard size={18}/>:key==='chat'?<MessageCircle size={18}/>:key==='calendar'?<CalendarDays size={18}/>:key==='rates'?<SlidersHorizontal size={18}/>:key==='profile'?<UserRound size={18}/>:key==='wallet'?<WalletCards size={18}/>:<ClipboardList size={18}/>}</span>
              <strong>{label}</strong>
              {badgeCount !== undefined && badgeCount > 0 && (
                <span className="portal-tab-badge">{badgeCount}</span>
              )}
            </button>
          ))}
        </nav>

        {/* ══ TAB 1: OVERVIEW ════════════════════════════════════ */}
        {tab === 'overview' && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            <div className="admin-metrics">
              <div className="admin-metric-card">
                <small>{t("Today's Appointments", 'የዛሬ ቀጠሮዎች')}</small>
                <strong>{todayBookings.length}</strong>
                <span className="trend">
                  {todayBookings.length > 0 ? t('Active schedule', 'ቀጠሮ አለዎት') : t('Clear today', 'ዛሬ ክፍት ነው')}
                </span>
              </div>
              <div className="admin-metric-card">
                <small>{t('Pending Inquiries / Bookings', 'በመጠባበቅ ላይ ያሉ')}</small>
                <strong style={{ color: pendingAppointments.length > 0 ? 'var(--danger)' : 'inherit' }}>
                  {pendingAppointments.length}
                </strong>
                <span className="trend">
                  {pendingAppointments.length > 0 ? '⚠ ' + t('Requires confirmation', 'ማረጋገጫ ይፈልጋል') : '✓ ' + t('All confirmed', 'ሁሉም የተረጋገጡ')}
                </span>
              </div>
              <div className="admin-metric-card">
                <small>{t('Client messages', 'የቻት መልዕክቶች')}</small>
                <strong>{messages.filter(m=>m.therapist===id).length}</strong>
                <span className="trend">
                  <NextLink href="#" onClick={e => { e.preventDefault(); setTab('chat'); }} style={{ fontSize: '11px', textDecoration: 'underline' }}>
                    {t('Open desk →', 'ቻት ክፈት →')}
                  </NextLink>
                </span>
              </div>
              <div className="admin-metric-card">
                <small>{t('Booked session value', 'የተያዙ ቀጠሮዎች ዋጋ')}</small>
                <strong>{money(appointments.filter(a=>a.status==='confirmed'||a.status==='completed').reduce((n,a)=>n+a.price,0))}</strong>
                <span className="trend">{t('Confirmed & completed · not payment received','የተረጋገጡ እና የተጠናቀቁ ቀጠሮዎች')}</span>
              </div>
            </div>

            {/* Quick Actions & Pending Requests */}
            {pendingAppointments.length > 0 && (
              <div className="portal-alert-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                  <div>
                    <h3 style={{ fontSize: '18px', margin: '0 0 4px' }}>
                      ⚡ {t('Action Required: Pending Appointments', 'ትኩረት: ማረጋገጫ የሚጠብቁ ቀጠሮዎች')}
                    </h3>
                    <p style={{ margin: 0, fontSize: '13px' }}>
                      {t('You have clients waiting for booking confirmation.', 'ቀጠሮ ያቀረቡ ደንበኞች አሉ።')}
                    </p>
                  </div>
                  <button className="solid compact" onClick={() => setTab('calendar')}>
                    {t('Manage in Calendar', 'በቀጠሮ ሰሌዳው ይመልከቱ')} →
                  </button>
                </div>
              </div>
            )}

            <div className="portal-overview-grid">
              {/* Upcoming Appointments */}
              <div className="admin-chart-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                  <h3 style={{ fontSize: '18px' }}>{t('Upcoming Appointments', 'መጪ ቀጠሮዎች')}</h3>
                  <button onClick={() => setTab('calendar')} style={{ fontSize: '11px', padding: '6px 10px' }}>
                    {t('Full Calendar', 'ሙሉ ሰሌዳ')}
                  </button>
                </div>

                {!appointments.some(a => a.date >= dateKey() && a.status !== 'cancelled') ? (
                  <div className="empty-state">
                    <p>{t('No appointment requests yet. New requests will appear here.', 'ቀጠሮ የለም። እንደ ደንበኛ የሙከራ ቀጠሮ ይያዙ።')}</p>
                    <NextLink className="solid compact" href={`/schedule/${id}`}>
                      {t('Preview booking page', 'ቀጠሮ ይሞክሩ')}
                    </NextLink>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {appointments
                      .filter(a => a.date >= dateKey() && a.status !== 'cancelled')
                      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
                      .map(a => (
                        <div key={a.id} className="portal-appointment-row">
                          <div>
                            <strong>{a.client}</strong>{a.phone && <p><a href={`tel:${a.phone}`}>{a.phone}</a>{a.language && ` · ${a.language}`}</p>}
                            <small style={{ display: 'block', color: 'var(--muted-text)', marginTop: '2px' }}>
                              📅 {date(`${a.date}T12:00`)} · ⏰ {chatClock(a.time).western} ({a.sessionKind==='live_call'?'◉ Live audio · 30 min':a.medium === 'online' ? '💻 Online' : '🏥 In-person'})
                            </small>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span className={`admin-badge ${a.status === 'confirmed' ? 'green' : 'amber'}`}>
                              {statusLabel(a.status, t)}
                            </span>
                            {a.status === 'pending' && (
                              <small>Awaiting Addis Psychology confirmation</small>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Chat & Package Activity */}
              <div className="admin-chart-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                  <h3 style={{ fontSize: '18px' }}>{t('Client Inquiries & Chat', 'የደንበኛ ውይይቶች')}</h3>
                  <button onClick={() => setTab('chat')} className="solid compact">
                    💬 {t('Open Desk', 'ቻት ክፈት')}
                  </button>
                </div>

                {!inbox.length ? (
                  <p className="muted">{t('No client messages yet.', 'መልዕክት የለም።')}</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {messages.filter(m=>m.therapist===id).slice(-3).map(m => (
                      <div key={m.id} style={{ border: '1px solid var(--ink)', padding: '10px', background: m.from === 'therapist' ? 'var(--surface-soft)' : 'var(--paper)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', fontFamily: 'Space Mono, monospace' }}>
                          <strong>{m.from === 'client' ? t('Client Inquiry', 'የደንበኛ ጥያቄ') : person.name}</strong>
                          <span>{messageClock(m.at).western}</span>
                        </div>
                        <p style={{ margin: '6px 0 0', fontSize: '13px' }}>
                          <MessageText text={m.text||t('Voice note','የድምፅ መልዕክት')}/>
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ marginTop: '20px', borderTop: '2px solid var(--ink)', paddingTop: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '12px', fontWeight: 700 }}>{t('Practice Rates', 'የቀጠሮ ዋጋዎች')}</span>
                    <NextLink href="#" onClick={e => { e.preventDefault(); setTab('rates'); }} style={{ fontSize: '11px' }}>
                      {t('Adjust →', 'አስተካክል →')}
                    </NextLink>
                  </div>
                  <div style={{ display: 'flex', gap: '16px', marginTop: '6px', fontSize: '12px' }}>
                    <span>💻 Online: <strong>{money(personSettings.online)}</strong></span>
                    <span>🏥 In-Person: <strong>{money(personSettings.inperson)}</strong></span>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* ══ TAB 2: DEDICATED THERAPIST LIVE CHAT DESK ══════════ */}
        {tab === 'chat' && (
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className={`therapist-chat-workspace ${showChatInfo ? 'show-chat-info' : ''} ${mobileInbox?'portal-show-inbox':'portal-show-thread'}`}
          >
            {/* Header / Sub-bar */}
            <div className="therapist-chat-header">
              <button type="button" onClick={() => setTab('overview')} aria-label={t('Back to portal', 'ወደ ፖርታል ተመለስ')}>←</button>
              <div className="therapist-desk-title"><span className="eyebrow">PRIVATE CONVERSATION</span><h2>{selectedClient?'Client '+selectedClient.client_id.slice(0,8):'Your client inbox'}</h2></div>
              <div className="therapist-desk-actions"><button onClick={()=>setMobileInbox(v=>!v)} className="portal-inbox-toggle"><MessageCircle size={16}/> Inbox {inbox.length}</button><button className="chat-info-toggle" aria-expanded={showChatInfo} onClick={()=>{setShowChatInfo(v=>!v);setMobileInbox(true);}}>Quick replies</button></div>
            </div>

            {/* Split workspace: Client metadata on left, Chat stream on right */}
            <div className="therapist-chat-split">
              {/* Left Column: Client Case Info & Quick Clinical Actions */}
              <aside className="therapist-chat-client-info">
                <div className="portal-inbox-heading"><h3>Conversations</h3><span>{inbox.length}</span></div>
                <label className="portal-inbox-search"><Search size={16}/><input aria-label="Search client conversations" placeholder="Find a conversation…" value={clientSearch} onChange={e=>setClientSearch(e.target.value)}/></label>
                <div className="portal-inbox-filters"><button aria-pressed={!unreadOnly} onClick={()=>setUnreadOnly(false)}>All</button><button aria-pressed={unreadOnly} onClick={()=>setUnreadOnly(true)}>Unread</button></div>
                {cloudError&&<p role="alert">Messages could not sync. <button onClick={()=>void refreshDirectory()}>Retry connection</button></p>}
                {!messagesReady&&!inbox.length&&<p role="status">Loading your conversations…</p>}
                {messagesReady&&!inbox.length&&<p className="portal-inbox-empty">When a client messages your profile, their conversation appears here. This inbox uses your signed-in practitioner account.</p>}
                {inbox.length>0&&!visibleInbox.length&&<p className="portal-inbox-empty">No matching conversations.</p>}
                <div className="portal-inbox-list">{visibleInbox.map(c=><button key={c.id} aria-pressed={activeConversation===c.id} disabled={recording||sending||!!draftAudio} onClick={()=>{setActiveConversation(c.id);setReplyText('');setSendError('');setMobileInbox(false);}}><span className="portal-client-initial">{c.client_id.slice(0,2).toUpperCase()}</span><span className="portal-client-preview"><strong>Client {c.client_id.slice(0,8)}</strong><small>{c.last?.audio?'Voice note':c.last?.text?.replace(/[*~`]/g,'')||'Start a conversation'}</small></span><span className="portal-inbox-status">{c.last&&<time>{messageClock(c.last.at).western}</time>}{c.unread>0&&<b>{c.unread}</b>}</span></button>)}</div>
                {/* Quick Clinical Response Presets */}
                <details className="clinical-presets-box" open={showChatInfo}><summary>Quick reply suggestions</summary>
                  <span className="eyebrow">{t('CLINICAL PRESET RESPONSES', 'ዝግጁ የሕክምና ምላሾች')}</span>
                  <div className="presets-list">
                    {CLINICAL_TEMPLATES.map((tmpl, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className="preset-btn"
                        onClick={() => {setReplyText(tmpl.text);setMobileInbox(false);}} disabled={!activeConversation}
                      >
                        <strong>+ {tmpl.label}</strong>
                        <small>{tmpl.text.slice(0, 60)}…</small>
                      </button>
                    ))}
                  </div>
                </details>
              </aside>

              {/* Right Column: Live Conversation Thread & Practitioner Composer */}
              <div className="therapist-chat-main">
                {roomVisible&&selectedClient&&<div className="therapist-live-call-action"><span>Live audio with this client</span><LiveCallButton conversation={selectedClient.id}/></div>}
                {roomVisible&&selectedClient&&<ConversationEarnings key={selectedClient.id} conversation={selectedClient.id} latest={thread.findLast(m=>m.from==='client')?.id}/>}
                <div className="therapist-message-stream"><AssessmentConversation conversationId={activeConversation||undefined} canAssign/>
                  {!thread.length ? (
                    <div className="empty-chat-desk">
                      <span style={{ fontSize: '32px' }}>💬</span>
                      <h3>{t('No messages in this thread yet.', 'እስካሁን ምንም መልዕክት የለም።')}</h3>
                      <p>
                        {t(
                          activeConversation?'Send a welcome note, or wait for your client’s next message.':'Choose a client from your inbox to read and reply. New conversations appear when clients message your profile.',
                          'ደንበኞች መልዕክት ሲልኩ እዚህ ይደርሳል። ሰላምታ ለመላክ ከዚህ በታች መጻፍ ይችላሉ።'
                        )}
                      </p>
                    </div>
                  ) : (
                    thread.map(m => {
                      const isMe = m.from === 'therapist';
                      return (
                        <motion.article
                          key={m.id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className={`therapist-message-bubble ${isMe ? 'from-therapist' : 'from-client'}`}
                        >
                          {m.text && <EditableMessage message={m} mine={isMe} bodyClass="msg-content" meta={<MessageStamp at={m.at} mine={isMe} read={wasMessageRead(m.at,peerReadAt)} edited={!!m.editedAt}/>} />}
                          {m.audio && (
                            <div className="msg-audio-wrap">
                              <PrivateAudio src={m.audio} />
                            </div>
                          )}
                          {!m.text&&<MessageStamp at={m.at} mine={isMe} read={wasMessageRead(m.at,peerReadAt)}/>}
                        </motion.article>
                      );
                    })
                  )}
                  <div ref={chatBottomRef} />
                </div>

                {/* Practitioner Composer */}
                <div className="therapist-composer-dock">
                  <ConversationActivity state={activity.remote} name={t('Client','ደንበኛ')} />
                  {sendError && <p className="native-error-bar" role="alert">{sendError}</p>}
                  {recording ? (
                    <div className="recording-live-strip">
                      <span className="recording-pulse" />
                      <strong>
                        {t('Recording Clinical Voice Note', 'የድምፅ ማስታወሻ በመቅዳት ላይ')}: {Math.floor(recordSeconds / 60)}:{String(recordSeconds % 60).padStart(2, '0')}
                      </strong>
                      <button onClick={() => recorderRef.current?.stop()} className="solid compact">
                        {t('Done Recording', 'ጨርስ')}
                      </button>
                    </div>
                  ) : draftAudio ? (
                    <div className="audio-preview-strip">
                      <PrivateAudio src={draftAudio} />
                      <button type="button" onClick={() => setDraftAudio('')}>
                        {t('Discard', 'ሰርዝ')}
                      </button>
                      <button type="button" className="solid" onClick={handleSendVoice}>
                        🎙️ {t('Send Voice Response', 'የድምፅ ምላሽ ላክ')}
                      </button>
                    </div>
                  ) : (
                    <form
                      onSubmit={e => {
                        e.preventDefault();
                        handleSendText();
                      }}
                      className="therapist-input-form"
                    >
                      <RichMessageEditor label={t('Reply to client','ለደንበኛ ምላሽ')} value={replyText} disabled={!activeConversation||sending} onChange={value=>{setReplyText(value);activity.typing(Boolean(value.trim()));}} placeholder={activeConversation?'Write a reply…':'Choose a conversation to reply'} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();handleSendText();}}}/>
                      <div className="therapist-input-actions">
                        <button
                          type="button"
                          onClick={startRecording} disabled={!activeConversation||sending}
                          title={t('Record voice note', 'የድምፅ መልዕክት ቅረፅ')}
                          style={{ fontSize: '18px', padding: '0 14px' }}
                        >
                          <Mic size={20}/>
                        </button>
                        <button type="submit" className="solid" disabled={sending || !activeConversation || !replyText.trim()}>
                          <Send size={18}/><span className="sr-only">Send reply</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            </div>
          </motion.section>
        )}

        {/* ══ TAB 3: CALENDAR & APPOINTMENTS ══════════════════════ */}
        {tab === 'assessments' && <TherapistAssessments/>}
        {tab === 'calendar' && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            <PortalCalendar key={id} id={id} />
          </motion.div>
        )}

        {/* ══ TAB 4: RATES & WORKING HOURS ════════════════════════ */}
        {tab === 'wallet' && <TherapistWallet canCashOut={!person.badge} />}
        {tab === 'rates' && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            <PortalSettings key={`rates-${id}`} id={id} />
          </motion.div>
        )}

        {/* ══ TAB 5: PUBLIC PROFILE & PHOTO ═══════════════════════ */}
        {tab === 'profile' && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            <PortalSettings key={`profile-${id}`} id={id} profile />
          </motion.div>
        )}

        {/* ── FOOTER ACTIONS & RESET MODAL ── */}
        <div className="portal-footer" style={{ marginTop: '40px' }}>
          <small>
            {t(
              'Your client conversations are private. Keep your availability and profile up to date.',
              'የደንበኞችዎ ውይይቶች የግል ናቸው። የሥራ ሰዓትዎን እና መገለጫዎን ያዘምኑ።'
            )}
          </small>
          <button onClick={() => setReset(true)} style={{ fontSize: '11px' }}>
            {t('Reset local preferences', 'የማሳያ መረጃ አጥፋ')}
          </button>
        </div>

        {reset && (
          <Modal title={t('Reset local preferences?', 'የዚህን አሳሽ ማሳያ ዳግም ያስጀምሩ?')} close={() => setReset(false)}>
            <p>
              {t(
                'This resets local preferences. It does not delete your cloud messages or practice.',
                'ይህ የተቀመጡ የማሳያ ቀጠሮዎችን፣ የተመዘገቡ ባለሙያዎችንና መልዕክቶችን ከዚህ አሳሽ ያስወግዳል።'
              )}
            </p>
            <button
              className="solid"
              onClick={() => {
                clear();
                setReset(false);
                setTab('overview');
              }}
            >
              {t('Reset preferences', 'ማሳያውን ዳግም ጀምር')}
            </button>
          </Modal>
        )}
      </main>
      <Footer />
    </>
  );
}

export default function PortalPage() {
  return (
    <Suspense>
      <TherapistPortalInner />
    </Suspense>
  );
}
