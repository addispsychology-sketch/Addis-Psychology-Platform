import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Image,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { palette as p } from "../lib/theme";
import type { ReactNode } from "react";
export function Screen({
  title,
  subtitle,
  children,
  scroll = true,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  scroll?: boolean;
}) {
  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {Array.from({ length: 45 }, (_, i) => (
          <View
            key={i}
            style={[
              styles.star,
              {
                left: ((i * 37 + 9) % 98) + "%",
                top: ((i * 61 + 7) % 97) + "%",
                opacity: i % 3 ? 0.25 : 0.6,
              },
            ]}
          />
        ))}
      </View>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Header title={title} subtitle={subtitle} />
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, { flex: 1 }]}>
          <Header title={title} subtitle={subtitle} />
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}
export function Header({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={styles.eyebrow}>ADDIS PSYCHOLOGY</Text>
        <Text style={styles.title}>{title}</Text>
        {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      </View>
      <Image
        source={require("../../assets/addis-mark.png")}
        style={styles.logo}
      />
    </View>
  );
}
export function Action({
  label,
  onPress,
  secondary = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.action,
        secondary && styles.secondary,
        disabled && { opacity: 0.45 },
      ]}
    >
      <Text style={[styles.actionText, secondary && { color: p.ink }]}>
        {label}
      </Text>
    </Pressable>
  );
}
export function Notice({ text }: { text: string }) {
  return text ? (
    <Text accessibilityLiveRegion="polite" style={styles.notice}>
      {text}
    </Text>
  ) : null;
}
export function Loading() {
  return <ActivityIndicator color={p.lime} style={{ margin: 30 }} />;
}
export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: p.background },
  content: { padding: 22, paddingBottom: 35 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 26,
  },
  brand: {},
  logo: { width: 67, height: 67 },
  eyebrow: {
    fontSize: 10,
    letterSpacing: 2,
    color: p.teal,
    fontWeight: "700",
    marginBottom: 10,
  },
  title: { fontSize: 32, fontWeight: "800", color: p.ink, letterSpacing: -1 },
  subtitle: { fontSize: 15, color: p.muted, lineHeight: 23, marginTop: 10 },
  star: {
    position: "absolute",
    width: 2,
    height: 2,
    borderRadius: 2,
    backgroundColor: p.teal,
  },
  action: {
    backgroundColor: p.lime,
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 30,
    alignItems: "center",
    marginVertical: 7,
  },
  actionText: { fontSize: 15, fontWeight: "800", color: p.background },
  secondary: {
    backgroundColor: p.surface,
    borderWidth: 1,
    borderColor: p.line,
  },
  notice: { color: p.teal, lineHeight: 22, marginVertical: 12 },
  input: {
    backgroundColor: p.surface,
    color: p.ink,
    borderRadius: 24,
    padding: 17,
    fontSize: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: p.line,
  },
  card: {
    backgroundColor: p.surface,
    borderRadius: 28,
    padding: 22,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: p.line,
  },
  cardTitle: { color: p.ink, fontWeight: "700", fontSize: 20 },
  small: { color: p.muted, fontSize: 13, lineHeight: 21, marginTop: 8 },
});
