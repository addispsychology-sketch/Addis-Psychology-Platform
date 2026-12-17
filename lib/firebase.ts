import { getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';

// Use direct references so Next.js includes these public values in the browser build.
const firebaseConfig: FirebaseOptions = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

/** Browser SDK only. Missing configuration leaves the existing app available. */
export function getFirebaseApp(): FirebaseApp | null {
  if (typeof window === 'undefined' || !isFirebaseConfigured) return null;

  // Reuse the named app across renders and development hot reloads.
  return getApps().find(app => app.name === 'addis-psychology-web')
    ?? initializeApp(firebaseConfig, 'addis-psychology-web');
}
