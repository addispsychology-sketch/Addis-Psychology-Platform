import 'server-only';
import { createHash } from 'node:crypto';
import { after } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { serviceDb, siteUrl } from './server-services';
import { telegram } from './telegram-server';
import { deliverNotifications } from './notifications';
import { classifySupportQuestion, extractReceiptClues } from './gemini-support';
import { MAX_PROOF_BYTES, proofType } from './payment-proof';
import {
  exactIntent, localize, needsHuman, packageLines, PACKAGE_LABELS,
  SUPPORT_RECEIPT_BUCKET, supportLanguage, type PackageKind, type SupportIntent, type SupportLanguage,
} from './telegram-support-policy';

type Attachment = { file_id: string; file_size?: number; mime_type?: string };
export type BusinessMessage = {
  business_connection_id?: string;
  message_id: number;
  date: number;
  chat: { id: number; type: string; username?: string };
  from?: { id: number; is_bot?: boolean };
  sender_business_bot?: { id: number };
  text?: string;
  photo?: Attachment[];
  document?: Attachment;
};
type Connection = { id: string; is_enabled: boolean; user: {id:number;username?:string}; rights?: {can_reply?:boolean} };
type ChatState = {
  mode: 'new'|'offered'|'ai'|'human'|'receipt';
  language: SupportLanguage;
  consent_until: string|null;
  package_kind: PackageKind|null;
  lease_token: string;
};
type StatePatch = Partial<Pick<ChatState,'mode'|'language'|'consent_until'|'package_kind'>>;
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

const welcome = (lang:SupportLanguage) => localize(lang,
  'Hi, I’m Addis Psychology’s automated support assistant. I can help with packages, finding a therapist, bookings or receipts.\n\nReply AI to confirm you’re 18 or older and agree that Google Gemini may process support questions and any receipt you choose to submit for AI reading. Reply PERSON for our team instead. Please keep clinical details in your private conversation with your therapist.',
  'ሰላም፣ የአዲስ ሳይኮሎጂ ራስ-ሰር የድጋፍ ረዳት ነኝ። ስለ ፓኬጆች፣ ባለሙያዎች፣ ቀጠሮዎችና ደረሰኞች መርዳት እችላለሁ።\n\n18 ዓመት ወይም ከዚያ በላይ ከሆኑና Google Gemini የድጋፍ ጥያቄዎትንና ለAI ንባብ የሚልኩትን ደረሰኝ እንዲያነብ ከተስማሙ AI ብለው ይመልሱ። ሰው ለማነጋገር ሰው ብለው ይጻፉ።');
const menu = (lang:SupportLanguage) => localize(lang,
  'What would you like help with? You can ask about packages, therapists, bookings, assessments, or a payment. Reply PERSON anytime to speak with our team.',
  'በምን ልርዳዎት? ስለ ፓኬጆች፣ ባለሙያዎች፣ ቀጠሮዎች፣ ግምገማዎች ወይም ክፍያ መጠየቅ ይችላሉ። ሰው ለማነጋገር ሰው ብለው ይጻፉ።');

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

async function directoryReply(db:SupabaseClient,filter:string,lang:SupportLanguage) {
  const {data,error}=await db.from('practitioners').select('id,profile,settings,last_seen_at').eq('approved',true).order('id').limit(100);
  if(error) throw error;
  const people=(data||[]).filter(row=>!filter||row.profile?.languages?.some?.((value:unknown)=>typeof value==='string'&&value.toLowerCase()===filter.toLowerCase()));
  const isAvailable=(row:typeof people[number])=>row.settings?.presence==='available'&&!!row.last_seen_at&&Date.now()-Date.parse(row.last_seen_at)<120_000;
  const lines=people.sort((a,b)=>Number(isAvailable(b))-Number(isAvailable(a))).slice(0,3).map(row=>{
    const online=Number(row.settings?.online||row.profile?.priceOnline);
    const inperson=Number(row.settings?.inperson||row.profile?.priceInPerson);
    const details=[
      isAvailable(row)?localize(lang,'available in chat','ለውይይት ዝግጁ'):'',
      online>0?localize(lang,`online ${online} ETB`,`በኦንላይን ${online} ብር`):'',
      inperson>0?localize(lang,`in person ${inperson} ETB`,`በአካል ${inperson} ብር`):'',
    ].filter(Boolean).join(' · ');
    return `• ${String(row.profile?.name||'Practitioner').slice(0,90)}${details?` · ${details}`:''}`;
  });
  return [
    lines.length?localize(lang,'Here are a few practitioners from the current directory. Tap the directory to see more or check appointment times.','አሁን በዝርዝሩ ያሉ ባለሙያዎች ከዚህ በታች ናቸው። ተጨማሪ ለማየትና ቀጠሮ ለመያዝ ዝርዝሩን ይክፈቱ።'):
      localize(lang,'I didn’t find a matching profile. You can browse the directory or reply PERSON for help.','የሚመጥን መገለጫ አልተገኘም። ዝርዝሩን ይመልከቱ፤ ለድጋፍ ሰው ብለው ይጻፉ።'),
    ...lines,siteUrl('/therapists'),
  ].join('\n');
}

