'use client';
import {Phone} from 'lucide-react';
import {requestCall} from './AudioCalls';
import {useCallAvailability} from '@/lib/useCallAvailability';
export default function LiveCallButton({conversation,disabled=false}:{conversation?:string;disabled?:boolean}){
 const available=useCallAvailability();
 return <button type="button" className="native-book-icon-btn live-call-launch" disabled={disabled||!conversation||available!==true} aria-label="Start live audio call" title={available===true?'Start a live audio call · uses live-call minutes':'Live audio is being prepared'} onClick={()=>{if(conversation)requestCall(conversation);}}><Phone size={18}/></button>;
}
