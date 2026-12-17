import { router } from "expo-router";
import { Text, Linking } from "react-native";
import { Screen, Action, Notice, styles } from "../components/Screen";
import { useAuth } from "../lib/Auth";
export default function Settings() {
  const { session, notice, enableNotifications, signOut } = useAuth();
  return (
    <Screen
      title="Your account."
      subtitle="The same Addis identity, wherever you feel comfortable."
    >
      <Text style={styles.cardTitle}>
        {session?.user.user_metadata?.full_name || "Addis member"}
      </Text>
      <Action
        label="Profile, password & notification settings"
        onPress={() =>
          router.push({ pathname: "/web", params: { path: "/account" } })
        }
      />
      <Action
        secondary
        label="Enable private alerts"
        onPress={() => void enableNotifications()}
      />
      <Action
        secondary
        label="Android notification settings"
        onPress={() => void Linking.openSettings()}
      />
      <Notice text={notice} />
      <Text style={styles.small}>
        Device silent mode, notification permissions and battery restrictions
        can affect alerts. Android Force stop pauses delivery until you reopen
        the app.
      </Text>
      <Action
        secondary
        label="Sign out of this device"
        onPress={() => void signOut().then(() => router.replace("/login"))}
      />
      <Action
        secondary
        label="Back to your space"
        onPress={() => router.back()}
      />
    </Screen>
  );
}
