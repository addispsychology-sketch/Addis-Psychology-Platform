'use client';

import Link from 'next/link';
import {chatClock} from '@/lib/chat-time';
import {dateKey} from '@/lib/calendar';
import { useState } from 'react';
import { usePlatform, statusLabel } from '@/components/Platform';
import { Page, DemoNote, Modal, Photo } from '@/components/Shell';

export default function Appointments() {
  const { t, state, people, date, money, updateAppointment } = usePlatform();
  const [filter,setFilter]=useState<'upcoming'|'past'|'all'>('upcoming');
  const [cancel, setCancel] = useState<string | null>(null);

  const sortedAppointments = state.appointments
    .filter(a=>filter==='all'||(filter==='upcoming'?a.date>=dateKey()&&a.status!=='cancelled'&&a.status!=='completed':a.date<dateKey()||a.status==='cancelled'||a.status==='completed'))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  return (
    <Page><div className="bookings-overview">
      <DemoNote />
      <span className="eyebrow">{t('YOUR CARE, IN ONE PLACE', 'እንክብካቤዎ በአንድ ቦታ')}</span>
      <h1>{t('My bookings.', 'ቀጠሮዎቼ።')}</h1><p className="lede">Request a time. Addis Psychology confirms it. Pay your therapist directly using the details you agree with them.</p>

      <div className="bookings-filters" role="group" aria-label="Appointment filters">{(['upcoming','past','all'] as const).map(f=><button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f==='upcoming'?'Upcoming':f==='past'?'Past & cancelled':'All appointments'}</button>)}<Link href="/therapists">Book a session ↗</Link></div>
      {!sortedAppointments.length ? (
        <div className="empty-state">
          <p>
            {t(
              'No appointments in this view. Choose another filter or find a therapist to book your next session.',
              'እስካሁን ቀጠሮ የለም። ባለሙያ ፈልገው የሚመችዎትን ሰዓት ይምረጡ።'
            )}
          </p>
          <Link className="solid" href="/therapists">
            {t('Find a therapist', 'ባለሙያ ፈልግ')}
          </Link>
        </div>
      ) : (
        <div className="appointments-list-container">
          {sortedAppointments.map(a => {
            const therapist = people.find(p => p.id === a.therapist);

            return (
              <article className="booking-row" key={a.id}>
                <div className="booking-card-main">
                  {therapist && (
                    <div className="booking-avatar-col">
                      <Photo id={therapist.id} name={therapist.name} />
                    </div>
                  )}
                  <div className="booking-info-col">
                    <div className="booking-status-badge-wrap">
                      <span className={`status ${a.status}`}>{statusLabel(a.status, t)}</span>
                      <span className="booking-medium-badge">
                        {a.sessionKind==='live_call'?'◉ Live audio · 30 min':a.medium === 'online' ? '💻 ' + t('Online session', 'ቪዲዮ ውይይት') : '🏥 ' + t('In-person Office', 'በአካል ቀጠሮ')}
                      </span>
                    </div>

                    <h3>{therapist?.name || t('Professional', 'ባለሙያ')}</h3>
                    <p className="booking-schedule-time">
                      📅 <strong>{date(`${a.date}T12:00`)}</strong> · ⏰ <strong>{chatClock(a.time).western}</strong> (Addis Ababa)<small className="booking-ethiopian-time">{chatClock(a.time).ethiopian} · Ethiopian clock</small>
                    </p>
                    <p className="booking-client-name">
                      👤 {t('Client', 'ደንበኛ')}: <span>{a.client}</span>
                    </p>
                    <div className="booking-price-tag">
                      <strong>{money(a.price)}</strong>
                    </div>
                  </div>
                </div>

                <div className="stack-actions">
                  <Link className="booking-msg-btn" href={`/chat?therapist=${a.therapist}`}>
                    💬 {t('Message therapist', 'ለባለሙያው መልዕክት ላክ')}
                  </Link>
                  {(a.status === 'pending' || a.status === 'confirmed') && (
                    <button
                      type="button"
                      className="booking-cancel-btn"
                      onClick={() => setCancel(a.id)}
                    >
                      ✕ {t('Cancel booking', 'ቀጠሮ ሰርዝ')}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="care-strip"><p>Looking for your messaging payments?</p><Link href="/wallet">Package receipts →</Link></div>

      {cancel && (
        <Modal title={t('Cancel this appointment?', 'ይህን የማሳያ ቀጠሮ ይሰርዙ?')} close={() => setCancel(null)}>
          <p>
            {t(
              'The time slot will become available again. Your therapist will see the cancellation.',
              'ይህ ሰዓት እንደገና ሊያዝ ይችላል። በዚህ ማሳያ የስረዛ ክፍያ የለም።'
            )}
          </p>
          <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
            <button
              className="solid"
              onClick={() => {
                updateAppointment(cancel, { status: 'cancelled' });
                setCancel(null);
              }}
            >
              {t('Confirm cancellation', 'ስረዛውን አረጋግጥ')}
            </button>
            <button type="button" onClick={() => setCancel(null)}>
              {t('Keep appointment', 'ቀጠሮው ይቆይ')}
            </button>
          </div>
        </Modal>
      )}
    </div></Page>
  );
}
