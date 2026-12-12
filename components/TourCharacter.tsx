'use client';
import { motion, useReducedMotion } from 'framer-motion';
import { pointingHand } from '@/lib/tour-layout';

export type TourGesture='welcome'|'choose'|'search'|'profile'|'message'|'book'|'hours'|'compose'|'pay'|'balance'|'receipt';

export default function TourCharacter({gesture,aim,variant}:{gesture:TourGesture;aim:{x:number;y:number};variant:number}) {
  const reduced=useReducedMotion();
  const hand=pointingHand(aim);
  const woman=variant%2===0;
  const skin=woman?'#b76d42':'#995536';
  const shirt=woman?'#00cdbb':'#3e5159';
  const eyeX=hand.dx*2.4,eyeY=hand.dy*1.7;
  const freeHand=gesture==='welcome'?{x:32,y:72}:gesture==='book'||gesture==='pay'?{x:38,y:144}:gesture==='compose'?{x:58,y:132}:gesture==='hours'?{x:29,y:111}:{x:36,y:126};
  return <svg className={'tour-human gesture-'+gesture} viewBox="0 0 180 240" aria-hidden="true">
    <motion.g animate={reduced?{}:{y:gesture==='welcome'?[0,-3,0]:[0,-1.2,0]}} transition={{duration:3.4,repeat:Infinity,ease:'easeInOut'}}>
      <path d="M62 210 55 240h36l5-30m0 0 5 30h32l-12-38" fill="#253740"/>
      <path d="M68 96Q91 86 113 98L130 205Q96 224 56 205Z" fill={shirt} stroke="#263e45" strokeWidth="2"/>
      <path d="m84 94 9 15 11-15v-17H84Z" fill={skin}/>
      <path d="m77 96 15 14 14-15m-14 15v91" stroke={woman?'#056d67':'#a9fb60'} strokeWidth="2" fill="none"/>
      <motion.g animate={reduced?{}:{rotate:gesture==='profile'?[0,-3,0]:gesture==='hours'?[0,3,0]:hand.dx*3}} transition={{duration:2.8,repeat:gesture==='profile'||gesture==='hours'?Infinity:0,ease:'easeInOut'}} style={{transformOrigin:'91px 88px'}}>
        {woman?<path d="M59 68Q35 39 57 20 65-1 86 8q23-9 36 12 20 12 8 38 11 34-14 50l-19-41Z" fill="#24262b"/>:<path d="M65 41Q52 16 79 10q25-17 45 9l-4 33Z" fill="#25262c"/>}
        <ellipse cx="64" cy="58" rx="6" ry="9" fill={skin}/><ellipse cx="120" cy="58" rx="6" ry="9" fill={skin}/>
        <path d="M65 35Q92 14 120 35l-3 37q-4 23-24 25-24-4-28-25Z" fill={skin}/>
        <path d="M67 36q6-25 23-18 12 21 30 22V27q-26-29-51-5Z" fill="#25262c"/>
        {woman&&<path d="M68 29q-13 31-3 57m55-49q14 26 4 58" stroke="#25262c" strokeWidth="9" strokeLinecap="round" fill="none"/>}
        <path d="m72 49 12-2m16 0 12 2" stroke="#382921" strokeWidth="2.5" strokeLinecap="round"/>
        <ellipse cx="79" cy="57" rx="6" ry="4.1" fill="#fff9eb"/><ellipse cx="105" cy="57" rx="6" ry="4.1" fill="#fff9eb"/>
        <circle cx={79+eyeX} cy={57+eyeY} r="2.5" fill="#263b35"/><circle cx={105+eyeX} cy={57+eyeY} r="2.5" fill="#263b35"/>
        <path d="m92 57-3 12 6 1" stroke="#82442d" strokeWidth="1.5" fill="none" strokeLinecap="round"/>
        <path d="M81 78q11 10 23-1-12 4-23 1Z" fill="#fff3df" stroke="#733b2e" strokeWidth="1"/>
        {!woman&&<path d="M76 80q16 24 34-2-2 17-17 19-15-3-17-17Z" fill="#29282a" opacity=".9"/>}
        {woman&&<><circle cx="64" cy="75" r="4" stroke="#a9fb60" strokeWidth="2" fill="none"/><circle cx="122" cy="75" r="4" stroke="#a9fb60" strokeWidth="2" fill="none"/></>}
      </motion.g>
      <motion.g animate={reduced?{}:{rotate:gesture==='welcome'?[-9,9,-9]:gesture==='search'?[-3,3,-3]:gesture==='compose'?[-4,1,-4]:[0,-1,0]}} transition={{duration:gesture==='welcome'?1.3:2.4,repeat:Infinity,ease:'easeInOut'}} style={{transformOrigin:'70px 112px'}}>
        <path d={`M70 110Q45 135 ${freeHand.x} ${freeHand.y}`} stroke={shirt} strokeWidth="17" fill="none" strokeLinecap="round"/>
        <ellipse cx={freeHand.x} cy={freeHand.y} rx="7" ry="9" fill={skin}/>
        {gesture==='welcome'&&<path d="m28 70-4-13m7 12-1-17m4 16 3-15m0 18 6-11" stroke={skin} strokeWidth="3" strokeLinecap="round"/>}
        <FeatureProp kind={gesture} x={freeHand.x} y={freeHand.y}/>
      </motion.g>
      <motion.g animate={reduced?{}:{x:[0,hand.dx*2,0],y:[0,hand.dy*2,0]}} transition={{duration:2,repeat:Infinity,ease:'easeInOut'}}>
        <path d={`M109 112 Q${112+hand.dx*20} ${135+hand.dy*20} ${hand.x-hand.dx*11} ${hand.y-hand.dy*11}`} stroke={shirt} strokeWidth="17" fill="none" strokeLinecap="round"/>
        <circle cx={hand.x-hand.dx*4} cy={hand.y-hand.dy*4} r="7" fill={skin}/>
        <path d={`M${hand.x} ${hand.y}l${hand.dx*12} ${hand.dy*12}`} stroke={skin} strokeWidth="4.5" strokeLinecap="round"/>
      </motion.g>
    </motion.g>
  </svg>;
}

