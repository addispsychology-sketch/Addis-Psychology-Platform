import { after } from 'next/server';
import { authorize } from '@/lib/server-auth';
import { authorizeAdmin } from '@/lib/admin-auth';
import { apiError, serviceDb } from '@/lib/server-services';
import { normalizePhone } from '@/lib/booking-validation';
import { deliverNotifications } from '@/lib/notifications';
import { publishPracticePortrait, verifyPracticeFile } from '@/lib/practice-application-storage';
import {
  PRACTICE_AGREEMENT_VERSION, PRACTICE_FILE_BUCKET, practiceFileKinds,
  practiceFileSpec, type PracticeFileKind, type PracticeFileRecord,
} from '@/lib/practice-application';

export async function GET(request: Request) {
  try {
    const {db}=await authorizeAdmin(request);
    const path=new URL(request.url).searchParams.get('file')||'';
    const match=path.match(/^([0-9a-f-]{36})\/([0-9a-f-]{36})\/(education|cv)\.(pdf|jpg|png|webp)$/i);
    if(!match) throw new Error('Application file not found.');
    const {data:application,error}=await db.from('practice_applications').select('documents').eq('user_id',match[1]).maybeSingle();
    const files=application?.documents as Record<string,{path?:string}>|null;
    if(error||!files||!['education','cv'].some(kind=>files[kind]?.path===path)) throw new Error('Application file not found.');
    const {data,error:signError}=await db.storage.from(PRACTICE_FILE_BUCKET).createSignedUrl(path,300);
    if(signError||!data) throw new Error('This application file is not available.');
    return Response.json({url:data.signedUrl},{headers:{'Cache-Control':'no-store, private'}});
  } catch(error){return apiError(error);}
}

const values = (input: unknown) => Array.isArray(input)
  ? [...new Set(input.filter((value): value is string=>typeof value==='string')
    .map(value=>value.trim().slice(0,80)).filter(Boolean))].slice(0,12) : [];
