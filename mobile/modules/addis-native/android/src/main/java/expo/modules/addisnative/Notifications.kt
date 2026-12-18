package expo.modules.addisnative

import android.app.*
import android.content.*
import android.content.pm.ServiceInfo
import android.media.*
import android.os.*
import android.telecom.*
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.content.ContextCompat
import androidx.work.*
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.google.android.gms.tasks.Tasks
import org.json.JSONObject
import java.util.concurrent.TimeUnit

object Notifications {
 const val CALL_ID=9712
 fun channels(context:Context){val manager=context.getSystemService(NotificationManager::class.java)
  manager.createNotificationChannel(NotificationChannel("addis_messages_v1","Private messages",NotificationManager.IMPORTANCE_DEFAULT).apply{description="Privacy-safe message alerts";lockscreenVisibility=Notification.VISIBILITY_PRIVATE})
  manager.createNotificationChannel(NotificationChannel("addis_calls_v1","Incoming calls",NotificationManager.IMPORTANCE_HIGH).apply{description="Private incoming audio calls";setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());enableVibration(true);lockscreenVisibility=Notification.VISIBILITY_PRIVATE})
  manager.createNotificationChannel(NotificationChannel("addis_ongoing_calls","Active calls",NotificationManager.IMPORTANCE_LOW))
 }
 fun activity(context:Context,answer:Boolean=false):PendingIntent=PendingIntent.getActivity(context,if(answer)22 else 21,Intent(context,AddisCallActivity::class.java).putExtra("answer",answer).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
 fun call(context:Context,incoming:Boolean,preparing:Boolean=false):Notification {
  channels(context);val end=PendingIntent.getService(context,23,Intent(context,AddisCallService::class.java).putExtra("action","end"),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  val builder=NotificationCompat.Builder(context,if(incoming)"addis_calls_v1"else"addis_ongoing_calls").setSmallIcon(R.drawable.addis_notification).setContentTitle("Addis Psychology").setContentText(if(preparing)"Checking a private call…"else if(incoming)"Incoming private call"else"Private audio call").setContentIntent(activity(context)).setCategory(NotificationCompat.CATEGORY_CALL).setOngoing(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
  if(!preparing){val person=Person.Builder().setName("Private call").setImportant(true).build();builder.setStyle(if(incoming)NotificationCompat.CallStyle.forIncomingCall(person,end,activity(context,true))else NotificationCompat.CallStyle.forOngoingCall(person,end))}
  if(incoming&&(Build.VERSION.SDK_INT<34||context.getSystemService(NotificationManager::class.java).canUseFullScreenIntent()))builder.setFullScreenIntent(activity(context),true)
  return builder.build().apply{if(incoming)flags=flags or Notification.FLAG_INSISTENT}
 }
 fun cancelCall(context:Context){context.getSystemService(NotificationManager::class.java).cancel(CALL_ID)}
 fun message(context:Context,data:Map<String,String>){
  val engine=CallEngine.get(context);if(data["recipient"]!=engine.store.user()||engine.store.seen(data["eventId"]?:return))return
  val conversation=data["conversationId"]
  if(engine.foreground&&conversation!=null&&engine.viewedConversation==conversation)return
  channels(context);val path=if(conversation!=null)"/native/chat/$conversation"else data["path"]?:"/chat"
  val launch=context.packageManager.getLaunchIntentForPackage(context.packageName)!!.putExtra("addis_path",path).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
  val number=(data["eventId"]?:"message").hashCode();val pending=PendingIntent.getActivity(context,number,launch,PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  val publicVersion=NotificationCompat.Builder(context,"addis_messages_v1").setSmallIcon(R.drawable.addis_notification).setContentTitle("Addis Psychology").setContentText("New notification").build()
  val notification=NotificationCompat.Builder(context,"addis_messages_v1").setSmallIcon(R.drawable.addis_notification).setContentTitle("Addis Psychology").setContentText("You have a new message.").setContentIntent(pending).setAutoCancel(true).setSilent(engine.view().optJSONObject("call")?.optString("state")?.let{it!="ended"}?:false).setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setPublicVersion(publicVersion).build()
  try{context.getSystemService(NotificationManager::class.java).notify(number,notification)}catch(_:SecurityException){}
  AddisNativeModule.emit("notification",mapOf("path" to path,"foreground" to engine.foreground.toString()))
 }
}
class AddisMessagingService:FirebaseMessagingService(){
 override fun onNewToken(token:String){DeviceWorker.enqueue(this);AddisNativeModule.emit("tokenChanged",emptyMap())}
 override fun onMessageReceived(message:RemoteMessage){val data=message.data;val engine=CallEngine.get(this);if(engine.store.user()!=data["recipient"])return
  if(data["type"]=="call"){
   val id=data["callId"]?:return;if(!Regex("[a-fA-F0-9-]{36}").matches(id))return
   val valid=try{java.time.OffsetDateTime.parse(data["expiresAt"]).toInstant().toEpochMilli()>System.currentTimeMillis()}catch(_:Exception){false}
   val existing=engine.view().optJSONObject("call");if(existing!=null&&existing.optString("state")!="ended"){if(existing.optString("id")==id)engine.invitation(id);return};if(data["state"]=="ringing"&&valid){try{ContextCompat.startForegroundService(this,Intent(this,AddisCallService::class.java).putExtra("mode","prepare"));engine.invitation(id)}catch(_:Exception){Notifications.cancelCall(this)}}else if(engine.view().optJSONObject("call")?.optString("id")==id)engine.invitation(id)
  }else if(data["type"]=="message")Notifications.message(this,data)
 }
}
class DeviceWorker(context:Context,parameters:WorkerParameters):Worker(context,parameters){
 companion object{fun enqueue(context:Context){WorkManager.getInstance(context).enqueueUniqueWork("addis-register-device",ExistingWorkPolicy.REPLACE,OneTimeWorkRequestBuilder<DeviceWorker>().setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).setBackoffCriteria(BackoffPolicy.EXPONENTIAL,30,TimeUnit.SECONDS).build())}}
 override fun doWork():Result {val store=NativeStore(applicationContext);if(!store.notificationsEnabled())return Result.success();return try{val token=Tasks.await(FirebaseMessaging.getInstance().token,12,TimeUnit.SECONDS);store.api("/api/mobile/devices",JSONObject().put("installation",store.installation).put("token",token).put("enabled",true));Result.success()}catch(_:Exception){if(runAttemptCount<5)Result.retry()else Result.failure()}}
}
class AddisCallService:Service(){
 private val handler=Handler(Looper.getMainLooper());private var tone:ToneGenerator?=null;private var mode=""
 private val ring=object:Runnable{override fun run(){if(mode=="outgoing"){try{tone?.startTone(ToneGenerator.TONE_SUP_RINGTONE,700)}catch(_:Exception){};handler.postDelayed(this,4000)}}}
 override fun onBind(intent:Intent?)=null
 override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int {
  if(intent?.getStringExtra("action")=="end"){CallEngine.get(this).end();return START_NOT_STICKY}
  val next=intent?.getStringExtra("mode")?:"prepare";if(next!=mode){handler.removeCallbacksAndMessages(null);tone?.release();tone=null;mode=next}
  try{
   val notification=Notifications.call(this,mode=="incoming",mode=="prepare")
   if(Build.VERSION.SDK_INT>=29)startForeground(Notifications.CALL_ID,notification,ServiceInfo.FOREGROUND_SERVICE_TYPE_PHONE_CALL or if(mode=="active"||mode=="outgoing")ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0)else startForeground(Notifications.CALL_ID,notification)
   if(mode=="outgoing"&&tone==null){tone=ToneGenerator(AudioManager.STREAM_VOICE_CALL,25);handler.post(ring)}
  }catch(_:Exception){CallEngine.get(this).end();stopSelf()};return START_NOT_STICKY
 }
 override fun onDestroy(){handler.removeCallbacksAndMessages(null);tone?.release();stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy()}
}
class AddisConnectionService:ConnectionService(){
 override fun onCreateIncomingConnection(account:PhoneAccountHandle?,request:ConnectionRequest?)=make(true)
 override fun onCreateOutgoingConnection(account:PhoneAccountHandle?,request:ConnectionRequest?)=make(false)
 private fun make(incoming:Boolean):Connection {
  val engine=CallEngine.get(this)
  return object:Connection(){
   init{connectionProperties=PROPERTY_SELF_MANAGED;connectionCapabilities=CAPABILITY_MUTE or CAPABILITY_HOLD or CAPABILITY_SUPPORT_HOLD;setAudioModeIsVoip(true);setCallerDisplayName("Private call",TelecomManager.PRESENTATION_ALLOWED);setAddress(Uri.fromParts("addis","private",null),TelecomManager.PRESENTATION_ALLOWED);if(incoming)setRinging()else setDialing()}
   override fun onAnswer(){startActivity(Intent(this@AddisConnectionService,AddisCallActivity::class.java).putExtra("answer",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))}
   override fun onHold(){engine.hold(true)}
   override fun onUnhold(){engine.hold(false)}
   override fun onReject(){engine.end()}
   override fun onDisconnect(){engine.end()}
  }.also{engine.connection=it}
 }
 override fun onCreateIncomingConnectionFailed(account:PhoneAccountHandle?,request:ConnectionRequest?){CallEngine.get(this).end()}
 override fun onCreateOutgoingConnectionFailed(account:PhoneAccountHandle?,request:ConnectionRequest?){CallEngine.get(this).end()}
}
