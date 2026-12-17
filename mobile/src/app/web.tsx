import { useLocalSearchParams } from "expo-router";
import Workspace from "../components/Workspace";
export default function WebWorkspace() {
  const { path } = useLocalSearchParams<{ path: string }>();
  return <Workspace key={path || "/chat"} path={path || "/chat"} />;
}
