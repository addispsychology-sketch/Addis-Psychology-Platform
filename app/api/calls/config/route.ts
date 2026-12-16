import {relayAvailable} from '@/lib/call-relay';
export async function GET(){return Response.json({available:await relayAvailable()},{headers:{'Cache-Control':'no-store'}});}
