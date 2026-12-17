# Firebase

The project is [Addis Psychology Platform](https://console.firebase.google.com/project/addis-psychology-platform/overview),
created under `addispsychology@gmail.com`.

- Project ID: `addis-psychology-platform`
- Project number: `331166520525`
- Web app: `Addis Psychology Web`
- Web app ID: `1:331166520525:web:a89e2a37ad6a3304934584`
- Android package: `com.addispsychology.app`
- Android app ID: `1:331166520525:android:6429087c4711f920934584`

Firebase is activated and the web app is registered. Its six public variables
are configured in `.env.local` and in the existing Vercel project's Production,
Preview, and Development environments. They take effect in a deployed website
after the next build and deployment.

The Android app's configuration is in the ignored
`mobile/google-services.json` file. The existing Expo `mobile/app.config.js`
detects this file and supplies it as `android.googleServicesFile` for the next
native build. Download a fresh copy from the project root when setting up a
new checkout:

```powershell
npx -y firebase-tools@latest apps:sdkconfig ANDROID 1:331166520525:android:6429087c4711f920934584 --project addis-psychology-platform --out mobile/google-services.json
```

The Next.js web app includes the modular Firebase JavaScript SDK. `FirebaseInit`
initializes it in the browser through `lib/firebase.ts`, which reuses a named app
across renders and development hot reloads. If the required public configuration
is missing, initialization is skipped so the rest of the app can still run.

Supabase continues to handle authentication, application data, and private files.
Vercel continues to host the app. This setup does not enable Firebase Analytics,
Firestore, Storage, or a second sign-in system. Add individual services when a
feature needs them; Supabase sessions do not grant access to Firebase services.

## Connect the project

Use the Firebase CLI from the `addis-psychology` directory:

```powershell
npx -y firebase-tools@latest login
npx -y firebase-tools@latest use <project-id>
npx -y firebase-tools@latest apps:list WEB --project <project-id>
npx -y firebase-tools@latest apps:sdkconfig WEB <app-id> --project <project-id>
```

The CLI project alias is recorded in `.firebaserc`. Copy only the returned web
configuration into these variables in `.env.local`, preserving existing settings:

| Web configuration | Environment variable |
| --- | --- |
| `apiKey` | `NEXT_PUBLIC_FIREBASE_API_KEY` |
| `authDomain` | `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` |
| `projectId` | `NEXT_PUBLIC_FIREBASE_PROJECT_ID` |
| `storageBucket` | `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` |
| `messagingSenderId` | `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` |
| `appId` | `NEXT_PUBLIC_FIREBASE_APP_ID` |

These values identify the web app and are public. Never put a service account or
Admin SDK private key in `NEXT_PUBLIC_` variables. Server administration requires
separate server-only credentials; a Firebase CLI login is not a production
server credential.

The Android notification worker in `lib/mobile-push.ts` uses the separate
`FIREBASE_SERVICE_ACCOUNT_JSON` server variable. Its service account and the
Android app's `google-services.json` must belong to the same Firebase project.
Neither credential is supplied by the web SDK configuration. Keep service
account JSON out of source control and browser code.

Keep the same public variables in Vercel when refreshing configuration.
Next.js embeds public environment variables during the build, so changing them
requires rebuilding and deploying. Restart the local dev server after editing
`.env.local`.

## Use the SDK

Call `getFirebaseApp()` from browser code when initializing an individual Firebase
service. It returns `null` on the server or when configuration is incomplete.
No database rules or Hosting deployment are configured by `firebase.json` yet.
The Android notification worker uses the dedicated service account
`addis-push-sender@addis-psychology-platform.iam.gserviceaccount.com` with only
the `roles/firebasecloudmessaging.admin` project role. Its approved private
credential is stored as `FIREBASE_SERVICE_ACCOUNT_JSON` in the ignored
`.env.local` file and as a sensitive variable in Vercel Production. Preview
deployments do not receive this server credential. The next production
deployment and a native Android build are required before testing real device
notifications.

Reference: [Firebase web setup](https://firebase.google.com/docs/web/setup).
