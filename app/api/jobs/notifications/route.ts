import {equalSecret} from '@/lib/telegram-validation';
import {deliverNotifications} from '@/lib/notifications';
import {serviceDb} from '@/lib/server-services';
export const maxDuration=60;
export async function POST(request:Request) {
 if(!process.env.NOTIFICATION_JOB_SECRET || !equalSecret(request.headers.get('authorization')||'',`Bearer ${process.env.NOTIFICATION_JOB_SECRET}`)) return new Response('Unauthorized',{status:401});
 try {const result=await deliverNotifications();const cleanup=await serviceDb().rpc('purge_expired_assessments');if(cleanup.error)throw new Error('Assessment retention cleanup unavailable');return Response.json({...result,assessmentsPurged:cleanup.data},{status:result.failed?207:200});}
 catch {return new Response('Worker unavailable',{status:503});}
}
