'use client';
import { Suspense, useCallback, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Context, usePlatform, type Message,type Appointment } from '@/components/Platform';
import Wallet from '@/app/wallet/page';
import Chat from '@/app/chat/page';
import Portal from '@/app/portal/page';
import Directory from '@/app/therapists/page';
import Packages from '@/app/packages/page';
import CheckoutContent from '@/components/PackageCheckoutPage';
import Account from '@/components/AccountPanel';
import PaymentCheckout from '@/components/PaymentCheckout';
import OnlineTherapistPopup from '@/components/OnlineTherapistPopup';
import { Page } from '@/components/Shell';
import AdminBroadcast from '@/components/AdminBroadcast';
import {CallPanel} from '@/components/AudioCalls';
import type {CallView} from '@/lib/live-call-session';
import { useConversationActivity } from '@/lib/useConversationActivity';
function ActivityHarness({conversation}:{conversation:string}) {
 const {userId}=usePlatform();
 const [recording,setRecording]=useState(false);
 const activity=useConversationActivity(conversation,userId,recording);
 return <Page><h1>Local activity verification</h1><p>Signed in: {userId?'yes':'no'}</p><label>Test client typing<input onChange={e=>activity.typing(Boolean(e.target.value))}/></label><button onClick={()=>setRecording(v=>!v)}>{recording?'Stop recording signal':'Start recording signal'}</button><button onClick={activity.stop}>Stop typing signal</button></Page>;
}
const previewPeople = [
 {id:9001,name:'Dr. Selam Tesfaye',title:'Clinical psychologist',specialties:['Anxiety & Stress'],bio:'I offer a thoughtful, collaborative space to explore what you are going through. Together, we can make room for your feelings, understand patterns, and find practical ways forward. This is a fictional profile for the local design preview.',education:[],yearsExperience:8,languages:['Amharic','English'],approaches:[],priceOnline:1100,priceInPerson:1500,rating:0,reviewCount:0,availability:'',imageColor:'',gender:'Unspecified' as const},
 {id:9002,name:'Daniel Mekonnen',title:'Counseling psychologist',specialties:['Relationships'],bio:'I offer a thoughtful, collaborative space to explore what you are going through. Together, we can make room for your feelings, understand patterns, and find practical ways forward. This is a fictional profile for the local design preview.',education:[],yearsExperience:5,languages:['Amharic','English'],approaches:[],priceOnline:1100,priceInPerson:1500,rating:0,reviewCount:0,availability:'',imageColor:'',gender:'Unspecified' as const},
 {id:9003,name:'Hana Bekele',title:'Psychotherapist',specialties:['Self-Esteem'],bio:'I offer a thoughtful, collaborative space to explore what you are going through. Together, we can make room for your feelings, understand patterns, and find practical ways forward. This is a fictional profile for the local design preview.',education:[],yearsExperience:6,languages:['Amharic','English'],approaches:[],priceOnline:1100,priceInPerson:1500,rating:0,reviewCount:0,availability:'',imageColor:'',gender:'Unspecified' as const},
];
function ChatDesignPreview() {
 const platform=usePlatform();
 const [messages,setMessages]=useState<Message[]>([
  {id:'preview-voice',therapist:9003,from:'therapist',audio:'/audio/preview-tone.wav',durationSeconds:4,at:'2026-12-12T07:36:00Z'},
  {id:'preview-hana',therapist:9003,from:'therapist',text:'You’re welcome to leave me a message while I’m away. This sample audio is a short preview tone, not a recorded session.',at:'2026-12-12T07:35:00Z'},
  {id:'preview-1',therapist:9001,from:'therapist',text:'Hi, welcome. I’m glad you’re here. This is a space to slow down and talk about whatever is on your mind.',at:'2026-12-12T07:30:00Z'},
  {id:'preview-2',therapist:9001,from:'client',text:'Thank you. I’ve been feeling a little overwhelmed lately, and I’m not really sure where to start.',at:'2026-12-12T07:32:00Z'},
  {id:'preview-3',therapist:9001,from:'therapist',text:'You don’t need to have it all figured out. We can take it one step at a time.\n\nWhat has been taking up the most space in your thoughts this week?',at:'2026-12-12T07:33:00Z'},
  {id:'preview-4',therapist:9001,from:'client',text:'Mostly work, and finding time for myself. It helps just to talk about it.',at:'2026-12-12T07:35:00Z'},
  {id:'preview-5',therapist:9002,from:'therapist',text:'Take your time. We can start wherever feels comfortable.',at:'2026-12-12T06:30:00Z'},
 ]);
 const [spent,setSpent]=useState({texts:0,voiceSeconds:0});
 const noop=useCallback(()=>{},[]);
 const markRead=useCallback(async()=>{},[]);
 return <Context.Provider value={{...platform,people:previewPeople,directoryReady:true,directoryError:'',userId:'local-design-preview',ownTherapistId:null,conversations:[],messages,balance:()=>({texts:76-spent.texts,voiceSeconds:2100-spent.voiceSeconds}),setActiveConversation:noop,setViewedConversation:noop,markAsRead:markRead,ensureConversation:async()=>{throw new Error('Audio calls need two signed-in accounts. This sample stays on your device.');},settings:(id)=>({...platform.settings(id),presence:id===9003?'offline':'available',lastSeenAt:new Date(Date.now()-20000).toISOString(),chatDays:[0,1,2,3,4,5,6],chatStart:'09:00',chatEnd:'17:00'}),send:async(id,type,content,durationSeconds)=>{const localAudio=type==='voice'?URL.createObjectURL(await (await fetch(content)).blob()):undefined;setMessages(current=>[...current,{id:crypto.randomUUID(),therapist:id,from:'client',at:new Date().toISOString(),...(type==='text'?{text:content}:{audio:localAudio,durationSeconds})}]);setSpent(current=>({...current,texts:current.texts+(type==='text'?1:0),voiceSeconds:current.voiceSeconds+(type==='voice'?Math.ceil(durationSeconds||0):0)}));return {ok:true};},editMessage:async(id,text)=>{setMessages(current=>current.map(m=>m.id===id?{...m,text,editedAt:new Date().toISOString()}:m));return {ok:true};}}}><Chat/></Context.Provider>;
}
function PortalWorkspacePreview(){
 const platform=usePlatform();
 const [active,setActive]=useState('preview-care-a'),[notes,setNotes]=useState<Message[]>([
 {id:'pr1',conversationId:'preview-care-a',therapist:9001,from:'client',text:'Hello, I would like to arrange a session next week.',at:'2026-12-12T08:10:00Z'},
 {id:'pr2',conversationId:'preview-care-a',therapist:9001,from:'therapist',text:'Of course. We can find a time that works for you.',at:'2026-12-12T08:12:00Z'},
 {id:'pr3',conversationId:'preview-care-a',therapist:9001,from:'client',text:'Thank you. Is a morning appointment possible?',at:'2026-12-12T08:14:00Z'},
 {id:'pr4',conversationId:'preview-care-b',therapist:9001,from:'client',text:'Can I leave a voice note before our session?',at:'2026-12-12T07:10:00Z'}
 ]);
 const [reads,setReads]=useState<Record<string,string>>({});
 const [conf,setConf]=useState({...platform.settings(1),presence:'available' as 'available'|'busy'|'offline',online:1100,inperson:1500});
 const [appointments,setAppointments]=useState<Appointment[]>([{id:'preview-appointment',therapist:9001,date:'2026-12-14',time:'09:00',medium:'online' as const,status:'confirmed' as 'confirmed'|'pending'|'cancelled'|'completed',price:1100,client:'Sample client'}]);
 const mark=useCallback(async(id:string,last:string)=>{setReads(current=>current[id]===last?current:{...current,[id]:last});},[]);
 const noView=useCallback(()=>{},[]);
 return <Context.Provider value={{...platform,userId:'local-portal-preview',ownTherapistId:9001,people:previewPeople,conversations:[{id:'preview-care-a',client_id:'sample-a',therapist_id:9001},{id:'preview-care-b',client_id:'sample-b',therapist_id:9001}],activeConversation:active,setActiveConversation:setActive,setViewedConversation:noView,messages:notes,messagesReady:true,markAsRead:mark,unreadConversation:id=>reads[id]?0:notes.filter(m=>m.conversationId===id&&m.from==='client').length,settings:()=>conf,updateSettings:async(_id,next)=>{setConf(next);return true;},state:{...platform.state,appointments},updateAppointment:async(id,patch)=>{setAppointments(current=>current.map(a=>a.id===id?{...a,...patch}:a));return {ok:true};},reply:async(id,text,audio,durationSeconds)=>{const localAudio=audio?URL.createObjectURL(await(await fetch(audio)).blob()):undefined;setNotes(current=>[...current,{id:crypto.randomUUID(),therapist:id,conversationId:active,from:'therapist',text,audio:localAudio,durationSeconds,at:new Date().toISOString()}]);return {ok:true};},editMessage:async(id,text)=>{setNotes(current=>current.map(m=>m.id===id?{...m,text,editedAt:new Date().toISOString()}:m));return {ok:true};}}}><div className="portal-preview-notice">LOCAL DESIGN PREVIEW · SAMPLE CLIENTS · NO MESSAGES SENT</div><Portal/></Context.Provider>;
}
function CallDesignPreview(){
 const [view,setView]=useState<CallView>({call:{id:'preview-only',conversation:'preview-only',caller:'therapist',client:'preview',therapist:'therapist',state:'ringing',billedSeconds:0,remainingSeconds:1800,expiresAt:'',peerName:'Your therapist'},label:'Incoming audio call',incoming:true,connected:false,muted:false,needsPlayback:false});
 return <Page><div className="care-page care-modern"><span className="eyebrow">LOCAL DESIGN PREVIEW</span><h1>A voice beside you.</h1><p>This is a visual demo. No microphone, connection, payment, or credits are used.</p><button className="outline" onClick={()=>setView(current=>({...current,incoming:true,connected:false,call:current.call?{...current.call,state:'ringing'}:null,label:'Incoming audio call'}))}>Show incoming call</button></div><CallPanel view={view} elapsed={74} onAnswer={()=>setView(current=>({...current,incoming:false,connected:true,call:current.call?{...current.call,state:'connected',billedSeconds:60,remainingSeconds:1740}:null,label:'You’re connected'}))} onMute={()=>setView(current=>({...current,muted:!current.muted}))} onEnd={()=>setView(current=>({...current,incoming:false,connected:false,call:current.call?{...current.call,state:'ended'}:null,label:'Call ended. Your unused minutes stay in Wallet.'}))} onClose={()=>setView(current=>({...current,label:''}))} onPlay={()=>{}}/></Page>;
}
function Fixture() {
 const platform=usePlatform(), params=useSearchParams();
 if(params.get('screen')==='call')return <CallDesignPreview/>;
 if(params.get('screen')==='chat-design')return <ChatDesignPreview/>;
 if(params.get('screen')==='portal')return <PortalWorkspacePreview/>;
 if(params.get('screen')==='activity')return <ActivityHarness conversation={params.get('conversation')||''}/>;
 if(params.get('screen')==='live-client')return <Context.Provider value={{...platform,balance:()=>({texts:10,voiceSeconds:30})}}><Chat/></Context.Provider>;
 const fixture={...platform,userId:'local-visual-fixture',balance:()=>({texts:76,voiceSeconds:2100}),settings:()=>({...platform.settings(1),presence:'available' as const,lastSeenAt:new Date(Date.now()-20000).toISOString(),chatDays:[0,1,2,3,4,5,6],chatStart:'00:00',chatEnd:'23:59'}),people:[{id:9001,name:'Preview Therapist',title:'Counseling psychologist',specialties:[],bio:'Local visual fixture',education:[],yearsExperience:4,languages:['Amharic','English'],approaches:[],priceOnline:1100,priceInPerson:1500,rating:0,reviewCount:0,availability:'',imageColor:'',gender:'Unspecified' as const}],wallet:{wallets:[],credit_lots:[],payment_requests:[{id:'preview',kind:'combined',principal_cents:57000,fee_cents:2850,debt_component_cents:0,method:'telebirr',reference:'PREVIEW-ONLY',status:'pending',created_at:'2026-10-03T10:00:00Z'}],session_funds:[],refund_requests:[],wallet_ledger:[],terms_acceptances:[{audience:'client',version:'2026-10-03.2'}]}};

 if (['booking','chat-no-package','chat-guest'].includes(params.get('screen') || '')) return <Context.Provider value={{...fixture, directoryReady:true, directoryError:'', userId:params.get('screen')==='chat-guest'?null:fixture.userId, ownTherapistId:null, balance:()=>({texts:0,voiceSeconds:0}), settings:()=>({...fixture.settings(),lastSeenAt:new Date().toISOString()})}}>{params.get('screen')==='booking'?<Directory/>:<Chat/>}</Context.Provider>;
 if(params.get('screen')==='checkout'){
  const status=params.get('status');const saved=['pending','approved','rejected'].includes(status||'');
  return <Context.Provider value={{...fixture,wallet:{...fixture.wallet,payment_requests:saved?[{...fixture.wallet.payment_requests[0],id:'local-receipt',kind:params.get('kind')||'combined',status:status!,provisional:true}]:[]}}}><div className="portal-preview-notice">LOCAL CHECKOUT PREVIEW · NO PAYMENT IS RECORDED</div><CheckoutContent/></Context.Provider>;
 }
 return <Context.Provider value={fixture}>{params.get('screen')==='studio'?<Page><AdminBroadcast people={fixture.people} adminRequest={async(init)=>Response.json(init?.method==='POST'?{id:'local-preview'}:{title:'አዲስ Psychology',canPost:true,canLaunch:true})}/></Page>:params.get('screen')==='packages'?<Packages/>:params.get('screen')==='chat'?<Chat/>:params.get('screen')==='account'?<Page><Account/></Page>:params.get('screen')==='payment'?<Page><div className="care-page"><PaymentCheckout kind="combined"/></div></Page>:params.get('screen')==='popup'?<Page><h1>Local preview</h1><OnlineTherapistPopup/></Page>:<Wallet/>}</Context.Provider>;
}
export default function Preview(){return <Suspense><Fixture/></Suspense>}
