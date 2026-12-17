import 'server-only';
import {cert,getApps,initializeApp} from 'firebase-admin/app';
import {getMessaging} from 'firebase-admin/messaging';
import {serviceDb} from './server-services';
export const nativePushConfigured=()=>!!process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
type PushJob={id:number;recipient:string|null;kind:string;path:string;push_data?:Record<string,string>|null};
export async function deliverMobilePush(job:PushJob){
 if(!job.recipient)return;
 if(!nativePushConfigured())throw new Error('Android notifications await Firebase setup.');
 const db=serviceDb(),{data:devices,error}=await db.from('push_devices').select('id,token').eq('user_id',job.recipient).eq('enabled',true).limit(10);
 if(error)throw new Error('Device lookup unavailable.');if(!devices?.length)return;
 if(job.kind==='call'){
  const {data:call,error}=await db.from('live_calls').select('state,expires_at').eq('id',job.push_data?.callId).maybeSingle();
  if(error)throw new Error('Call status unavailable.');
  if(!call||call.state!==job.push_data?.state||call.state==='ringing'&&Date.parse(call.expires_at)<=Date.now())return;
 }
 const app=getApps().find(app=>app.name==='addis-push')||initializeApp({credential:cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON!))},'addis-push');
 const data:Record<string,string>={type:job.kind==='call'?'call':'message',eventId:String(job.id),recipient:job.recipient,path:job.path};
 for(const key of job.kind==='call'?['callId','state','expiresAt']:['messageId','conversationId'])if(typeof job.push_data?.[key]==='string')data[key]=job.push_data[key];
 const expiry=job.kind==='call'?(job.push_data?.state==='ringing'?Math.max(1000,Math.min(45000,Date.parse(job.push_data?.expiresAt||'')-Date.now())):15000):3600000;
 const result=await getMessaging(app).sendEachForMulticast({tokens:devices.map(d=>d.token),data,android:{priority:'high',ttl:Number.isFinite(expiry)?expiry:15000,collapseKey:job.kind==='call'?'call:'+job.push_data?.callId:undefined}});
 let transient=false;
 for(let i=0;i<result.responses.length;i++){
  const response=result.responses[i];if(response.success)continue;
  if(['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(response.error?.code||''))await db.from('push_devices').delete().eq('id',devices[i].id).eq('token',devices[i].token);
  else transient=true;
 }
 if(transient)throw new Error('Android notification delivery will retry.');
}
