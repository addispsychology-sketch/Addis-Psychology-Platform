package expo.modules.addisnative

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.UUID
import java.util.concurrent.TimeUnit

// Session credentials are encrypted by a non-exportable Android Keystore key.
class NativeStore(val context:Context) {
 private val prefs=context.getSharedPreferences("addis_native",Context.MODE_PRIVATE)
 val http=OkHttpClient.Builder().connectTimeout(10,TimeUnit.SECONDS).readTimeout(12,TimeUnit.SECONDS).build()
 val installation:String get(){val old=prefs.getString("installation",null);if(old!=null)return old;val id=UUID.randomUUID().toString();prefs.edit().putString("installation",id).commit();return id}
 val base:String get()=prefs.getString("base","https://addis-psychology-platform.vercel.app")!!
 val supabase:String get()=prefs.getString("supabase","")!!
 val publicKey:String get()=prefs.getString("public_key","")!!
 fun configure(base:String,supabase:String,key:String){require(base=="https://addis-psychology-platform.vercel.app");require(supabase.startsWith("https://")&&supabase.endsWith(".supabase.co"));prefs.edit().putString("base",base).putString("supabase",supabase).putString("public_key",key).apply()}
 private fun key():SecretKey {val store=KeyStore.getInstance("AndroidKeyStore");store.load(null);(store.getKey("addis_session_v1",null) as? SecretKey)?.let{return it};val gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");gen.init(KeyGenParameterSpec.Builder("addis_session_v1",KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());return gen.generateKey()}
 @Synchronized fun saveSession(value:String?){if(value==null){prefs.edit().remove("session").remove("notifications_user").remove("pending_path").commit();return};val cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key());prefs.edit().putString("session",Base64.encodeToString(cipher.iv+cipher.doFinal(value.toByteArray()),Base64.NO_WRAP)).commit()}
 fun enableNotifications(){prefs.edit().putString("notifications_user",user()).apply()}
 fun notificationsEnabled()=user()!=null&&prefs.getString("notifications_user",null)==user()
 @Synchronized fun session():String? = try {val raw=prefs.getString("session",null);if(raw==null)null else {val bytes=Base64.decode(raw,Base64.NO_WRAP);val cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,bytes.copyOfRange(0,12)));String(cipher.doFinal(bytes.copyOfRange(12,bytes.size)))}} catch(_:Exception){null}
 fun user():String?{return try{JSONObject(session()?:return null).optJSONObject("user")?.optString("id")}catch(_:Exception){null}}
 @Synchronized fun accessToken():String {
  var session=JSONObject(session()?:throw IllegalStateException("Sign in first."))
  if(session.optLong("expires_at")<System.currentTimeMillis()/1000+60){
   val request=Request.Builder().url("$supabase/auth/v1/token?grant_type=refresh_token").header("apikey",publicKey).post(JSONObject().put("refresh_token",session.getString("refresh_token")).toString().toRequestBody("application/json".toMediaType())).build()
   http.newCall(request).execute().use {response->if(!response.isSuccessful)throw IllegalStateException("Please sign in again.");session=JSONObject(response.body!!.string());session.put("expires_at",System.currentTimeMillis()/1000+session.getLong("expires_in"));saveSession(session.toString());AddisNativeModule.emit("sessionChanged",mapOf("session" to session.toString()))}
  };return session.getString("access_token")
 }
 fun api(path:String,body:JSONObject?=null,method:String=if(body==null)"GET" else "POST"):JSONObject {
  require(path.startsWith("/api/"));val builder=Request.Builder().url(base+path).header("Authorization","Bearer "+accessToken()).header("Cache-Control","no-store")
  if(method!="GET")builder.method(method,(body?:JSONObject()).toString().toRequestBody("application/json".toMediaType()))
  http.newCall(builder.build()).execute().use {response->val data=try{JSONObject(response.body?.string()?:"{}")}catch(_:Exception){JSONObject()};if(!response.isSuccessful)throw IllegalStateException(data.optString("error","Connection unavailable. Please retry."));return data}
 }
 fun seen(event:String):Boolean {val ids=prefs.getString("seen","")!!.split(',').filter{it.isNotEmpty()}.toMutableList();if(ids.contains(event))return true;ids.add(event);prefs.edit().putString("seen",ids.takeLast(200).joinToString(",")).apply();return false}
 fun pendingPath(path:String?=null):String? {if(path!=null)prefs.edit().putString("pending_path",path).apply();return prefs.getString("pending_path",null)}
 fun clearPath(){prefs.edit().remove("pending_path").apply()}
}
