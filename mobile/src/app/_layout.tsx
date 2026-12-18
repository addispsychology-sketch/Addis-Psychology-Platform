import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AuthProvider, useAuth } from "../lib/Auth";
import Native from "../../modules/addis-native";
function Routes() {
  const { ready, session } = useAuth();
  const userId = session?.user.id;
  useEffect(() => {
    if (!ready || !userId) return;
    const open = (path: string) => {
      if (path.startsWith("/native/chat/"))
        router.push({
          pathname: "/chat/[id]",
          params: { id: path.split("/").pop()! },
        });
      else if (path.startsWith("/") && !path.startsWith("//"))
        router.push({ pathname: "/web", params: { path } });
    };
    void Native.pendingPath().then((path) => {
      if (path) open(path);
    });
    const event = Native.addListener("notification", (event) => {
      // Delivery can wake JS in the background. Only a user-tap event has no
      // foreground flag; consume its saved path once, including cold launches.
      if (event.foreground === undefined && event.path)
        void Native.pendingPath().then((path) => open(path || event.path));
    });
    return () => event.remove();
  }, [ready, userId]);
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: "#1f312e" },
          animation: "fade",
        }}
      />
    </>
  );
}
export default function Root() {
  return (
    <AuthProvider>
      <Routes />
    </AuthProvider>
  );
}
