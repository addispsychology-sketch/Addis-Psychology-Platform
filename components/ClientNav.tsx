'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CareIcon } from './CareIcon';
import { usePlatform } from './Platform';
import { getSupabase } from '@/lib/supabase';
import { usePageVisible } from '@/lib/usePageVisible';
import './care-modern.css';
export default function ClientNav() {
  const visible = usePageVisible();
  const { userId, ownTherapistId, t, messages } = usePlatform();
  const path = usePathname();
  const [unread, setUnread] = useState(0);
  const messageRevision = messages.length + ':' + (messages.at(-1)?.id || '');
  useEffect(() => {
    if (!userId || !visible || ownTherapistId || path.startsWith('/admin') || path.startsWith('/portal')) return;
    let alive = true;
    let loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try { const result = await getSupabase()?.rpc('unread_message_count'); if (alive && result && !result.error) setUnread(Number(result.data) || 0); }
      finally { loading = false; }
    };
    void refresh();
    window.addEventListener('messages-read',refresh);
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 300000);
    return () => { alive = false; clearInterval(timer); window.removeEventListener('messages-read',refresh); };
  }, [userId, ownTherapistId, path, messageRevision, visible]);
  if (ownTherapistId || path.startsWith('/admin') || path.startsWith('/portal')) return null;
  const items = [
    { href: '/therapists', label: t('Discover', 'ዋና'), icon: 'discover' as const },
    { href: '/packages', label: t('Packages', 'ጥቅሎች'), icon: 'packages' as const },
    { href: '/chat', label: t('Chat', 'ውይይት'), icon: 'chat' as const },
    { href: '/wallet', label: t('Wallet', 'ቀሪ ሂሳብ'), icon: 'wallet' as const },
    { href: '/appointments', label: t('Bookings', 'ቀጠሮዎች'), icon: 'bookings' as const },
  ];
  return <nav className="client-dock client-dock-modern" aria-label="Your care">{items.map(({ href, label, icon }) => <Link key={href} href={href} className={href === '/chat' ? 'dock-chat' : undefined} aria-current={path === href || (href==='/packages'&&path.startsWith('/packages/')) || (path==='/qa-preview'&&href==='/chat') ? 'page' : undefined}>
    <span className="dock-icon"><CareIcon kind={icon}/>{href === '/chat' && userId && unread > 0 && <span className="unread-badge" aria-label={`${unread} unread messages`}>{unread > 99 ? '99+' : unread}</span>}</span><span>{label}</span>
  </Link>)}</nav>;
}

