import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { supabase } from "../../lib/session";
import { useAuth } from "../../lib/Auth";
import { Screen, Loading, Notice, Action } from "../../components/Screen";
export default function Conversation() {
  const { id } = useLocalSearchParams<{ id: string }>(),
    { session } = useAuth();
  const [error, setError] = useState("");
  const userId = session?.user.id;
  useEffect(() => {
    let alive = true;
    if (!userId || !id) return;
    void supabase
      .from("conversations")
      .select("client_id,therapist_id")
      .eq("id", id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        if (error || !data) {
          setError("This conversation is unavailable.");
          return;
        }
        router.replace({
          pathname: "/web",
          params: {
            path:
              data.client_id === userId
                ? "/chat?therapist=" + data.therapist_id
                : "/portal?conversation=" + id,
          },
        });
      });
    return () => {
      alive = false;
    };
  }, [id, userId]);
  return (
    <Screen title="Your private conversation.">
      {error ? (
        <>
          <Notice text={error} />
          <Action
            label="Back to your space"
            onPress={() => router.replace("/")}
          />
        </>
      ) : (
        <Loading />
      )}
    </Screen>
  );
}
