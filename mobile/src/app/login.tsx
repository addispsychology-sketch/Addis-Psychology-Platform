import { useEffect, useRef, useState } from "react";
import { AppState, Text, TextInput, Linking } from "react-native";
import { router } from "expo-router";
import * as Crypto from "expo-crypto";
import { Screen, Action, Notice, styles } from "../components/Screen";
import { supabase, API } from "../lib/session";
import { useAuth } from "../lib/Auth";
export default function Login() {
  const { session } = useAuth();
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState(""),
    [create, setCreate] = useState(false),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [otp, setOtp] = useState(""),
    [confirm, setConfirm] = useState(false);
  const pending = useRef<{ id: string; verifier: string } | null>(null);
  useEffect(() => {
    if (session) router.replace("/");
  }, [session]);
  const checkTelegram = async () => {
    if (!pending.current) return;
    try {
      const response = await fetch(API + "/api/mobile/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pending.current),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (data.pending) {
        setNotice(
          "Approve the sign-in in Telegram, then return here and tap “Check Telegram sign-in”.",
        );
        return;
      }
      pending.current = null;
      const result = await supabase.auth.setSession(data.session);
      if (result.error) throw result.error;
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not finish Telegram sign-in.",
      );
    }
  };
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void checkTelegram();
    });
    return () => listener.remove();
  }, []);
  const submit = async () => {
    setBusy(true);
    try {
      if (confirm) {
        const { error } = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: otp,
          type: "signup",
        });
        if (error) throw error;
      } else if (create) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: name.trim() } },
        });
        if (error) throw error;
        if (!data.session) {
          setConfirm(true);
          setNotice(
            "Enter the email verification code. Check Spam or Junk too.",
          );
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen
      title={create ? "A little room for you." : "Welcome back."}
      subtitle="Use your existing Addis account. Your conversations and wallet stay with you."
    >
      {create && !confirm && (
        <TextInput
          style={styles.input}
          placeholder="Your name"
          placeholderTextColor="#b4ccc4"
          value={name}
          onChangeText={setName}
          autoComplete="name"
        />
      )}
      <TextInput
        style={styles.input}
        placeholder="Email address"
        placeholderTextColor="#b4ccc4"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        editable={!confirm}
      />
      {confirm ? (
        <TextInput
          style={styles.input}
          placeholder="Verification code"
          placeholderTextColor="#b4ccc4"
          value={otp}
          onChangeText={setOtp}
          keyboardType="number-pad"
          autoComplete="one-time-code"
        />
      ) : (
        <TextInput
          style={styles.input}
          placeholder="Password"
          placeholderTextColor="#b4ccc4"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={create ? "new-password" : "current-password"}
        />
      )}
      <Action
        label={
          busy
            ? "One moment…"
            : confirm
              ? "Confirm email"
              : create
                ? "Create account"
                : "Sign in"
        }
        disabled={busy}
        onPress={() => void submit()}
      />
      <Action
        secondary
        label={create ? "I already have an account" : "Create an account"}
        onPress={() => {
          setCreate(!create);
          setConfirm(false);
          setNotice("");
        }}
      />
      <Action
        secondary
        disabled={busy}
        label="Continue with Telegram"
        onPress={() => {
          void (async () => {
            try {
              const verifier = Array.from(Crypto.getRandomBytes(32), (v) =>
                v.toString(16).padStart(2, "0"),
              ).join("");
              const challenge = await Crypto.digestStringAsync(
                Crypto.CryptoDigestAlgorithm.SHA256,
                verifier,
              );
              const response = await fetch(API + "/api/mobile/telegram", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ challenge }),
              });
              const data = await response.json();
              if (!response.ok) throw new Error(data.error);
              pending.current = { id: data.id, verifier };
              await Linking.openURL(data.url);
              setNotice(
                "Approve your sign-in inside Telegram, then return here.",
              );
            } catch (error) {
              setNotice(
                error instanceof Error
                  ? error.message
                  : "Telegram sign-in unavailable.",
              );
            }
          })();
        }}
      />
      <Action
        secondary
        label="Check Telegram sign-in"
        onPress={() => void checkTelegram()}
      />
      <Notice text={notice} />
      <Text style={styles.small}>
        New accounts need email confirmation. Your therapist access is reviewed
        by Addis; creating an account does not grant therapist privileges.
      </Text>
    </Screen>
  );
}
