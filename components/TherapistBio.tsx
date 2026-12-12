'use client';
import Link from 'next/link';
import { Calendar, GraduationCap, Languages, Sparkles } from 'lucide-react';
import type {Therapist} from '@/lib/data';
import {chatClock} from '@/lib/chat-time';
import {usePlatform,type Settings} from './Platform';
import {Modal,Photo} from './Shell';

export default function TherapistBio({person,settings,close}:{person:Therapist;settings:Settings;close:()=>void}) {
 const {t,lang,money}=usePlatform();
 const start=chatClock(settings.chatStart,lang==='am'),end=chatClock(settings.chatEnd,lang==='am');
 return <Modal title={t('Meet your therapist','ባለሙያዎን ይተዋወቁ')} close={close}><div className="therapist-bio-card">
  <div className="therapist-bio-hero"><Photo id={person.id} name={person.name} src={settings.photo}/><span className="chat-overline">{t('A HUMAN CONNECTION','ሰው ለሰው ግንኙነት')}</span><h2>{person.name}</h2><p>{person.title}</p>{person.yearsExperience>0&&<span className="bio-experience">{person.yearsExperience} {t('years of experience','ዓመት ልምድ')}</span>}</div>
  <section><h3>{t('A little about me','ስለ እኔ')}</h3><p className="bio-prose">{person.bio||t('This practitioner hasn’t added a biography yet. You can ask about their approach in your conversation.','ይህ ባለሙያ ግለ ታሪክ ገና አላከለም። በውይይትዎ ውስጥ ስለ አቀራረባቸው መጠየቅ ይችላሉ።')}</p></section>
  {person.specialties.length>0&&<section><h3><Sparkles size={15}/>{t('Areas of support','የድጋፍ ዘርፎች')}</h3><div className="bio-tags">{person.specialties.map(x=><span key={x}>{x}</span>)}</div></section>}
  <div className="bio-details-grid">{person.languages.length>0&&<section><h3><Languages size={15}/>{t('Languages','ቋንቋዎች')}</h3><p>{person.languages.join(' · ')}</p></section>}{person.education.length>0&&<section><h3><GraduationCap size={15}/>{t('Education','ትምህርት')}</h3>{person.education.map(x=><p key={x}>{x}</p>)}</section>}</div>
  {person.approaches.length>0&&<section><h3>{t('My approach','አቀራረቤ')}</h3><p>{person.approaches.join(' · ')}</p></section>}
  <section className="bio-hours"><h3><Calendar size={15}/>{t('Usual chat hours','መደበኛ የውይይት ሰዓት')}</h3><p>{start.western} – {end.western} <small>· Addis Ababa</small></p><p>{start.ethiopian} – {end.ethiopian} <small>· {t('Ethiopian clock','የኢትዮጵያ ሰዓት')}</small></p></section>
  <div className="bio-booking"><div><small>{t('Online session','የመስመር ላይ ቀጠሮ')}</small><strong>{money(settings.online)}</strong></div><Link className="solid" href={`/schedule/${person.id}`}>{t('Explore appointments','ቀጠሮዎችን ይመልከቱ')}<Calendar size={16}/></Link></div>
 </div></Modal>;
}
