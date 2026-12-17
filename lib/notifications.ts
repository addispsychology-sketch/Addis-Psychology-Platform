import 'server-only';
import nodemailer from 'nodemailer';
import { serviceDb, siteUrl } from '@/lib/server-services';
import { privateAppButton, telegram } from '@/lib/telegram-server';
import { renderAppointmentEmail, renderNewMessageEmail, renderPracticeApplicationEmail } from '@/lib/email-templates';
import { PROOF_BUCKET } from '@/lib/payment-proof';
import { moneyCents } from '@/lib/payment-policy';
import { SUPPORT_RECEIPT_BUCKET } from '@/lib/telegram-support-policy';
import {deliverMobilePush} from './mobile-push';

export async function deliverNotifications() {
  const db = serviceDb();
  const { data: jobs, error } = await db.rpc('claim_notification_jobs');
  if (error) throw new Error('Worker unavailable');
  let delivered = 0;
  let failed = 0;
  const smtp = process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD && process.env.SMTP_FROM ? nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_PORT === '465', requireTLS: process.env.SMTP_PORT !== '465', auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }, connectionTimeout: 10000, socketTimeout: 10000 }) : null;

  for (let offset = 0; offset < (jobs || []).length; offset += 10) {
    await Promise.all(jobs.slice(offset, offset + 10).map(async (job: { id: number; lease_token: string; recipient: string | null; admin_chat_id: number | null; admin_email:string|null; conversation_id:string|null; message_at:string|null; channel: string; kind: string; appointment_id: string | null; summary: string; path: string; attempts: number; dedupe_key:string; support_proof_path?:string|null }) => {
      try {
        const applicationJob=job.kind==='application';
        let skip=false;
        if(job.recipient && !applicationJob) {
          const {data:prefs,error:prefsError}=await db.from('account_preferences').select('*').eq('user_id',job.recipient).maybeSingle();
          if(prefsError) throw new Error('Preferences unavailable');
          skip=job.channel==='telegram'?prefs?.telegram_notifications===false:job.channel==='email'?prefs?.email_notifications===false:false;
        }
        if(job.kind==='message' && job.channel==='fcm' && job.recipient && job.conversation_id){
          const {data:read,error}=await db.from('conversation_reads').select('read_at').eq('user_id',job.recipient).eq('conversation_id',job.conversation_id).maybeSingle();
          if(error)throw new Error('Read status unavailable.');if(read?.read_at&&job.message_at&&Date.parse(read.read_at)>=Date.parse(job.message_at))skip=true;
        }
        if(job.kind==='message' && job.channel!=='fcm' && job.recipient && job.conversation_id) {
          const [activity,read,recent]=await Promise.all([
            db.from('user_activity').select('last_seen_at').eq('user_id',job.recipient).maybeSingle(),
            db.from('conversation_reads').select('read_at').eq('user_id',job.recipient).eq('conversation_id',job.conversation_id).maybeSingle(),
            db.from('notification_jobs').select('id').eq('recipient',job.recipient).eq('conversation_id',job.conversation_id).eq('kind','message').is('last_error',null).gte('delivered_at',new Date(Date.now()-300000).toISOString()).limit(1)
          ]);
          if(activity.error || read.error || recent.error) throw new Error('Notification status unavailable');
          if(activity.data && Date.now()-Date.parse(activity.data.last_seen_at)<120000) skip=true;
          if(read.data && job.message_at && Date.parse(read.data.read_at)>=Date.parse(job.message_at)) skip=true;
          if(recent.data?.length) skip=true;
          if(jobs.some((other:{id:number;recipient:string|null;conversation_id:string|null;kind:string})=>other.id<job.id && other.kind==='message' && other.recipient===job.recipient && other.conversation_id===job.conversation_id)) skip=true;
        }
        let summary = job.summary;
        if(!skip&&job.channel==='fcm')await deliverMobilePush(job);
        if (job.appointment_id) {
          const { data: a, error: appointmentError } = await db.from('appointments').select('status,starts_at,source_telegram_id').eq('id', job.appointment_id).single();
          if (appointmentError) throw new Error('Appointment unavailable');
          if (job.kind === 'reminder' && (a.status !== 'confirmed' || Date.parse(a.starts_at) <= Date.now())) skip = true;
          if (job.kind === 'appointment' && !summary.includes(a.status)) skip = true;
          summary += '\n' + new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Addis_Ababa', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(a.starts_at)) + ' · Addis Ababa time (UTC+3)';
          if(job.admin_chat_id&&a.source_telegram_id)summary+='\nTelegram client: '+a.source_telegram_id;
        }

        if (!skip && job.channel === 'telegram') {
          let chatId=job.admin_chat_id;
          if(!chatId && job.recipient) {
            const {data:account,error:accountError}=await db.from('telegram_accounts').select('chat_id').eq('user_id',job.recipient).maybeSingle();
            if(accountError) throw new Error('Contact unavailable');
            chatId=account?.chat_id;
          }
          if(chatId) {
            const escape=(value:string)=>value.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]!));
            const titles:Record<string,string>={message:'💬 New private message',admin_booking:'📅 New booking request',admin_payment:'🧾 Payment screenshot received',payment:'✓ Package payment update',reminder:'📅 Your session reminder',appointment:'📅 Appointment update',application:'✅ Therapist application received',telegram_support:'Addis support needs your review'};
            const body=job.kind==='message'?'A confidential message is waiting in your workspace. Open your conversation to read or listen.':summary;
            const title=titles[job.kind]||'Platform update';
            const label=job.admin_chat_id?'Open admin review':job.kind==='message'?'Open private conversation':job.kind==='payment'?'View my wallet':applicationJob?'View application status':'View appointment';
            const receiptId=job.kind==='admin_payment'&&job.admin_chat_id
              ? /^admin_payment:([a-f0-9-]{36}):pending:\d+$/.exec(job.dedupe_key)?.[1] : undefined;
            const markup={inline_keyboard:[[privateAppButton(label,receiptId?'/admin?tab=receipts&payment='+receiptId:job.path)]]};
            if(job.kind==='telegram_support'&&job.support_proof_path&&job.admin_chat_id) {
              const {data:file,error}=await db.storage.from(SUPPORT_RECEIPT_BUCKET).download(job.support_proof_path);
              if(error||!file) throw new Error('Support receipt unavailable');
              const form=new FormData();
              form.set('chat_id',String(chatId));
              form.set('document',file,'addis-support-'+job.support_proof_path);
              form.set('caption',body);
              form.set('reply_markup',JSON.stringify(markup));
              await telegram('sendDocument',form);
            } else if(receiptId) {
              const {data:payment,error}=await db.from('payment_requests').select('proof_path,kind,method,principal_cents,fee_cents,debt_component_cents,source_telegram_id').eq('id',receiptId).single();
              if(error) throw new Error('Receipt lookup failed');
              if(payment.proof_path) {
                const {data:file,error:downloadError}=await db.storage.from(PROOF_BUCKET).download(payment.proof_path);
                if(downloadError||!file) throw new Error('Receipt attachment unavailable');
                const extension=file.type==='application/pdf'?'pdf':file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
                const form=new FormData();
                form.set('chat_id', String(chatId));
                form.set('document', file, `addis-receipt-${receiptId.slice(0,8)}.${extension}`);
                form.set('caption', `Receipt for review · ${payment.kind==='debt'?'Balance repayment':payment.kind==='live30'?'Live audio · 30 minutes':payment.kind==='live60'?'Live audio · 60 minutes':payment.kind}\n${payment.method.toUpperCase()} · ${moneyCents(Number(payment.principal_cents)+Number(payment.fee_cents)+Number(payment.debt_component_cents||0))}${payment.source_telegram_id?'\nTelegram client: '+payment.source_telegram_id:''}`);
                form.set('reply_markup',JSON.stringify(markup));
                await telegram('sendDocument',form);
              } else {
                await telegram('sendMessage',{chat_id:chatId,text:body,reply_markup:markup});
              }
            } else {
              await telegram('sendMessage',{chat_id:chatId,parse_mode:'HTML',text:`<b>ADDIS PSYCHOLOGY</b>\n\n<b>${title}</b>\n\n${escape(body)}`,reply_markup:markup});
            }
          } else skip=true;
        }

        if (!skip && job.channel === 'email' && job.admin_email && ['admin_booking','admin_payment'].includes(job.kind)) {
          if (!smtp) throw new Error('Email awaiting setup');
          const emailContent=renderAppointmentEmail({recipientName:'Dawit',summary,appointmentPath:siteUrl('/admin'),accountPath:siteUrl('/account'),isReminder:false});
          await smtp.sendMail({from:'Addis Psychology <addispsychology@gmail.com>',to:'dawitaynalem92@gmail.com',subject:job.kind==='admin_booking'?'Addis Psychology — new appointment request':'Addis Psychology — package payment update',text:emailContent.text,html:emailContent.html});
        }
        if (!skip && job.channel === 'email' && job.recipient) {
          const { data: { user }, error: userError } = await db.auth.admin.getUserById(job.recipient);
          if (userError) throw new Error('Contact unavailable');
          if (user?.email && user.email_confirmed_at && !user.email.endsWith('@telegram.addis.invalid')) {
            if (!smtp) throw new Error('Email awaiting setup');
            const recipientName = user.user_metadata?.full_name || 'Practitioner';

            if (applicationJob) {
              const emailContent = renderPracticeApplicationEmail({ recipientName: String(user.user_metadata?.full_name || 'Practitioner'), applicationUrl: siteUrl(job.path) });
              await smtp.sendMail({from:process.env.SMTP_FROM,to:user.email,subject:emailContent.subject,text:emailContent.text,html:emailContent.html});
            } else if (job.kind === 'message') {
              const emailContent = renderNewMessageEmail({
                therapistName: recipientName,
                clientInitials: recipientName.slice(0, 2).toUpperCase(),
                chatUrl: siteUrl(job.path),
                accountUrl: siteUrl('/account'),
              });
              await smtp.sendMail({
                from: process.env.SMTP_FROM,
                to: user.email,
                subject: emailContent.subject,
                text: emailContent.text,
                html: emailContent.html,
              });
            } else {
              const emailContent = renderAppointmentEmail({
                recipientName,
                summary,
                appointmentPath: siteUrl(job.path),
                accountPath: siteUrl('/account'),
                isReminder: job.kind === 'reminder',
              });
              await smtp.sendMail({
                from: process.env.SMTP_FROM,
                to: user.email,
                subject: emailContent.subject,
                text: emailContent.text,
                html: emailContent.html,
              });
            }
          } else {
            skip = true;
          }
        }
        const { error: saveError } = await db.from('notification_jobs').update({ delivered_at: new Date().toISOString(), last_error: skip ? 'Skipped: disabled, no verified destination, or superseded' : null, lease_until: null }).eq('id', job.id).eq('lease_token', job.lease_token);
        if (saveError) throw new Error('Delivery acknowledgement failed');
        delivered++;
      } catch {
        failed++;
        await db.from('notification_jobs').update({ lease_until: null, due_at: new Date(Date.now() + Math.min(3600000, 60000 * 2 ** job.attempts)).toISOString(), last_error: 'Delivery failed. Check provider setup and retry from the queue.' }).eq('id', job.id).eq('lease_token', job.lease_token);
      }
    }));
  }
  return {deliveredOrSkipped:delivered,failed};
}
