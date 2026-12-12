'use client';

import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { usePlatform } from '@/components/Platform';
import PrivateAudio from '@/components/PrivateAudio';
import { createVoiceRecorder } from '@/lib/voice';
import { requestCall } from '@/components/AudioCalls';
import { therapistAvailability } from '@/lib/presence';
import {
  Mic,
  Send,
  MessageSquare,
  Shield,
  Calendar,
  CreditCard,
  Search,
  Plus,
  ArrowLeft,
  ArrowUpRight,
  Phone,
  Sun,
  Moon,
  Palette,
  Home,
  Wallet,
  UserRound,
  Sparkles,
  LockKeyhole,
  Headphones,
  CheckCheck,
  Package,
  Heart,
  SlidersHorizontal,
} from 'lucide-react';
import './chat.css';
import '@/components/care-modern.css';
import PaymentCheckout from '@/components/PaymentCheckout';
import { Photo, Modal } from '@/components/Shell';
import { bundles, formatVoiceTime } from '@/lib/commerce';
import { PACKAGE_PRINCIPAL, moneyCents, serviceFee } from '@/lib/payment-policy';
import { motion, AnimatePresence } from 'framer-motion';
import { useConversationActivity } from '@/lib/useConversationActivity';
import ConversationActivity from '@/components/ConversationActivity';
import EditableMessage from '@/components/EditableMessage';
import ChatAvailability from '@/components/ChatAvailability';
import {AssessmentConversation} from '@/components/AssessmentManagement';
import {AssessmentChatDemo} from '@/components/AssessmentPreview';
import GuestChatDemo from '@/components/GuestChatDemo';
import PackageArtwork from '@/components/PackageArtwork';
import TherapistBio from '@/components/TherapistBio';
import { chatClock, messageClock } from '@/lib/chat-time';

const savedKey='addis-saved-therapists';
function subscribeSaved(callback:()=>void) { window.addEventListener('storage',callback); window.addEventListener('addis-saved-change',callback); return ()=>{window.removeEventListener('storage',callback);window.removeEventListener('addis-saved-change',callback);}; }
function readSaved() { try{return localStorage.getItem(savedKey)||'[]';}catch{return '[]';} }
function parseSaved(value:string):number[] { try {const ids=JSON.parse(value);return Array.isArray(ids)?ids.filter((id:unknown)=>typeof id==='number'):[];} catch{return [];} }

type PackageKind = 'text' | 'voice' | 'comprehensive' | 'combined';

