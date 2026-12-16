import { bundles } from './commerce';
import { moneyCents, PACKAGE_PRINCIPAL, serviceFee } from './payment-policy';

export type SupportLanguage = 'en' | 'am';
export type PackageKind = keyof typeof PACKAGE_PRINCIPAL;
export type SupportTopic = 'packages' | 'therapists' | 'booking' | 'appointments' | 'payment' |
  'receipt' | 'wallet' | 'refund' | 'assessment' | 'account' | 'chat' | 'live_call' | 'apply' | 'privacy' | 'overview';
export const SUPPORT_TOPICS:SupportTopic[]=['packages','therapists','booking','appointments','payment','receipt','wallet','refund','assessment','account','chat','live_call','apply','privacy','overview'];

export function publicSupportQuestion(text:string) {
  return text.split(/(?<=[.!?\n])\s+/u).filter(sentence=>
    !/\b(?:my name|i live|my address|my (?:diagnosis|symptoms|trauma|medication)|i (?:suffer|was diagnosed|am diagnosed)|i(?:'m| am) \d)\b|ስሜ|የግል|ታምሜ|የሕክምና/u.test(sentence.toLowerCase()))
    .join(' ').replace(/https?:\/\/\S+|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|@[a-z\d_]{4,}|\+?\d[\d ().-]{6,}\d/gi,'[private detail removed]')
    .slice(0,2400);
}
export const PACKAGE_LABELS: Record<PackageKind,string> = {
  text:'Write it out', voice:'Say it your way', comprehensive:'Comprehensive Care', combined:'A little of both',
  live30:'Live Audio · 30 minutes',live60:'Live Audio · 60 minutes',
};
export const SUPPORT_RECEIPT_BUCKET = 'telegram-support-receipts';
// Match public support topics locally, so Gemini receives no customer message, ID or files.
const supportTopics: [SupportTopic, RegExp][] = [
  ['receipt', /\b(?:receipt|proof of (?:payment|transfer)|payment screenshot|i(?:'ve| have)? (?:already )?paid|i (?:sent|made) (?:the |a )?transfer)\b|ደረሰኝ|የክፍያ ማረጋገጫ/iu],
  ['refund', /\b(?:refunds?|money back|unused credits?)\b|ተመላሽ ክፍያ|ገንዘቤን.*መልስ/iu],
  ['wallet', /\b(?:(?:credit|wallet) balance|wallet|credits? (?:left|missing)|payment status|negative balance|repay|(?:payment|receipt) (?:status|approved|accepted|rejected|pending)|(?:check|track) (?:my )?(?:balance|payment|transfer))\b|ቀሪ ሂሳብ|የክፍያ ሁኔታ/iu],
  ['appointments', /\b(?:my (?:appointment|booking)|booking status|reschedul\w*|cancel (?:my |an? )?(?:appointment|booking))\b|ቀጠሮዬ|ቀጠሮ.*(?:ሰርዝ|መሰረዝ|መቀየር)/iu],
  ['booking', /\b(?:book(?:ing)?|appointment|availability|schedule|availability tomorrow|video session|in[- ]person|clinic|online session|couples session)\b|ቀጠሮ|በአካል|በኦንላይን/iu],
  ['live_call', /\b(?:(?:live|phone|audio|voice) call|call (?:me|a therapist))\b|የስልክ ጥሪ|የቀጥታ ጥሪ/iu],
  ['apply', /\b(?:(?:join|apply|register|sign up|work) (?:to be |as )?(?:a )?(?:therapist|psychologist|counsell?or)|therapist (?:application|registration)|my (?:cv|credentials))\b|የባለሙያ ምዝገባ/iu],
  ['account', /\b(?:log[ -]?in|sign[ -]?(?:in|up)|(?:create|link) (?:an? )?account|password|verification code|otp|spam|junk folder|account)\b|መለያ|የይለፍ ቃል|የማረጋገጫ ኮድ/iu],
  ['assessment', /\b(?:assessment|screening|questionnaire|self[- ]test|phq-?9|gad-?7)\b|ግምገማ|መጠይቅ/iu],
  ['payment', /\b(?:pay(?:ment|ing)?|checkout|telebirr|cbe(?: birr)?|bank transfer)\b|ቴሌብር|ባንክ|ክፍያ/iu],
  ['packages', /\b(?:packages?|bundles?|pricing|prices?|rates?|cost|credits?|how much|voice (?:notes?|messages?|minutes?)|(?:mostly|only|prefer) (?:to )?text)\b|ፓኬጅ|ፓኬጆች|ጥቅል|የድምጽ መልዕክት|ስንት ብር|ዋጋ/iu],
  ['therapists', /\b(?:therapists?|therapy|psychologists?|counsell?ors?|counsell?ing|practitioners?|find (?:a )?(?:professional|someone)|language(?:s)?|who is online)\b|ባለሙያ|ሳይኮሎጂስት|አማካሪ|ቋንቋ/iu],
  ['chat', /\b(?:chat(?:ting)?|messag(?:e|es|ing)|text(?:ing)? (?:my|the|a) therapist)\b|መልዕክት|ውይይት/iu],
  ['privacy', /\b(?:privacy|private|confidential|who can (?:read|see)|data sharing)\b|የግል|ሚስጥር|ምስጢር/iu],
  ['overview', /\b(?:tell me about (?:the )?(?:platform|app|addis(?: psychology)?)|what (?:does addis do|is (?:this (?:app|platform)|the platform|addis(?: psychology)?)|can (?:i do (?:here|with)|you do)|services (?:do you|are available))|new here|how does (?:this|addis|the (?:app|platform)) work|how to get started)\b|አዲስ.*ምን|መተግበሪያው.*እንዴት/iu],
];

export const localize = (lang:SupportLanguage,en:string,am:string) => lang==='am'?am:en;
export function supportLanguage(text:string,fallback:SupportLanguage='en'):SupportLanguage {
  if(/^(?:english|in english|እንግሊዝኛ)[.! ]*$/iu.test(text.trim())||/\b(?:reply|answer) in english\b/i.test(text)) return 'en';
  if(/^(?:amharic|in amharic|በአማርኛ)[.! ]*$/iu.test(text.trim())||/\b(?:reply|answer) in amharic\b|[\u1200-\u137F]|\b(?:selam|salam|tena yistilign|amesegenalehu|ebakeh|ebakih|endemin|sint birr)\b/iu.test(text)) return 'am';
  return /[a-z]{3}/i.test(text)&&!/^(?:hi|hey|yes|no|ok(?:ay)?|ai|thanks|person|receipt)[!. ]*$/i.test(text.trim()) ? 'en' : fallback;
}

export function packageLines(lang: SupportLanguage, selected?: PackageKind) {
  return bundles.filter(bundle=>!selected||selected===bundle.id).map(bundle=>{
    const kind=bundle.id as PackageKind;
    const principal=PACKAGE_PRINCIPAL[kind];
    const credits=[
      bundle.texts ? localize(lang,`${bundle.texts} texts`,`${bundle.texts} ጽሑፍ መልዕክቶች`) : '',
      bundle.voiceSeconds ? localize(lang,`${bundle.voiceSeconds/60} voice minutes`,`${bundle.voiceSeconds/60} የድምጽ ደቂቃዎች`) : '',
    ].filter(Boolean).join(' + ');
    return `${PACKAGE_LABELS[kind]} · ${credits} · ${moneyCents(principal+serviceFee(principal))}`;
  }).join('\n');
}

export function supportQuestion(text:string, previousTopic?: SupportTopic|null, previousPackage?: PackageKind|null) {
  const value=text.normalize('NFKC').trim();
  const namedPackage = /^(?:comprehensive(?: care)?|(?:option )?3)$/i.test(value) ? 'comprehensive'
    : /^(?:voice|(?:option )?2)$/i.test(value) ? 'voice'
    : /^(?:text|(?:option )?1)$/i.test(value) ? 'text'
    : /^(?:both|combined|(?:option )?4)$/i.test(value) ? 'combined' : null;
  const voice=/\b(?:voice(?:[ -]?(?:notes?|messages?|minutes?))?|audio notes?|recordings?)\b|ድምጽ/iu.test(value);
  const written=/\b(?:texts?|written|typing)\b|ጽሑፍ/iu.test(value);
  const topics=supportTopics.filter(([,pattern])=>pattern.test(value)).map(([topic])=>topic);
  const moneyFollowUp=/^(?:(?:and |but )?(?:how much|what(?:'s| is) the (?:cost|price|rate)|(?:the )?(?:price|cost|rate)))[?! .]*$/iu.test(value);
  if (moneyFollowUp && previousTopic && previousTopic!=='packages') {
    topics.splice(0,topics.length,previousTopic);
  }
  const followUp=/^(?:and |but )?(?:(?:what|how) about (?:it|that|those)|does (?:it|that) include (?:both|voice|texts?)|is it available|(?:how|where) (?:can|do) i (?:get|buy|do) (?:it|that))[?! .]*$/iu.test(value);
  if(followUp && previousTopic && !topics.includes(previousTopic)) topics.unshift(previousTopic);
  const packageContext=topics.includes('packages') || previousTopic==='packages'&&followUp;
  const packageKind:PackageKind|null = namedPackage || (packageContext && !topics.includes('live_call')
    ? /\bcomprehensive care\b/iu.test(value) ? 'comprehensive' : voice&&written&&!followUp ? 'combined' : voice&&!followUp ? 'voice'
      : written&&!followUp ? 'text' : (followUp||moneyFollowUp) ? previousPackage||null : null
    : null);
  if(packageKind && !topics.includes('packages')) topics.unshift('packages');
  if(topics.includes('wallet') && !/\b(?:send|submit|upload|attach)\b|መላክ/iu.test(value)) {
    const receipt=topics.indexOf('receipt');
    if(receipt>=0) topics.splice(receipt,1);
  }
  if(topics.includes('live_call') && !/\b(?:notes?|recordings?|packages?|bundles?)\b|መልዕክት/iu.test(value)) {
    const packages=topics.indexOf('packages');
    if(packages>=0) topics.splice(packages,1);
  }
  if((topics.includes('booking')||topics.includes('therapists'))&&!packageKind&&!/\b(?:packages?|bundles?|credits?|chat)\b|ፓኬጅ|ጥቅል/iu.test(value)) {
    const packages=topics.indexOf('packages');
    if(packages>=0) topics.splice(packages,1);
  }
  const languageFilter=(['Amharic','English','Oromiffa','Tigrinya','Somali'] as const).find(language=>
    value.toLowerCase().includes(language.toLowerCase()) || language==='Amharic'&&/አማርኛ/u.test(value));
  return {topics,packageKind,languageFilter,onlineOnly:/\b(?:online now|today|right now|available now|available therapists?|therapists? (?:is |are )?(?:available|online)|who(?: is|'s) (?:available|online))\b|አሁን|ዛሬ/iu.test(value)&&!/\b(?:tomorrow|next week)\b/iu.test(value)};
}

export function urgentSafety(text:string) {
  return /\b(?:suicid(?:e|al)|kill (?:myself|himself|herself|themselves|someone)|end (?:my|their) life|want to die|wish i (?:were|was) dead|can(?:not|'t) keep (?:myself )?safe|not safe right now|self[- ]?harm(?:ing)?|(?:hurt|harm) myself|going to (?:hurt|harm) (?:someone|him|her)|overdos(?:e|ing)|took (?:too many|a lot of) (?:pills|tablets))\b|ራሴን ማጥፋት|ራሴን ልገድል|መሞት እፈልጋለሁ|ራስን ማጥፋት|ራሴን ልጎዳ|አሁን አደጋ/iu.test(text);
}

export function needsHuman(text:string) {
  return /^(?:\/?(?:person|human|stop)|ሰው|ባለሙያ)[.! ]*$/iu.test(text) ||
    /\b(?:(?:talk|speak|chat) (?:to|with) (?:a |an )?(?:real person|human|team member)|human support|under 18|i(?:’m|'m| am) (?:a child|(?:1[0-7]|[1-9])(?: years old| yrs? old|\s*[.!?]?$))|diagnos(?:e me|is)|prescri(?:be|ption)|medication|panic attack|abuse victim|i (?:feel|have been feeling) (?:hopeless|depressed|unable to cope)|i can(?:not|['’]t) cope)\b|ከ18 ዓመት በታች|ሰው ማነጋገር/iu.test(text);
}
