export type LiveCall = {
 id:string;conversation:string;caller:string;client:string;therapist:string;
 state:'ringing'|'accepted'|'connected'|'ended';billedSeconds:number;remainingSeconds:number;expiresAt:string;reason?:string;peerName?:string;hasControl?:boolean;
};
export const isLivePackage=(kind:unknown):kind is 'live30'|'live60'=>kind==='live30'||kind==='live60';
export const liveSeconds=(wallet:{credit_lots:{live_seconds?:number}[]}|null)=>wallet?.credit_lots.reduce((sum,lot)=>sum+Number(lot.live_seconds||0),0)||0;
export function callTime(seconds:number){const value=Math.max(0,Math.floor(seconds));return Math.floor(value/60)+':'+String(value%60).padStart(2,'0');}
