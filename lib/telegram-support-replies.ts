import { localize, packageLines, SUPPORT_TOPICS, type PackageKind, type SupportLanguage, type SupportTopic } from './telegram-support-policy';
import { TEXT_RATE, VOICE_MINUTE_RATE } from './commerce';

export type SupportButton = { text: string; path: string };
export type SupportReplyPart = { text:string; button?:SupportButton; details?:string };

export function publicSupportFacts(lang:SupportLanguage,therapists:unknown[],selectedTherapist?:number|null,bookingStep?:string|null,liveAudioAvailable=false) {
  return JSON.stringify({services:SUPPORT_TOPICS.map(topic=>{
    const part=topicReply(topic,lang,null,liveAudioAvailable);return {topic,description:part.text,details:part.details};
  }),rates:{textETB:TEXT_RATE,voiceMinuteETB:VOICE_MINUTE_RATE,packageFeePercent:5},therapists,selectedTherapist:selectedTherapist||null,bookingStep:bookingStep||null,replyLanguage:lang==='am'?'Amharic':'English'});
}

export function supportButton(lang:SupportLanguage,path:string,en:string,am:string):SupportButton {
  return {text:localize(lang,en,am),path};
}

export function topicReply(topic:SupportTopic,lang:SupportLanguage,kind:PackageKind|null,liveAudioAvailable=false):SupportReplyPart {
  const text=(en:string,am:string)=>localize(lang,en,am);
  const button=(path:string,en:string,am:string)=>supportButton(lang,path,en,am);
  switch(topic) {
    case 'packages': return {
      text:kind ? text('Here’s the closest fit for the way you want to chat. The total includes the 5% service fee.', 'ለመረጡት የውይይት ዓይነት ይህ ፓኬጅ ይመቻል። ጠቅላላ ዋጋው 5% የአገልግሎት ክፍያን ያካትታል።')
        : text('Choose a package based on how you like to chat. These totals include the 5% service fee. Reply with its number to see one option.', 'ለእርስዎ የሚመችዎትን የውይይት ፓኬጅ ይምረጡ። ዋጋዎቹ 5% የአገልግሎት ክፍያን ያካትታሉ። ለመምረጥ ቁጥሩን ይላኩ።'),
      details:kind?packageLines(lang,kind):packageLines(lang).split('\n').map((line,index)=>`${index+1}. ${line}`).join('\n'),
      button:button(kind?`/packages?kind=${kind}`:'/packages',kind?'View this package':'See packages',kind?'ይህን ፓኬጅ ይመልከቱ':'ፓኬጆችን ይመልከቱ'),
    };
    case 'therapists':return {
      text:text('The directory shows each therapist’s profile, languages, session rates, and availability. Choose a profile that feels like a good fit.', 'የባለሙያዎች ዝርዝር መገለጫቸውን፣ ቋንቋዎቻቸውን፣ ዋጋቸውንና ተደራሽነታቸውን ያሳያል። የሚመችዎትን ባለሙያ ይምረጡ።'),
      button:button('/therapists','Find a therapist','ባለሙያ ይፈልጉ'),
    };
    case 'booking':return {
      text:text('Choose a therapist, pick an online or in-person appointment, then request a time. The therapist confirms it, and booking itself does not collect a payment.', 'ባለሙያ ይምረጡ፣ በኦንላይን ወይም በአካል የሚመችዎትን ሰዓት ይጠይቁ። ባለሙያው ቀጠሮዎን ያረጋግጣል፤ ቀጠሮ ሲይዙ ክፍያ አይሰበሰብም።'),
      button:button('/therapists','Choose a therapist to book','ለቀጠሮ ባለሙያ ይምረጡ'),
    };
    case 'appointments':return {
      text:text('Open Appointments to see whether your request is pending or confirmed. For changes you cannot make there, reply PERSON and the Addis team can help.', 'የቀጠሮዎን ሁኔታ በቀጠሮዎች ገጽ ይመልከቱ። ለመቀየር እርዳታ ከፈለጉ ሰው ብለው ይመልሱ።'),
      button:button('/appointments','My appointments','ቀጠሮዎቼ'),
    };
    case 'payment':return {
      text:text('For chat credits, open Packages to see the current total and Telebirr or CBE transfer instructions. If you’ve already transferred, reply RECEIPT so we can help you submit the proof.', 'ለውይይት ክሬዲት ጠቅላላ ዋጋውንና የቴሌብር ወይም CBE መመሪያዎችን በፓኬጆች ገጽ ይመልከቱ። አስቀድመው ከከፈሉ ደረሰኝ ብለው ይመልሱ።'),
      button:button('/packages','Open Packages','ፓኬጆችን ይክፈቱ'),
    };
    case 'receipt':return {
      text:text('Already paid? Send the transfer receipt here as an image or PDF up to 3 MB. The Addis team will check the transfer and follow up in this chat.', 'አስቀድመው ከከፈሉ እስከ 3 ሜባ የሆነ ደረሰኝ በፎቶ ወይም PDF እዚህ ይላኩ። ቡድናችን ዝውውሩን አረጋግጦ እዚሁ ይመልስልዎታል።'),
    };
    case 'wallet':return {
      text:text('Wallet shows your remaining text and voice credits and receipts submitted through the app. Sign in with the account you used to purchase.', 'ቀሪ የጽሑፍና የድምጽ ክሬዲቶችን እና በመተግበሪያው የላኩትን ደረሰኝ በWallet ይመልከቱ። ለግዢው በተጠቀሙበት መለያ ይግቡ።'),
      button:button('/wallet','Open my wallet','Wallet ይክፈቱ'),
    };
    case 'refund':return {
      text:text('Wallet shows whether unused credits are eligible for a refund and lets you submit a request. The estimate excludes the service fee and any refund already requested.', 'ያልተጠቀሙባቸው ክሬዲቶች ተመላሽ ክፍያ የሚያስገኙ ከሆነ በWallet ማየትና መጠየቅ ይችላሉ። ግምቱ የአገልግሎት ክፍያንና ቀደም ሲል የተጠየቀ ተመላሽ ክፍያን አያካትትም።'),
      button:button('/wallet','See refund options','የተመላሽ ክፍያ ይመልከቱ'),
    };
    case 'account':return {
      text:text('You can sign in with Telegram or email. If you’re waiting for an email verification code, check Spam or Junk too. Keep your password and sign-in code to yourself.', 'በቴሌግራም ወይም በኢሜይል መግባት ይችላሉ። የማረጋገጫ ኮድ ካልደረሰ Spam ወይም Junk ፎልደርን ይመልከቱ። ኮድዎንና የይለፍ ቃልዎን አያጋሩ።'),
      button:button('/account','Open Account','መለያ ይክፈቱ'),
    };
    case 'assessment':return {
      text:text('You can take a self-assessment in the app. The result can help you reflect or start a conversation with a therapist. It can’t diagnose a condition.', 'በመተግበሪያው ራስዎን መገምገም ይችላሉ። ውጤቱ ለግል ግንዛቤ ወይም ከባለሙያ ጋር ውይይት ለመጀመር ይረዳል፤ የሕክምና ምርመራ አይደለም።'),
      button:button('/assessments','Explore assessments','ግምገማዎችን ይመልከቱ'),
    };
    case 'chat':return {
      text:text('Open Therapist Chat to send text or recorded voice notes. You can leave a message when a therapist is offline. Reply times depend on their availability.', 'የጽሑፍ ወይም የተቀዳ ድምጽ ለመላክ የባለሙያ ውይይት ይክፈቱ። ባለሙያው ከመስመር ውጭ ሲሆንም መልዕክት መተው ይችላሉ።'),
      button:button('/chat','Open therapist chat','የባለሙያ ውይይት ይክፈቱ'),
    };
    case 'live_call':return liveAudioAvailable ? {
      text:text('You can make a private live audio call with your therapist inside the app when you are both available. Live-call minutes are separate from recorded voice notes. Open your therapist conversation and tap the phone button.', 'ሁለታችሁም ሲገኙ በመተግበሪያው ውስጥ ከባለሙያዎ ጋር የቀጥታ ድምጽ ጥሪ ማድረግ ይችላሉ። የቀጥታ ጥሪ ደቂቃዎች ከተቀዱ የድምጽ መልዕክቶች የተለዩ ናቸው። የባለሙያዎን ውይይት ከፍተው የስልክ ምልክቱን ይጫኑ።'),
      details:text('30 minutes: 945 ETB total. 60 minutes: 1,732.50 ETB total. Both include the 5% service fee. Only connected time uses minutes; unanswered calls use none. Calls are not recorded.', '30 ደቂቃ፦ 945 ብር። 60 ደቂቃ፦ 1,732.50 ብር። ሁለቱም 5% የአገልግሎት ክፍያ ያካትታሉ። ደቂቃዎች የሚቀነሱት ጥሪው ሲገናኝ ብቻ ነው፤ ያልተመለሰ ጥሪ አያስከፍልም። ጥሪዎች አይቀዱም።'),
      button:button('/packages','Live audio packages','የቀጥታ ድምጽ ፓኬጆች'),
    } : {
      text:text('Live phone calls are currently off. You can send recorded voice notes or request an online appointment with a therapist.', 'የቀጥታ የስልክ ጥሪ አሁን ዝግ ነው። የተቀዳ ድምጽ መላክ ወይም የኦንላይን ቀጠሮ መጠየቅ ይችላሉ።'),
      button:button('/therapists','Explore appointments','ቀጠሮዎችን ይመልከቱ'),
    };
    case 'apply':return {
      text:text('You can apply as a therapist in the app. Have a professional photo, your CV, and your educational credentials ready. Addis reviews applications before listing a profile.', 'በመተግበሪያው እንደ ባለሙያ ማመልከት ይችላሉ። ሙያዊ ፎቶ፣ CV እና የትምህርት ማስረጃ ያዘጋጁ። መገለጫዎ ከመታየቱ በፊት ይገመገማል።'),
      button:button('/register','Therapist application','የባለሙያ ማመልከቻ'),
    };
    case 'privacy':return {
      text:text('Please keep personal clinical details in your therapist conversation inside the app. This inbox is for help using Addis Psychology. You can reply PERSON if you prefer to talk to our team.', 'የግል የጤና መረጃዎን በመተግበሪያው ከባለሙያዎ ጋር ባለው ውይይት ብቻ ያጋሩ። ሰው ብለው በመመለስ ቡድናችንን ማነጋገር ይችላሉ።'),
      button:button('/chat','Open therapist chat','የባለሙያ ውይይት ይክፈቱ'),
    };
    case 'overview':return {
      text:text('Addis helps you find a therapist, request an online or in-person appointment, and exchange text or recorded voice notes. You can start by browsing therapist profiles.', 'አዲስ ባለሙያ እንዲፈልጉ፣ በኦንላይን ወይም በአካል ቀጠሮ እንዲይዙ፣ እና የጽሑፍ ወይም የተቀዳ ድምጽ መልዕክት እንዲለዋወጡ ይረዳል። ለመጀመር የባለሙያዎቹን መገለጫ ይመልከቱ።'),
      button:button('/therapists','Explore Addis Psychology','አዲስ ሳይኮሎጂን ይመልከቱ'),
    };
  }
}
