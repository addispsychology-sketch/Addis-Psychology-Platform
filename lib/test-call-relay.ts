// A real relay-only round trip using two local peers. No microphone permission,
// customer account, package credit, or audio recording is involved.
export async function testCallRelay(iceServers:RTCIceServer[]){
 const a=new RTCPeerConnection({iceServers,iceTransportPolicy:'relay'}),b=new RTCPeerConnection({iceServers,iceTransportPolicy:'relay'});
 const toA:RTCIceCandidateInit[]=[],toB:RTCIceCandidateInit[]=[];
 let resolve!:()=>void,reject!:(error:Error)=>void;
 const result=new Promise<void>((yes,no)=>{resolve=yes;reject=no;});
 const timer=setTimeout(()=>reject(new Error('The relay could not connect on this network. Call sales remain paused.')),18000);
 const failed=()=>reject(new Error('The relay connection failed. Call sales remain paused.'));
 a.onicecandidate=event=>{if(event.candidate){const candidate=event.candidate.toJSON();if(b.remoteDescription)void b.addIceCandidate(candidate).catch(failed);else toB.push(candidate);}};
 b.onicecandidate=event=>{if(event.candidate){const candidate=event.candidate.toJSON();if(a.remoteDescription)void a.addIceCandidate(candidate).catch(failed);else toA.push(candidate);}};
 a.onconnectionstatechange=()=>{if(a.connectionState==='failed')failed();};b.onconnectionstatechange=()=>{if(b.connectionState==='failed')failed();};
 b.ondatachannel=event=>{event.channel.onmessage=message=>{if(message.data==='addis-relay-check')event.channel.send('connected');};};
 const channel=a.createDataChannel('addis-network-check');
 channel.onopen=()=>channel.send('addis-relay-check');channel.onmessage=event=>{if(event.data==='connected')resolve();};
 try{
  await a.setLocalDescription(await a.createOffer());await b.setRemoteDescription(a.localDescription!);
  for(const candidate of toB.splice(0))await b.addIceCandidate(candidate);
  await b.setLocalDescription(await b.createAnswer());await a.setRemoteDescription(b.localDescription!);
  for(const candidate of toA.splice(0))await a.addIceCandidate(candidate);
  await result;
  return {connected:true};
 }finally{clearTimeout(timer);channel.close();a.close();b.close();}
}
