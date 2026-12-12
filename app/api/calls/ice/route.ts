// Live calling is paused; do not issue relay credentials while disabled.
export async function GET(){return Response.json({error:'Live calls are currently unavailable. Please use messages or voice notes.'},{status:503,headers:{'Cache-Control':'no-store'}});}
