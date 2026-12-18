# WebRTC calls Java classes and @CalledByNative members through JNI. The Maven
# AAR does not ship consumer rules, so preserve those names in release builds.
-keep class org.webrtc.** { *; }
