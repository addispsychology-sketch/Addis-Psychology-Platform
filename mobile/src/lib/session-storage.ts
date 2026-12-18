export const SESSION_KEY = "addis-mobile-session";

type SessionStore = {
  getSession: () => Promise<string | null>;
  setSession: (value: string | null) => Promise<void>;
};
type AuxiliaryStore = {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
};

// Supabase also reads/writes user metadata and PKCE verifier keys. Those are
// separate records: their cleanup must never erase Android's actual session.
export function sessionStorage(native: SessionStore, auxiliary: AuxiliaryStore) {
  const auxiliaryKey = (key: string) => "addis-auth-" + key;
  return {
    getItem: (key: string) =>
      key === SESSION_KEY
        ? native.getSession()
        : auxiliary.getItemAsync(auxiliaryKey(key)),
    setItem: (key: string, value: string) =>
      key === SESSION_KEY
        ? native.setSession(value)
        : auxiliary.setItemAsync(auxiliaryKey(key), value),
    removeItem: (key: string) =>
      key === SESSION_KEY
        ? native.setSession(null)
        : auxiliary.deleteItemAsync(auxiliaryKey(key)),
  };
}
