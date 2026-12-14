import nodemailer from 'nodemailer';
import { equalSecret } from '@/lib/telegram-validation';
import { serviceDb } from '@/lib/server-services';
import { composeSupportReply, understandSupportQuestion } from '@/lib/gemini-support';
import { topicReply, publicSupportFacts } from '@/lib/telegram-support-replies';
import { careDirectoryFacts } from '@/lib/telegram-care-flow';

export const maxDuration = 30;

// Read-only diagnostics, protected by the same server-only operations secret.
export async function POST(request: Request) {
  if (!process.env.NOTIFICATION_JOB_SECRET || !equalSecret(request.headers.get('authorization') || '', `Bearer ${process.env.NOTIFICATION_JOB_SECRET}`)) return new Response('Unauthorized', { status: 401 });
  const language=new URL(request.url).searchParams.get('gemini');
  if(language==='en'||language==='am') {
    const scenario=new URL(request.url).searchParams.get('scenario');
    if(['greeting','female','named-booking','explanation'].includes(scenario||'')){
      const directory=await careDirectoryFacts({db:serviceDb(),connection:'diagnostic',peer:0,language,flow:null});
      const selected=directory.find(p=>/dawit/i.test(p.name))||directory[0];
      const question=scenario==='greeting'?'hello,':scenario==='female'?'I am looking for a female therapist':scenario==='named-booking'?`I want an in person session with ${selected?.name||'the selected therapist'}`:'No, explain the difference between text and voice. I am not choosing a package yet.';
      const plan=await understandSupportQuestion(question,'booking',null,{facts:publicSupportFacts(language,directory),history:[
        {role:'user',text:'I want to know about booking.'},{role:'assistant',text:'We can look at therapists and session types.'},
      ]});
      const passed=!!plan?.reply&&(scenario==='greeting'?plan.action==='answer':scenario==='female'?plan.genderFilter==='Female':scenario==='named-booking'?plan.action==='book'&&plan.therapistId===selected?.id&&plan.medium==='inperson':plan.action==='answer');
      return Response.json({scenario,passed,plan},{status:passed?200:503,headers:{'Cache-Control':'no-store'}});
    }
    const overview=new URL(request.url).searchParams.get('scenario')==='overview';
    const question=overview?'umm tell me about the platform':'I prefer leaving recordings instead of typing. Which bundle suits that?';
    const facts=overview?topicReply('overview',language,null).text:language==='am'?'በአዲስ ሳይኮሎጂ የባለሙያዎችን ዝርዝር መመልከት ይችላሉ።':'You can browse therapist profiles in the Addis Psychology app.';
    const sample=await composeSupportReply(language,overview?'Answer this platform question directly.':'Friendly test reply about this public app feature.',facts,overview?question:undefined);
    const understood=await understandSupportQuestion(question,null,null);
    const routingReady=overview?understood?.topics.includes('overview'):understood?.topics.includes('packages')&&understood.packageKind==='voice';
    return Response.json({gemini:sample?'responding':process.env.GEMINI_API_KEY?'no usable reply':'key missing',sample,routingReady},
      {status:sample&&routingReady?200:503,headers:{'Cache-Control':'no-store'}});
  }
  const status: Record<string, string> = {};
  try {
    const { error } = await serviceDb().from('appointments').select('id', { head: true, count: 'exact' });
    status.database = error ? 'unavailable' : 'connected';
  } catch { status.database = 'not configured'; }
  const { SMTP_HOST, SMTP_USER, SMTP_PASSWORD, SMTP_PORT } = process.env;
  if (SMTP_HOST && SMTP_USER && SMTP_PASSWORD) {
    const smtp = nodemailer.createTransport({ host: SMTP_HOST, port: Number(SMTP_PORT || 587), secure: SMTP_PORT === '465', requireTLS: SMTP_PORT !== '465', auth: { user: SMTP_USER, pass: SMTP_PASSWORD }, connectionTimeout: 10000, socketTimeout: 10000 });
    try { await smtp.verify(); status.email = 'SMTP authentication verified; no email sent'; }
    catch { status.email = 'SMTP verification failed'; }
    finally { smtp.close(); }
  } else status.email = 'not configured';
  return Response.json(status, { headers: { 'Cache-Control': 'no-store' } });
}
