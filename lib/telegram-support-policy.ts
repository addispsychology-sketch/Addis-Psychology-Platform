import { bundles } from './commerce';
import { moneyCents, PACKAGE_PRINCIPAL, serviceFee } from './payment-policy';

export type SupportLanguage = 'en' | 'am';
export type SupportIntent = 'packages' | 'package_text' | 'package_voice' | 'package_combined' | 'package_comprehensive' |
  'therapists' | 'booking' | 'payment' | 'receipt' | 'payment_status' | 'assessment' | 'account' | 'human' | 'help';
export type PackageKind = keyof typeof PACKAGE_PRINCIPAL;
export const PACKAGE_LABELS: Record<PackageKind,string> = {
  text:'Write it out', voice:'Say it your way', comprehensive:'Comprehensive Care', combined:'A little of both',
};
export const SUPPORT_RECEIPT_BUCKET = 'telegram-support-receipts';
export const SUPPORT_INTENTS: SupportIntent[] = [
  'packages','package_text','package_voice','package_combined','package_comprehensive',
  'therapists','booking','payment','receipt','payment_status','assessment','account','human','help',
];

export const localize = (lang:SupportLanguage,en:string,am:string) => lang==='am'?am:en;
export const supportLanguage = (text:string,fallback:SupportLanguage='en'):SupportLanguage =>
  /[\u1200-\u137F]/u.test(text)?'am':/[a-z]{3}/i.test(text)?'en':fallback;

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

export function exactIntent(text:string): SupportIntent | null {
  const value=text.trim().toLowerCase();
  const commands: Record<string,SupportIntent> = {
    '1':'package_text','2':'package_voice','3':'package_comprehensive','4':'package_combined',
    'text':'package_text','voice':'package_voice','comprehensive':'package_comprehensive','both':'package_combined',
    'packages':'packages','package':'packages','ፓኬጆች':'packages','therapists':'therapists','ባለሙያዎች':'therapists',
    'booking':'booking','ቀጠሮ':'booking','payment':'payment','ክፍያ':'payment','receipt':'receipt','ደረሰኝ':'receipt',
    'status':'payment_status','payment status':'payment_status','human':'human','person':'human','ባለሙያ':'human','ሰው':'human',
    'help':'help','menu':'help','assessment':'assessment','account':'account',
  };
  return Object.hasOwn(commands,value)?commands[value]:null;
}

export function needsHuman(text:string) {
  return /\b(?:suicid\w*|kill myself|end my life|self.?harm|under 18|i(?:'m| am) (?:a child|(?:1[0-7]|[1-9])(?: years old| yrs? old|\s*[.!?]?$))|diagnos\w*|prescrib\w*|medication|panic attack|abuse victim)\b|ራሴን ማጥፋት|ራሴን ልገድል|መሞት እፈልጋለሁ|ራስን ማጥፋት|ከ18 ዓመት በታች/iu.test(text);
}

export function redactSupportText(text:string) {
  return text.replace(/https?:\/\/\S+|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|@[a-z\d_]{4,}|\+?\d[\d ().-]{6,}\d/gi,'[removed]').slice(0,700);
}
