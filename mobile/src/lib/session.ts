import { createClient } from "@supabase/supabase-js";
import Native from "../../modules/addis-native";
export const API =
  process.env.EXPO_PUBLIC_API_URL ||
  "https://addis-psychology-platform.vercel.app";
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || "";
export const PUBLIC_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY || "";
export const supabase = createClient(SUPABASE_URL, PUBLIC_KEY, {
  auth: {
    storageKey: "addis-mobile-session",
    storage: {
      getItem: () => Native.getSession(),
      setItem: (_key, value) => Native.setSession(value),
      removeItem: () => Native.setSession(null),
    },
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
export async function api(path: string, init: RequestInit = {}) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error("Please sign in first.");
  const headers = new Headers(init.headers);
  headers.set("Authorization", "Bearer " + session.access_token);
  if (init.body && typeof init.body === "string")
    headers.set("Content-Type", "application/json");
  const result = await fetch(API + path, { ...init, headers });
  const data = await result.json();
  if (!result.ok) throw new Error(data.error || "Please try again.");
  return data;
}
export async function microphone() {
  const { PermissionsAndroid } = await import("react-native");
  const status = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
  );
  if (status !== PermissionsAndroid.RESULTS.GRANTED)
    throw new Error("Allow microphone access to make a call.");
}