const text = (input: unknown) => typeof input==='string'?input.trim():'';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export async function POST(request: Request) {
  try {
    const {user} = await authorize(request);
    const input = await request.json();
    const db = serviceDb();
    if (input.action === 'prepare') {
      const [practice, application] = await Promise.all([
        db.from('practitioners').select('approved').eq('user_id',user.id).maybeSingle().throwOnError(),
        db.from('practice_applications').select('submitted_at').eq('user_id',user.id).maybeSingle().throwOnError(),
      ]);
      if (practice.data?.approved || application.data?.submitted_at) throw new Error('A practice application already exists for this account.');
      const batch = crypto.randomUUID();
      const specs = practiceFileKinds.map(kind=>{
        const file = input.files?.[kind];
        if (!file || typeof file.name!=='string' || typeof file.type!=='string') throw new Error('Choose a profile photo, educational credential and CV.');
        return {kind,...practiceFileSpec(kind,file)};
      });
      const uploads=await Promise.all(specs.map(async spec=>{
        const path=`${user.id}/${batch}/${spec.kind}.${spec.extension}`;
        const {data,error}=await db.storage.from(PRACTICE_FILE_BUCKET).createSignedUploadUrl(path,{upsert:false});
        if(error||!data) throw new Error('Could not prepare the application uploads. Try again.');
        return {kind:spec.kind,path,token:data.token};
      }));
      return Response.json({batch,bucket:PRACTICE_FILE_BUCKET,uploads},{headers:{'Cache-Control':'no-store'}});
    }
    if (input.action !== 'submit') throw new Error('Unknown application action.');
    if (input.agreementVersion !== PRACTICE_AGREEMENT_VERSION || input.accepted !== true) {
      throw new Error('Acknowledge the ethics and appointment fee before submitting.');
    }
    if (typeof input.batch!=='string' || !uuid.test(input.batch)) throw new Error('Upload the application files first.');
    const form=input.profile||{};
    const name=text(form.name), title=text(form.title), email=text(form.email), rawPhone=text(form.phone);
    const phone=rawPhone?normalizePhone(rawPhone):'';
    const bio=text(form.bio), specialties=values(form.specialties), languages=values(form.languages);
    const priceOnline=Number(form.onlinePrice), priceInPerson=Number(form.inpersonPrice);
    if(!name||name.length>100||!title||title.length>100||(email&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254))||
      bio.length<30||bio.length>1000||!languages.length||!specialties.length||
      [priceOnline,priceInPerson].some(price=>!Number.isSafeInteger(price)||price<200||price>20000)) {
      throw new Error('Check your contact details, qualifications, bio and session rates.');
    }
    const [identityResult, telegramResult] = await Promise.all([
      db.auth.admin.getUserById(user.id),
      db.from('telegram_accounts').select('chat_id').eq('user_id',user.id).maybeSingle(),
    ]);
    if(identityResult.error||telegramResult.error) throw new Error('We could not confirm where to send your application confirmation. Please try again.');
    const verifiedEmail=identityResult.data.user?.email_confirmed_at&&identityResult.data.user.email&&!identityResult.data.user.email.endsWith('@telegram.addis.invalid')
      ? identityResult.data.user.email : null;
    const telegramChatId=telegramResult.data?.chat_id;
    if(!verifiedEmail&&!telegramChatId) throw new Error('To receive your application confirmation, start a chat with the Addis Psychology Telegram bot or sign in with a verified email account.');
    const files=Object.fromEntries(await Promise.all(practiceFileKinds.map(async (kind: PracticeFileKind)=>[
      kind, await verifyPracticeFile(db,user.id,input.batch,kind,input.files?.[kind]),
    ]))) as Record<PracticeFileKind,PracticeFileRecord>;
    const photo=await publishPracticePortrait(db,user.id,files.photo);
    const profile={
      name,title,bio,specialties,languages,priceOnline,priceInPerson,education:[],yearsExperience:0,
      approaches:[],rating:0,reviewCount:0,availability:'',imageColor:'from-amber-200 to-yellow-400',gender:'Unspecified',badge:'Pending approval',
    };
    const {data,error}=await db.rpc('submit_practice_application',{
      applicant:user.id,contact_email:email,contact_phone:phone,listing:profile,files,accepted_version:PRACTICE_AGREEMENT_VERSION,
      initial_settings:{online:priceOnline,inperson:priceInPerson,photo,discount:0,presence:'offline',days:[1,2,3,4,5],
        start:'09:00',end:'17:00',chatDays:[1,2,3,4,5],chatStart:'09:00',chatEnd:'17:00'},
    });
    if(error || !data) {
      if (error?.message === 'A practice application already exists for this account.') throw new Error(error.message);
      throw new Error('Could not save your application. Try again.');
    }
    const notificationJobs=[
      ...(telegramChatId?[{recipient:user.id,channel:'telegram',kind:'application',path:'/portal',summary:'Your therapist application has been received. Our team will review your profile and documents, and notify you when there is an update.',dedupe_key:`application:${user.id}:telegram`}]:[]),
      ...(verifiedEmail?[{recipient:user.id,channel:'email',kind:'application',path:'/portal',summary:'Your therapist application has been received. Our team will review your profile and documents, and notify you when there is an update.',dedupe_key:`application:${user.id}:email`}]:[]),
    ];
    const {error:notificationError}=await db.from('notification_jobs').upsert(notificationJobs,{onConflict:'dedupe_key',ignoreDuplicates:true});
    if(notificationError?.code==='23514'&&/notification_jobs_kind_check/i.test(notificationError.message)) {
      const compatibleJobs=notificationJobs.map(job=>({...job,kind:'appointment'}));
      const {error:fallbackError}=await db.from('notification_jobs').upsert(compatibleJobs,{onConflict:'dedupe_key',ignoreDuplicates:true});
      if(fallbackError) throw new Error('Your application was saved, but its confirmation could not be queued. Please submit again to retry.');
    } else if(notificationError) throw new Error('Your application was saved, but its confirmation could not be queued. Please submit again to retry.');
    after(()=>deliverNotifications().then(()=>{}).catch(()=>{}));
    return Response.json({id:data,photo},{headers:{'Cache-Control':'no-store'}});
  } catch(error){return apiError(error);}
}