function FeatureProp({kind,x,y}:{kind:TourGesture;x:number;y:number}) {
  const reduced=useReducedMotion();
  if(kind==='welcome')return null;
  return <g transform={`translate(${x-14} ${y-27})`}>
    {kind==='search'?<><circle cx="12" cy="10" r="10" stroke="#a9fb60" strokeWidth="4" fill="#b3efe333"/><path d="m19 18 9 11" stroke="#a9fb60" strokeWidth="5" strokeLinecap="round"/></>:
    kind==='book'||kind==='hours'?<><rect x="0" y="0" width="31" height="29" rx="5" fill="#e6f3df"/><path d="M0 8h31M8-3v7m15-7v7" stroke="#00baa9" strokeWidth="3"/>{kind==='book'?<path className="tour-check-stroke" d="m8 19 5 5 10-11" stroke="#27775a" strokeWidth="3" fill="none"/>:<g className="tour-clock-hand"><circle cx="16" cy="18" r="8" stroke="#2d5e51"/><path d="M16 12v6l4 2" stroke="#2d5e51" strokeWidth="2"/></g>}</>:
    kind==='message'||kind==='compose'?<><path d="M-1 0h35v26H15L6 34v-8H-1Z" fill="#a9fb60"/>{kind==='message'?<g fill="#285443"><circle className="tour-dot dot-one" cx="8" cy="13" r="2.5"/><circle className="tour-dot dot-two" cx="17" cy="13" r="2.5"/><circle className="tour-dot dot-three" cx="26" cy="13" r="2.5"/></g>:<><path d="M6 9h21m-21 8h14" stroke="#376c4c" strokeWidth="2"/><path className="tour-writing-pen" d="m22 25 10-13" stroke="#00a598" strokeWidth="5" strokeLinecap="round"/></>}</>:
    kind==='pay'||kind==='balance'?<><rect x="-2" y="6" width="34" height="25" rx="5" fill="#00d4be"/><path d="M-2 13h34" stroke="#2c5e54" strokeWidth="3"/><g className="tour-coin"><circle cx="16" cy="2" r="9" fill="#a9fb60"/><path d="M13 0h5m-5 4h5m-2-7v9" stroke="#3b6046" strokeWidth="1.5"/></g></>:
    kind==='receipt'?<><path d="M1-4h29v38l-5-4-5 4-5-4-5 4-5-4-4 4Z" fill="#ecf5de"/><path d="M7 5h17M7 12h17m-17 7h10" stroke="#338b6b" strokeWidth="2"/><path className="tour-check-stroke" d="m12 25 4 4 8-9" fill="none" stroke="#00bfa9" strokeWidth="2.5"/></>:
    kind==='profile'?<><rect width="31" height="35" y="-5" rx="5" fill="#e7f3df"/><circle cx="15" cy="5" r="6" fill="#00c8b3"/><path d="M6 22q9-16 19 0" fill="#9edd78"/><path d="M7 28h17" stroke="#306650" strokeWidth="2"/></>:
    <><rect width="33" height="27" rx="9" fill="#dff2d0"/><motion.circle cx="11" cy="13" r="8" fill="#00baa6" animate={reduced?{}:{cx:[11,23,11]}} transition={{duration:3,repeat:Infinity,repeatDelay:1}}/></>}
  </g>;
}
