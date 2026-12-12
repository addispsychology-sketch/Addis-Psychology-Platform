'use client';
import {useEffect,useRef,type RefObject} from 'react';
/** Scroll the message pane, never the page; keep readers in place when reviewing older messages. */
export function useLatestMessage(end:RefObject<HTMLDivElement|null>,conversation:string,revision:string,open=true){
 const viewed=useRef(''),follow=useRef(true);
 useEffect(()=>{
  if(!open){viewed.current='';return;}
  const pane=end.current?.parentElement;
  if(!pane)return;
  const entering=viewed.current!==conversation;
  viewed.current=conversation;
  if(entering)follow.current=true;
  const scroll=()=>{if(follow.current)pane.scrollTo({top:pane.scrollHeight,behavior:'instant'});};
  const frame=requestAnimationFrame(scroll);
  // Images, audio controls and assessment cards can settle after the first paint.
  const content=Array.from(pane.children);
  const observer=new ResizeObserver(scroll);content.forEach(node=>observer.observe(node));
  const onScroll=()=>{follow.current=pane.scrollHeight-pane.scrollTop-pane.clientHeight<100;};
  pane.addEventListener('scroll',onScroll,{passive:true});
  return()=>{cancelAnimationFrame(frame);observer.disconnect();pane.removeEventListener('scroll',onScroll);};
 },[end,conversation,revision,open]);
}
