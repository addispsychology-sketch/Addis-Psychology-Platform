import {Check,CheckCheck} from 'lucide-react';
import {messageClock} from '@/lib/chat-time';
export default function MessageStamp({at,mine,read=false,edited=false}:{at:string;mine:boolean;read?:boolean;edited?:boolean}){
 return <span className="message-stamp">{edited&&<small>edited</small>}<time dateTime={at} title="Addis Ababa time">{messageClock(at).western}</time>{mine&&<span className={read?'receipt-check is-read':'receipt-check'} aria-label={read?'Read':'Sent · not read yet'} title={read?'Read':'Sent · not read yet'}>{read?<CheckCheck size={15}/>:<Check size={15}/>}</span>}</span>;
}
