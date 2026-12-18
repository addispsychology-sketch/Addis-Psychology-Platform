package expo.modules.addisnative

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import expo.modules.kotlin.Promise
import android.content.Intent

class AddisNativeModule:Module(){
 companion object {private var current:AddisNativeModule?=null;fun emit(event:String,data:Map<String,Any?>){try{current?.sendEvent(event,data)}catch(_:Exception){}}}
 private fun engine()=CallEngine.get(appContext.reactContext?:throw IllegalStateException("App unavailable"))
 override fun definition()=ModuleDefinition {
  Name("AddisNative")
  Events("callState","sessionChanged","notification","tokenChanged")
  OnCreate {current=this@AddisNativeModule}
  OnDestroy {current=null}
  AsyncFunction("configure") {base:String,url:String,key:String->engine().store.configure(base,url,key)}
  AsyncFunction("getSession") {engine().store.session()}
  AsyncFunction("setSession") {value:String?->engine().store.saveSession(value);if(value==null)engine().logout()}
  AsyncFunction("installation") {engine().store.installation}
  AsyncFunction("getToken") {promise:Promise->val context=appContext.reactContext!!;if(FirebaseApp.getApps(context).isEmpty()&&FirebaseApp.initializeApp(context)==null){promise.reject("FIREBASE_SETUP","Push notifications are awaiting Firebase setup.",null)}else FirebaseMessaging.getInstance().token.addOnSuccessListener{engine().store.enableNotifications();promise.resolve(it)}.addOnFailureListener{promise.reject("FCM_UNAVAILABLE","Could not register notifications.",null)}}
  AsyncFunction("setVisible") {visible:Boolean,conversation:String->engine().setVisible(visible,conversation)}
  AsyncFunction("call") {conversation:String->engine().start(conversation);openCall()}
  AsyncFunction("showCall") {openCall()}
  AsyncFunction("endCall") {engine().end()}
  AsyncFunction("messageSound") {engine().messageTone()}
  AsyncFunction("pendingPath") {val launch=appContext.currentActivity?.intent;val path=engine().store.pendingPath()?:launch?.getStringExtra("addis_path");launch?.removeExtra("addis_path");engine().store.clearPath();path}
  AsyncFunction("getCall") {engine().view().toString()}
  OnNewIntent {intent->intent.getStringExtra("addis_path")?.let{engine().store.pendingPath(it);emit("notification",mapOf("path" to it))}}
 }
 private fun openCall(){val context=appContext.reactContext!!;context.startActivity(Intent(context,AddisCallActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))}
}
