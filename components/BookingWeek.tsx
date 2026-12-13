'use client';
import {useState} from 'react';
import {dateKey,shiftDate} from '@/lib/calendar';
import {chatClock} from '@/lib/chat-time';
export default function BookingWeek({value,onChange,availableDays}:{value:string;onChange:(day:string)=>void;availableDays:string[]}){
 const [week,setWeek]=useState(0);
 const days=Array.from({length:7},(_,n)=>shiftDate(dateKey(),week*7+n));
 const format=(day:string,options:Intl.DateTimeFormatOptions)=>new Date(day+'T12:00:00+03:00').toLocaleDateString('en-GB',{...options,timeZone:'Africa/Addis_Ababa'});
 return <section className="booking-week" aria-label="Choose an appointment day">
  <div className="booking-week-controls">
   <button type="button" aria-label="Previous week" disabled={!week} onClick={()=>setWeek(week-1)}>←</button>
   <strong aria-live="polite">{format(days[0],{day:'numeric',month:'short'})} – {format(days[6],{day:'numeric',month:'short'})}</strong>
   <button type="button" aria-label="Next week" disabled={week>=1} onClick={()=>setWeek(week+1)}>→</button>
  </div>
  <div className="booking-week-days">
   {days.map(day=>{
    const available=availableDays.includes(day);
    return <button type="button" key={day} disabled={!available} aria-pressed={value===day}
     aria-label={format(day,{dateStyle:'full'})+(available?', available':', unavailable')} onClick={()=>onChange(day)}>
     <small>{format(day,{weekday:'short'})}</small><strong>{day.slice(-2)}</strong>
     <span className="booking-availability-dot" aria-hidden="true"/>
    </button>;
   })}
  </div>
 </section>;
}
export function BookingTime({time}:{time:string}){const c=chatClock(time);return <><strong>{c.western}</strong><small>{c.ethiopian} · Ethiopian</small></>;}
