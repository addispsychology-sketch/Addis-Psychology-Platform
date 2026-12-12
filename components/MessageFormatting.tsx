'use client';
import {Fragment, type RefObject} from 'react';

// Render only this small Markdown subset. User content is always React text, never HTML.
export function MessageText({text}:{text:string}) {
 return <>{text.split(/(\*\*[^\n]+?\*\*|~~[^\n]+?~~|`[^\n]+?`|\*[^\n*]+?\*)/g).map((part,i)=>{
  if(part.length>4&&part.startsWith('**')&&part.endsWith('**'))return <strong key={i}>{part.slice(2,-2)}</strong>;
  if(part.length>4&&part.startsWith('~~')&&part.endsWith('~~'))return <s key={i}>{part.slice(2,-2)}</s>;
  if(part.length>2&&part.startsWith('`')&&part.endsWith('`'))return <code key={i}>{part.slice(1,-1)}</code>;
  if(part.length>2&&part.startsWith('*')&&part.endsWith('*'))return <em key={i}>{part.slice(1,-1)}</em>;
  return <Fragment key={i}>{part}</Fragment>;
 })}</>;
}
export function MessageFormatToolbar({input,value,onChange}:{input:RefObject<HTMLTextAreaElement|null>;value:string;onChange:(value:string)=>void}) {
 const formats=[['Bold','**','bold'],['Italic','*','italic'],['Strike','~~','strike'],['Code','`','code']];
 return <div className="message-format-toolbar" aria-label="Message formatting">{formats.map(([label,mark,style])=><button type="button" key={label} className={style} onMouseDown={e=>e.preventDefault()} onClick={()=>{
  const el=input.current;if(!el)return;const start=el.selectionStart,end=el.selectionEnd;
  const selected=value.slice(start,end)||label.toLowerCase();
  const next=value.slice(0,start)+mark+selected+mark+value.slice(end);
  if(next.length>2000)return;onChange(next);
  requestAnimationFrame(()=>{el.focus();el.setSelectionRange(start+mark.length,start+mark.length+selected.length);});
 }}>{label}</button>)}<small>Select words, then choose a style</small></div>;
}
