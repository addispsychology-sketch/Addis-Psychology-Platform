import 'server-only';

// Provider tokens stay here. Only short-lived, per-call ICE credentials leave
// the server. The explicit switch is enabled after a real relay connectivity test.
export function relayProvider(){
 if(process.env.TURNIX_API_TOKEN)return 'turnix';
 if(process.env.CLOUDFLARE_TURN_KEY_ID&&process.env.CLOUDFLARE_TURN_KEY_SECRET)return 'cloudflare';
 return null;
}
export const callsEnabled=()=>process.env.LIVE_AUDIO_ENABLED==='true'&&!!relayProvider();
type Usage={current_plan:string;current_period_usage_gb:number;limit_before_avarage_gb:number;is_overage_available:boolean};
let checked:{at:number;available:boolean}|null=null;
export async function relayAvailable(){
 if(!callsEnabled())return false;
 if(relayProvider()!=='turnix')return true;
 return freeTurnixCapacity();
}
async function freeTurnixCapacity(){
 if(checked&&Date.now()-checked.at<60000)return checked.available;
 try{
  const response=await fetch('https://turnix.io/api/v1/usage/current',{headers:{Authorization:'Bearer '+process.env.TURNIX_API_TOKEN},cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!response.ok)return false;
  const usage:Usage=await response.json();
  // This installation is deliberately restricted to the no-overage free plan.
  // Pause new sales/calls before the allowance runs out; never enable paid usage.
  const available=usage.current_plan.toUpperCase()==='FREE'&&usage.is_overage_available===false&&
   Number.isFinite(usage.current_period_usage_gb)&&Number.isFinite(usage.limit_before_avarage_gb)&&usage.limit_before_avarage_gb-usage.current_period_usage_gb>=0.25;
  checked={at:Date.now(),available};return available;
 }catch{return false;}
}
export async function issueCallRelay(callID:string,preview=false){
 const provider=relayProvider();
 if(!provider||!preview&&!callsEnabled())throw new Error('Live audio is being prepared. Your existing text and voice notes are available.');
 if(provider==='turnix'&&!await freeTurnixCapacity())throw new Error('Live audio is paused because its free network capacity is unavailable. No minutes have been used for an unconnected call.');
 const response=await fetch(provider==='turnix'?'https://turnix.io/api/v1/credentials/ice':
  'https://rtc.live.cloudflare.com/v1/turn/keys/'+encodeURIComponent(process.env.CLOUDFLARE_TURN_KEY_ID!)+'/credentials/generate-ice-servers',{
  method:'POST',headers:{Authorization:'Bearer '+(provider==='turnix'?process.env.TURNIX_API_TOKEN:process.env.CLOUDFLARE_TURN_KEY_SECRET),'Content-Type':'application/json'},
  body:JSON.stringify(provider==='turnix'?{ttl:preview?120:7200,room:callID}:{ttl:preview?120:7200,customIdentifier:callID.replaceAll('-','').slice(0,32)}),
  cache:'no-store',signal:AbortSignal.timeout(10000),
 });
 if(!response.ok)throw new Error(response.status===429?'Live audio has reached its network allowance. No call minutes have been used. Please contact the Addis team.':'The audio relay is temporarily unavailable. Please try again later.');
 const result=await response.json();
 if(!Array.isArray(result.iceServers)||!result.iceServers.some((s:RTCIceServer)=>s.username&&s.credential&&[s.urls].flat().some(url=>/^turns?:/.test(url))))throw new Error('The audio relay could not be prepared.');
 return {iceServers:result.iceServers as RTCIceServer[]};
}
