'use client';
import {useState,Suspense} from 'react';
import {useParams,useSearchParams} from 'next/navigation';
import Link from 'next/link';
import {CalendarDays,Clock3,ArrowLeft,ArrowRight,Video,MapPin,ShieldCheck} from 'lucide-react';
import {usePlatform} from '@/components/Platform';
import {Page,Photo} from '@/components/Shell';
import {dateKey,shiftDate} from '@/lib/calendar';
import {availableBookingSlots,upcomingBookingDays} from '@/lib/booking-slots';
import {discountedPrice} from '@/lib/commerce';
import {chatClock} from '@/lib/chat-time';
import BookingDetails from '@/components/BookingDetails';
import './booking.css';

function ScheduleInner(){
 const params=useParams(),search=useSearchParams();
 const id=Number(params.id);
 const {people,settings,state,date,money}=usePlatform();
 const person=people.find(p=>p.id===id),conf=settings(id);
 const today=dateKey();
 const [offset,setOffset]=useState(0),[view,setView]=useState<'week'|'fortnight'>('week');
 const [chosenDay,setDay]=useState(search.get('date')||''),[chosenTime,setTime]=useState(search.get('time')||'');
 const [medium,setMedium]=useState<'online'|'inperson'>(search.get('medium')==='inperson'?'inperson':'online');
 const firstDay=upcomingBookingDays(id,conf,state.appointments)[0]||'';
 const day=chosenDay||(search.get('quick')==='1'?firstDay:'');
 const times=day?availableBookingSlots(id,day,conf,state.appointments):[];
 const time=chosenTime||(search.get('quick')==='1'&&!chosenDay?times[0]||'':'');
 const days=Array.from({length:view==='week'?7:14},(_,i)=>shiftDate(today,offset*7+i)).filter(d=>d<=shiftDate(today,62));
 const price=discountedPrice(medium==='online'?conf.online:conf.inperson,conf.discount);
 if(!person)return <Page><h1>Therapist not found</h1><Link href="/therapists">Choose a therapist</Link></Page>;
 return <Page wide><div className="session-planner">
  <Link href="/therapists" className="planner-back"><ArrowLeft size={15}/> All therapists</Link>
  <header className="planner-heading"><div><span className="eyebrow">YOUR NEXT CHAPTER / AN HOUR FOR YOU</span><h1>Make room<br/>for yourself.</h1><p>A therapist you choose. A time that fits your day.</p></div><CalendarDays size={76} strokeWidth={.8} aria-hidden="true"/></header>
  <div className="planner-layout"><section className="planner-selection" aria-label="Choose your appointment">
   <div className="planner-person"><Photo id={id} name={person.name}/><div><small>YOUR THERAPIST</small><h2>{person.name}</h2><p>{person.title}</p></div><Link href={'/chat?therapist='+id}>Message ↗</Link></div>
   <div className="planner-step-heading"><span>01</span><h2>How would you like to meet?</h2></div>
   <div className="planner-medium">{(['online','inperson'] as const).map(m=><button key={m} aria-pressed={medium===m} onClick={()=>setMedium(m)}>{m==='online'?<Video size={22}/>:<MapPin size={22}/>}<span><strong>{m==='online'?'Online session':'In person'}</strong><small>{m==='online'?'Your own comfortable space':'Meet at an Addis Ababa clinic'}</small></span><b>{money(discountedPrice(m==='online'?conf.online:conf.inperson,conf.discount))}</b></button>)}</div>
   <div className="planner-step-heading"><span>02</span><h2>A day that works for you.</h2></div>
   <div className="planner-calendar-tools"><div role="group" aria-label="Calendar view"><button aria-pressed={view==='week'} onClick={()=>setView('week')}>Week</button><button aria-pressed={view==='fortnight'} onClick={()=>setView('fortnight')}>2 weeks</button></div><button onClick={()=>{setOffset(0);setDay(firstDay);setTime('');}} disabled={!firstDay}>Next available ↗</button></div>
   <div className="planner-week-controls"><button aria-label="Previous week" disabled={offset===0} onClick={()=>setOffset(n=>n-1)}><ArrowLeft size={17}/></button><strong>{date(days[0]+'T12:00',{month:'short',day:'numeric'})} — {date(days.at(-1)+'T12:00',{month:'short',day:'numeric',year:'numeric'})}</strong><button aria-label="Next week" disabled={offset>=8} onClick={()=>setOffset(n=>n+1)}><ArrowRight size={17}/></button></div>
   <div className="planner-days">{days.map(d=>{const count=availableBookingSlots(id,d,conf,state.appointments).length;return <button key={d} disabled={!count} aria-pressed={day===d} aria-label={date(d+'T12:00',{weekday:'long',month:'long',day:'numeric'})+(count?`, ${count} available times`: ', unavailable')} onClick={()=>{setDay(d);setTime('');}}><small>{date(d+'T12:00',{weekday:'short'})}</small><strong>{date(d+'T12:00',{day:'numeric'})}</strong><span>{count?count+' times':'—'}</span></button>;})}</div>
   <div className="planner-times"><div className="planner-step-heading"><span><Clock3 size={15}/></span><h2>{day?date(day+'T12:00',{weekday:'long',month:'short',day:'numeric'}):'Choose a day above.'}</h2></div><p className="planner-clock-note">Addis Ababa · UTC+3. Ethiopian clock shown below each time.</p><div className="planner-slots">{times.map(s=><button key={s} aria-pressed={time===s} onClick={()=>setTime(s)}><strong>{chatClock(s).western}</strong><small>{chatClock(s).ethiopian} · Ethiopian</small></button>)}</div>{day&&!times.length&&<p>No times remain on this day. Choose another available day.</p>}</div>
  </section><aside className="planner-summary"><span className="eyebrow">YOUR SESSION, AT A GLANCE</span><h2>A little time.<br/>A meaningful start.</h2><dl><div><dt>With</dt><dd>{person.name}</dd></div><div><dt>Session</dt><dd>{medium==='online'?'Online':'In person'} · 60 minutes</dd></div><div><dt>Date</dt><dd>{day?date(day+'T12:00',{month:'long',day:'numeric',weekday:'short'}):'Choose your day'}</dd></div><div><dt>Time</dt><dd>{time?chatClock(time).western:'Choose your time'}{time&&<small>{chatClock(time).ethiopian} · Ethiopian</small>}</dd></div></dl><div className="planner-price"><span>Session price</span><strong>{money(price)}</strong></div><p><ShieldCheck size={18}/> No online payment. Your request needs confirmation before you arrange payment directly with your therapist.</p><Link href="/appointments">My appointments <ArrowRight size={14}/></Link></aside></div>
  <div className="planner-details"><BookingDetails therapist={id} day={day} time={time} medium={medium} available={!!day&&!!time&&times.includes(time)}/></div>
 </div></Page>;
}
export default function Schedule(){return <Suspense><ScheduleInner/></Suspense>;}
