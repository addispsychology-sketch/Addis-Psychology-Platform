import 'server-only';
import { createHash } from 'node:crypto';
import { after } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { serviceDb, siteUrl } from './server-services';
import { miniLink, telegram } from './telegram-server';
import { deliverNotifications } from './notifications';
import { composeSupportReply, extractReceiptClues, understandSupportQuestion } from './gemini-support';
import { MAX_PROOF_BYTES, proofType } from './payment-proof';
import {
  localize, needsHuman, PACKAGE_LABELS, publicSupportQuestion, SUPPORT_RECEIPT_BUCKET, supportLanguage, supportQuestion, urgentSafety,
  type PackageKind, type SupportLanguage, type SupportTopic,
} from './telegram-support-policy';
import { supportButton, topicReply, type SupportButton, type SupportReplyPart } from './telegram-support-replies';
import { getPublicSupabase } from './supabase';

type Attachment = { file_id: string; file_size?: number; mime_type?: string };
export type BusinessMessage = {
  business_connection_id?: string;
  message_id: number;
  date: number;
  chat: { id: number; type: string; username?: string };
  from?: { id: number; is_bot?: boolean };
  sender_business_bot?: { id: number };
  text?: string;
  caption?: string;
  photo?: Attachment[];
  document?: Attachment;
};
type Connection = { id: string; is_enabled: boolean; user: {id:number;username?:string}; rights?: {can_reply?:boolean} };
type ChatState = {
  mode: 'new'|'offered'|'ai'|'human'|'receipt';
  language: SupportLanguage;
  consent_until: string|null;
  package_kind: PackageKind|null;
  last_topic: SupportTopic|null;
  lease_token: string;
};
type StatePatch = Partial<Pick<ChatState,'mode'|'language'|'consent_until'|'package_kind'|'last_topic'>>;
const ownerIDs = () => (process.env.TELEGRAM_ADMIN_IDS||'').split(',').map(id=>id.trim()).filter(id=>/^\d+$/.test(id));
const reviewChat = () => {
  const selected=process.env.TELEGRAM_SUPPORT_ADMIN_CHAT_ID?.trim();
  return selected ? /^\d+$/.test(selected) ? selected : null : ownerIDs()[0] || null;
};
const CONSENT_MS = 30*24*60*60_000;

async function isSupportOwner(db:SupabaseClient,user:Connection['user']) {
  const configuredID=process.env.TELEGRAM_SUPPORT_OWNER_ID?.trim();
  if(configuredID) return String(user.id)===configuredID;

  const username=process.env.TELEGRAM_SUPPORT_OWNER_USERNAME?.trim().replace(/^@/,'').toLowerCase();
  if(!username) return ownerIDs().includes(String(user.id));
  if(user.username?.toLowerCase()!==username) return false;

  // Telegram handles can change, so retain the account ID once the signed webhook confirms it.
  const findOwner=()=>db.from('telegram_support_owners').select('telegram_id').eq('username',username).maybeSingle();
  const binding=await findOwner();
  if(binding.error) throw binding.error;
  if(binding.data) return Number(binding.data.telegram_id)===user.id;

  const {error}=await db.from('telegram_support_owners').upsert({username,telegram_id:user.id},
    {onConflict:'username',ignoreDuplicates:true});
  if(error) throw error;
  const confirmed=await findOwner();
  if(confirmed.error) throw confirmed.error;
  return Number(confirmed.data?.telegram_id)===user.id;
}

const consentNote = (lang:SupportLanguage) => localize(lang,
  'I’m Addis Psychology’s AI support assistant. Reply AI to confirm you’re 18+ and opt in to Gemini-assisted support, or PERSON to reach our team.',
  'የአዲስ ሳይኮሎጂ AI የድጋፍ ረዳት ነኝ። 18 ዓመት ከሞላዎትና በGemini የሚታገዝ ድጋፍ ከፈለጉ AI፣ ቡድናችንን ለማነጋገር ሰው ብለው ይመልሱ።');

