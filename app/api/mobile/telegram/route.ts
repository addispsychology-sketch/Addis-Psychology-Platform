import {randomUUID} from 'node:crypto';
import {apiError,serviceDb} from '@/lib/server-services';
import {loginSecretHash,browserLoginId} from '@/lib/telegram-browser-login';
import {telegramSession} from '@/lib/telegram-server';
export async function POST(request:Request){try{
 const input=await request.json(),db=serviceDb();
 const source=request.headers.get('x-vercel-forwarded-for')||request.headers.get('x-forwarded-for')||'unknown';
 if(input.id){
  if(!browserLoginId(input.id)||typeof input.verifier!=='string'||!/^[a-f0-9]{64}$/.test(input.verifier))throw new Error('Invalid sign-in request.');
  const secret=loginSecretHash(input.verifier);const {data:pending,error}=await db.from('telegram_browser_logins').select('telegram_id').eq('id',input.id).eq('secret_hash',secret).is('consumed_at',null).gt('expires_at',new Date().toISOString()).maybeSingle();
  if(error||!pending)throw new Error('This sign-in expired. Start again.');if(!pending.telegram_id)return Response.json({pending:true},{headers:{'Cache-Control':'no-store'}});
  const {data:claimed,error:claimError}=await db.from('telegram_browser_logins').update({consumed_at:new Date().toISOString()}).eq('id',input.id).eq('secret_hash',secret).is('consumed_at',null).select('id').maybeSingle();if(claimError||!claimed)throw new Error('This sign-in has already been used.');
  return Response.json(await telegramSession({id:Number(pending.telegram_id),name:'Telegram member'},undefined,true),{headers:{'Cache-Control':'no-store'}});
 }
 if(typeof input.challenge!=='string'||!/^[a-f0-9]{64}$/.test(input.challenge))throw new Error('Invalid sign-in challenge.');
 const {data:allowed,error:rateError}=await db.rpc('claim_phone_login',{key_value:loginSecretHash('mobile-login:'+source),attempt_limit:20});if(rateError||!allowed)throw new Error('Please wait before starting another sign-in.');
 const id=randomUUID();const {error}=await db.from('telegram_browser_logins').insert({id,secret_hash:input.challenge,expires_at:new Date(Date.now()+300000).toISOString()});if(error)throw new Error('Sign-in is unavailable.');
 const bot=process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;if(!bot||!/^[\w]+$/.test(bot))throw new Error('Telegram is awaiting setup.');return Response.json({id,url:`https://t.me/${bot}?start=login_${id}`},{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
