'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { usePlatform } from './Platform';
import TourCharacter, { type TourGesture } from './TourCharacter';
import { placeTour, pointOnTarget, pointingHand, type TourRect } from '@/lib/tour-layout';
import './feature-guide.css';

type Step={target:string;title:string;text:string;gesture:TourGesture};
const tours:Record<string,Step[]>={
 '/assessments':[
  {target:'.assessment-discovery-hero h1',title:'A little space to understand.',text:'These adult screening tools can support a conversation. They do not diagnose you.',gesture:'welcome'},
  {target:'.assessment-search',title:'Start with what matters to you.',text:'Search a concern or instrument. Only clinically approved versions can be started.',gesture:'search'},
  {target:'.assessment-directory-row',title:'Know what you are answering.',text:'Each tool explains its language, evidence, and permissions. Open the sources before deciding.',gesture:'profile'},
  {target:'.assessment-privacy-copy',title:'You choose who sees your story.',text:'Self-screening stays private unless you explicitly share a result with your therapist.',gesture:'message'},
 ],
 '/assessments/demo-chat':[
  {target:'.assessment-demo-assign select',title:'Try the therapist’s side.',text:'Choose a source-based questionnaire and add a friendly note. This is a local demonstration.',gesture:'choose'},
  {target:'.assessment-demo-assign button',title:'Send a little clarity.',text:'Send the demo card, then open it as the client. No real therapist is contacted.',gesture:'message'},
 ],
 '/':[
  {target:'.home-manifesto h1',title:'Hi, make yourself at home.',text:'Explore freely. You can find your therapist before creating an account.',gesture:'welcome'},
  {target:'.onboarding-box h2',title:'Start with you.',text:'A few optional questions help you think about the support you want.',gesture:'choose'},
  {target:'.home-hero-actions a:first-child',title:'Find your person.',text:'See specialties, languages, and availability to find someone who fits.',gesture:'search'},
 ],
 '/therapists':[
  {target:'.directory-tools input',title:'A good fit starts here.',text:'Search a name, specialty, or language to narrow your choices.',gesture:'search'},
  {target:'.person-card .view-profile-btn',title:'Get to know them.',text:'Open their full profile to read about their approach and credentials.',gesture:'profile'},
  {target:'.person-card-buttons button:first-child',title:'Make a little time.',text:'Quick Book lets you choose a time and request a session. Your therapist confirms it.',gesture:'book'},
  {target:'.person-card-buttons a[href*="chat"]',title:'Prefer a message?',text:'Start with text or a voice note. Your therapist replies when available.',gesture:'message'},
 ],
 '/chat':[
  {target:'.chat-heading-lockup',title:'There’s room to talk.',text:'Choose a therapist to open your own conversation.',gesture:'welcome'},
  {target:'.native-sidebar-header input',title:'Who feels right for you?',text:'Search by name, specialty, or language. Try a word that matters to you.',gesture:'search'},
  {target:'.connection-tabs',title:'Keep your connections close.',text:'My chats brings you back. Saved holds the therapists you heart on this device.',gesture:'choose'},
  {target:'.connection-save',title:'A familiar face for later.',text:'Tap the heart to keep this therapist in your Saved list.',gesture:'profile'},
 ],
 '/chat-thread':[
  {target:'.native-profile-group',title:'Meet the person behind the chat.',text:'Tap their photo to read their bio, languages, and usual hours.',gesture:'profile'},
  {target:'.native-header-actions a[href*="schedule"]',title:'Ready for a session?',text:'The calendar opens appointment scheduling with this therapist.',gesture:'book'},
  {target:'.chat-away-heading',title:'Away doesn’t mean unavailable forever.',text:'Check their usual hours below. You can still leave a message for a later reply.',gesture:'hours'},
  {target:'.native-input-bar, .guest-chat-actions',title:'Your words, your pace.',text:'Type or record a voice note here. Not signed in? Try the local demo first.',gesture:'compose'},
 ],
 '/packages':[
  {target:'.package-option',title:'Choose your rhythm.',text:'Pick text, voice, or a mix. Every card shows the credits and full price.',gesture:'choose'},
  {target:'.package-recommended',title:'A clear next step.',text:'Open any package to see its payment page. Your selection and full price go with you.',gesture:'pay'},
 ],
 '/packages/checkout':[
  {target:'.payment-breakdown',title:'Your total, clearly.',text:'Check your package, service fee and total before making a transfer.',gesture:'pay'},
  {target:'.checkout-method-grid, .checkout-signin-box',title:'Choose your way to pay.',text:'Sign in, then choose Telebirr or CBE and copy the account shown.',gesture:'choose'},
  {target:'.checkout-upload-block, .payment-success',title:'A receipt, then room to talk.',text:'Attach your receipt and submit. New credits are ready while the team verifies your transfer.',gesture:'receipt'},
 ],
 '/wallet':[
  {target:'.wallet-credits, .wallet-empty h2, .wallet-empty h3, .wallet-empty .solid',title:'Know what’s ready to use.',text:'Your wallet keeps texts and voice minutes together. Sign in to see your balance.',gesture:'balance'},
  {target:'.wallet-quick-head, .wallet-empty .solid',title:'Keep care moving.',text:'Top up and track payments here. Submitted payments may need approval.',gesture:'receipt'},
 ],
 '/appointments':[
  {target:'.platform-main h1, .platform-main h2',title:'Your plans, in one place.',text:'Sign in to see your requests. Your therapist confirms each appointment.',gesture:'book'},
 ],
};
function visibleTarget(selector:string) {
 return Array.from(document.querySelectorAll<HTMLElement>(selector)).find(element=>{
  const box=element.getBoundingClientRect();return box.width>0&&box.height>0&&getComputedStyle(element).visibility!=='hidden';
 });
}
export default function FeatureGuide(){
 const pathname=usePathname(),params=useSearchParams();
 const path=pathname==='/chat'&&params.has('therapist')?'/chat-thread':pathname;
 return tours[path]?<PageGuide key={path} path={path} steps={tours[path]}/>:null;
}
function PageGuide({path,steps}:{path:string;steps:Step[]}) {
 const {t}=usePlatform();
 const [mode,setMode]=useState<'closed'|'invite'|'tour'>('closed');
 const [step,setStep]=useState(0);
 const [rect,setRect]=useState<TourRect|null>(null);
 const [scene,setScene]=useState<TourRect>({left:12,top:300,width:360,height:230});
 const root=useRef<HTMLDivElement>(null),opener=useRef<HTMLElement|null>(null);
 const key='addis-guide-v3:'+path;
 const current=steps[step];
 function close(){try{localStorage.setItem(key,'seen');}catch{}setMode('closed');opener.current?.focus({preventScroll:true});}
 function start(){opener.current=document.activeElement as HTMLElement;const first=steps.findIndex(item=>visibleTarget(item.target));setStep(Math.max(0,first));setMode('tour');}
 function move(direction:number){
  for(let index=step+direction;index>=0&&index<steps.length;index+=direction){if(visibleTarget(steps[index].target)){setStep(index);return;}}
  if(direction>0)close();
 }
 useEffect(()=>{
  const timer=setTimeout(()=>{try{if(path!=='/packages/checkout'&&!localStorage.getItem(key))setMode(current=>current==='closed'?'invite':current);}catch{}},1800);
  const replay=()=>{opener.current=document.activeElement as HTMLElement;const first=steps.findIndex(item=>visibleTarget(item.target));setStep(Math.max(0,first));setMode('tour');};
  window.addEventListener('addis-guide-open',replay);
  return()=>{clearTimeout(timer);window.removeEventListener('addis-guide-open',replay);};
 },[key,steps,path]);
 useEffect(()=>{
  if(mode==='closed')return;
  const target=mode==='tour'?visibleTarget(current.target):undefined;
  target?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center',inline:'nearest'});
  let frame=0;
  const measure=()=>{
   const bounds=target?.getBoundingClientRect();
   const viewport={width:innerWidth,height:innerHeight};
   const clipped=bounds?{left:Math.max(5,bounds.left),top:Math.max(5,bounds.top),width:Math.max(0,Math.min(bounds.right,innerWidth-5)-Math.max(5,bounds.left)),height:Math.max(0,Math.min(bounds.bottom,innerHeight-5)-Math.max(5,bounds.top))}:null;
   const focus=clipped&&clipped.width&&clipped.height?clipped:null;
   const width=Math.min(380,innerWidth-24),height=Math.max(220,root.current?.offsetHeight||230);
   const dock=document.querySelector('.client-dock')?.getBoundingClientRect();
   const reserve=dock&&dock.width&&dock.height&&innerWidth<=768?Math.max(98,innerHeight-dock.top+10):24;
   setRect(focus);setScene(placeTour(viewport,{width,height},focus,reserve));
  };
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(measure);};
  frame=requestAnimationFrame(()=>{measure();if(mode==='tour')root.current?.querySelector<HTMLButtonElement>('.tour-next')?.focus({preventScroll:true});});
  const observer=new ResizeObserver(schedule);if(root.current)observer.observe(root.current);if(target)observer.observe(target);
  window.addEventListener('resize',schedule);window.addEventListener('scroll',schedule,true);
  return()=>{cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('resize',schedule);window.removeEventListener('scroll',schedule,true);};
 },[mode,current]);
 useEffect(()=>{
  if(mode==='closed')return;
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){try{localStorage.setItem(key,'seen');}catch{}setMode('closed');opener.current?.focus({preventScroll:true});}};
  window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);
 },[mode,key]);
 if(mode==='closed')return null;
 const actorWidth=120,scale=actorWidth/180;
 const actorTop=scene.top+scene.height-160;
 const actorRight=Boolean(rect&&rect.left+rect.width/2>scene.left+scene.width/2);
 const actorLeft=scene.left+(actorRight?scene.width-actorWidth:0);
 const from={x:actorLeft+96*scale,y:actorTop+113*scale};
 const destination=rect?pointOnTarget(rect,from):{x:scene.left+scene.width*.72,y:scene.top+45};
 const aim={x:destination.x-from.x,y:destination.y-from.y};
 const hand=pointingHand(aim);
 const finger={x:actorLeft+(hand.x+hand.dx*12)*scale,y:actorTop+(hand.y+hand.dy*12)*scale};
 const gesture=mode==='invite'?'welcome':current.gesture;
 return <>
  {rect&&mode==='tour'&&<>
   <div className="tour-target-ring" style={rect} aria-hidden="true"/>
   <svg className="tour-direction-layer" aria-hidden="true"><defs><marker id="tour-arrow-tip" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="m0 0 5 3-5 3" fill="none" stroke="currentColor" strokeWidth="1.4"/></marker></defs><path d={`M${finger.x} ${finger.y} Q${finger.x+aim.x*.25} ${finger.y+aim.y*.65} ${destination.x} ${destination.y}`} markerEnd="url(#tour-arrow-tip)"/><circle cx={destination.x} cy={destination.y} r="5"/></svg>
  </>}
  <div className={'tour-scene'+(actorRight?' actor-right':'')} style={{left:scene.left,top:scene.top,width:scene.width,'--tour-rise':`calc(100dvh - ${scene.top}px)`} as React.CSSProperties} ref={root} role={mode==='tour'?'dialog':'region'} aria-modal="false" aria-label="Page guide">
   <div className="tour-actor" key={mode+step+gesture}><TourCharacter gesture={gesture} aim={aim} variant={step}/></div>
   <div className="tour-speech" key={'bubble'+mode+step}>
    <button className="tour-dismiss" aria-label="Dismiss page guide" onClick={close}><X size={14}/></button>
    <span className="tour-step-count">{mode==='invite'?t('YOUR ADDIS GUIDE','የአዲስ አስጎብኚ'):t('LET’S EXPLORE','እንመልከት')+` · ${step+1}/${steps.length}`}</span>
    <h3>{mode==='invite'?t('Want a little company?','አብረን እንመልከት?'):current.title}</h3>
    <p aria-live="polite">{mode==='invite'?t('I’ll show you the helpful little things. Ready?','የገጹን አጠቃቀም ላሳይዎ?'):current.text}</p>
    <div className="tour-controls"><button onClick={mode==='tour'&&step>0?()=>move(-1):close}>{mode==='tour'&&step>0?<><ArrowLeft size={12}/>{t('Back','ተመለስ')}</>:t('Skip','ዝለል')}</button><button className="tour-next" onClick={mode==='invite'?start:()=>move(1)}>{mode==='invite'?t('Show me','አሳየኝ'):step===steps.length-1?t('All set','ጨርስ'):t('Next','ቀጣይ')}<ArrowRight size={13}/></button></div>
   </div>
  </div>
 </>;
}
