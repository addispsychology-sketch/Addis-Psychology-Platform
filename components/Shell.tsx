'use client';
import Link from 'next/link';
import Image from 'next/image';
import { therapistAvailability } from '@/lib/presence';
import { usePathname } from 'next/navigation';
import { usePlatform } from './Platform';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Menu, X, Moon, Sun, Palette, ArrowUpRight, ChevronDown, UserRound, Compass } from 'lucide-react';
import { CareIcon } from './CareIcon';
import { useDocumentScrollLock } from '@/lib/useDocumentScrollLock';
import { createPortal } from 'react-dom';

export function Header() {
  const { t, lang, setLang, theme, setTheme, userId } = usePlatform();
  const path = usePathname();
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const open = menuPath === path;
  useDocumentScrollLock(open);
  useEffect(()=>{
    if(!open)return;
    const trigger=document.activeElement as HTMLElement;
    const drawer=document.querySelector<HTMLElement>('.mobile-navigation-sheet');
    drawer?.querySelector<HTMLButtonElement>('button')?.focus();
    const onKey=(event:KeyboardEvent)=>{
      if(event.key==='Escape')setMenuPath(null);
      if(event.key==='Tab'){
        const items=Array.from(drawer?.querySelectorAll<HTMLElement>('a,button')||[]);
        const first=items[0],last=items.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
      }
    };
    document.addEventListener('keydown',onKey);
    return()=>{document.removeEventListener('keydown',onKey);trigger?.focus({preventScroll:true});};
  },[open]);
  const links = [
    ['/therapists',t('Find support','ባለሙያ ፈልግ'),'discover'],
    ['/packages',t('Care packages','ጥቅሎች'),'packages'],
    ['/assessments',t('Assessments','ራስን መገምገም'),'assessments'],
    ['/appointments',t('My bookings','ቀጠሮዎቼ'),'bookings'],
  ] as const;
  return <header className="platform-header constellation-header" style={{background: 'transparent', backdropFilter: 'none', WebkitBackdropFilter: 'none'}}>
    <Link className="platform-brand" href="/" aria-label="Addis Psychology home">
      <Image className="addis-logo" src="/addis-mark.png" alt="" width={48} height={48} unoptimized/>
      <span className="brand-wordmark"><strong>{t('Addis','አዲስ')}</strong><span>{t('Psychology','ሳይኮሎጂ')}</span><small className="brand-subtext">{t('A little room to grow','የማደግ እድል')}</small></span>
    </Link>
    <nav className="primary-navigation" aria-label="Main navigation">{links.map(([href,label])=><Link key={href} href={href} aria-current={path===href?'page':undefined}>{label}</Link>)}</nav>
    <div className="header-utilities"><Link className="assessment-quick-link" href="/assessments" aria-label="Open assessments" title="Assessments"><CareIcon kind="assessments"/></Link><button className="desktop-guide-control nav-icon-control" aria-label="Page guide" title="Show me around" onClick={()=>window.dispatchEvent(new Event('addis-guide-open'))}><Compass size={18}/></button>
      <details className="practice-menu"><summary>{t('More','ተጨማሪ')}<ChevronDown size={13}/></summary><div><button onClick={()=>window.dispatchEvent(new Event('addis-guide-open'))}>Show me around</button><button onClick={()=>setLang(lang==='en'?'am':'en')}>Language: {lang==='en'?'አማርኛ':'English'}</button><Link href="/portal">{t('Therapist portal','የባለሙያ ገጽ')}</Link><Link href="/register">{t('Join the practice','ባለሙያ ምዝገባ')}</Link><Link href="/admin">{t('Admin portal','አስተዳዳሪ')}</Link></div></details>
      <button className="nav-icon-control" onClick={() => setTheme(theme === 'dark' ? 'white' : theme === 'white' ? 'colorful' : 'dark')} aria-label={'Change theme: '+theme} title={'Theme: '+theme}>{theme === 'dark' ? <Moon size={18}/> : theme === 'white' ? <Sun size={18}/> : <Palette size={18}/>}</button>
      <button className="nav-language" onClick={()=>setLang(lang==='en'?'am':'en')} aria-label="Switch language">{lang==='en'?'አማ':'EN'}</button>
      <Link className="header-account" href="/account" aria-label={userId?'Account':'Sign in'}><UserRound size={17}/><span>{userId?t('Account','መለያ'):t('Sign in','ግባ')}</span></Link>
      <Link className="header-chat" href="/chat"><CareIcon kind="chat"/><span>{t('Your space','የእርስዎ ቦታ')}</span><ArrowUpRight size={15}/></Link>
      <button className="nav-menu-toggle" aria-label="Toggle navigation" aria-expanded={open} onClick={()=>setMenuPath(open?null:path)}>{open?<X size={21}/>:<Menu size={21}/>}</button>
    </div>
    {open&&createPortal(<div className="mobile-menu-overlay" role="dialog" aria-modal="true" aria-label="Navigation menu"><button className="mobile-menu-backdrop" aria-label="Close navigation" onClick={()=>setMenuPath(null)}/><nav className="mobile-navigation-sheet" aria-label="Mobile navigation"><div className="drawer-brand"><Image src="/addis-mark.png" alt="" width={44} height={44} unoptimized/><span>Your space to grow</span><button aria-label="Close navigation menu" onClick={()=>setMenuPath(null)}><X size={20}/></button></div><button onClick={()=>{setMenuPath(null);window.dispatchEvent(new Event('addis-guide-open'));}}><Compass size={17}/> Show me around</button><button className="mobile-language-choice" onClick={()=>setLang(lang==='en'?'am':'en')}>{lang==='en'?'በአማርኛ ይመልከቱ':'View in English'}</button>{links.map(([href,label,icon])=><Link key={href} href={href} aria-current={path===href?'page':undefined}><CareIcon kind={icon}/>{label}<ArrowUpRight size={16}/></Link>)}<Link href="/wallet"><CareIcon kind="wallet"/>{t('Wallet','ቀሪ ሂሳብ')}</Link><Link href="/portal">{t('Therapist portal','የባለሙያ ገጽ')}</Link><Link href="/register">{t('Join the practice','ባለሙያ ምዝገባ')}</Link><Link href="/admin">{t('Admin portal','አስተዳዳሪ')}</Link></nav></div>,document.body)}
  </header>;
}

