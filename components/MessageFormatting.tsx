'use client';
import {Fragment,type ReactNode} from 'react';
import {parseMessageText,type MessageRun} from '@/lib/message-text';
function render(runs:MessageRun[]):ReactNode{return runs.map((run,i)=>{
 if(run.kind==='text')return <Fragment key={i}>{run.text}</Fragment>;
 const inside=render(run.children);
 if(run.kind==='bold')return <strong key={i}>{inside}</strong>;
 if(run.kind==='italic')return <em key={i}>{inside}</em>;
 if(run.kind==='both')return <strong key={i}><em>{inside}</em></strong>;
 if(run.kind==='strike')return <s key={i}>{inside}</s>;
 return <code key={i}>{inside}</code>;
});}
export function MessageText({text}:{text:string}){return <>{render(parseMessageText(text))}</>;}
