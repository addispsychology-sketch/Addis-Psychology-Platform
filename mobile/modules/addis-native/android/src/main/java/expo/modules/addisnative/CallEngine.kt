package expo.modules.addisnative

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.Manifest
import android.media.AudioManager
import android.media.ToneGenerator
import android.net.Uri
import android.os.Bundle
import android.telecom.*
import android.telecom.Connection
import androidx.core.content.ContextCompat
import okhttp3.*
import org.json.JSONObject
import org.json.JSONArray
import org.webrtc.*
import org.webrtc.audio.JavaAudioDeviceModule
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

// This engine, socket and metering clock belong to Android, not a WebView or JS timer.
class CallEngine private constructor(val context:Context){
 companion object { @Volatile private var instance:CallEngine?=null;fun get(context:Context):CallEngine=instance?:synchronized(this){instance?:CallEngine(context.applicationContext).also{instance=it}} }
 val store=NativeStore(context)
 private val executor=Executors.newSingleThreadScheduledExecutor()
 private val main=android.os.Handler(android.os.Looper.getMainLooper())
 @Volatile var foreground=false;private set
 @Volatile var viewedConversation="";private set
 @Volatile private var call:JSONObject?=null
 @Volatile private var label=""
 @Volatile private var incoming=false
 @Volatile private var connected=false
 @Volatile private var muted=false
 private var socket:WebSocket?=null;private var socketReady=false;private var roomReady=false;private var sequence=0;private var roomRef="";private var inboxRef=""
 private val joins=mutableMapOf<String,String>()
 private var finishedCallId=""
 private var socketPulse:ScheduledFuture<*>?=null;private var billing:ScheduledFuture<*>?=null;private var deadline:ScheduledFuture<*>?=null;private var restartDeadline:ScheduledFuture<*>?=null
 private var pc:PeerConnection?=null;private var factory:PeerConnectionFactory?=null;private var audioDevice:org.webrtc.audio.AudioDeviceModule?=null;private var audioSource:AudioSource?=null;private var audioTrack:AudioTrack?=null
 private val candidates=mutableListOf<IceCandidate>();private var pendingOffer:SessionDescription?=null;@Volatile private var starting=false;@Volatile private var cancelled=false;private var held=false;private var offered=false;private var answering=false;private var restarted=false;private var acceptedLocally=false
 var connection:Connection?=null
 private val telecom=context.getSystemService(TelecomManager::class.java)
 private val account=PhoneAccountHandle(android.content.ComponentName(context,AddisConnectionService::class.java),"addis-private-calls")
 init {try{telecom.registerPhoneAccount(PhoneAccount.builder(account,"Addis Psychology").setCapabilities(PhoneAccount.CAPABILITY_SELF_MANAGED).setSupportedUriSchemes(listOf("addis")).build())}catch(_:Exception){}}
 fun view():JSONObject=JSONObject().put("call",call).put("label",label).put("incoming",incoming).put("connected",connected).put("muted",muted)
 private fun changed(){AddisNativeModule.emit("callState",mapOf("state" to view().toString()));main.post{AddisCallActivity.current?.render()}}
 private fun run(task:()->Unit){
  executor.execute {
   try { task() }
   catch(_:Exception){
    if(call!=null&&call?.optString("state")!="ended"){
     finish("The call could not connect. Your unused minutes are safe.")
    }else{
     label="Connection unavailable. Please retry."
     changed()
    }
   }
  }
 }
 private fun active()=call!=null&&call?.optString("state")!="ended"
 private fun id()=call?.optString("id")?:""
 private fun me()=store.user()?:""
 private fun caller()=call?.optString("caller")==me()
 private fun action(name:String):JSONObject {
  val result=store.api("/api/calls",JSONObject().put("id",id()).put("action",name).put("device",store.installation)).getJSONObject("call")
  call=result;if(result.optString("state")=="ended")finish("Call ended. Your unused minutes stay in Wallet.");return result
 }
 fun setVisible(visible:Boolean,conversation:String){foreground=visible;viewedConversation=conversation;run{if(store.user()!=null&&(visible||active()))listen()else closeSocket()}}
 fun start(conversation:String){if(active()||starting)return;starting=true;cancelled=false;label="Preparing your private call…";changed();run{try{
  check(!active()){ "A call is already open." };check(ContextCompat.checkSelfPermission(context,Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)
  call=store.api("/api/calls",JSONObject().put("action","start").put("conversation",conversation).put("device",store.installation)).getJSONObject("call")
  if(cancelled){val previous=id();finish("Call cancelled.");try{store.api("/api/calls",JSONObject().put("id",previous).put("action","end").put("device",store.installation))}catch(_:Exception){};return@run}
  incoming=false;connected=false;muted=false;label="Calling…";offered=false;answering=false;acceptedLocally=true;restarted=false
  service("outgoing");main.post{try{telecom.placeCall(Uri.fromParts("addis",id(),null),Bundle().apply{putParcelable(TelecomManager.EXTRA_PHONE_ACCOUNT_HANDLE,account)})}catch(_:Exception){}}
  changed();expire();listen()
 }finally{starting=false}}}
 fun invitation(callId:String){run{try{sync(callId)}finally{if(!active())context.stopService(Intent(context,AddisCallService::class.java))}}}
 private fun sync(callId:String){
  val remote=store.api("/api/calls?id=$callId&device=${store.installation}").optJSONObject("call")?:return
  if(remote.optString("id")==id()){
   call=remote
   if(remote.optString("state")=="ended"){finish("Call ended. Your unused minutes stay in Wallet.");return}
   if(remote.optString("state")!="ringing"&&!remote.optBoolean("hasControl",false)){finish("Answered on another device.");return}
   changed();return
  }
  if(active()||remote.optString("state")!="ringing"||remote.optString("caller")==me())return
  call=remote;incoming=true;connected=false;muted=false;label="Incoming private audio call";acceptedLocally=false;offered=false;answering=false;restarted=false
  service("incoming");main.post{try{telecom.addNewIncomingCall(account,Bundle().apply{putString("callId",callId)})}catch(_:Exception){}}
  expire();changed()
 }
 fun answer(){run{
  if(!active()||answering)return@run
  check(ContextCompat.checkSelfPermission(context,Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)
  action("accept");if(!active())return@run;answering=true;acceptedLocally=true;incoming=false;label="Connecting…";expire();service("active");connection?.setActive();makePeer();listen();if(roomReady)signal("ready");pendingOffer?.let{answerPeer(it)};changed()
 }}
 fun end(){cancelled=true;audioTrack?.setEnabled(false);billing?.cancel(false);connected=false;run{if(!active())return@run;val previous=id();val ending=if(incoming)"decline" else "end";finish(if(incoming)"Call declined. No minutes used." else "Call ended. Your unused minutes stay in Wallet.");try{store.api("/api/calls",JSONObject().put("id",previous).put("action",ending).put("device",store.installation))}catch(_:Exception){}}}
 fun logout(){end();run{closeSocket()}}
 fun mute(){muted=!muted;audioTrack?.setEnabled(!muted&&!held);changed()}
 fun hold(value:Boolean){audioTrack?.setEnabled(!muted&&!value);run{held=value;if(value){connected=false;billing?.cancel(false);action("disconnected");label="Call on hold · charging is paused.";connection?.setOnHold();changed()}else{connection?.setActive();established()}}}
 fun speaker(enabled:Boolean){val audio=context.getSystemService(AudioManager::class.java);if(android.os.Build.VERSION.SDK_INT>=31){val type=if(enabled)android.media.AudioDeviceInfo.TYPE_BUILTIN_SPEAKER else android.media.AudioDeviceInfo.TYPE_BUILTIN_EARPIECE;audio.availableCommunicationDevices.firstOrNull{it.type==type}?.let{audio.setCommunicationDevice(it)}}else{@Suppress("DEPRECATION") audio.isSpeakerphoneOn=enabled}}
 fun messageTone(){if(!active())cue(ToneGenerator.TONE_PROP_BEEP)}
 private fun cue(tone:Int){main.post{try{val generator=ToneGenerator(AudioManager.STREAM_NOTIFICATION,25);generator.startTone(tone,160);main.postDelayed({generator.release()},300)}catch(_:Exception){}}}
 private fun service(mode:String){ContextCompat.startForegroundService(context,Intent(context,AddisCallService::class.java).putExtra("mode",mode))}
 private fun expire(){deadline?.cancel(false);val expires=try{java.time.OffsetDateTime.parse(call!!.getString("expiresAt")).toInstant().toEpochMilli()}catch(_:Exception){System.currentTimeMillis()+45000};deadline=executor.schedule({if(!connected)end()},(expires-System.currentTimeMillis()).coerceIn(1000,45000),TimeUnit.MILLISECONDS)}
 private fun finish(text:String){
  val had=id().isNotEmpty()&&id()!=finishedCallId;if(had)finishedCallId=id();billing?.cancel(false);billing=null;deadline?.cancel(false);restartDeadline?.cancel(false)
  connected=false;held=false;incoming=false;answering=false;offered=false;acceptedLocally=false
  pc?.close();pc?.dispose();pc=null;audioTrack?.dispose();audioTrack=null;audioSource?.dispose();audioSource=null;factory?.dispose();factory=null;audioDevice?.release();audioDevice=null;candidates.clear();pendingOffer=null
  connection?.setDisconnected(DisconnectCause(DisconnectCause.LOCAL));connection?.destroy();connection=null
  call?.put("state","ended");label=text;Notifications.cancelCall(context);context.stopService(Intent(context,AddisCallService::class.java));
  context.getSystemService(AudioManager::class.java).let{if(android.os.Build.VERSION.SDK_INT>=31)it.clearCommunicationDevice();it.mode=AudioManager.MODE_NORMAL}
  call?.optString("conversation")?.let{val topic="realtime:call:$it";if(joins.containsKey(topic))send(topic,"phx_leave",JSONObject());joins.remove(topic)}
  roomReady=false;roomRef="";if(!foreground)closeSocket();if(had)cue(ToneGenerator.TONE_PROP_BEEP2);changed()
 }
 private fun listen(){
  if(!foreground&&!active())return
  if(socket!=null){if(socketReady&&active()&&!roomReady&&roomRef.isEmpty())joinRoom();return}
  val token=store.accessToken();val url=store.supabase.replace("https://","wss://")+"/realtime/v1/websocket?apikey="+Uri.encode(store.publicKey)+"&vsn=1.0.0"
  socket=store.http.newWebSocket(Request.Builder().url(url).build(),object:WebSocketListener(){
   override fun onOpen(ws:WebSocket,response:Response){run{if(socket!==ws)return@run;socketReady=true;inboxRef=join("call-inbox:"+me(),token);if(active())joinRoom();socketPulse?.cancel(false);socketPulse=executor.scheduleAtFixedRate({run{if(socket===ws){val fresh=store.accessToken();joins.keys.toList().forEach{send(it,"access_token",JSONObject().put("access_token",fresh))};send("phoenix","heartbeat",JSONObject())}}},25,25,TimeUnit.SECONDS)}}
   override fun onMessage(ws:WebSocket,text:String){run{if(socket===ws)receive(JSONObject(text))}}
   override fun onFailure(ws:WebSocket,t:Throwable,response:Response?){run{if(socket===ws)lostSocket()}}
   override fun onClosed(ws:WebSocket,code:Int,reason:String){run{if(socket===ws)lostSocket()}}
  })
 }
 private fun lostSocket(){socket=null;socketReady=false;roomReady=false;roomRef="";joins.clear();socketPulse?.cancel(false);if((foreground||active())&&store.user()!=null)executor.schedule({run{listen()}},5,TimeUnit.SECONDS)}
 private fun closeSocket(){val old=socket;socket=null;socketReady=false;roomReady=false;roomRef="";joins.clear();socketPulse?.cancel(false);old?.close(1000,"Idle")}
 private fun send(topic:String,event:String,payload:JSONObject,reference:String=(++sequence).toString()){socket?.send(JSONObject().put("topic",topic).put("event",event).put("payload",payload).put("ref",reference).put("join_ref",joins[topic]?:JSONObject.NULL).toString())}
 private fun join(topic:String,token:String):String {val ref=(++sequence).toString();joins["realtime:$topic"]=ref;send("realtime:$topic","phx_join",JSONObject().put("config",JSONObject().put("private",true).put("presence",JSONObject().put("enabled",false)).put("broadcast",JSONObject().put("ack",true).put("self",false))).put("access_token",token),ref);return ref}
 private fun joinRoom(){roomRef=join("call:"+call!!.getString("conversation"),store.accessToken())}
 private fun signal(event:String,extra:JSONObject=JSONObject()){if(!roomReady||!active())return;extra.put("callId",id()).put("sender",me());send("realtime:call:"+call!!.getString("conversation"),"broadcast",JSONObject().put("type","broadcast").put("event",event).put("payload",extra))}
 private fun receive(message:JSONObject){
  if(message.optString("event")=="phx_reply"){
   if(message.optJSONObject("payload")?.optString("status")=="error")throw IllegalStateException("Call network unavailable")
   if(message.optString("ref")==roomRef&&roomRef.isNotEmpty()){roomReady=true;signal("ready")};return
  }
  if(message.optString("event")!="broadcast")return
  val envelope=message.optJSONObject("payload")?:return;val payload=envelope.optJSONObject("payload")?:return
  if(message.optString("topic")=="realtime:call-inbox:"+me()){payload.optString("id").takeIf{it.isNotEmpty()}?.let{sync(it)};return}
  if(message.optString("topic")!="realtime:call:"+call?.optString("conversation"))return
  if(!active()||payload.optString("callId")!=id()||payload.optString("sender")==me())return
  val other=if(me()==call!!.optString("client"))call!!.optString("therapist")else call!!.optString("client");if(payload.optString("sender")!=other)return
  when(envelope.optString("event")){
   "ready"->{if(caller()){sync(id());if(active()&&call?.optString("state")!="ringing")offer(false)}else if(answering)signal("ready")}
   "offer"->{pendingOffer=SessionDescription(SessionDescription.Type.OFFER,payload.getJSONObject("description").getString("sdp"));if(answering)answerPeer(pendingOffer!!)}
   "answer","restart-answer"->{if(pc?.signalingState()==PeerConnection.SignalingState.HAVE_LOCAL_OFFER)setRemote(SessionDescription(SessionDescription.Type.ANSWER,payload.getJSONObject("description").getString("sdp"))){flush()}}
   "ice"->{val item=payload.getJSONObject("candidate");val candidate=IceCandidate(item.optString("sdpMid"),item.optInt("sdpMLineIndex"),item.getString("candidate"));if(pc?.remoteDescription!=null)pc?.addIceCandidate(candidate)else if(candidates.size<100)candidates.add(candidate)}
   "restart"->if(caller())recover()
   "restart-offer"->if(!caller()&&pc!=null){restarted=true;setRemote(SessionDescription(SessionDescription.Type.OFFER,payload.getJSONObject("description").getString("sdp"))){flush();createDescription(false,"restart-answer")}}
   "hangup"->sync(id())
  }
 }
 private fun makePeer(){
  if(pc!=null)return;val ice=store.api("/api/calls/ice",JSONObject().put("id",id()).put("device",store.installation)).getJSONArray("iceServers")
  val servers=mutableListOf<PeerConnection.IceServer>();for(i in 0 until ice.length()){val item=ice.getJSONObject(i);val urls=item.optJSONArray("urls")?:JSONArray().put(item.getString("urls"));val values=(0 until urls.length()).map{urls.getString(it)};servers.add(PeerConnection.IceServer.builder(values).setUsername(item.optString("username")).setPassword(item.optString("credential")).createIceServer())}
  PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(context).createInitializationOptions())
  audioDevice=JavaAudioDeviceModule.builder(context).setUseHardwareAcousticEchoCanceler(true).setUseHardwareNoiseSuppressor(true).createAudioDeviceModule()
  factory=PeerConnectionFactory.builder().setAudioDeviceModule(audioDevice).createPeerConnectionFactory()
  pc=factory!!.createPeerConnection(PeerConnection.RTCConfiguration(servers).apply{sdpSemantics=PeerConnection.SdpSemantics.UNIFIED_PLAN;bundlePolicy=PeerConnection.BundlePolicy.MAXBUNDLE},object:PeerConnection.Observer{
   override fun onSignalingChange(state:PeerConnection.SignalingState?){}
   override fun onIceConnectionChange(state:PeerConnection.IceConnectionState?){run{when(state){PeerConnection.IceConnectionState.CONNECTED,PeerConnection.IceConnectionState.COMPLETED->established();PeerConnection.IceConnectionState.DISCONNECTED,PeerConnection.IceConnectionState.FAILED->interrupted();else->{}}}}
   override fun onIceConnectionReceivingChange(receiving:Boolean){}
   override fun onIceGatheringChange(state:PeerConnection.IceGatheringState?){}
   override fun onIceCandidate(candidate:IceCandidate?){candidate?.let{run{signal("ice",JSONObject().put("candidate",JSONObject().put("candidate",it.sdp).put("sdpMid",it.sdpMid).put("sdpMLineIndex",it.sdpMLineIndex)))}}}
   override fun onIceCandidatesRemoved(candidates:Array<out IceCandidate>?){ }
   override fun onAddStream(stream:MediaStream?){stream?.audioTracks?.forEach{it.setEnabled(true)}}
   override fun onRemoveStream(stream:MediaStream?){}
   override fun onDataChannel(channel:DataChannel?){}
   override fun onRenegotiationNeeded(){}
   override fun onAddTrack(receiver:RtpReceiver?,streams:Array<out MediaStream>?){(receiver?.track() as? AudioTrack)?.setEnabled(true)}
  })?:throw IllegalStateException("Could not prepare audio")
  audioSource=factory!!.createAudioSource(MediaConstraints());audioTrack=factory!!.createAudioTrack("addis-audio",audioSource);pc!!.addTrack(audioTrack,listOf("addis-stream"))
  pc!!.senders.forEach{sender->val parameters=sender.parameters;parameters.encodings.forEach{it.maxBitrateBps=32000};sender.setParameters(parameters)}
  context.getSystemService(AudioManager::class.java).mode=AudioManager.MODE_IN_COMMUNICATION
 }
 private fun observer(created:((SessionDescription)->Unit)?=null,done:(()->Unit)?=null)=object:SdpObserver {
  override fun onCreateSuccess(description:SessionDescription?){description?.let{run{created?.invoke(it)}}}
  override fun onSetSuccess(){run{done?.invoke()}}
  override fun onCreateFailure(message:String?){end()}
  override fun onSetFailure(message:String?){end()}
 }
 private fun setRemote(description:SessionDescription,done:()->Unit){pc?.setRemoteDescription(observer(done=done),description)}
 private fun flush(){candidates.toList().forEach{pc?.addIceCandidate(it)};candidates.clear()}
 private fun offer(restart:Boolean){if(!restart&&offered)return;offered=true;makePeer();createDescription(true,if(restart)"restart-offer"else"offer",restart)}
 private fun createDescription(offer:Boolean,event:String,restart:Boolean=false){val constraints=MediaConstraints();if(restart)constraints.mandatory.add(MediaConstraints.KeyValuePair("IceRestart","true"));val callback=observer(created={description->pc?.setLocalDescription(observer(done={signal(event,JSONObject().put("description",JSONObject().put("type",description.type.canonicalForm()).put("sdp",description.description)))}),description)});if(offer)pc?.createOffer(callback,constraints)else pc?.createAnswer(callback,constraints)}
 private fun answerPeer(description:SessionDescription){makePeer();if(pc?.remoteDescription!=null)return;setRemote(description){flush();createDescription(false,"answer")}}
 private fun established(){if(!active()||connected||held)return;connected=true;incoming=false;label="You’re connected";deadline?.cancel(false);restartDeadline?.cancel(false);action("connected");if(!active())return;billing?.cancel(false);billing=executor.scheduleAtFixedRate({run{if(active()&&connected)action("heartbeat")}},15,15,TimeUnit.SECONDS);connection?.setActive();service("active");cue(ToneGenerator.TONE_PROP_ACK);changed()}
 private fun interrupted(){if(!active()||!connected)return;connected=false;billing?.cancel(false);action("disconnected");label="Reconnecting… charging is paused.";changed();restartDeadline=executor.schedule({run{recover()}},3,TimeUnit.SECONDS)}
 private fun recover(){if(!active()||connected)return;if(restarted){end();return};restarted=true;if(caller())offer(true)else signal("restart");restartDeadline=executor.schedule({if(!connected)end()},20,TimeUnit.SECONDS)}
}
