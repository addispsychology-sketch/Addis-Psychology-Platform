# WebRTC calls Java classes and @CalledByNative members through JNI. The Maven
# AAR does not ship consumer rules, so preserve those names in release builds.
-keep class org.webrtc.** { *; }

# Room creates WorkManager's generated database through a no-argument
# constructor. R8 full mode otherwise removes that constructor at startup.
-keep class androidx.work.impl.WorkDatabase_Impl { public <init>(); }

# WorkManager also constructs our token-registration worker by reflection.
-keep class expo.modules.addisnative.DeviceWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
