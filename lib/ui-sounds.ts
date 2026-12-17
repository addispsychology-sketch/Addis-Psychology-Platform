import {nativeApp} from './native-app';
export type CallSoundPhase='incoming'|'outgoing'|'connecting'|'connected'|'ended';
type Tone=[frequency:number,offset:number,duration:number];
const tones:Record<string,Tone[]>={message:[[659,0,.09],[880,.12,.13]],popup:[[523,0,.12],[659,.15,.16]],connected:[[523,0,.1],[784,.12,.16]],ended:[[440,0,.12],[330,.15,.18]],incoming:[[523,0,.2],[659,.25,.2],[523,.65,.2],[659,.9,.2]],outgoing:[[440,0,.6]]};
// Local synthesis: no downloads, recordings, analytics or external audio service.
export class Soundscape {
 private context:AudioContext|null=null;private enabled=true;private unlocked=false;
 private ring:ReturnType<typeof setInterval>|null=null;private nodes=new Set<OscillatorNode>();
 private current:{id:string;phase:CallSoundPhase}|null=null;private seen=new Set<string>();private lastNotification=-Infinity;
 constructor(private create:()=>AudioContext,private now=()=>Date.now()){}
 get isEnabled(){return this.enabled;}
 get inCall(){return !!this.current&&this.current.phase!=='ended';}
 enable(enabled:boolean){this.enabled=enabled;if(!enabled)this.stop();else this.ringing();}
 async unlock(){if(!this.enabled)return;try{this.context??=this.create();await this.context.resume();this.unlocked=this.context.state==='running';if(this.unlocked)this.ringing();}catch{this.unlocked=false;}}
 private tone(name:string){
  const context=this.context;if(!this.enabled||!this.unlocked||!context||context.state!=='running')return;
  for(const [frequency,offset,duration] of tones[name]||[]){
   const oscillator=context.createOscillator(),gain=context.createGain(),at=context.currentTime+offset;
   oscillator.type='sine';oscillator.frequency.value=frequency;gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(.045,at+.015);gain.gain.setValueAtTime(.045,at+duration-.025);gain.gain.linearRampToValueAtTime(0,at+duration);
   oscillator.connect(gain);gain.connect(context.destination);this.nodes.add(oscillator);
   oscillator.onended=()=>{this.nodes.delete(oscillator);oscillator.disconnect();gain.disconnect();};oscillator.start(at);oscillator.stop(at+duration+.02);
  }
 }
 private stop(){if(this.ring)clearInterval(this.ring);this.ring=null;for(const node of this.nodes){try{node.stop();}catch{}}this.nodes.clear();}
 private ringing(){if(this.ring||!this.enabled||!this.unlocked)return;const phase=this.current?.phase;if(phase!=='incoming'&&phase!=='outgoing')return;this.tone(phase);this.ring=setInterval(()=>this.tone(phase),phase==='incoming'?3000:4000);}
 call(value:{id:string;phase:CallSoundPhase}|null){
  const old=this.current;if(old?.id===value?.id&&old?.phase===value?.phase)return;this.stop();this.current=value;
  if(value?.phase==='connected'&&old?.id===value.id)this.tone('connected');
  else if(value?.phase==='ended'&&old?.id===value.id&&old.phase!=='ended')this.tone('ended');
  this.ringing();
 }
 notify(kind:'message'|'popup',id:string){
  if(kind==='message'&&nativeApp())return;
  const key=kind+':'+id;if(this.seen.has(key))return;this.seen.add(key);if(this.seen.size>250)this.seen.delete(this.seen.values().next().value!);
  if(this.inCall||this.now()-this.lastNotification<1200)return;this.lastNotification=this.now();this.tone(kind);
 }
 test(){if(!this.inCall)this.tone('message');}
 dispose(){this.stop();void this.context?.close();this.context=null;this.unlocked=false;this.current=null;}
}
export const uiSounds=new Soundscape(()=>new AudioContext());
