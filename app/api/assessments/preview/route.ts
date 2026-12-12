import { previewInstruments } from '@/lib/assessment-preview-data';
export async function GET(request:Request){
 const hostname=new URL(request.url).hostname;
 if(process.env.NODE_ENV==='production'||!['localhost','127.0.0.1','[::1]'].includes(hostname))return Response.json({error:'Not found'},{status:404});
 return Response.json({instruments:previewInstruments},{headers:{'Cache-Control':'no-store'}});
}
