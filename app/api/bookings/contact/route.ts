import {authorize} from '@/lib/server-auth';
import {apiError,serviceDb} from '@/lib/server-services';
export async function GET(request:Request){try{
 const {user}=await authorize(request),db=serviceDb();
 const [account,last]=await Promise.all([db.from('telegram_accounts').select('verified_phone').eq('user_id',user.id).maybeSingle(),db.from('appointments').select('client_name,phone').eq('client_id',user.id).order('created_at',{ascending:false}).limit(1).maybeSingle()]);
 if(account.error||last.error)throw new Error('Saved contact details are temporarily unavailable.');
 return Response.json({name:last.data?.client_name||user.user_metadata?.full_name||'',phone:account.data?.verified_phone||user.phone||last.data?.phone||''},{headers:{'Cache-Control':'no-store'}});
}catch(error){return apiError(error);}}
