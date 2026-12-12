'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { motion, useInView, useReducedMotion } from 'framer-motion';
import { Pause, Play, ArrowUpRight } from 'lucide-react';
import './assessments.css';

export default function TherapySession() {
 const ref=useRef<HTMLDivElement>(null),visible=useInView(ref,{margin:'100px'}),reduced=useReducedMotion();
 const [paused,setPaused]=useState(false);
 const active=visible&&!paused&&!reduced;
 return <div className={'therapy-experience '+(!active?'therapy-still':'')} ref={ref}>
  <div className="therapy-session-stage"><svg viewBox="0 0 900 450" role="img" aria-label="An animated illustration of a client sharing with an attentive therapist in a welcoming room">
   <defs><radialGradient id="therapy-glow"><stop stopColor="#00d9bd" stopOpacity=".15"/><stop offset="1" stopColor="#00d9bd" stopOpacity="0"/></radialGradient></defs>
   <ellipse cx="450" cy="240" rx="440" ry="210" fill="url(#therapy-glow)"/><path d="M100 376h700" stroke="currentColor" opacity=".13"/>
   <path d="M340 260V68q110-54 220 0v192Z" fill="#9ce9d50a" stroke="#8bc9ad" strokeOpacity=".25"/><path d="M450 46v214M340 143h220" stroke="#8bc9ad" strokeOpacity=".18"/>
   <ellipse cx="450" cy="372" rx="265" ry="26" fill="#a9fb6010"/>
   <g><path d="M170 354V160m-28 0h57l-16-71h-26Z" fill="#a9fb60" fillOpacity=".27" stroke="#9ec795"/><ellipse cx="171" cy="354" rx="27" ry="5" fill="#86ae91"/></g>
   <g className="therapy-leaf"><path d="M751 331V209m0 71q-51-18-35-53 34 1 35 53Zm0-36q42-1 42-42-35-1-42 42Z" fill="#68bba1"/><path d="M728 322h48l-8 39h-32Z" fill="#a3d784"/></g>
   <path d="M213 272q-4-44 24-48h98q24 2 24 47v71H212Z" fill="#35565b"/><path d="M213 285h146v57H213Z" fill="#42676a"/><path d="M229 342v29m111-29v29" stroke="#9bbc92" strokeWidth="7" strokeLinecap="round"/>
   <path d="M544 272q-4-44 24-48h98q24 2 24 47v71H543Z" fill="#42625b"/><path d="M543 285h147v57H543Z" fill="#527769"/><path d="M560 342v29m111-29v29" stroke="#9bbc92" strokeWidth="7" strokeLinecap="round"/>
   <g><path d="m269 281 52 18 10 59h-19l-20-42-43-2Z" fill="#2c3c48"/><path d="M310 355h24l7 12h-34Z" fill="#bbd9ca"/>
    <motion.g animate={active?{rotate:[0,1,0,-.5,0]}:{rotate:0}} style={{transformOrigin:'277px 280px'}} transition={{duration:6,repeat:Infinity,ease:'easeInOut'}}>
     <path d="M249 196q28-20 51 0l20 89q-39 15-75 0Z" fill="#00bfae"/>
     <motion.g animate={active?{rotate:[0,-2,0,1,0]}:{rotate:0}} style={{transformOrigin:'276px 192px'}} transition={{duration:7,repeat:Infinity}}>
      <path d="M248 159q-12-48 26-48 42-1 33 49l-11 25h-41Z" fill="#242c32"/><rect x="266" y="173" width="19" height="24" rx="7" fill="#a6613e"/><ellipse cx="276" cy="153" rx="25" ry="33" fill="#b8754c"/>
      <path d="M250 145q-6-29 18-30 29-12 37 22-23-1-34-17-5 18-21 25Z" fill="#242c32"/><path d="m265 151 5 1m15 0 5-1" stroke="#283733" strokeWidth="2.4" strokeLinecap="round"/><path className="therapy-client-smile" d="M269 169q9 4 15-1" fill="none" stroke="#743f31" strokeWidth="2" strokeLinecap="round"/>
     </motion.g>
     <motion.path d="M294 214q28 35 55 15" stroke="#b8754c" strokeWidth="12" fill="none" strokeLinecap="round" animate={active?{d:['M294 214q28 35 55 15','M294 214q26 15 55 6','M294 214q28 35 55 15']}:{}} transition={{duration:5,repeat:Infinity,ease:'easeInOut'}}/>
     <path d="M258 212q-13 46 17 57" stroke="#a96644" strokeWidth="12" fill="none" strokeLinecap="round"/>
    </motion.g>
   </g>
   <g><path d="m596 281-25 21-9 58h20l17-42 48-5Z" fill="#253d43"/><path d="M558 356h25l5 11h-38Z" fill="#c8ddc7"/>
    <motion.g animate={active?{y:[0,-1.2,0]}:{y:0}} transition={{duration:5,repeat:Infinity,ease:'easeInOut'}}>
     <path d="M586 196q28-18 50 2l19 87q-44 17-78-2Z" fill="#9edb78"/>
     <motion.g animate={active?{rotate:[0,0,-3,1,0,0]}:{rotate:0}} style={{transformOrigin:'610px 192px'}} transition={{duration:5.5,repeat:Infinity,ease:'easeInOut'}}>
      <path d="M584 155q-21-39 9-48 39-14 44 24l-4 61h-49Z" fill="#292b31"/><rect x="602" y="174" width="18" height="24" rx="7" fill="#945339"/><ellipse cx="609" cy="153" rx="25" ry="32" fill="#b2734b"/><path d="M583 141q-3-30 21-29 26-9 31 22-26 5-35-15-3 17-17 22Z" fill="#292b31"/><path d="m590 151 7 1m15-1 7-1" stroke="#273e37" strokeWidth="2.3" strokeLinecap="round"/><path d="M596 169q8 7 16 0" fill="none" stroke="#724331" strokeWidth="2" strokeLinecap="round"/>
     </motion.g>
     <path d="M589 213q-23 24-37 22" stroke="#b2734b" strokeWidth="12" fill="none" strokeLinecap="round"/>
     <path d="M631 215q18 39-6 49" stroke="#a76a43" strokeWidth="12" fill="none" strokeLinecap="round"/>
     <path d="m580 265 39-9 5 23-39 9Z" fill="#e4efdc"/><motion.path d="m596 269 10-3" stroke="#398776" strokeWidth="2" animate={active?{pathLength:[0,1,1,0]}:{pathLength:1}} transition={{duration:7,repeat:Infinity}}/>
    </motion.g>
   </g>
   <g><ellipse cx="450" cy="299" rx="41" ry="11" fill="#73958b"/><path d="M450 309v53m-22 3h44" stroke="#71968a" strokeWidth="5" strokeLinecap="round"/><path d="M436 280h15v13h-15zm18 1h10v12h-10Z" fill="#bfd7bb"/></g>
   <g className="therapy-scene-caption"><path d="M365 158h160q15 0 15 15v34q0 15-15 15h-98l-18 14v-14h-44q-15 0-15-15v-34q0-15 15-15Z" fill="#26454d" stroke="#8dbb8977"/><text x="445" y="194" textAnchor="middle" fill="#d8efcd" fontSize="16" fontFamily="Montserrat,sans-serif">Take your time.</text></g>
  </svg><button className="therapy-motion-toggle" onClick={()=>setPaused(value=>!value)} disabled={Boolean(reduced)} aria-label={paused?'Play therapy animation':'Pause therapy animation'}>{paused?<Play size={15}/>:<Pause size={15}/>}<span>{reduced?'Reduced motion':paused?'Play scene':'Pause scene'}</span></button></div>
  <div className="therapy-scene-copy"><span className="eyebrow">A HUMAN CONNECTION</span><h3>You don’t have to carry it alone.</h3><p>A little room to be heard. A professional who listens. Start wherever feels comfortable.</p><div><Link href="/therapists">Meet your therapist <ArrowUpRight size={16}/></Link><Link href="/assessments">Explore self-screening <ArrowUpRight size={16}/></Link></div></div>
 </div>;
}