async function handleSupportConversation(db:SupabaseClient,message:BusinessMessage,state:ChatState,lang:SupportLanguage):Promise<StatePatch> {
  const text=message.text?.trim()||'';
  const aiAllowed=Boolean(state.consent_until&&Date.parse(state.consent_until)>Date.now());
  const say=(reply:string)=>telegram('sendMessage',{
    business_connection_id:message.business_connection_id,chat_id:message.chat.id,text:reply,link_preview_options:{is_disabled:true},
  });
  const askForPerson=async (sensitive=false):Promise<StatePatch>=>{
    const queued=await queueHandoff(db,message,sensitive?'Customer asked for personal support. Respond from the support account.':'Customer asked to speak with the Addis support team.');
    await say(queued
      ? localize(lang,'I’ve let the Addis team know. A person will follow up here.','ለአዲስ ቡድን አሳውቄአለሁ። አንድ ሰው እዚሁ ይመልስልዎታል።')
      : localize(lang,'A team member can take over in this chat.','የቡድናችን አባል እዚሁ ሊመልስልዎ ይችላል።'));
    return {mode:'human',consent_until:null};
  };
  if(state.mode==='human') return {};
  const privateCare=needsHuman(text);
  if(privateCare||/^\/?(?:person|human|stop|ሰው)$/iu.test(text)) return askForPerson(privateCare);

  const attachment=message.document||message.photo?.at(-1);
  if(attachment && state.mode==='receipt') {
    if(!reviewChat()) return askForPerson();
    const file=await fetchReceipt(attachment);
    if(!file){
      await say(localize(lang,'Please send a JPG, PNG, WebP or PDF payment receipt up to 3 MB.','እባክዎ እስከ 3 ሜባ የሆነ JPG፣ PNG፣ WebP ወይም PDF ደረሰኝ ይላኩ።'));
      return {};
    }
    const proofPath=`${supportReference(message)}.${file.extension}`;
    const clues=aiAllowed?await extractReceiptClues(file.bytes,file.type):'';
    const bucket=db.storage.from(SUPPORT_RECEIPT_BUCKET);
    const {error}=await bucket.upload(proofPath,file.bytes,{contentType:file.type,upsert:true});
    if(error) throw error;
    const packageNote=state.package_kind?`Selected package: ${PACKAGE_LABELS[state.package_kind]}. `:'';
    await queueHandoff(db,message,`Transfer receipt submitted for human review. ${packageNote}${clues}`.trim(),proofPath);
    await say(localize(lang,
      'Thanks, I received your receipt and sent it to the Addis team. Someone will follow up here once they’ve checked the transfer.',
      'አመሰግናለሁ። ደረሰኝዎን ተቀብዬ ለአዲስ ቡድን ልኬዋለሁ። ክፍያውን ካረጋገጡ በኋላ እዚሁ ይመልሱልዎታል።'));
    return {mode:'human',consent_until:null};
  }
  if(/^\/?ai$/i.test(text) && state.mode==='offered') {
    await say(menu(lang));
    return {mode:'ai',consent_until:new Date(Date.now()+CONSENT_MS).toISOString()};
  }

  const direct=exactIntent(text);
  if(direct==='receipt') {
    if(!reviewChat()) return askForPerson();
    await say(aiAllowed
      ? localize(lang,'Send just the transfer receipt as an image or PDF (up to 3 MB). Gemini can read its details, and the Addis team will verify the transfer. For human-only review, reply PERSON.',
          'የዝውውር ደረሰኙን ብቻ በፎቶ ወይም PDF (እስከ 3 ሜባ) ይላኩ። Gemini መረጃውን ያነባል፤ ቡድናችን ዝውውሩን ያረጋግጣል።')
      : localize(lang,'Send just the transfer receipt as an image or PDF (up to 3 MB). I’ll pass it directly to the Addis team to review.',
          'የዝውውር ደረሰኙን ብቻ በፎቶ ወይም PDF (እስከ 3 ሜባ) ይላኩ። በቀጥታ ለአዲስ ቡድን አሳልፌ እሰጣለሁ።'));
    return {mode:'receipt'};
  }
  if(attachment) {
    await say(localize(lang,'If this is a transfer receipt, reply RECEIPT first. For anything else, reply PERSON.','ይህ የክፍያ ደረሰኝ ከሆነ መጀመሪያ ደረሰኝ ብለው ይጻፉ። ለሌላ ጉዳይ ሰው ብለው ይጻፉ።'));
    return {};
  }
  if(state.mode==='new'||(!direct&&!aiAllowed)) {
    await say(welcome(lang));
    return {mode:'offered',consent_until:null};
  }

  const classified=text&&!direct&&aiAllowed?await classifySupportQuestion(text):null;
  const intent:SupportIntent=direct||classified?.intent||'help';
  if(intent==='human') return askForPerson(true);
  if(intent==='receipt') {
    await say(localize(lang,'Reply RECEIPT to submit proof of an existing transfer for review.','የክፍያ ማረጋገጫዎን ለመላክ ደረሰኝ ብለው ይጻፉ።'));
    return {};
  }
  if(intent.startsWith('package_')) {
    const selected=intent.slice(8) as PackageKind;
    await say(`${packageLines(lang,selected)}\n\n${localize(lang,'Total includes the 5% service fee. View what’s included on Addis Psychology’s website.','ጠቅላላው 5% የአገልግሎት ክፍያ ያካትታል። ዝርዝሩን በአዲስ ሳይኮሎጂ ድረ ገጽ ይመልከቱ።')}\n${siteUrl('/packages?kind='+selected)}`);
    return {package_kind:selected};
  }
  const reply=await (async()=>{
    switch(intent) {
      case 'packages':return `${localize(lang,'Here are the chat packages, including the 5% fee. Reply with a number and I’ll show you that option.','የውይይት ፓኬጆቹ 5% ክፍያን ያካትታሉ። ለመምረጥ ቁጥሩን ይላኩ።')}\n\n${packageLines(lang).split('\n').map((line,index)=>`${index+1}. ${line}`).join('\n')}`;
      case 'therapists':return directoryReply(db,classified?.languageFilter||'',lang);
      case 'booking':return `${localize(lang,'Choose a therapist and request an online or in-person appointment. The therapist confirms the request. The platform doesn’t collect an appointment payment when you book.','ባለሙያ ይምረጡና በኦንላይን ወይም በአካል ቀጠሮ ይጠይቁ። ባለሙያው ቀጠሮዎን ያረጋግጣል። ቀጠሮ ሲይዙ መድረኩ ክፍያ አይሰበስብም።')}\n${siteUrl('/therapists')}`;
      case 'payment':return `${localize(lang,'The Addis website shows the available methods and exact totals. If you’ve already made a Telebirr or CBE transfer, reply RECEIPT to send it to our team for review.','የክፍያ አማራጮችና ትክክለኛው ጠቅላላ ክፍያ በአዲስ ድረ ገጽ ላይ ይታያሉ። በቴሌብር ወይም CBE አስቀድመው ከከፈሉ ለምርመራ ደረሰኝ ብለው ይጻፉ።')}\n${siteUrl('/packages')}`;
      case 'payment_status':return `${await latestPayment(db,message.chat.id,lang)}\n${siteUrl('/wallet')}`;
      case 'assessment':return `${localize(lang,'You can explore free self-assessments on Addis. Ask your therapist if you want help understanding a result.','የነፃ ራስ ግምገማዎችን በአዲስ ይመልከቱ። ውጤቱን ለመረዳት ባለሙያዎን ይጠይቁ።')}\n${siteUrl('/assessments')}`;
      case 'account':return `${localize(lang,'Open Addis Account to sign in with Telegram or email, and check your Wallet for receipts or credits.','በቴሌግራም ወይም ኢሜይል ለመግባት የአዲስ መለያዎን ይክፈቱ። ደረሰኞችንና ክሬዲቶችን በWallet ይመልከቱ።')}\n${siteUrl('/account')}`;
      default:return menu(lang);
    }
  })();
  await say(reply);
  return {};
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
    const lang=supportLanguage(message.text||'',state.language);
    const patch:StatePatch=ownerReply
      ? {mode:message.text?.trim()==='/resume_ai'?'new':'human',consent_until:null}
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