export function DemoNote() {
  const { t } = usePlatform();
  return (
    <div className="demo-note">
      {t('SERVICE INFORMATION', 'የአገልግሎት መረጃ')}
      <span>
        {t(
          'Appointment requests need therapist confirmation. Online payment is not collected here.',
          'የቀጠሮ ጥያቄዎች የባለሙያውን ማረጋገጫ ይጠብቃሉ። እዚህ ክፍያ አይሰበሰብም።'
        )}
      </span>
    </div>
  );
}

export function Page({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const path=usePathname();
  const reduced=useReducedMotion();
  return (
    <>
      <Header />
      <motion.main key={path} initial={reduced?false:{opacity:1,y:12}} animate={{opacity:1,y:0}} transition={{duration:.35,ease:'easeOut'}} className={wide ? 'platform-main wide' : 'platform-main'}>{children}</motion.main>
      <Footer />
    </>
  );
}

export function Footer() {
  const { t } = usePlatform();
  return (
    <footer className="platform-footer">
      <span>{t('ADDIS ABABA / ROOM TO GROW', 'አዲስ አበባ / የማደግ እድል')}</span>
      <Link href="/register">{t('Join as a therapist', 'እንደ ባለሙያ ይመዝገቡ')}</Link>
      <Link href="/admin" style={{ color: 'var(--ink)', fontSize: '11px' }}>
        {t('Admin portal', 'አስተዳዳሪ')}
      </Link>
      <span>{t('English / አማርኛ', 'አማርኛ / English')}</span>
    </footer>
  );
}

export function Photo({
  id,
  name,
  large = false,
  src,
}: {
  id: number;
  name: string;
  large?: boolean;
  src?: string;
}) {
  const { settings, t } = usePlatform();
  const photo = src !== undefined ? src : settings(id).photo;
  const w = large ? 210 : 88;
  const h = large ? 252 : 106;
  return (
    <div className={`profile-photo ${large ? 'large' : ''}`}>
      {photo ? (
        // blob: URLs are local previews during upload — use a plain <img> since next/image
        // doesn't support them. CDN URLs use next/image for proper cache and optimization.
        photo.startsWith('blob:') ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt={name} width={w} height={h} style={{ objectFit: 'cover', width: '100%', height: '100%' }} />
        ) : (
          <Image src={photo} alt={name} width={w} height={h} unoptimized />
        )
      ) : (
        <>
          <strong>
            {name
              .replace(/^Dr\.\s*/, '')
              .split(' ')
              .slice(0, 2)
              .map(n => n[0])
              .join('')}
          </strong>
          <small>{t('PHOTO SPACE', 'የፎቶ ቦታ')}</small>
        </>
      )}
    </div>
  );
}


