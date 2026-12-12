'use client';
import {useState} from 'react';
import {dateKey,shiftDate} from '@/lib/calendar';
import {chatClock} from '@/lib/chat-time';
export default function BookingWeek({value,onChange,availableDays}:{value:string;onChange:(day:string)=>void;availableDays:string[]}){
 const [week,setWeek]=useState(0);
 const days=Array.from({length:7},(_,n)=>shiftDate(dateKey(),week*7+n));
 return <section className="booking-week" aria-label="Choose an appointment day"><div className="booking-week-controls"><button type="button" disabled={!week} onClick={()=>setWeek(week-1)}>← Previous week</button><strong>{new Date(days[0]+'T12:00:00+03:00').toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'Africa/Addis_Ababa'})}</strong><button type="button" disabled={week>=1} onClick={()=>setWeek(week+1)}>Next week →</button></div><div className="booking-week-days">{days.map(day=><button type="button" key={day} disabled={!availableDays.includes(day)} aria-pressed={value===day} onClick={()=>onChange(day)}><small>{new Date(day+'T12:00:00+03:00').toLocaleDateString('en-GB',{weekday:'short',timeZone:'Africa/Addis_Ababa'})}</small><strong>{day.slice(-2)}</strong><span>{availableDays.includes(day)?'Available':'—'}</span></button>)}</div></section>;
}
export function BookingTime({time}:{time:string}){const c=chatClock(time);return <><strong>{c.western}</strong><small>{c.ethiopian} · Ethiopian</small></>;}
