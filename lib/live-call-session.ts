import type {RealtimeChannel,SupabaseClient} from '@supabase/supabase-js';
import {subscribePrivate} from './realtime-lifecycle';
import type {LiveCall} from './live-audio';

type Signal={callId:string;sender:string;description?:RTCSessionDescriptionInit;candidate?:RTCIceCandidateInit};
export type CallView={call:LiveCall|null;label:string;incoming:boolean;connected:boolean;muted:boolean;needsPlayback:boolean};
type Dependencies={db:SupabaseClient;user:string;request:(path:string,init?:RequestInit)=>Promise<Record<string,unknown>>;
 media:()=>Promise<MediaStream>;peer:(config:RTCConfiguration)=>RTCPeerConnection;
 play:(stream:MediaStream|null)=>Promise<void>;view:(value:CallView)=>void;finished:()=>void};
type Connection={call:LiveCall;channel?:RealtimeChannel;pc?:RTCPeerConnection;stream?:MediaStream;offer?:RTCSessionDescriptionInit;candidates:RTCIceCandidateInit[];
 heartbeat?:ReturnType<typeof setInterval>;timeout?:ReturnType<typeof setTimeout>;budgetTimer?:ReturnType<typeof setTimeout>;offered:boolean;answering:boolean;restarted:boolean;recovering:boolean;updating:boolean;queuedPulses:string[]};

