# Addis Psychology Android app

The owner authorized Google's Android SDK license and local compilation on
18 December 2026. This is a preview app for device testing, not a Play Store
release. Source checks, APK signing and an app launch do not establish that
locked-screen push delivery or two-way audio have passed the device tests below.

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

## Source checks

```powershell
npm ci
npm run typecheck
npm run lint
npx expo-doctor
```

Expo Go cannot test this custom native call/FCM module. EAS development/preview
APK and production AAB profiles are provided in `eas.json`; the local release
builder is described below. Both paths require the applicable SDK licenses.

## Signed local preview APK

Requires Node dependencies, JDK 17, Android SDK platform/build tools required by
the generated project, NDK 27.1.12297006 and CMake 3.22.1. Generate native folders
with `npx expo prebuild --platform android --no-install --no-clean`; do not edit generated
Android files. Firebase configuration and public mobile environment variables
must be supplied before prebuild.
SDK 58 recreates native folders by default. `--no-clean` preserves local build
caches when applying config/version updates; use a clean prebuild deliberately
when changing native dependencies or investigating generated-project drift.

Run `./scripts/build-release.ps1` from PowerShell. It uses the repository's
ignored `.local-tools` JDK, SDK and Gradle 9.4.1 when available; `JAVA_HOME`,
`ANDROID_HOME`, `-Sdk` and `-SigningCredentials` can select an existing setup.
The private credentials JSON has `keystore`, `password` and `alias` fields;
the release alias is `addis-psychology`. Never commit this file or the keystore.
The Gradle plugin refuses release tasks without the signing environment.

On Windows, `.local-tools/ninja-1.13.2/ninja.exe` enables the checked-in Gradle
initialization script. Use the official `ninja-build/ninja` v1.13.2 Windows
archive, SHA-256
`07fc8261b42b20e71d1720b39068c2e14ffcee6396b76fb7a795fb460b78dc65`.
This supports long paths and preserves C++ linker mode when CMake shortens the
compiler filename in an SDK path containing spaces. It does not patch dependencies
or the SDK. Use one consistent, real workspace path throughout a build.

The default APK includes `arm64-v8a` and `x86_64`, for Android 9 or newer.
The builder verifies the APK signature against the release keystore and writes
`artifacts/android/Addis-Psychology-<version>.apk`, its public signing certificate,
and `release.json` containing checksums and ABI information. These generated
artifacts are ignored by Git. Keep a separate private backup of the signing key
and password; losing them prevents compatible updates to installed APKs.

For BlueStacks, use a 64-bit Android 9 or newer instance and its **Install APK**
button, or drag the APK onto the player. Sign in with an existing Supabase
account or create an account; approved therapists retain their existing role.
Enable private alerts in the app, grant microphone permission when calling, and
allow microphone access in Windows/BlueStacks. The Android instance must be
running to receive notifications. Closing BlueStacks itself is different from
closing the Android app; it stops the entire virtual phone.

Version 1.0.1 was installed over 1.0.0 on BlueStacks Pie64 (Android 9).
Two launches reached the sign-in screen without the previous fatal startup
exception. Room's generated WorkManager database constructor is explicitly kept
in optimized releases, along with the token-registration worker constructor.
Supabase auxiliary keys use separate encrypted storage; their removal cannot
erase the main native session. The storage regression test covers that behavior.
The emulator reported outdated Google Play services, which must be updated for
FCM testing. Phone, authenticated-session and two-device call checks remain part
of the acceptance checklist below unless recorded separately in release artifacts.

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
