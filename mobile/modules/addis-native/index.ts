import { requireNativeModule } from "expo-modules-core";
type Subscription = { remove: () => void };
type Native = {
  configure: (base: string, url: string, key: string) => Promise<void>;
  getSession: () => Promise<string | null>;
  setSession: (session: string | null) => Promise<void>;
  installation: () => Promise<string>;
  getToken: () => Promise<string>;
  setVisible: (visible: boolean, conversation: string) => Promise<void>;
  call: (conversation: string) => Promise<void>;
  showCall: () => Promise<void>;
  endCall: () => Promise<void>;
  messageSound: () => Promise<void>;
  pendingPath: () => Promise<string | null>;
  getCall: () => Promise<string>;
  addListener: (
    name: string,
    listener: (event: Record<string, string>) => void,
  ) => Subscription;
};
export default requireNativeModule<Native>("AddisNative");
