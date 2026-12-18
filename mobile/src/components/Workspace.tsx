import { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  AppState,
  BackHandler,
  Linking,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { router } from "expo-router";
import { useAuth } from "../lib/Auth";
import { API, SUPABASE_URL, microphone, supabase } from "../lib/session";
import Native from "../../modules/addis-native";
import { palette as p } from "../lib/theme";

// Core calls, auth and pushes are native. The authenticated web workspace keeps
// assessments, applications, editing, packages and both portals feature-complete.
export default function Workspace({ path }: { path: string }) {
  const { session, ready, setViewed, signOut } = useAuth();
  const web = useRef<WebView<object>>(null),
    canBack = useRef(false);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    if (session)
      web.current?.injectJavaScript(
        `window.dispatchEvent(new CustomEvent('addis-native-session',{detail:${JSON.stringify(session)}}));true;`,
      );
  }, [session]);
  useEffect(() => {
    const hardware = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canBack.current) {
        web.current?.goBack();
        return true;
      }
      return false;
    });
    const state = AppState.addEventListener("change", (value) => {
      web.current?.injectJavaScript(
        `window.addisNativeVisible=${value === "active" ? "true" : "false"};window.dispatchEvent(new Event('addis-native-visibility'));true;`,
      );
    });
    return () => {
      hardware.remove();
      state.remove();
      setViewed("");
    };
  }, [setViewed]);
  if (!ready) return <ActivityIndicator color={p.lime} />;
  if (!session)
    return (
      <View style={s.screen}>
        <Pressable onPress={() => router.replace("/login")}>
          <Text style={s.label}>Sign in to continue →</Text>
        </Pressable>
      </View>
    );
  const safePath =
    path.startsWith("/") && !path.startsWith("//") && !path.includes("\\")
      ? path
      : "/chat";
  const storageKey =
    "sb-" + new URL(SUPABASE_URL).hostname.split(".")[0] + "-auth-token";
  const injected = `try{localStorage.setItem(${JSON.stringify(storageKey)},${JSON.stringify(JSON.stringify(session))});window.addisNativeVisible=true;}catch(e){}true;`;
  const message = async (event: WebViewMessageEvent) => {
    if (
      !event.nativeEvent.url.startsWith(API + "/") ||
      event.nativeEvent.data.length > 32000
    )
      return;
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === "ready")
        web.current?.injectJavaScript(
          `window.dispatchEvent(new CustomEvent('addis-native-session',{detail:${JSON.stringify(session)}}));true;`,
        );
      else if (data.type === "authError")
        setError(
          "Your sign-in could not be restored. Please refresh or sign in again.",
        );
      else if (data.type === "viewed" && typeof data.conversation === "string")
        setViewed(data.conversation);
      else if (
        data.type === "call" &&
        typeof data.conversation === "string" &&
        /^[a-f0-9-]{36}$/i.test(data.conversation)
      ) {
        await microphone();
        await Native.call(data.conversation);
      } else if (
        data.type === "session" &&
        data.session?.user?.id === session.user.id &&
        data.session.access_token !== session.access_token &&
        (data.session.expires_at || 0) >= (session.expires_at || 0)
      ) {
        const { error } = await supabase.auth.setSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        });
        if (error) throw error;
      } else if (data.type === "signedOut") {
        await signOut();
        router.replace("/login");
      }
    } catch {
      setError("Could not complete that action. Please retry.");
    }
  };
  return (
    <SafeAreaView style={s.screen} edges={["top", "bottom"]}>
      <View style={s.bar}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (canBack.current) web.current?.goBack();
            else router.back();
          }}
        >
          <Text style={s.label}>← Back</Text>
        </Pressable>
        <Pressable onPress={() => router.replace("/")}>
          <Text style={s.brand}>Addis Psychology</Text>
        </Pressable>
        {loading ? (
          <ActivityIndicator size="small" color={p.lime} />
        ) : (
          <Pressable onPress={() => web.current?.reload()}>
            <Text style={s.label}>↻</Text>
          </Pressable>
        )}
      </View>
      {error && (
        <Pressable onPress={() => setError("")}>
          <Text style={s.error}>{error} ×</Text>
        </Pressable>
      )}
      <WebView<object>
        ref={web}
        source={{ uri: API + safePath }}
        style={s.screen}
        originWhitelist={[API]}
        injectedJavaScriptBeforeContentLoaded={injected}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly
        javaScriptEnabled
        domStorageEnabled
        mixedContentMode="never"
        allowFileAccess={false}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        setSupportMultipleWindows
        onMessage={(event) => void message(event)}
        onLoadEnd={() => setLoading(false)}
        onLoadStart={() => setLoading(true)}
        onError={() => {
          setLoading(false);
          setError("Connection interrupted. Tap refresh to retry.");
        }}
        onNavigationStateChange={(state) => {
          canBack.current = state.canGoBack;
        }}
        onShouldStartLoadWithRequest={(request) => {
          if (
            request.url.startsWith(API + "/") ||
            request.url === "about:blank"
          )
            return true;
          if (/^https?:\/\//.test(request.url) || request.url.startsWith("tg:"))
            void Linking.openURL(request.url).catch(() =>
              setError("Could not open this link."),
            );
          return false;
        }}
        onOpenWindow={(event) => {
          const url = event.nativeEvent.targetUrl;
          if (url.startsWith(API + "/"))
            web.current?.injectJavaScript(
              `location.assign(${JSON.stringify(url)});true;`,
            );
          else if (url.startsWith("https://")) void Linking.openURL(url);
        }}
      />
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: p.background },
  bar: {
    height: 42,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: p.background,
  },
  label: { color: p.teal, fontWeight: "700", fontSize: 16 },
  brand: { color: p.ink, fontWeight: "700", fontSize: 13 },
  error: { padding: 12, color: p.danger, backgroundColor: p.surface },
});
