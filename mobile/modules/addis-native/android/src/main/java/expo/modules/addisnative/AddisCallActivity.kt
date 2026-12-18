package expo.modules.addisnative

import android.Manifest
import android.app.Activity
import android.os.Bundle
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.*
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

class AddisCallActivity:Activity(){
 companion object{var current:AddisCallActivity?=null}
 private val engine get()=CallEngine.get(this)
 private lateinit var status:TextView;private lateinit var time:TextView;private lateinit var name:TextView;private lateinit var answer:Button;private lateinit var mute:Button;private lateinit var speaker:Button;private lateinit var end:Button
 private var loud=false;private var started=0L;private val handler=android.os.Handler(android.os.Looper.getMainLooper())
 private fun dp(value:Int)=(value*resources.displayMetrics.density).toInt()
 private val tick=object:Runnable{override fun run(){render();handler.postDelayed(this,500)}}
 override fun onCreate(saved:Bundle?){super.onCreate(saved);current=this;setShowWhenLocked(true);setTurnScreenOn(true);window.statusBarColor=Color.rgb(31,49,46);window.navigationBarColor=Color.rgb(31,49,46)
  val root=FrameLayout(this);root.addView(Stars(this),FrameLayout.LayoutParams(-1,-1));val scroll=ScrollView(this).apply{isFillViewport=true};root.addView(scroll,FrameLayout.LayoutParams(-1,-1));val content=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER;setPadding(dp(24),dp(20),dp(24),dp(28))};scroll.addView(content,FrameLayout.LayoutParams(-1,-2));setContentView(root)
  fun text(value:String,size:Float,color:Int=Color.rgb(238,249,231))=TextView(this).apply{text=value;textSize=size;setTextColor(color);gravity=Gravity.CENTER;setPadding(0,dp(8),0,dp(8))}
  content.addView(text("ADDIS PSYCHOLOGY",14f,Color.rgb(80,230,206)));content.addView(ImageView(this).apply{setImageResource(R.drawable.addis_mark);scaleType=ImageView.ScaleType.FIT_CENTER;contentDescription="Addis Psychology"},LinearLayout.LayoutParams(dp(110),dp(110)).apply{bottomMargin=dp(16);topMargin=dp(20)})
  name=text("A voice beside you.",28f);content.addView(name);status=text("Preparing your private call…",17f);content.addView(status);time=text("",17f,Color.rgb(177,255,86));content.addView(time)
  fun button(label:String,color:Int,onClick:()->Unit)=Button(this).apply{text=label;isAllCaps=false;textSize=17f;setTextColor(Color.rgb(25,40,36));background=GradientDrawable().apply{setColor(color);cornerRadius=80f};setOnClickListener{onClick()}}
  answer=button("Answer",Color.rgb(177,255,86)){requestAnswer()};content.addView(answer,LinearLayout.LayoutParams(-1,dp(58)).apply{topMargin=dp(24);bottomMargin=dp(16)})
  val controls=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL};mute=button("Mute",Color.rgb(80,230,206)){engine.mute()};speaker=button("Speaker",Color.rgb(80,230,206)){loud=!loud;engine.speaker(loud);render()};controls.addView(mute,LinearLayout.LayoutParams(0,dp(56),1f).apply{marginEnd=dp(8)});controls.addView(speaker,LinearLayout.LayoutParams(0,dp(56),1f).apply{marginStart=dp(8)});content.addView(controls)
  end=button("End call",Color.rgb(255,150,140)){val info=engine.view().optJSONObject("call");if(info==null){engine.end();finish()}else if(info.optString("state")=="ended")finish()else engine.end()};content.addView(end,LinearLayout.LayoutParams(-1,dp(58)).apply{topMargin=dp(18)});content.addView(text("Private audio · calls are not recorded",12f));render();if(intent.getBooleanExtra("answer",false))requestAnswer()
 }
 private fun requestAnswer(){if(ContextCompat.checkSelfPermission(this,Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)engine.answer()else ActivityCompat.requestPermissions(this,arrayOf(Manifest.permission.RECORD_AUDIO),42)}
 override fun onRequestPermissionsResult(code:Int,permissions:Array<out String>,grants:IntArray){super.onRequestPermissionsResult(code,permissions,grants);if(code==42){if(grants.firstOrNull()==PackageManager.PERMISSION_GRANTED)engine.answer()else engine.end()}}
 override fun onNewIntent(intent:Intent){super.onNewIntent(intent);setIntent(intent);if(intent.getBooleanExtra("answer",false))requestAnswer()}
 override fun onResume(){super.onResume();current=this;handler.post(tick)}
 override fun onPause(){handler.removeCallbacks(tick);super.onPause()}
 override fun onDestroy(){if(current===this)current=null;handler.removeCallbacks(tick);super.onDestroy()}
 fun render(){if(!::status.isInitialized)return;val view=engine.view();val call=view.optJSONObject("call");val active=call!=null&&call.optString("state")!="ended";val connected=view.optBoolean("connected");status.text=view.optString("label").ifEmpty{"Preparing your private call…"};name.text=if(connected)"Right here, with you."else if(view.optBoolean("incoming"))"A voice on the other end."else if(active)"Making a connection."else"Until next time."
  if(connected&&started==0L)started=System.currentTimeMillis()-(call?.optInt("billedSeconds",0)?:0)*1000L;val seconds=if(started>0)(System.currentTimeMillis()-started)/1000 else 0;time.text=if(connected)"${seconds/60}:${(seconds%60).toString().padStart(2,'0')} · ${call?.optInt("remainingSeconds",0)?.div(60)} min remaining"else""
  answer.visibility=if(view.optBoolean("incoming"))View.VISIBLE else View.GONE;mute.isEnabled=connected;speaker.isEnabled=connected;mute.text=if(view.optBoolean("muted"))"Unmute"else"Mute";speaker.text=if(loud)"Earpiece"else"Speaker";end.text=if(active)"End call"else"Close"
 }
 private class Stars(context:android.content.Context):View(context){private val paint=Paint(3);override fun onDraw(canvas:Canvas){canvas.drawColor(Color.rgb(31,49,46));paint.color=Color.argb(70,80,230,206);for(i in 0..70){val x=((i*127L+31)%997)/997f*width;val y=((i*233L+73)%991)/991f*height;canvas.drawCircle(x,y,if(i%5==0)2.2f else 1f,paint)};paint.color=Color.argb(25,177,255,86);canvas.drawCircle(width*.5f,height*.4f,width*.42f,paint)}}
}