export function Presence({ id }: { id: number }) {
  const { settings, t } = usePlatform();
  const current = settings(id);
  const s = therapistAvailability(current).isOnline ? 'available' : current.presence === 'busy' ? 'busy' : 'offline';
  return (
    <span className={`presence ${s}`}>
      {s === 'available'
        ? t('Online · available', 'በመስመር ላይ · ዝግጁ')
        : s === 'busy'
        ? t('Online · in session', 'በመስመር ላይ · በቀጠሮ ላይ')
        : t('Offline · leave a message', 'ከመስመር ውጭ · መልዕክት ይተዉ')}
    </span>
  );
}

export function Flower() {
  const { t } = usePlatform();
  return (
    <figure className="growing-flower">
      <svg className="flower-svg" viewBox="0 0 160 220" aria-hidden="true">
        <defs>
          <linearGradient id="addisLeafGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--accent-bright, #24a46d)" />
            <stop offset="100%" stopColor="var(--accent, #146c49)" />
          </linearGradient>
        </defs>
        <path className="flower-stem" d="M80 205V78" fill="none" stroke="var(--accent, #146c49)" strokeWidth="5" strokeLinecap="round" />
        <path className="flower-leaf leaf-left" d="M80 161C28 163 24 123 24 123S74 119 80 161Z" fill="url(#addisLeafGrad)" />
        <path className="flower-leaf leaf-right" d="M80 137C134 139 139 99 139 99S87 96 80 137Z" fill="url(#addisLeafGrad)" />
        <g className="flower-head" fill="url(#addisLeafGrad)" opacity="0.92">
          {[0, 60, 120, 180, 240, 300].map(angle => (
            <ellipse key={angle} cx="80" cy="39" rx="15" ry="27" transform={`rotate(${angle} 80 64)`} />
          ))}
          <circle cx="80" cy="64" r="17" fill="var(--surface-strong, #ffffff)" stroke="var(--accent, #146c49)" strokeWidth="4" />
        </g>
        <path d="M34 207h92" stroke="var(--accent, #146c49)" strokeWidth="5" strokeLinecap="round" />
      </svg>
      <figcaption>{t('GROW AT YOUR OWN PACE.', 'በራስዎ ፍጥነት ያድጉ።')}</figcaption>
    </figure>
  );
}

export function Modal({
  title,
  children,
  close,
  fullPage = false,
}: {
  fullPage?: boolean;
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = usePlatform();
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => {
      el?.close();
    };
  }, []);
  return (
    <dialog className={'platform-modal'+(fullPage?' booking-fullscreen':'')} ref={ref} onCancel={close} aria-label={title}>
      <div className="modal-heading">
        <h2>{title}</h2>
        <button onClick={close}>{t('Close', 'ዝጋ')}</button>
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}
