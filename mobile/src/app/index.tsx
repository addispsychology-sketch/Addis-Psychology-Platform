import { useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet, Animated } from "react-native";
import { router, Redirect } from "expo-router";
import {
  MessageCircle,
  Layers,
  Wallet,
  CalendarDays,
  ClipboardList,
  Phone,
} from "lucide-react-native";
import { Screen, Action, Notice, Loading, styles } from "../components/Screen";
import { palette as p } from "../lib/theme";
import { useAuth } from "../lib/Auth";
import Native from "../../modules/addis-native";
export default function Home() {
  const { session, ready, therapist, notice, enableNotifications } = useAuth();
  const [call, setCall] = useState<{
    label: string;
    call?: { state: string };
  } | null>(null);
  const [entrance] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(entrance, {
      toValue: 1,
      duration: 450,
      useNativeDriver: true,
    }).start();
    const event = Native.addListener("callState", (value) => {
      try {
        setCall(JSON.parse(value.state));
      } catch {}
    });
    void Native.getCall().then((value) => setCall(JSON.parse(value)));
    return () => event.remove();
  }, [entrance]);
  if (!ready)
    return (
      <Screen title="Addis Psychology">
        <Loading />
      </Screen>
    );
  if (!session) return <Redirect href="/login" />;
  const open = (path: string) =>
    router.push({ pathname: "/web", params: { path } });
  const features = [
    {
      label: therapist ? "Your care workspace" : "Room to talk",
      detail: therapist
        ? "Your clients, messages and assessments."
        : "Find your therapist and start a conversation.",
      icon: MessageCircle,
      path: therapist ? "/portal" : "/chat",
    },
    ...(therapist
      ? [
          {
            label: "Your earnings",
            detail: "Verified earnings and cashout requests.",
            icon: Wallet,
            path: "/portal?tab=wallet",
          },
        ]
      : [
          {
            label: "Care packages",
            detail: "Text, voice notes and live audio minutes.",
            icon: Layers,
            path: "/packages",
          },
          {
            label: "Your wallet",
            detail: "Credits, receipts and payment status.",
            icon: Wallet,
            path: "/wallet",
          },
        ]),
    {
      label: "Your bookings",
      detail: "Upcoming appointments and requests.",
      icon: CalendarDays,
      path: "/appointments",
    },
    {
      label: "A little clarity",
      detail: "Private check-ins, at your own pace.",
      icon: ClipboardList,
      path: "/assessments",
    },
  ];
  return (
    <Screen
      title={therapist ? "A little care, together." : "Your room to grow."}
      subtitle={
        therapist
          ? "A calm workspace for the people you support."
          : "A familiar space. The same conversations. A little closer."
      }
    >
      <Animated.View
        style={{
          opacity: entrance,
          transform: [
            {
              translateY: entrance.interpolate({
                inputRange: [0, 1],
                outputRange: [18, 0],
              }),
            },
          ],
        }}
      >
        {call?.call && call.call.state !== "ended" && (
          <Action
            label={"☎ " + call.label}
            onPress={() => void Native.showCall()}
          />
        )}
        <View style={s.welcome}>
          <Phone color={p.background} size={24} />
          <View style={{ flex: 1 }}>
            <Text style={s.welcomeTitle}>A voice beside you.</Text>
            <Text style={s.welcomeText}>
              Private calls, with your therapist. Live audio minutes stay
              separate from voice notes.
            </Text>
          </View>
        </View>
        {features.map((item) => (
          <Pressable
            key={item.path}
            accessibilityRole="button"
            onPress={() => open(item.path)}
            style={styles.card}
          >
            <View style={s.row}>
              <View style={s.icon}>
                <item.icon size={25} color={p.lime} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{item.label}</Text>
                <Text style={styles.small}>{item.detail}</Text>
              </View>
              <Text style={s.arrow}>↗</Text>
            </View>
          </Pressable>
        ))}
        <Action
          secondary
          label="Enable private call & message alerts"
          onPress={() => void enableNotifications()}
        />
        <Notice text={notice} />
        <Action
          secondary
          label="Your account & settings"
          onPress={() => router.push("/settings")}
        />
        <Text style={styles.small}>
          Notifications never show private message content. Calls are not
          recorded.
        </Text>
      </Animated.View>
    </Screen>
  );
}
const s = StyleSheet.create({
  welcome: {
    flexDirection: "row",
    gap: 16,
    padding: 23,
    borderRadius: 30,
    backgroundColor: p.lime,
    marginBottom: 25,
  },
  welcomeTitle: { fontSize: 21, fontWeight: "800", color: p.background },
  welcomeText: {
    fontSize: 14,
    lineHeight: 21,
    color: p.background,
    marginTop: 8,
  },
  row: { flexDirection: "row", gap: 15, alignItems: "center" },
  icon: { width: 45, alignItems: "center" },
  arrow: { fontSize: 26, color: p.teal },
});