function TrueFullscreenChat() {
  const {
    t,
    people: allPeople,
    directoryReady,
    directoryError,
    refreshDirectory,
    balance,
    messages,
    send,
    markAsRead,
    unreadConversation,
    userId,
    ownTherapistId,
    conversations,
    setActiveConversation,
    setViewedConversation,
    ensureConversation,
    lang,
    settings,
    theme,
    setTheme,
  } = usePlatform();
  const people = allPeople.filter(p => !p.badge);

  const params = useSearchParams();
  const initialId = Number(params.get('therapist') || (people[0] ? people[0].id : 1));

  const [chosenId, setSelectedId] = useState<number | null>(null);
  const requestedId = chosenId ?? initialId;
  const selectedId = people.some(p => p.id === requestedId) ? requestedId : people[0]?.id ?? initialId;
  const selectedConversationId = conversations.find(c => c.therapist_id === selectedId && c.client_id === userId)?.id;
  const [showMobileList, setShowMobileList] = useState(!params.get('therapist'));
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [connectionFilter, setConnectionFilter] = useState<'all' | 'saved' | 'ongoing'>('all');
  const savedTherapists=parseSaved(useSyncExternalStore(subscribeSaved,readSaved,()=> '[]'));
  const [sortBy, setSortBy] = useState('available');
  const toggleSaved = (id:number) => { const next=savedTherapists.includes(id)?savedTherapists.filter(value=>value!==id):[...savedTherapists,id]; try { localStorage.setItem(savedKey,JSON.stringify(next)); window.dispatchEvent(new Event('addis-saved-change')); } catch {} };
  const matchesConnection = (p: (typeof people)[number]) => {
    const query=searchQuery.trim().toLowerCase();
    return [p.name,p.title,...p.specialties,...p.languages].join(' ').toLowerCase().includes(query)
      && (!onlineOnly || getTherapistAvailability(p.id).isOnline)
      && (connectionFilter!=='saved' || savedTherapists.includes(p.id))
      && (connectionFilter!=='ongoing' || conversations.some(c=>c.therapist_id===p.id&&c.client_id===userId));
  };
  const [inputText, setInputText] = useState('');
  const [isHoldingVoice, setIsHoldingVoice] = useState(false);
  const [isSlidToCancel, setIsSlidToCancel] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');
  const [purchaseNotice, setPurchaseNotice] = useState('');
  const [quickPackageModal, setQuickPackageModal] = useState(false);
  const [modalStep, setModalStep] = useState<'pick' | 'pay'>('pick');
  const [modalBundle, setModalBundle] = useState<PackageKind>('comprehensive');
  const [guestDemo,setGuestDemo]=useState(false);
  const [bioId, setBioId] = useState<number | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const activity = useConversationActivity(selectedConversationId, userId, isHoldingVoice);
  const isTherapistTyping = activity.remote !== 'idle';
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdStartTime = useRef<number>(0);
  const stoppedDuration = useRef(0);
  const touchStartPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const isCanceledRef = useRef(false);
  const pointerHeld = useRef(false);
  const alive = useRef(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recordedChunks = useRef<BlobPart[]>([]);

  const activePerson = people.find(p => p.id === selectedId);
  const credits = balance(selectedId);
  const thread = messages.filter(m => m.therapist === selectedId);
  const hasCredits = !!userId && credits.texts + credits.voiceSeconds > 0;
  const lastMessageId = thread.at(-1)?.id;

  useEffect(() => {
    if (!userId || !hasCredits || ownTherapistId || !people.some(p => p.id === selectedId && !p.badge) || selectedConversationId) return;
    void ensureConversation(selectedId).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, userId, hasCredits, ownTherapistId, people.length, selectedConversationId]);

  useEffect(() => {
    setActiveConversation(selectedConversationId || '');
    setViewedConversation(selectedConversationId || '');
    return () => {
      setActiveConversation('');
      setViewedConversation('');
    };
  }, [selectedConversationId, setActiveConversation, setViewedConversation]);

  useEffect(() => {
    const read = () => {
      if (selectedConversationId && lastMessageId && document.visibilityState === 'visible') {
        void markAsRead(selectedConversationId, lastMessageId);
      }
    };
    read();
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, [selectedConversationId, lastMessageId, markAsRead]);

  const isLowCredits = (credits.texts > 0 && credits.texts <= 5) || (credits.voiceSeconds > 0 && credits.voiceSeconds <= 60);

  const s = settings(selectedId);
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  function getTherapistAvailability(therapistId: number) {
    return therapistAvailability(settings(therapistId), clock);
  }
  const { isOnline: isAvailableNow } = getTherapistAvailability(selectedId);

  const cycleTheme = () => {
    if (theme === 'white') setTheme('dark');
    else if (theme === 'dark') setTheme('colorful');
    else setTheme('white');
  };

  function openPackageModal(bundle?: PackageKind) {
    if (bundle) {
      setModalBundle(bundle);
      setModalStep('pay');
    } else {
      setModalStep('pick');
    }
    setQuickPackageModal(true);
  }

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      pointerHeld.current = false;
      isCanceledRef.current = true;
      if (timerRef.current) clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state === 'recording') {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach(track => track.stop());
    };
  }, []);

  useEffect(() => {
    const stream=messagesEndRef.current?.parentElement;
    if (!stream) return;
    const hasMessages=messages.some(message=>message.therapist===selectedId);
    if (hasMessages || isTherapistTyping) stream.scrollTo({top:stream.scrollHeight,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    else stream.scrollTo({top:0,behavior:'auto'});
  }, [messages, selectedId, isTherapistTyping]);

  // ── HOLD-TO-RECORD VOICE NOTE (PUSH-TO-TALK WITH SLIDE-TO-CANCEL) ──
  async function handleVoicePointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    e.preventDefault();
    if (pointerHeld.current || recorderRef.current || sendingRef.current) return;
    pointerHeld.current = true;
    setErrorMessage('');
    isCanceledRef.current = false;
    setIsSlidToCancel(false);

    if (!credits.voiceSeconds) {
      pointerHeld.current = false;
      setErrorMessage(t('No voice credits remaining. Add a package to send audio.', 'የድምፅ ክሬዲት አልቋል። ጥቅል ይግዙ።'));
      openPackageModal();
      return;
    }

    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        pointerHeld.current = false;
        setErrorMessage(t('Microphone is not supported in this browser.', 'ማይክሮፎን አይደገፍም።'));
        return;
      }

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}

      touchStartPos.current = { x: e.clientX, y: e.clientY };

      const mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current || !pointerHeld.current) {
        mediaStream.getTracks().forEach(t => t.stop());
        return;
      }
      streamRef.current = mediaStream;

      const rec = createVoiceRecorder(mediaStream);
      recorderRef.current = rec;
      recordedChunks.current = [];

      rec.ondataavailable = ev => {
        if (ev.data.size) recordedChunks.current.push(ev.data);
      };

      rec.onstop = async () => {
        recorderRef.current = null;
        pointerHeld.current = false;
        if (alive.current) setIsHoldingVoice(false);
        if (timerRef.current) clearInterval(timerRef.current);
        mediaStream.getTracks().forEach(t => t.stop());

        const elapsed = stoppedDuration.current || performance.now() - holdStartTime.current;
        if (alive.current && !isCanceledRef.current && elapsed >= 350 && recordedChunks.current.length > 0) {
          const blob = new Blob(recordedChunks.current, { type: rec.mimeType || 'audio/webm' });
          const audioUrl = URL.createObjectURL(blob);
          sendingRef.current = true;
          setSending(true);
          const result = await send(selectedId, 'voice', audioUrl, elapsed / 1000);
          URL.revokeObjectURL(audioUrl);
          sendingRef.current = false;
          if (alive.current) {
            setSending(false);
            if (!result.ok) setErrorMessage(result.error || 'Voice note could not be sent. Please retry.');
          }
        }
      };

      rec.start();
      holdStartTime.current = performance.now();
      stoppedDuration.current = 0;
      setIsHoldingVoice(true);
      setRecordSeconds(0);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate?.(40);
      }

      timerRef.current = setInterval(() => {
        const sec = (performance.now() - holdStartTime.current) / 1000;
        setRecordSeconds(Math.floor(sec));
        if (sec >= credits.voiceSeconds && rec.state === 'recording') {
          handleVoicePointerUp(e);
        }
      }, 100);
    } catch {
      pointerHeld.current = false;
      streamRef.current?.getTracks().forEach(track => track.stop());
      recorderRef.current = null;
      setErrorMessage(t('Microphone permission denied.', 'ማይክሮፎን አልተፈቀደም።'));
    }
  }

  function handleVoicePointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (!isHoldingVoice) return;
    const deltaX = touchStartPos.current.x - e.clientX;
    if (deltaX > 60) {
      if (!isCanceledRef.current) {
        isCanceledRef.current = true;
        setIsSlidToCancel(true);
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate?.(25);
        }
      }
    } else if (isCanceledRef.current) {
      isCanceledRef.current = false;
      setIsSlidToCancel(false);
    }
  }

  function handleVoicePointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    pointerHeld.current = false;
    if (!recorderRef.current || recorderRef.current.state !== 'recording') return;
    stoppedDuration.current = performance.now() - holdStartTime.current;
    setIsHoldingVoice(false);
    if (timerRef.current) clearInterval(timerRef.current);

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}

    const elapsed = performance.now() - holdStartTime.current;
    if (isCanceledRef.current) {
      setErrorMessage(t('Voice recording canceled.', 'የድምፅ ቅጂው ተሰርዟል።'));
      setTimeout(() => setErrorMessage(''), 2500);
    } else if (elapsed < 350) {
      setErrorMessage(t('Hold button down to record, release to send.', 'ለመቅዳት ተጭነው ይያዙ፣ ለመላክ ይልቀቁ።'));
      setTimeout(() => setErrorMessage(''), 3000);
    }

    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
    setIsSlidToCancel(false);
  }

  function handleVoicePointerCancel(e: React.PointerEvent<HTMLButtonElement>) {
    isCanceledRef.current = true;
    handleVoicePointerUp(e);
  }

  async function handleSendText(customText?: string) {
    const text = (customText ?? inputText).trim();
    if (!text || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    activity.stop();
    const result = await send(selectedId, 'text', text);
    sendingRef.current = false;
    setSending(false);
    if (result.ok) {
      setInputText('');
      setErrorMessage('');
    } else {
      setErrorMessage(result.error || 'Message failed. Please retry.');
    }
  }

  function handleSelectBundle(bundleId: PackageKind) {
    setModalBundle(bundleId);
    setModalStep('pay');
  }

  if (ownTherapistId || !activePerson) {
    const userCredits = balance(0);
    const loading = !ownTherapistId && !directoryReady && !directoryError;
    return (
      <div className="pure-fullscreen-chat chat-modern" data-chat-theme={theme}>
        <nav className="chat-rail" aria-label="Chat navigation">
          <Link href="/" className="chat-brand" title="Addis Psychology">
            <Image src="/addis-mark.png" alt="Addis Psychology home" width={38} height={38} unoptimized/>
          </Link>
          <div className="chat-rail-links">
            <Link href="/therapists" aria-label="Therapists" title="Therapists">
              <Home size={20} />
            </Link>
            <Link href="/chat" className="active" aria-label="Conversations" aria-current="page" title="Conversations">
              <MessageSquare size={20} />
            </Link>
            <Link href="/packages" aria-label="Packages" title="Packages">
              <Package size={20} />
            </Link>
            <Link href="/wallet" aria-label="Wallet" title="Wallet">
              <Wallet size={20} />
            </Link>
          </div>
          <div className="chat-rail-bottom">
            <button
              type="button"
              className="chat-rail-theme"
              onClick={cycleTheme}
              title={t(`Theme: ${theme}`, `ገጽታ: ${theme}`)}
              aria-label={t(`Switch theme: ${theme}`, `ገጽታ ቀይር`)}
            >
              {theme === 'white' ? <Sun size={18} /> : theme === 'dark' ? <Moon size={18} /> : <Palette size={18} />}
            </button>
            <Link href="/account" className="chat-rail-account" aria-label="My account" title="My account">
              <UserRound size={20} />
            </Link>
          </div>
        </nav>
        <main className="chat-start">
          <section className="chat-start-card" aria-live="polite">
            <div className="chat-welcome-symbol">
              <MessageSquare size={29} />
              <span>
                <Sparkles size={15} />
              </span>
            </div>
            <span className="chat-overline">ADDIS PSYCHOLOGY / {t('YOUR SPACE TO TALK', 'የመወያያ ቦታዎ')}</span>
            <h1>
              {ownTherapistId
                ? t('Your conversations, all in one place.', 'ውይይቶችዎ በአንድ ቦታ።')
                : loading
                ? t('Making room for you…', 'ለእርስዎ ቦታ እያዘጋጀን ነው…')
                : directoryError
                ? t('Let’s reconnect.', 'እንደገና እንገናኝ።')
                : t('Good things start with a conversation.', 'ጥሩ ነገሮች በውይይት ይጀምራሉ።')}
            </h1>
            <p>
              {ownTherapistId
                ? t('Open your therapist workspace to connect with your clients.', 'ከደንበኞችዎ ጋር ለመወያየት ፖርታልዎን ይክፈቱ።')
                : directoryError ||
                  (loading
                    ? t('Your therapist directory will appear here shortly.', 'የባለሙያዎች ዝርዝር በቅርቡ ይታያል።')
                    : t(
                        'Find someone who understands. Connect with an approved therapist through private text and voice notes, at your own pace.',
                        'የሚረዳዎትን ባለሙያ ያግኙ። በግል ጽሑፍና ድምፅ መልዕክት በእርስዎ ጊዜ ይገናኙ።'
                      ))}
            </p>
            {directoryError && (
              <button className="solid" onClick={() => void refreshDirectory()}>
                {t('Try again', 'እንደገና ሞክር')}
              </button>
            )}
            {!loading && (
              <div className="chat-start-actions">
                <Link href={ownTherapistId ? '/portal' : '/therapists'}>
                  {ownTherapistId ? t('Open your workspace', 'ፖርታልዎን ይክፈቱ') : t('Find your therapist', 'ባለሙያዎን ይፈልጉ')}
                  <ArrowUpRight size={17} />
                </Link>
                <Link href="/packages">
                  {t('Explore packages', 'ጥቅሎችን ይመልከቱ')}
                  <Plus size={16} />
                </Link>
              </div>
            )}
            {!ownTherapistId && (
              <div className="chat-start-balance">
                <MessageSquare size={15} />
                <strong>{userCredits.texts}</strong> {t('texts', 'ጽሑፎች')}
                <span>·</span>
                <Mic size={15} />
                <strong>{(userCredits.voiceSeconds / 60).toFixed(1)}</strong> {t('voice min', 'የድምፅ ደቂቃ')}
                <Link href="/wallet">{t('My wallet', 'ቀሪ ሂሳብ')}</Link>
              </div>
            )}
            <div className="chat-start-features">
              <span>
                <Shield size={14} />
                {t('Private conversations', 'የግል ውይይቶች')}
              </span>
              <span>
                <Mic size={14} />
                {t('Text & voice', 'ጽሑፍና ድምፅ')}
              </span>
              <span>
                <CreditCard size={14} />
                {t('No subscription', 'ያለ ወርሃዊ ምዝገባ')}
              </span>
            </div>
            {!loading && !ownTherapistId && (
              <p className="chat-start-footnote">
                {t(
                  'You can buy credits before choosing a therapist. New practitioners appear after administrator approval.',
                  'ባለሙያ ከመምረጥዎ በፊት ጥቅል መግዛት ይችላሉ። አዳዲስ ባለሙያዎች ከተፈቀደላቸው በኋላ ይታያሉ።'
                )}
              </p>
            )}
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="pure-fullscreen-chat chat-modern" data-chat-theme={theme}>
      <nav className="chat-rail" aria-label={t('Chat navigation', 'የውይይት ማውጫ')}>
        <Link href="/" className="chat-brand" title="Addis Psychology">
          <Image src="/addis-mark.png" alt="Addis Psychology home" width={38} height={38} unoptimized/>
        </Link>
        <div className="chat-rail-links">
          <Link href="/therapists" title="Therapists" aria-label="Therapists">
            <Home size={20} />
          </Link>
          <Link href="/chat" className="active" title="Conversations" aria-label="Conversations" aria-current="page">
            <MessageSquare size={20} />
          </Link>
          <Link href="/packages" title="Packages" aria-label="Packages">
            <Package size={20} />
          </Link>
          <Link href="/appointments" title="Bookings" aria-label="Bookings">
            <Calendar size={20} />
          </Link>
          <Link href="/wallet" title="Wallet" aria-label="Wallet">
            <Wallet size={20} />
          </Link>
        </div>
        <div className="chat-rail-bottom">
          <button
            type="button"
            className="chat-rail-theme"
            onClick={cycleTheme}
            title={t(`Theme: ${theme}`, `ገጽታ: ${theme}`)}
            aria-label={t(`Switch theme: ${theme}`, `ገጽታ ቀይር`)}
          >
            {theme === 'white' ? <Sun size={18} /> : theme === 'dark' ? <Moon size={18} /> : <Palette size={18} />}
          </button>
          <Link href="/account" className="chat-rail-account" title="My account" aria-label="My account">
            <UserRound size={20} />
          </Link>
        </div>
      </nav>

      {/* ── MESSENGER CANVAS ── */}
      <div className={`chat-workspace-grid ${showMobileList ? 'mobile-show-sidebar' : ''}`}>
        {/* ── LEFT: CONVERSATION LIST (SIDEBAR) ── */}
        <aside className="chat-native-sidebar">
          <div className="chat-list-intro">
            <div className="chat-list-title">
              <div className="chat-heading-lockup"><h1>{t('Room to talk.', 'ለመወያየት ቦታ።')}</h1><Image src="/addis-mark.png" alt="Addis Psychology" width={45} height={45} unoptimized/></div>
              <Link href="/therapists" className="chat-new" aria-label="Find a therapist" title="Find a therapist">
                <Plus size={19} />
              </Link>
            </div>
            <p>
              <span className="chat-live-dot" />
              {people.filter(p => getTherapistAvailability(p.id).isOnline).length}{' '}
              {t('therapists online', 'ባለሙያዎች በመስመር ላይ')}
            </p>
          </div>

          <div className="native-sidebar-header">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              aria-label={t('Search therapists', 'ባለሙያ ፈልግ')}
              placeholder={t('Name, specialty, language…', 'ስም፣ ሙያ፣ ቋንቋ…')}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
            <Link
              href="/therapists"
              className="discreet-exit-btn"
              title={t('Exit to main platform', 'ወደ ዋናው ገጽ ተመለስ')}
            >
              ⌂
            </Link>
          </div>

          <div className="chat-list-filters">
            <button aria-pressed={!onlineOnly} onClick={() => setOnlineOnly(false)}>
              {t('All therapists', 'ሁሉም ባለሙያዎች')}
              <span>{people.length}</span>
            </button>
            <button aria-pressed={onlineOnly} onClick={() => setOnlineOnly(true)}>
              <span className="chat-live-dot" />
              {t('Online', 'በመስመር ላይ')}
            </button>
          </div>

          <div className="connection-tabs" aria-label="Care circle filters">{(['all','ongoing','saved'] as const).map(filter=><button key={filter} aria-pressed={connectionFilter===filter} onClick={()=>setConnectionFilter(filter)}>{filter==='all'?t('Explore','ፈልግ'):filter==='ongoing'?t('My chats','ውይይቶቼ'):t('Saved','የተቀመጡ')}</button>)}</div>
          <label className="connection-sort"><SlidersHorizontal size={13}/>{t('Sort by','ደርድር')}<select aria-label="Sort therapists" value={sortBy} onChange={e=>setSortBy(e.target.value)}><option value="available">{t('Availability first','ዝግጁ የሆኑ')}</option><option value="name">{t('Name A–Z','በስም')}</option><option value="experience">{t('Experience','ልምድ')}</option></select></label>
          <div className="chat-section-label">{t('YOUR CARE CONNECTIONS', 'የእርስዎ ባለሙያዎች')}</div>
          <div className="native-contacts-scroll">
            {!people.some(matchesConnection) && (
              <div className="care-empty">
                <h3>{connectionFilter==='saved'?t('Your circle starts here.','ባለሙያ ያስቀምጡ።'):connectionFilter==='ongoing'?t('A first hello awaits.','ውይይት ይጀምሩ።'):onlineOnly?t('A little quiet right now.','አሁን ዝግጁ የለም።'):t('Let’s try another search.','ሌላ ቃል ይፈልጉ።')}</h3>
                <p>{connectionFilter==='saved'?t('Tap a heart to keep a therapist close. Saved on this device.','ባለሙያ ለማስቀመጥ ልቡን ይጫኑ።'):connectionFilter==='ongoing'?t('Your started conversations will appear here.','የጀመሯቸው ውይይቶች እዚህ ይታያሉ።'):t('Search by name, specialty, or language. You can message while a therapist is away.','በስም፣ በሙያ ወይም በቋንቋ ይፈልጉ።')}</p>
                <button
                  className="care-back"
                  onClick={() => {
                    setOnlineOnly(false);
                    setConnectionFilter('all');
                    setSearchQuery('');
                  }}
                >
                  See all therapists
                </button>
              </div>
            )}
            {people
              .filter(matchesConnection)
              .sort(
                (a, b) =>
                  sortBy==='name'?a.name.localeCompare(b.name):sortBy==='experience'?b.yearsExperience-a.yearsExperience:Number(getTherapistAvailability(b.id).isOnline) - Number(getTherapistAvailability(a.id).isOnline)
              )
              .map(p => {
                const isSelected = p.id === selectedId;
                const avail = getTherapistAvailability(p.id);
                const conversation = conversations.find(c => c.therapist_id === p.id && c.client_id === userId);
                const msgCount = conversation ? unreadConversation(conversation.id) : 0;

                return (
                  <div key={p.id} className={`native-contact-item ${isSelected ? 'selected' : ''}`}>
                    <button
                      type="button"
                      className="native-avatar-wrap chat-bio-trigger"
                      aria-label={t(`About ${p.name}`, `ስለ ${p.name}`)}
                      onClick={() => setBioId(p.id)}
                    >
                      <Photo id={p.id} name={p.name} src={settings(p.id).photo} />
                      <span className={`native-dot ${avail.isOnline ? 'online' : ''}`} />
                    </button>
                    <button
                      type="button"
                      className="native-contact-details chat-contact-select"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setPurchaseNotice('');
                        setErrorMessage('');
                        setSelectedId(p.id);
                        setShowMobileList(false);
                      }}
                    >
                      <div className="native-name-row">
                        <strong>{p.name}</strong>
                        {msgCount > 0 && <span className="native-count-badge">{msgCount}</span>}
                      </div>
                      <small className="native-title-line">{p.title}</small><span className="connection-specialties">{p.specialties.slice(0,2).join(" · ")}</span>
                      <span className="native-avail-line">
                        {messages.filter(m => m.therapist === p.id).at(-1)?.text ||
                          (avail.isOnline
                            ? t('Available to connect', 'ለመወያየት ዝግጁ')
                            : `${chatClock(avail.start).western} – ${chatClock(avail.end).western}`)}
                      </span>
                    </button>
                    <button className="connection-save" aria-label={savedTherapists.includes(p.id)?`Unsave ${p.name}`:`Save ${p.name}`} aria-pressed={savedTherapists.includes(p.id)} onClick={()=>toggleSaved(p.id)}><Heart size={16} fill={savedTherapists.includes(p.id)?"currentColor":"none"}/></button>
                  </div>
                );
              })}
          </div>

          <div className="chat-sidebar-bottom"><Link className="assessment-chat-library-link" href="/assessments">Explore self-screening ↗</Link>
            <div className="chat-package-teaser">
              <div className="chat-teaser-top">
                <span className="chat-teaser-icon">
                  <Sparkles size={17} />
                </span>
                {userId && (
                  <span className="chat-teaser-balance">
                    {credits.texts} {t('texts', 'ጽሑፍ')} · {(credits.voiceSeconds / 60).toFixed(1)}m
                  </span>
                )}
              </div>
              <strong>{t('A little room to talk.', 'ለመወያየት ቦታ።')}</strong>
              <p>{t('Text or voice. Instant top up inside chat.', 'ጽሑፍ ወይም ድምፅ። በቀጥታ እዚሁ ይግዙ።')}</p>
              <button
                type="button"
                className="chat-teaser-btn"
                onClick={() => openPackageModal()}
              >
                {hasCredits ? t('Top up credits', 'ክሬዲት ይጨምሩ') : t('Buy a package', 'ጥቅል ይግዙ')}
                <ArrowUpRight size={15} />
              </button>
            </div>
            <span className="chat-private-caption">
              <LockKeyhole size={12} />
              {t('Your space. Your conversation.', 'የእርስዎ ቦታ። የእርስዎ ውይይት።')}
            </span>
          </div>
        </aside>

        {/* ── RIGHT / CENTER: ACTIVE CHAT THREAD ── */}
        <section className="chat-native-main">
          <header className="native-chat-header">
            <button
              type="button"
              className="native-mobile-back"
              onClick={() => setShowMobileList(true)}
              aria-label={t('Back to chats', 'ወደ ውይይቶች')}
            >
              <ArrowLeft size={20} />
            </button>

            <div className="native-profile-group">
              <button
                type="button"
                className="native-avatar-wrap chat-bio-trigger"
                onClick={() => setBioId(selectedId)}
                aria-label={t(`About ${activePerson.name}`, `ስለ ${activePerson.name}`)}
                title={t('View therapist profile', 'የባለሙያውን መገለጫ ይመልከቱ')}
              >
                <Photo id={selectedId} name={activePerson.name} src={s.photo} />
                <span className={`native-dot ${isAvailableNow ? 'online' : ''}`} />
              </button>
              <div className="native-profile-text"><span className="thread-eyebrow">{t("YOUR CARE CONNECTION","የእርስዎ ባለሙያ")}</span>
                <div className="native-name-inline">
                  <h2>{activePerson.name}</h2>
                  {activePerson.badge && <span className="admin-badge green mini-badge">{activePerson.badge}</span>}
                </div>
                <button className="thread-profile-link" onClick={()=>setBioId(selectedId)}>{t("Meet your therapist","ስለ ባለሙያዎ")} <ArrowUpRight size={11}/></button><div className="native-status-inline">
                  <span className={`native-dot-mini ${isAvailableNow ? 'online' : ''}`} />
                  <span className="status-countdown-label">
                    {isAvailableNow
                      ? t('Online · available', 'በመስመር ላይ · ዝግጁ')
                      : t('Offline · Message anytime', 'ከመስመር ውጭ · መልዕክት ይተዉ')}
                  </span>
                </div>
              </div>
            </div>

            <div className="native-header-actions">
              {userId && (
                <button
                  type="button"
                  className="native-header-credit-pill"
                  onClick={() => openPackageModal()}
                  title={t('Quick buy credits', 'ጥቅል ይግዙ')}
                >
                  <span>
                    {credits.texts}t · {(credits.voiceSeconds / 60).toFixed(1)}m
                  </span>
                  <strong>+ {t('Buy', 'ግዛ')}</strong>
                </button>
              )}
              <button
                type="button"
                className="native-book-icon-btn"
                title="Start audio call"
                aria-label="Start audio call"
                onClick={() => {
                  void ensureConversation(selectedId)
                    .then(requestCall)
                    .catch(error => setErrorMessage(error.message));
                }}
              >
                <Phone size={18} />
              </button>
              <button
                type="button"
                className="native-theme-chip"
                onClick={cycleTheme}
                title={t(`Theme: ${theme}. Click to switch.`, `ገጽታ: ${theme}`)}
                aria-label={t(`Current theme: ${theme}`, `አሁን ያለው ገጽታ: ${theme}`)}
              >
                {theme === 'white' ? <Sun size={18} /> : theme === 'dark' ? <Moon size={18} /> : <Palette size={18} />}
              </button>

              <Link href={`/schedule/${selectedId}`} className="native-book-icon-btn" title={t('Book Live Consultation', 'ቀጠሮ ያዙ')}>
                <Calendar size={18} />
              </Link>

              <Link
                href="/therapists"
                className="discreet-exit-btn"
                title={t('Exit chat to main platform', 'ወደ ዋናው ገጽ ተመለስ')}
                aria-label={t('Exit chat to main platform', 'ወደ ዋናው ገጽ ተመለስ')}
              >
                ⌂
              </Link>
            </div>
          </header>

          <div className="native-wallpaper-canvas" aria-label={t('Chat message history', 'የመልዕክት ታሪክ')}>
          {!isAvailableNow && (
            <ChatAvailability
              settings={s}
              now={clock}
              onMessage={() => {
                if (!userId || !credits.texts) {
                  openPackageModal();
                } else {
                  composerRef.current?.focus();
                }
              }}
            />
          )}


            <div className="therapist-discretion-note">
              <span>
                <Headphones size={14} /> {chatClock(s.chatStart).western} – {chatClock(s.chatEnd).western} ·{' '}
                {t('Addis Ababa', 'አዲስ አበባ')}
                <span className="chat-hours-ethiopian">
                  {chatClock(s.chatStart, lang === 'am').ethiopian} – {chatClock(s.chatEnd, lang === 'am').ethiopian} ·{' '}
                  {t('Ethiopian clock', 'የኢትዮጵያ ሰዓት')}
                </span>
              </span>
            </div>

            {!hasCredits && (
              <div className="credit-depleted-alert-card">
                <div className="alert-content-left">
                  <strong>{t('A package opens the conversation.', 'ጥቅል በመግዛት ውይይቱን ይጀምሩ።')}</strong>
                  <p>
                    {t(
                      `Browse freely. Buy a messaging package to send text or voice notes to ${activePerson.name} or any other therapist.`,
                      `ከ ${activePerson.name} ጋር ለመወያየት ክሬዲት አልቋል። መልዕክት ለመላክ እባክዎ ጥቅል ይግዙ።`
                    )}
                  </p>
                </div>
                {userId ? (
                  <button
                    type="button"
                    className="solid compact alert-action-btn"
                    onClick={() => openPackageModal()}
                  >
                    + {t('Buy a package', 'ጥቅል ይግዙ')}
                  </button>
                ) : (
                  <Link
                    className="solid compact alert-action-btn"
                    href={`/account?next=${encodeURIComponent(`/chat?therapist=${selectedId}`)}`}
                  >
                    Sign in / Create account →
                  </Link>
                )}
              </div>
            )}

            <div className="native-date-bubble">
              <span>
                {params.get('screen') === 'chat-design'
                  ? 'LOCAL PREVIEW · SAMPLE CONVERSATION'
                  : t('Your conversation', 'የእርስዎ ውይይት')}
              </span>
            </div>

            {!thread.length && (
              <div className="native-empty-box">
                <div className="chat-welcome-symbol">
                  <MessageSquare size={29} />
                  <span>
                    <Sparkles size={15} />
                  </span>
                </div>
                <span className="chat-overline">{t('A SPACE JUST FOR YOU', 'ለእርስዎ ብቻ የተዘጋጀ ቦታ')}</span>
                <h3>{t('A conversation can\nmake a difference.', 'ውይይት ለውጥ\nሊያመጣ ይችላል።')}</h3>
                <p>
                  {!hasCredits
                    ? t(
                        'Choose a messaging package to start. Your credits work with every approved therapist.',
                        'ውይይት ለመጀመር የመልዕክት ጥቅል ይግዙ። ክሬዲትዎ ከሁሉም ከተፈቀደላቸው ባለሙያዎች ጋር ይሰራል።'
                      )
                    : isAvailableNow
                    ? t(
                        `${activePerson.name} is online. Type a message or hold the mic button to record a voice note.`,
                        `${activePerson.name} አሁን በመስመር ላይ ናቸው። ጽሑፍ ይጻፉ ወይም ማይክሮፎኑን ተጭነው ይያዙ።`
                      )
                    : t(
                        `Leave ${activePerson.name} a message now. They can respond when they’re back.`,
                        `ለ ${activePerson.name} አሁኑኑ መልዕክት ይተዉ። ሲመለሱ መልስ ሊሰጡ ይችላሉ።`
                      )}
                </p>
                {hasCredits && (
                  <div className="chat-starter-list">
                    {[
                      t('I’d like to talk about how I’m feeling.', 'ስለ ስሜቴ መነጋገር እፈልጋለሁ።'),
                      t('I’m not sure where to start.', 'ከየት እንደምጀምር አላውቅም።'),
                    ].map(prompt => (
                      <button
                        key={prompt}
                        onClick={() => {
                          setInputText(prompt);
                          composerRef.current?.focus();
                        }}
                      >
                        {prompt}
                        <ArrowUpRight size={16} />
                      </button>
                    ))}
                  </div>
                )}
                {!hasCredits && (
                  <button
                    className="solid compact"
                    style={{ marginTop: '10px' }}
                    onClick={() => openPackageModal()}
                  >
                    + {t('Add Voice & Text Package', 'የቻት ጥቅል ይግዙ')}
                  </button>
                )}
              </div>
            )}

            <AnimatePresence initial={false}>
              {thread.map(m => {
                const isMe = m.from === 'client';
                return (
                  <motion.div
                    key={m.id}
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className={`native-msg-row ${isMe ? 'out' : 'in'}`}
                  >
                    <div className="native-bubble">
                      <small className="native-bubble-author">{isMe ? t('You', 'እርስዎ') : activePerson.name}</small>
                      {m.text && <EditableMessage message={m} mine={isMe} bodyClass="native-bubble-body" />}
                      {m.audio && (
                        <div className="native-bubble-audio">
                          <PrivateAudio src={m.audio} />
                          {m.durationSeconds && (
                            <small>
                              {formatVoiceTime(m.durationSeconds)}{' '}
                              {isMe ? t('of voice credit used', 'የተጠቀሙት የድምፅ ክሬዲት') : t('voice note', 'የድምፅ መልዕክት')}
                            </small>
                          )}
                        </div>
                      )}
                      <div className="native-bubble-meta">
                        <time
                          dateTime={m.at}
                          title={`${messageClock(m.at).western} · Addis Ababa / ${messageClock(m.at, lang === 'am').ethiopian} · Ethiopian clock`}
                        >
                          <span>{messageClock(m.at).western}</span>
                          <span className="message-ethiopian-time">
                            {messageClock(m.at, lang === 'am').ethiopian} · {t('Ethiopian', 'ኢትዮጵያ')}
                          </span>
                        </time>
                        {isMe && (
                          <span className="native-ticks" aria-label="Sent">
                            <CheckCheck size={14} />
                          </span>
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            <AssessmentConversation conversationId={selectedConversationId}/>{process.env.NODE_ENV==='development'&&<details className="assessment-thread-demo"><summary>Try an assessment inside this conversation</summary><AssessmentChatDemo compact/></details>}
            <ConversationActivity state={activity.remote} name={activePerson.name} />

            <div ref={messagesEndRef} />
          </div>

          <footer className="native-composer-dock">
            <div className="native-composer-balance-bar" aria-live="polite">
              <span className="balance-tokens">
                <MessageSquare size={13} /> <strong>{credits.texts}</strong> {t('texts', 'ጽሑፎች')} <span>·</span>{' '}
                <Mic size={13} /> <strong>{(credits.voiceSeconds / 60).toFixed(1)}</strong>{' '}
                {t('voice min', 'የድምፅ ደቂቃ')}
              </span>
              <button type="button" className="balance-topup-btn" onClick={() => openPackageModal()}>
                <Plus size={13} />
                {t('Add credits', 'ጥቅል ግዛ')}
              </button>
            </div>

            {isLowCredits && (
              <div className="credit-low-alert-pill" role="status">
                <span>
                  ⚠{' '}
                  {t(
                    `Balance: ${credits.texts} texts · ${formatVoiceTime(credits.voiceSeconds)} voice minutes. Top up to keep sending.`,
                    `የቀረው: ${credits.texts} ጽሑፎች · ${formatVoiceTime(credits.voiceSeconds)} የድምፅ ደቂቃ። ለመቀጠል ጥቅል ይግዙ።`
                  )}
                </span>
                <button type="button" onClick={() => openPackageModal()}>
                  {t('Top up →', 'ጥቅል ግዛ →')}
                </button>
              </div>
            )}

            {purchaseNotice && (
              <div role="status" className="native-success-bar">
                ✓ {purchaseNotice}
              </div>
            )}
            {errorMessage && (
              <div role="alert" className="native-error-bar">
                ⚠ {errorMessage}
              </div>
            )}

            {isHoldingVoice && (
              <div className={`native-voice-recording-strip ${isSlidToCancel ? 'canceling' : ''}`}>
                <div className="recording-wave-indicator">
                  <span className="native-recording-pulsar" />
                  <span className="wave-bar b1" />
                  <span className="wave-bar b2" />
                  <span className="wave-bar b3" />
                  <span className="wave-bar b4" />
                </div>
                <div className="recording-hold-text">
                  <strong>
                    {isSlidToCancel
                      ? t('Release to cancel recording ✕', 'ለመሰረዝ ይልቀቁ ✕')
                      : `${t('Recording voice note…', 'ድምፅ በመቅዳት ላይ…')} (${formatVoiceTime(recordSeconds)})`}
                  </strong>
                  <small>
                    {isSlidToCancel
                      ? t('Audio will not be sent', 'ድምፁ አይላክም')
                      : t('Release finger to send · ◀ Slide left to cancel', 'ለመላክ ጣትዎን ያንሱ · ◀ ለመሰረዝ ወደ ግራ ይጎትቱ')}
                  </small>
                </div>
              </div>
            )}

            {userId ? (<div className="native-input-bar">
              <textarea
                ref={composerRef}
                rows={1}
                aria-label={t('Message box', 'የመልዕክት መጻፊያ')}
                placeholder={
                  !userId
                    ? t('Sign in to start messaging', 'መልዕክት ለመላክ ይግቡ')
                    : !credits.texts
                    ? t('Buy text credits to send a message', 'ጽሑፍ ለመላክ ጥቅል ይግዙ')
                    : t('Type message… (Enter to send)', 'መልዕክት ይጻፉ…')
                }
                value={inputText}
                maxLength={2000}
                disabled={isHoldingVoice || !userId || credits.texts <= 0}
                onChange={e => {
                  setInputText(e.target.value);
                  activity.typing(Boolean(e.target.value.trim()));
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendText();
                  }
                }}
              />

              <button
                type="button"
                className={`native-mic-hold-btn ${isHoldingVoice ? 'recording' : ''}`}
                onPointerDown={handleVoicePointerDown}
                onPointerMove={handleVoicePointerMove}
                onPointerUp={handleVoicePointerUp}
                onPointerCancel={handleVoicePointerCancel}
                onContextMenu={e => e.preventDefault()}
                title={t('Hold finger down to record audio, release to send', 'ተጭነው በመያዝ ድምፅ ይቅረጹ')}
                aria-label={t('Hold to record voice message', 'ተጭነው በመያዝ ድምፅ ይቅረጹ')}
                disabled={!userId || credits.voiceSeconds <= 0 || sending}
              >
                <Mic size={20} aria-hidden="true" />
              </button>

              <button
                type="button"
                className="solid native-send-btn"
                disabled={sending || !userId || credits.texts <= 0 || !inputText.trim()}
                onClick={() => handleSendText()}
                aria-label={t('Send message', 'መልዕክት ላክ')}
              >
                <Send size={18} aria-hidden="true" />
              </button>
            </div>) : <div className="guest-chat-actions"><Link href={'/account?next='+encodeURIComponent('/chat?therapist='+selectedId)}>Sign in to message <ArrowUpRight size={16}/></Link><button onClick={()=>setGuestDemo(true)}><Mic size={16}/> Try text & voice demo</button></div>}
            <small className="voice-composer-hint">
              {userId?t('Hold to record · Release to send · Slide left to cancel', 'ለመቅዳት ማይክሮፎኑን ይያዙ · ለመላክ ይልቀቁ · ለመሰረዝ ወደ ግራ ይጎትቱ'):t('Demo stays on this device. Sign in to contact a therapist.','ሙከራው በዚህ መሣሪያ ብቻ ይቆያል።')}
            </small>
          </footer>
        </section>
      </div>

      {guestDemo&&<GuestChatDemo therapist={selectedId} close={()=>setGuestDemo(false)}/>}
      {bioId !== null && people.find(p => p.id === bioId) && (
        <TherapistBio person={people.find(p => p.id === bioId)!} settings={settings(bioId)} close={() => setBioId(null)} />
      )}

      {quickPackageModal && (
        <Modal
          title={
            modalStep === 'pay'
              ? t('Complete Your Package Transfer', 'የጥቅል ክፍያውን ያጠናቅቁ')
              : t('Choose a Voice & Text Package', 'የቻት ጥቅል ይምረጡ')
          }
          close={() => setQuickPackageModal(false)}
        >
          {modalStep === 'pick' ? (
            <>
              <div className="package-modal-header-intro">
                <p>
                  {t(
                    'Your credits work with every approved therapist, including anyone online now. Voice time is charged by recorded seconds, rounded up to the next second.',
                    'ክሬዲትዎ በመስመር ላይ ካሉት ጨምሮ ከሁሉም ከተፈቀደላቸው ባለሙያዎች ጋር ይሰራል። የድምፅ ጊዜ በተቀዳው ሰከንድ ይቀነሳል።'
                  )}
                </p>
              </div>

              <div className="package-selection-grid">
                {bundles.map((b, i) => {
                  const isPopular = b.id === 'comprehensive';
                  const principal = PACKAGE_PRINCIPAL[b.id as keyof typeof PACKAGE_PRINCIPAL];
                  const discounted = principal + serviceFee(principal);
                  const tierName =
                    i === 0
                      ? t('TEXT', 'ጽሑፍ')
                      : i === 1
                      ? t('VOICE', 'ድምፅ')
                      : b.id === 'comprehensive'
                      ? t('COMPREHENSIVE', 'ሁሉን አቀፍ')
                      : t('TEXT + VOICE', 'ጽሑፍ + ድምፅ');

                  return (
                    <div key={b.id} className={`package-card ${isPopular ? 'popular' : ''}`}><PackageArtwork kind={b.id as PackageKind}/>
                      {isPopular && <span className="package-badge popular-tag">{t('RECOMMENDED', 'ተመራጭ')}</span>}
                      <span className="package-tier-name">{tierName}</span>
                      <div className="package-price-wrap">
                        <strong className="package-amount">{moneyCents(discounted)}</strong>
                      </div>
                      <ul className="package-features-list">
                        <li>
                          💬 <strong>{b.texts}</strong> {t('Text messages', 'የጽሑፍ መልዕክቶች')}
                        </li>
                        <li>
                          🎙️ <strong>{b.voiceSeconds / 60}</strong> {t('Voice minutes', 'የድምፅ ደቂቃዎች')}
                        </li>
                        <li>{t('3 ETB/text · 12 ETB/voice min', '3 ብር/ጽሑፍ · 12 ብር/ድምፅ ደቂቃ')}</li>
                        <li>{t('5% service fee included', '5% የአገልግሎት ክፍያ ተካትቷል')}</li>
                      </ul>
                      <button
                        type="button"
                        className={`solid full ${isPopular ? 'primary-pack-btn' : ''}`}
                        onClick={() => handleSelectBundle(b.id as PackageKind)}
                      >
                        {t('Select & pay now', 'ይምረጡና ይክፈሉ')} <ArrowUpRight size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="package-modal-footnote">
                <small>
                  {t(
                    'Pay with Telebirr or CBE right here without leaving your chat. Replies do not use your credits.',
                    'ከውይይትዎ ሳይወጡ በቴሌብር ወይም በንግድ ባንክ እዚሁ ይክፈሉ።'
                  )}
                </small>
              </div>
            </>
          ) : (
            <div className="care-modern chat-modal-checkout">
              <button type="button" className="care-back modal-back-btn" onClick={() => setModalStep('pick')}>
                <ArrowLeft size={15} /> {t('Choose another package', 'ሌላ ጥቅል ይምረጡ')}
              </button>
              <PaymentCheckout
                kind={modalBundle}
                returnPath={`/chat?therapist=${selectedId}`}
                onSuccess={() => {
                  setErrorMessage('');
                  setPurchaseNotice(
                    t(
                      'Transfer submitted! Credits arrive after verification.',
                      'የክፍያ ማረጋገጫ ተልኳል። ከተረጋገጠ በኋላ ክሬዲት ይጨመራል።'
                    )
                  );
                }}
              />
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense>
      <TrueFullscreenChat />
    </Suspense>
  );
}