// One private inbox per signed-in account, plus one signaling channel only while
// a call is active. Audio is WebRTC media, never a Supabase or Vercel upload.
export class LiveCallSession{
 private device=crypto.randomUUID();
 private active:Connection|null=null;
 private alive=true;
 private starting=false;
 private visible=true;
 private listening=false;
 private closeInbox:(()=>void)|null=null;
 private view:CallView={call:null,label:'',incoming:false,connected:false,muted:false,needsPlayback:false};
 constructor(private deps:Dependencies){}
 private show(value:Partial<CallView>){if(!this.alive)return;this.view={...this.view,...value};this.deps.view(this.view);}
 async listen(){
  if(this.closeInbox||this.listening||!this.visible&&!this.active)return;
  this.listening=true;
  try{await this.deps.db.realtime.setAuth();}finally{this.listening=false;}
  if(!this.alive||!this.visible&&!this.active)return;
  this.closeInbox=subscribePrivate(this.deps.db,'call-inbox:'+this.deps.user,channel=>channel.on('broadcast',{event:'call'},({payload})=>{
   if(typeof payload?.id==='string')void this.sync(payload.id).catch(()=>{});
  }).subscribe(status=>{if(status==='SUBSCRIBED')void this.sync().catch(()=>{});}));
 }
 setVisible(visible:boolean){this.visible=visible;if(!visible&&!this.active){this.closeInbox?.();this.closeInbox=null;}else if(visible)void this.listen().catch(()=>{});}
 private async action(connection:Connection,action:string){
  const result=await this.deps.request('/api/calls',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:connection.call.id,action,device:this.device})});
  const call=result.call as LiveCall;
  if(this.active===connection){connection.call=call;this.show({call});if(call.state==='ended')this.finish(this.endingLabel(call));}
  return call;
 }
 private endingLabel(call:LiveCall){return call.reason==='minutes_used'?'Your call minutes have been used. Add more in Packages.':call.reason==='payment_review'?'This call ended because a receipt needs attention. Open Wallet.':call.reason==='connection_lost'?'The call could not stay connected. Your unused minutes are safe.':call.reason==='unanswered'?'The call wasn’t answered. No minutes used.':'Call ended. Your unused minutes stay in Wallet.';}
 private async sync(id?:string){
  if(!this.alive||this.starting)return;
  const result=await this.deps.request('/api/calls?device='+this.device+(id?'&id='+encodeURIComponent(id):''));
  const call=result.call as LiveCall|null;if(!this.alive||!call)return;
  if(this.active?.call.id===call.id){const wasRinging=this.active.call.state==='ringing';this.active.call=call;this.show({call});if(call.state==='ended')this.finish(this.endingLabel(call));else if(call.state!=='ringing'&&call.hasControl===false)this.finish('This call was answered on another device.');else if(wasRinging&&call.state==='accepted')this.expire(this.active);return;}
  if(call.state!=='ringing'||call.caller===this.deps.user||this.active)return;
  const connection=this.newConnection(call);this.active=connection;
  this.show({call,incoming:true,label:'Incoming audio call',connected:false,muted:false});
  this.expire(connection);
  await this.join(connection);await this.signal(connection,'ready');
 }
 private newConnection(call:LiveCall):Connection{return {call,candidates:[],offered:false,answering:false,restarted:false,recovering:false,updating:false,queuedPulses:[]};}
 private expire(connection:Connection){
  clearTimeout(connection.timeout);
  connection.timeout=setTimeout(()=>{if(this.active===connection&&!this.view.connected)void this.end('The call wasn’t answered or could not connect. No unused minutes were deducted.');},Math.max(1000,Math.min(45000,Date.parse(connection.call.expiresAt)-Date.now())));
 }
 private async join(connection:Connection){
  await new Promise<void>((resolve,reject)=>{
   const timer=setTimeout(()=>reject(new Error('Could not reach the call network. Try again.')),10000);
   const channel=this.deps.db.channel('call:'+connection.call.conversation,{config:{private:true,broadcast:{ack:true}}});connection.channel=channel;
   for(const event of ['ready','offer','answer','restart','restart-offer','restart-answer','ice','hangup'])channel.on('broadcast',{event},({payload})=>{void this.receive(connection,event,payload).catch(error=>{if(this.active===connection)void this.fail(error);});});
   channel.subscribe(status=>{if(status==='SUBSCRIBED'){clearTimeout(timer);resolve();}else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){clearTimeout(timer);reject(new Error('Call signaling is unavailable.'));}});
  });
  if(!this.alive||this.active!==connection){if(connection.channel)void this.deps.db.removeChannel(connection.channel);throw new Error('Call ended.');}
 }
 private async signal(connection:Connection,event:string,extra:Partial<Signal>={}){
  if(!connection.channel)throw new Error('Call connection is not ready.');
  const result=await connection.channel.send({type:'broadcast',event,payload:{callId:connection.call.id,sender:this.deps.user,...extra}});
  if(result!=='ok')throw new Error('Call signaling was interrupted.');
 }
 async start(conversation:string){
  if(this.starting||this.active)return;
  this.starting=true;this.show({call:null,label:'Preparing your private call…',incoming:false});
  try{
   const result=await this.deps.request('/api/calls',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'start',conversation,device:this.device})});
   const connection=this.newConnection(result.call as LiveCall);
   if(!this.alive){void this.action(connection,'end');return;}
   this.active=connection;this.show({call:connection.call,label:'Calling… Keep this page open.',connected:false,muted:false,needsPlayback:false});this.expire(connection);
   await this.join(connection);
   // The receiver's ready event prompts the offer. It is safe if the private
   // inbox notification arrived before either participant joined the room.
   await this.signal(connection,'ready');
  }catch(error){await this.fail(error);}finally{this.starting=false;}
 }
 private async makePeer(connection:Connection){
  if(connection.pc)return connection.pc;
  const result=await this.deps.request('/api/calls/ice',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:connection.call.id,device:this.device})});
  const stream=await this.deps.media();
  if(!this.alive||this.active!==connection){stream.getTracks().forEach(track=>track.stop());throw new Error('Call ended.');}
  connection.stream=stream;
  const pc=this.deps.peer({iceServers:result.iceServers as RTCIceServer[],bundlePolicy:'max-bundle'});connection.pc=pc;
  for(const track of stream.getAudioTracks())pc.addTrack(track,stream);
  // Opus stays narrow enough for mobile data without affecting voice notes.
  for(const sender of pc.getSenders()){const params=sender.getParameters();if(!params.encodings?.length)params.encodings=[{}];params.encodings.forEach(encoding=>{encoding.maxBitrate=32000;});void sender.setParameters(params).catch(()=>{});}
  pc.onicecandidate=event=>{if(event.candidate&&this.active===connection)void this.signal(connection,'ice',{candidate:event.candidate.toJSON()}).catch(error=>void this.fail(error));};
  pc.ontrack=event=>{if(this.active===connection)void this.deps.play(event.streams[0]||new MediaStream([event.track])).catch(()=>this.show({needsPlayback:true,label:'Tap Hear audio to allow playback.'}));};
  pc.onconnectionstatechange=()=>{if(this.active!==connection)return;
   if(pc.connectionState==='connected'){
    clearTimeout(connection.timeout);connection.recovering=false;this.show({connected:true,incoming:false,label:'You’re connected'});
    clearTimeout(connection.budgetTimer);connection.budgetTimer=setTimeout(()=>{if(this.active===connection)void this.end('Your live audio minutes have been used. Add more in Packages.');},connection.call.remainingSeconds*1000);
    void this.pulse(connection,'connected');clearInterval(connection.heartbeat);
    connection.heartbeat=setInterval(()=>{if(this.active===connection&&pc.connectionState==='connected')void this.pulse(connection,'heartbeat');},15000);
   }else if(pc.connectionState==='disconnected'||pc.connectionState==='failed'){
    clearInterval(connection.heartbeat);clearTimeout(connection.budgetTimer);this.show({connected:false,label:'Reconnecting… charging is paused.'});void this.pulse(connection,'disconnected');
    clearTimeout(connection.timeout);connection.timeout=setTimeout(()=>void this.recover(connection),pc.connectionState==='failed'?0:5000);
   }
  };
  return pc;
 }
 private async pulse(connection:Connection,action:string){
  if(this.active!==connection)return;
  if(connection.updating){if(action!=='heartbeat'&&connection.queuedPulses.length<4)connection.queuedPulses.push(action);return;}
  connection.updating=true;
  try{await this.action(connection,action);}
  catch{if(this.active===connection)await this.end('The call timer could not sync. Your unused minutes are safe. Please try again.');}
  finally{connection.updating=false;const next=connection.queuedPulses.shift();if(next)void this.pulse(connection,next);}
 }
 private async offer(connection:Connection,restart=false){
  if(!restart&&connection.offered)return;connection.offered=true;
  const pc=await this.makePeer(connection);if(this.active!==connection)return;
  await pc.setLocalDescription(await pc.createOffer(restart?{iceRestart:true}:undefined));
  await this.signal(connection,restart?'restart-offer':'offer',{description:pc.localDescription!.toJSON()});
 }
 private async recover(connection:Connection){
  if(this.active!==connection)return;
  if(connection.recovering)return;
  if(connection.restarted){await this.end('The connection could not recover. Please try again when your network is stable.');return;}
  connection.restarted=true;connection.recovering=true;clearTimeout(connection.timeout);
  try{
   // Only the original caller creates restart offers, preventing SDP glare.
   if(connection.call.caller===this.deps.user)await this.offer(connection,true);else await this.signal(connection,'restart');
   connection.timeout=setTimeout(()=>{if(this.active===connection&&!this.view.connected)void this.end('The connection could not recover. Your unused minutes are safe.');},20000);
  }catch(error){await this.fail(error);}
 }
 private async flush(connection:Connection){for(const candidate of connection.candidates.splice(0))await connection.pc!.addIceCandidate(candidate);}
 private async receive(connection:Connection,event:string,payload:Signal){
  if(!payload||payload.callId!==connection.call.id||payload.sender===this.deps.user||payload.sender!==(this.deps.user===connection.call.client?connection.call.therapist:connection.call.client)||this.active!==connection)return;
  if(event==='ready'){
   if(connection.call.caller===this.deps.user){
    // The offer is sent after Answer; ringing needs no microphone permission.
    await this.sync(connection.call.id);
    if(connection.call.state!=='ringing')await this.offer(connection);
   }else await this.signal(connection,'ready');
  }else if(event==='offer'&&payload.description?.type==='offer'&&typeof payload.description.sdp==='string'){
   connection.offer=payload.description;if(connection.answering)await this.answerPeer(connection);
  }else if((event==='answer'||event==='restart-answer')&&payload.description?.type==='answer'&&connection.pc?.signalingState==='have-local-offer'){
   await connection.pc.setRemoteDescription(payload.description);await this.flush(connection);
  }else if(event==='restart'&&connection.call.caller===this.deps.user){await this.recover(connection);
  }else if(event==='restart-offer'&&payload.description?.type==='offer'&&connection.pc&&connection.call.caller!==this.deps.user){
   connection.recovering=true;connection.restarted=true;
   await connection.pc.setRemoteDescription(payload.description);await this.flush(connection);await connection.pc.setLocalDescription(await connection.pc.createAnswer());await this.signal(connection,'restart-answer',{description:connection.pc.localDescription!.toJSON()});
  }else if(event==='ice'&&payload.candidate){if(connection.pc?.remoteDescription)await connection.pc.addIceCandidate(payload.candidate);else if(connection.candidates.length<100)connection.candidates.push(payload.candidate);
  }else if(event==='hangup'){await this.sync(connection.call.id);}
 }
 async answer(){
  const connection=this.active;if(!connection||!this.view.incoming||connection.answering)return;
  connection.answering=true;this.show({incoming:false,label:'Connecting…'});
  try{await this.action(connection,'accept');if(this.active!==connection)return;this.expire(connection);await this.makePeer(connection);await this.signal(connection,'ready');if(connection.offer)await this.answerPeer(connection);}
  catch(error){await this.fail(error);}
 }
 private async answerPeer(connection:Connection){
  const pc=connection.pc;if(!pc||!connection.offer||pc.remoteDescription)return;
  await pc.setRemoteDescription(connection.offer);await this.flush(connection);await pc.setLocalDescription(await pc.createAnswer());await this.signal(connection,'answer',{description:pc.localDescription!.toJSON()});
 }
 mute(){const muted=!this.view.muted;this.active?.stream?.getAudioTracks().forEach(track=>{track.enabled=!muted;});this.show({muted});}
 playbackSucceeded(){this.show({needsPlayback:false,label:'You’re connected'});}
 private finish(label:string){
  const connection=this.active;this.active=null;
  if(connection){clearTimeout(connection.timeout);clearTimeout(connection.budgetTimer);clearInterval(connection.heartbeat);connection.pc?.close();connection.stream?.getTracks().forEach(track=>track.stop());if(connection.channel)void this.deps.db.removeChannel(connection.channel);}
  void this.deps.play(null).catch(()=>{});const last=connection?.call||this.view.call;this.show({call:last?{...last,state:'ended'}:null,label,incoming:false,connected:false,muted:false,needsPlayback:false});if(!this.visible){this.closeInbox?.();this.closeInbox=null;}if(this.alive)this.deps.finished();
 }
 async end(label='Call ended. Your unused minutes stay in Wallet.'){
  const connection=this.active;if(!connection){this.show({label:'',call:null});return;}
  // Release the microphone immediately, including when the network is gone.
  this.finish(label);
  try{const result=await this.deps.request('/api/calls',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({id:connection.call.id,action:'end',device:this.device})});if(!this.active)this.show({call:result.call as LiveCall});}catch{/* The server lease ends an abandoned call. */}
 }
 private async fail(error:unknown){await this.end(error instanceof Error?error.message:'This call could not connect. Please try again.');if(!this.active)this.show({label:error instanceof Error?error.message:'This call could not connect.'});}
 dispose(){this.alive=false;this.closeInbox?.();void this.end();}
}
