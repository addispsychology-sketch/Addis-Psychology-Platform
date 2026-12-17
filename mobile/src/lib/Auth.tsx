import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import { AppState, PermissionsAndroid, Platform } from "react-native";
import type { Session } from "@supabase/supabase-js";
import { API, SUPABASE_URL, PUBLIC_KEY, api, supabase } from "./session";
import Native from "../../modules/addis-native";
type Auth = {
  session: Session | null;
  ready: boolean;
  therapist: number | null;
  notice: string;
  setViewed: (room: string) => void;
  enableNotifications: () => Promise<void>;
  signOut: () => Promise<void>;
};
const Context = createContext<Auth | null>(null);
export const useAuth = () => useContext(Context)!;
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null),
    [ready, setReady] = useState(false),
    [role, setRole] = useState<{ user: string; id: number | null } | null>(
      null,
    ),
    [notice, setNotice] = useState("");
  const viewed = useRef("");
  const userId = session?.user.id,
    therapist = role?.user === userId ? (role?.id ?? null) : null;
  useEffect(() => {
    let alive = true;
    void Native.configure(API, SUPABASE_URL, PUBLIC_KEY)
      .then(() => supabase.auth.getSession())
      .then(({ data }) => {
        if (alive) {
          setSession(data.session);
          setReady(true);
        }
      })
      .catch(() => {
        if (alive) {
          setNotice("Could not restore your sign-in. Please sign in again.");
          setReady(true);
        }
      });
    const { data } = supabase.auth.onAuthStateChange((_event, current) => {
      if (alive) setSession(current);
    });
    const appState = AppState.addEventListener("change", (state) => {
      const visible = state === "active";
      if (visible) supabase.auth.startAutoRefresh();
      else supabase.auth.stopAutoRefresh();
      void Native.setVisible(visible, viewed.current);
    });
    const authEvent = Native.addListener("sessionChanged", (event) => {
      try {
        const value = JSON.parse(event.session);
        void supabase.auth.setSession({
          access_token: value.access_token,
          refresh_token: value.refresh_token,
        });
      } catch {}
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
      appState.remove();
      authEvent.remove();
    };
  }, []);
  useEffect(() => {
    let alive = true;
    if (!userId) return;
    void supabase
      .from("practitioners")
      .select("id")
      .eq("user_id", userId)
      .eq("approved", true)
      .maybeSingle()
      .then(({ data }) => {
        if (alive) setRole({ user: userId, id: data?.id ?? null });
      });
    void Native.setVisible(AppState.currentState === "active", viewed.current);
    return () => {
      alive = false;
    };
  }, [userId]);
  const enableNotifications = async () => {
    try {
      if (Platform.OS === "android" && Number(Platform.Version) >= 33) {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          setNotice(
            "Notifications are off. You can enable them later in Android settings.",
          );
          return;
        }
      }
      const token = await Native.getToken();
      await api("/api/mobile/devices", {
        method: "POST",
        body: JSON.stringify({
          installation: await Native.installation(),
          token,
          enabled: true,
        }),
      });
      setNotice("Private call and message notifications are enabled.");
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Notifications are awaiting setup.",
      );
    }
  };
  const setViewed = useCallback((room: string) => {
    viewed.current = room;
    void Native.setVisible(AppState.currentState === "active", room);
  }, []);
  const signOut = async () => {
    await Native.endCall();
    try {
      await api("/api/mobile/devices", {
        method: "DELETE",
        body: JSON.stringify({ installation: await Native.installation() }),
      });
    } catch {}
    await supabase.auth.signOut({ scope: "local" });
    setSession(null);
    setRole(null);
  };
  return (
    <Context.Provider
      value={{
        session,
        ready,
        therapist,
        notice,
        setViewed,
        enableNotifications,
        signOut,
      }}
    >
      {children}
    </Context.Provider>
  );
}