async function fetchReceipt(attachment:Attachment) {
  if(attachment.file_size && attachment.file_size>MAX_PROOF_BYTES) return null;
  const file=await telegram('getFile',{file_id:attachment.file_id});
  if(file.file_size>MAX_PROOF_BYTES || typeof file.file_path!=='string') return null;
  const segments=file.file_path.split('/');
  if(!segments.length||segments.some((part:string)=>!part||part==='.'||part==='..')) return null;
  const response=await fetch(`https://api.telegram.org/file/bot${process.env.TELEGRAM_BOT_TOKEN}/${segments.map(encodeURIComponent).join('/')}`,{
    signal:AbortSignal.timeout(12_000),cache:'no-store',
  }).catch(()=>null);
  if(!response?.ok || !response.body) throw new Error('Telegram receipt download unavailable');
  const reader=response.body.getReader();
  const chunks:Uint8Array<ArrayBufferLike>[]=[];
  let size=0;
  try {
    while(true) {
      const {value,done}=await reader.read();
      if(done) break;
      size+=value.byteLength;
      if(size>MAX_PROOF_BYTES) return null;
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(()=>{});
  }
  const bytes=Buffer.concat(chunks,size);
  let type:string;
  try { type=bytes.subarray(0,5).toString()==='%PDF-'?'application/pdf':proofType(bytes); }
  catch { return null; }
  const extension=type==='application/pdf'?'pdf':type==='image/webp'?'webp':type==='image/png'?'png':'jpg';
  return {bytes,type,extension};
}

function supportReference(message:BusinessMessage) {
  return createHash('sha256').update(`${message.business_connection_id}:${message.chat.id}:${message.message_id}`).digest('hex').slice(0,24);
}

async function queueHandoff(db:SupabaseClient,message:BusinessMessage,reason:string,proofPath?:string) {
  const admin=reviewChat();
  if(!admin) return false;
  const username=/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(message.chat.username||'')?` (@${message.chat.username})`:'';
  const {error}=await db.from('notification_jobs').upsert({
    admin_chat_id:Number(admin),channel:'telegram',kind:'telegram_support',path:'/admin',
    summary:`${reason}\n\nReply from the connected Addis support inbox. Telegram customer ID: ${message.chat.id}${username}.`,
    dedupe_key:`telegram_support:${supportReference(message)}:${admin}`,
    support_proof_path:proofPath||null,
  },{onConflict:'dedupe_key',ignoreDuplicates:true});
  if(error) throw error;
  after(()=>deliverNotifications().catch(()=>{}));
  return true;
}

async function latestPayment(db:SupabaseClient,telegramID:number,lang:SupportLanguage) {
  const {data:account,error}=await db.from('telegram_accounts').select('user_id').eq('telegram_id',telegramID).maybeSingle();
  if(error) throw error;
  if(!account) return localize(lang,
    'I can show a payment status for a linked Addis account. Sign in with this Telegram account and check Wallet.',
    'የክፍያ ሁኔታዎን ለማየት በዚህ ቴሌግራም መለያ ይግቡና Wallet ይክፈቱ።');
  const {data,error:paymentError}=await db.from('payment_requests').select('status')
    .eq('user_id',account.user_id).order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(paymentError) throw paymentError;
  switch(data?.status) {
    case 'approved':return localize(lang,'Your latest Wallet transfer was verified. Your balance is in Wallet.','የመጨረሻው የWallet ክፍያዎ ተረጋግጧል። ቀሪ ሂሳብዎን በWallet ይመልከቱ።');
    case 'pending':return localize(lang,'Your latest Wallet receipt is under review.','በWallet የላኩት ደረሰኝ በምርመራ ላይ ነው።');
    case 'rejected':return localize(lang,'Your latest Wallet receipt was not accepted. Check Wallet for the status and reply PERSON if you’d like help.','የመጨረሻው ደረሰኝዎ ተቀባይነት አላገኘም። Wallet ይመልከቱ፤ ለድጋፍ ሰው ብለው ይጻፉ።');
    default:return localize(lang,'I couldn’t find a receipt submitted in Wallet. Receipts sent in this chat go directly to our team for follow-up.','በWallet የተላከ ደረሰኝ አልተገኘም። እዚህ የሚላኩ ደረሰኞች ወደ ቡድናችን ይላካሉ።');
  }
}

async function directoryMatches(filter:string|undefined,onlineOnly:boolean,lang:SupportLanguage) {
  const db=getPublicSupabase();
  if(!db) return '';
  const {data,error}=await db.from('practitioners').select('profile,settings,last_seen_at').eq('approved',true).order('id').limit(100);
  if(error) return '';
  const now=Date.now();
  const isAvailable=(row:NonNullable<typeof data>[number])=>row.settings?.presence==='available'&&
    !!row.last_seen_at&&now-Date.parse(row.last_seen_at)<120_000;
  const matches=(data||[]).filter(row=>!filter||row.profile?.languages?.some?.((value:unknown)=>
    typeof value==='string'&&value.toLowerCase()===filter.toLowerCase()));
  const lines=matches.filter(row=>!onlineOnly||isAvailable(row)).sort((a,b)=>Number(isAvailable(b))-Number(isAvailable(a))).slice(0,2).map(row=>{
    const name=String(row.profile?.name||'').replace(/[\r\n]/g,' ').slice(0,80);
    const online=Number(row.settings?.online||row.profile?.priceOnline);
    const inPerson=Number(row.settings?.inperson||row.profile?.priceInPerson);
    const details=[
      isAvailable(row)?localize(lang,'online for chat','ለውይይት ዝግጁ'):'',
      online>0?localize(lang,'online '+online+' ETB','በኦንላይን '+online+' ብር'):'',
      inPerson>0?localize(lang,'in person '+inPerson+' ETB','በአካል '+inPerson+' ብር'):'',
    ].filter(Boolean).join(' · ');
    return name?'• '+name+(details?' · '+details:''):'';
  }).filter(Boolean);
  return lines.join('\n') || localize(lang,'I can’t see a matching therapist in the directory right now.','በዝርዝሩ የሚስማማ ባለሙያ አሁን አላገኘሁም።');
}

async function handleSupportConversation(db:SupabaseClient,message:BusinessMessage,state:ChatState,lang:SupportLanguage):Promise<StatePatch> {
  const text=(message.text||message.caption||'').trim();
  const t=(en:string,am:string)=>localize(lang,en,am);
  const button=(path:string,en:string,am:string)=>supportButton(lang,path,en,am);
  const say=async(reply:string,buttons:SupportButton[]=[],polish=true)=>{
    const unique=[...new Map(buttons.map(action=>[action.path,action])).values()].slice(0,3);
    const row=unique.map(({text,path})=>{
      try { return {text,url:miniLink(path)}; }
      catch { return {text,url:siteUrl(path)}; }
    });
    const polished=polish?await composeSupportReply(lang,'Write a concise, warm acknowledgment using these confirmed facts.',reply):null;
    return telegram('sendMessage',{
      business_connection_id:message.business_connection_id,chat_id:message.chat.id,text:polished||reply,
      link_preview_options:{is_disabled:true},...(row.length?{reply_markup:{inline_keyboard:[row.slice(0,2),...(row.length>2?[row.slice(2)]:[])]}}:{}),
    });
  };

  const aiAllowed=!!state.consent_until&&Date.parse(state.consent_until)>Date.now();
  const question=supportQuestion(text,state.last_topic,state.package_kind);
  const safeQuestion=aiAllowed?publicSupportQuestion(text):'';
  const understood=state.mode!=='human'&&safeQuestion&&!message.document&&!message.photo&&
    !urgentSafety(text)&&!needsHuman(text)&&!/^\/?ai[.! ]*$/i.test(text)
      ? await understandSupportQuestion(safeQuestion,state.last_topic,state.package_kind):null;
  if(understood?.care==='support') {
    if(understood.topics.length)question.topics=understood.topics;
    if(understood.packageKind)question.packageKind=understood.packageKind;
  }

  if(urgentSafety(text)||understood?.care==='urgent') {
    // Deliver immediate guidance first, even if the private admin notification is unavailable.
    await say(t(
      'I’m glad you reached out. If you or someone else may be in immediate danger, call local emergency services or go to the nearest emergency department now. If you can, ask someone you trust to stay with you. Please don’t wait for a reply here.',
      'ስለደረሱን እናመሰግናለን። እርስዎ ወይም ሌላ ሰው አሁን አደጋ ላይ ከሆናችሁ፣ ወዲያውኑ ለአካባቢዎ ድንገተኛ አገልግሎት ይደውሉ ወይም ቅርብ ወደሆነ የሆስፒታል ድንገተኛ ክፍል ይሂዱ። ከቻሉ የሚያምኑትን ሰው አብሮዎት እንዲቆይ ይጠይቁ። እዚህ ምላሽ አይጠብቁ።',
    ),[],false);
    await queueHandoff(db,message,'Urgent safety concern. The automated reply directed the customer toward immediate local help. Check the support inbox.').catch(()=>console.warn('Urgent Telegram support handoff could not be queued.'));
    return {mode:'human',consent_until:null};
  }

  if(state.mode==='human') return {};
  const asksForPriority=/\b(?:need (?:someone|a therapist|help) (?:(?:right )?now|immediately|urgently|asap)|need (?:urgent|immediate) help|urgent (?:help|support)|therapist (?:asap|today)|need to talk (?:to someone )?(?:right )?now)\b|አስቸኳይ እርዳታ|አሁን ባለሙያ/iu.test(text);
  if(asksForPriority||needsHuman(text)||understood?.care==='human') {
    const queued=await queueHandoff(db,message,asksForPriority?'Customer asked for prompt human support. Check the Addis inbox.':'Customer requested a person in the Addis support inbox.');
    const reply=queued
      ? t('I’ve flagged this for our team. A person can follow up here.','ለድጋፍ ቡድናችን አሳውቄአለሁ። የቡድኑ አባል እዚሁ ሊመልስልዎ ይችላል።')
      : t('A member of our team can take over here.','የቡድናችን አባል እዚህ ሊያግዝዎ ይችላል።');
    await say(asksForPriority?reply+' '+t('If you’d like to look for an available therapist while you wait, open the directory.','እስከዚያ ድረስ ዝግጁ የሆነ ባለሙያ በዝርዝሩ መፈለግ ይችላሉ።'):reply,
      asksForPriority?[button('/therapists','Find available therapists','ዝግጁ ባለሙያዎችን ይመልከቱ')]:[]);
    return {mode:'human',consent_until:null};
  }

  const optedIn=/^\/?ai[.! ]*$/i.test(text);
  const attachment=message.document||message.photo?.at(-1);
  const submittingReceipt=question.topics.includes('receipt');
  if(attachment&&(state.mode==='receipt'||submittingReceipt)) {
    if(!reviewChat()){
      await say(t('Please open Wallet to submit your receipt for review.','ደረሰኝዎን ለምርመራ ለመላክ Wallet ይክፈቱ።'),[button('/wallet','Open Wallet','Wallet ይክፈቱ')]);
      return {};
    }
    const file=await fetchReceipt(attachment);
    if(!file){
      await say(t('Please try a JPG, PNG, WebP or PDF receipt up to 3 MB.','እባክዎ እስከ 3 ሜባ የሆነ JPG፣ PNG፣ WebP ወይም PDF ደረሰኝ ይላኩ።'));
      return {mode:'receipt'};
    }
    const proofPath=supportReference(message)+'.'+file.extension;
    // Gemini's unpaid tier is unsuitable for financial documents. Reading additionally requires a paid project and explicit permission for this specific file.
    const scanRequested=/^(?:scan receipt|ደረሰኙን በAI አንብብ)$/iu.test(text);
    const clues=aiAllowed&&scanRequested&&process.env.GEMINI_SUPPORT_RECEIPT_READING==='true'
      ? await extractReceiptClues(file.bytes,file.type) : '';
    const bucket=db.storage.from(SUPPORT_RECEIPT_BUCKET);
    const {error}=await bucket.upload(proofPath,file.bytes,{contentType:file.type,upsert:true});
    if(error) throw error;
    const selected=question.packageKind||state.package_kind;
    const packageNote=selected?'Selected package: '+PACKAGE_LABELS[selected]+'. ':'';
    await queueHandoff(db,message,('Transfer receipt submitted for human review. '+packageNote+clues).trim(),proofPath);
    await say(t(
      'Thanks, your receipt is with the Addis team. They’ll check the transfer and follow up here.',
      'አመሰግናለሁ። ደረሰኝዎ ለአዲስ ቡድን ደርሷል። ዝውውሩን አረጋግጠው እዚሁ ይመልሱልዎታል።',
    ));
    return {mode:'human',consent_until:null};
  }
  if(attachment) {
    await say(t('If that’s a transfer receipt, reply RECEIPT so I can route it for review. For another file, reply PERSON.','ፋይሉ የክፍያ ደረሰኝ ከሆነ ደረሰኝ ብለው ይመልሱ። ለሌላ ፋይል ሰው ብለው ይጻፉ።'));
    return {};
  }

  const first=state.mode==='new';
  const receiptAvailable=!submittingReceipt||!!reviewChat();
  const topics=question.topics.slice(0,4);
  if(submittingReceipt&&!topics.includes('receipt')) topics[topics.length-1]='receipt';
  const parts=topics.map<SupportReplyPart>(topic=>topic==='receipt'&&!receiptAvailable
    ? {text:t('Please submit your transfer receipt in Wallet so the Addis team can review it.','ደረሰኝዎን በWallet ይላኩ፤ የአዲስ ቡድን ይገመግመዋል።'),
      button:button('/wallet','Submit in Wallet','በWallet ይላኩ')}
    : topicReply(topic,lang,question.packageKind));
  const givingStatus=topics.includes('wallet')&&/\b(?:status|pending|approved|accepted|rejected|verify|where (?:is|are) my (?:payment|receipt|credits?))\b|የክፍያ ሁኔታ/iu.test(text);
  // Only app-authored public guidance goes to Gemini. Render account status and directory matches locally.
  const greeting=/^(?:(?:hi|hey|hello|selam|ሰላም)[!. ]*|)$/iu.test(text);
  const thanks=/^(?:thanks?(?: you)?|thank you|amesegenalehu|አመሰግናለሁ|እናመሰግናለን)[!. ]*$/iu.test(text);
  const fallback=parts.map(part=>part.text).join('\n\n')||(
    optedIn?t('You’re all set. Ask me a question about Addis and I’ll help you find the next step.','ተዘጋጅተዋል። ስለ አዲስ የፈለጉትን ይጠይቁ፤ የሚቀጥለውን እርምጃ እጠቁማለሁ።'):
    thanks?t('You’re welcome! I’m here if you need anything else with Addis.','በደስታ! ስለ አዲስ ተጨማሪ እገዛ ከፈለጉ እዚህ አለሁ።'):
    greeting?t('Hi! Welcome to Addis Psychology 👋 Are you looking for a therapist, or would you like help using the app?','ሰላም! ወደ አዲስ ሳይኮሎጂ እንኳን በደህና መጡ 👋 ባለሙያ እየፈለጉ ነው ወይስ መተግበሪያውን ለመጠቀም እገዛ ይፈልጋሉ?'):
    t('I’d like to help. Could you tell me what you’re trying to do on Addis? You can also type PERSON for our team.','ልርዳዎት እፈልጋለሁ። በአዲስ ላይ ምን ማድረግ ይፈልጋሉ? ከቡድናችን ጋር ለመነጋገር ሰው ይበሉ።'));
  const buttons=parts.flatMap(part=>part.button?[part.button]:[]);
  if(greeting&&first) buttons.push(button('/therapists','Find a therapist','ባለሙያ ይፈልጉ'),button('/packages','See packages','ፓኬጆችን ይመልከቱ'));
  const multiple=topics.length>1;
  const brief=first&&topics.length?'This is a new conversation. Briefly welcome them and answer the substantive topics immediately.'
    :multiple?'They asked about several platform topics. Cover each supplied topic concisely.'
    :topics.length?'Answer this platform topic directly.':'Rephrase the supplied reply naturally without adding a menu.';
  const draft=await composeSupportReply(lang,brief,fallback,safeQuestion||undefined);
  const answer=[draft||fallback];
  answer.push(...parts.flatMap(part=>part.details?[part.details]:[]));
  if(givingStatus) answer.push(await latestPayment(db,message.chat.id,lang));
  if(topics.includes('therapists')||topics.includes('booking')&&/\b(?:rates?|prices?|cost|how much)\b|ዋጋ/iu.test(text)) {
    const matches=await directoryMatches(question.languageFilter,question.onlineOnly,lang);
    if(matches) answer.push(matches);
  }
  if(first&&!optedIn) answer.push(consentNote(lang));
  if(submittingReceipt&&receiptAvailable&&process.env.GEMINI_SUPPORT_RECEIPT_READING==='true'&&aiAllowed) {
    answer.push(t('If you want Gemini to read the document before staff review, add SCAN RECEIPT as its caption.','Gemini ለመምረጥ ከደረሰኞት ጋር SCAN RECEIPT ብለው ይጻፉ።'));
  }
  await say(answer.join('\n\n'),buttons,false);
  return {
    mode:receiptAvailable&&(submittingReceipt||state.mode==='receipt')?'receipt':optedIn?'ai':first?'offered':state.mode,
    ...(optedIn?{consent_until:new Date(Date.now()+CONSENT_MS).toISOString()}:{}),
    ...(question.packageKind?{package_kind:question.packageKind}:{}),
    ...(topics.length?{last_topic:topics[0]}:{}),
  };
}

export async function handleTelegramBusinessMessage(message:BusinessMessage) {
  const connectionID=message.business_connection_id;
  if(!connectionID||connectionID.length>128||message.chat?.type!=='private'||message.sender_business_bot||
    !Number.isSafeInteger(message.from?.id)||message.from?.is_bot||!Number.isSafeInteger(message.chat.id)||message.chat.id<=0||
    !Number.isSafeInteger(message.message_id)||message.message_id<=0) return;
  const connection:Connection=await telegram('getBusinessConnection',{business_connection_id:connectionID});
  if(connection.id!==connectionID||!connection.is_enabled||!connection.rights?.can_reply||
    !Number.isSafeInteger(connection.user?.id)||connection.user.id<=0) return;
  const ownerReply=message.from!.id===connection.user.id;
  if(!ownerReply&&(message.from!.id!==message.chat.id||!Number.isFinite(message.date)||Date.now()-message.date*1000>=86_400_000)) return;

  const db=serviceDb();
  if(!await isSupportOwner(db,connection.user)) return;
  const {data:state,error}=await db.rpc('claim_telegram_support_chat',{
    connection:connectionID,peer:message.chat.id,incoming:message.message_id,
  }).maybeSingle<ChatState>();
  if(error) throw error;
  const chatRow=()=>db.from('telegram_support_chats').select('last_message_id').eq('connection_id',connectionID).eq('chat_id',message.chat.id);
  if(!state){
    const {data,error}=await chatRow().maybeSingle();
    if(error||!data||Number(data.last_message_id)<message.message_id) throw new Error('Support chat is processing');
    return;
  }
  const lease=()=>db.from('telegram_support_chats').update({lease_token:null,lease_until:null})
    .eq('connection_id',connectionID).eq('chat_id',message.chat.id).eq('lease_token',state.lease_token);
  try {
    const lang=supportLanguage(message.text||message.caption||'',state.language);
    const patch:StatePatch=ownerReply
      ? {mode:message.text?.trim()==='/resume_ai'?'new':'human',consent_until:null,last_topic:null}
      : await handleSupportConversation(db,message,state,lang);
    const {error:saveError}=await db.from('telegram_support_chats').update({
      ...patch,language:ownerReply?state.language:lang,last_message_id:message.message_id,lease_token:null,lease_until:null,
    }).eq('connection_id',connectionID).eq('chat_id',message.chat.id).eq('lease_token',state.lease_token);
    if(saveError) throw saveError;
  } catch(error) {
    await lease();
    throw error;
  }
}
