# Addis Psychology Android source

**Source only.** The owner chose not to accept Google's Android SDK license on
17 December 2026. No APK/AAB has been compiled or signed. TypeScript, lint, Expo
configuration and web/backend tests do not verify native Kotlin compilation or
actual Android delivery. Do not describe this as a tested Android release.

## What is implemented

- Expo Router / React Native Android app for clients and approved therapists.
  Native sign-in, private notification handling and the audio-call engine surround
  the existing first-party web workspace, preserving its current UI and features.
  This first version is a hybrid app; the entire web UI has not been rewritten.
- Existing Supabase email/password accounts, signup verification and optional
  Telegram approval use the same identity, wallet, bookings and conversations.
  No Firebase Auth or duplicate user database. Therapist privileges come from the
  approved practitioner record, never a signup role field. Current minimum
  password length remains six characters. Email codes may arrive in Spam/Junk.
- Local Android Expo module: Android Keystore encrypted sessions, FCM, private
  notification channels, self-managed ConnectionService, phone-call/microphone
  foreground service, native call screen and WebRTC audio with the existing
  Turnix relay. There is no Twilio dependency or new paid call provider.
- Ringback, incoming ringtone, connected and hangup cues. Android controls silent
  mode and channel volume; the app does not change system volume. Website cues
  unlock after a user gesture and can be muted from the account settings.
- Data-only FCM payloads contain opaque identifiers and routing fields, never
  message text, names, assessment answers or payment documents. Lock-screen
  previews are generic. Opening a notification still requires a valid session
  and participant authorization. Sign-out clears the native session and attempts
  to unregister that installation.
- Foreground messaging uses the existing private realtime channels. Idle native
  and embedded web connections close when backgrounded; active calls keep only
  their required signaling connection and server-controlled metering heartbeat.
  History is paginated; the native history endpoint returns at most 50 messages.
  No background message polling, Firebase Analytics, Firestore or Firebase Storage.

## Configuration already connected locally

Package: `com.addispsychology.app`; Firebase project: `addis-psychology-platform`.
The ignored `google-services.json` is the Android configuration. The ignored
`.env.local` contains only the public API URL, Supabase URL and publishable key.
Use `.env.example` for a new checkout, and see [Firebase setup](../docs/firebase.md).
The Firebase service-account credential belongs only on the server in
`FIREBASE_SERVICE_ACCOUNT_JSON`. Never copy it, a Supabase service-role key or
Turnix secret into the app or an `EXPO_PUBLIC_` variable.

The Android push migration must be applied before `/api/mobile/devices` is used.
Registration is authenticated and service-mediated, capped at ten installations
per account. Queue jobs use leases, call-state checks and token pruning. Retries
use the same event ID so devices can suppress duplicates.

## Check source without accepting the Android SDK license

```powershell
npm ci
npm run typecheck
npm run lint
npx expo-doctor
```

These checks do not produce an installable app. Expo Go cannot test this custom
native call/FCM module. A later APK build requires an authorized Android SDK/tool
license setup, or a separately approved build environment. No cloud build was
started to bypass the owner's source-only choice. EAS development/preview APK
and production AAB profiles are provided in `eas.json` for that later stage.

## Required acceptance tests before distributing an APK

1. Compile the native module and resolve any Android/Kotlin API incompatibilities.
   Generate native folders through Expo prebuild; edit the local module/config
   plugins rather than generated `android/` files. Keep signing keys private and
   backed up; use a signed AAB and complete Play privacy/foreground-service and
   full-screen-call declarations before a store release.
2. Install a signed preview APK on the Samsung and a second Android device.
   Sign into two approved participant accounts; enable notification and microphone
   permissions. Test existing accounts, six-character signup, email verification,
   Telegram approval, sign-out and account switching.
3. Send text/voice messages with the recipient foregrounded in the same room,
   another room, backgrounded, swiped away and screen locked. Check generic
   previews, one sound per alert, navigation to the correct conversation and
   no delivery to a signed-out or different account. Test token rotation.
4. Test Android-to-Android and Android-to-website audio on Wi-Fi and mobile data:
   ring, answer, decline, cancel, mute, speaker/Bluetooth routing, hangup, screen
   lock, other phone calls, reconnection and credit exhaustion. Confirm audio is
   two-way, server billing pauses on disconnect, and microphone/foreground service
   indicators disappear after ending. Calls are not recorded.
5. Test notification denial, Do Not Disturb, Samsung battery restrictions, offline
   recipients, expired invitations and Android Force stop. Force stop blocks push
   until the user reopens the app; offline or OS-suppressed calls cannot be
   guaranteed to ring. Full-screen launch also depends on Android permission and
   Play eligibility. Keep a heads-up notification fallback.

FCM avoids constant idle connections, but messages, authentication, database work,
server invocations and relay traffic still consume their providers' quotas. The
existing free Turnix usage gate remains in place; zero usage or unlimited free
reliability is not promised.

Launcher asset: generated square transparent variant of the existing teal/lime
face-and-leaf mark, centered with padding for Android masks, using the built-in
image generation tool. The original mark remains the in-app/splash artwork.

At source review, npm reports seven moderate advisories in Expo fingerprint/glob
tooling and SVG selector dependencies. No high/critical mobile advisories were
reported. The suggested forced Expo downgrade is incompatible with SDK 58 and was
not applied. Recheck compatible upstream fixes before producing a release APK.
