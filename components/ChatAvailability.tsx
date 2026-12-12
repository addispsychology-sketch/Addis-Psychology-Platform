'use client';
import { ArrowUpRight, BellRing, Clock3, Moon } from 'lucide-react';
import { usePlatform, type Settings } from './Platform';
import { chatClock, nextChatDay } from '@/lib/chat-time';

export default function ChatAvailability({settings, now, onMessage}: {settings: Settings; now: number; onMessage: () => void}) {
  const {t,lang}=usePlatform();
  const start=chatClock(settings.chatStart,lang==='am'), end=chatClock(settings.chatEnd,lang==='am');
  const days=[0,1,2,3,4,5,6].filter(d=>settings.chatDays.includes(d)).map(d=>new Date(Date.UTC(2026,0,4+d)).toLocaleDateString(lang==='am'?'am-ET':'en-GB',{weekday:'short',timeZone:'UTC'})).join(' · ');
  const published=Boolean(days) && settings.chatStart!==settings.chatEnd;
  return <section className="chat-away-card" aria-label={t('Therapist availability','የባለሙያው የሥራ ሰዓት')}>
    <div className="chat-away-heading"><span className="chat-away-icon"><Moon size={20}/></span><div><span className="chat-overline">{t('AWAY FOR THE MOMENT','ለጊዜው ከመስመር ውጭ')}</span><h3>{t('You can still leave a message.','አሁንም መልዕክት መተው ይችላሉ።')}</h3></div><span className="chat-away-pill">{t('Offline','ከመስመር ውጭ')}</span></div>
    <div className="chat-away-schedule"><div><span className="chat-away-label"><Clock3 size={13}/>{nextChatDay(settings.chatDays,settings.chatStart,settings.chatEnd,now,lang==='am')}</span><p>{published?`${start.western} – ${end.western}`:t('Ask your therapist about their hours.','የሥራ ሰዓታቸውን ይጠይቁ።')}</p><small>{t('Western clock · Addis Ababa (UTC+3)','ዓለም አቀፍ ሰዓት · አዲስ አበባ (UTC+3)')}</small></div>{published&&<div className="chat-away-ethiopian"><span className="chat-away-label">{t('ETHIOPIAN CLOCK','የኢትዮጵያ ሰዓት')}</span><p>{start.ethiopian} – {end.ethiopian}</p><small>{days}{settings.chatEnd<settings.chatStart?t(' · ends the next day',' · እስከ ቀጣዩ ቀን'):''}</small></div>}</div>
    <div className="chat-away-footer"><p><BellRing size={14}/>{t('Your message can notify your therapist through their enabled alerts. These are usual hours, not a guaranteed response time.','መልዕክትዎ በነቁ ማሳወቂያዎቻቸው በኩል ለባለሙያው ይደርሳል። የሥራ ሰዓቱ ወዲያውኑ መልስ ማግኘትን አያረጋግጥም።')}</p><button onClick={onMessage}>{t('Leave a note','መልዕክት ይተዉ')}<ArrowUpRight size={15}/></button></div>
  </section>;
}
