import {randomUUID} from 'node:crypto';
import {authorizeAdmin} from '@/lib/admin-auth';
import {apiError} from '@/lib/server-services';
import {relayProvider,callsEnabled,issueCallRelay} from '@/lib/call-relay';
export async function GET(request:Request){try{await authorizeAdmin(request);return Response.json({provider:relayProvider(),enabled:callsEnabled()},{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
export async function POST(request:Request){try{await authorizeAdmin(request);return Response.json(await issueCallRelay(randomUUID(),true),{headers:{'Cache-Control':'no-store'}});}catch(error){return apiError(error);}}
