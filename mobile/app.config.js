/* global __dirname */
const fs = require("node:fs");
const path = require("node:path");
const firebase = fs.existsSync(path.join(__dirname, "google-services.json"));
module.exports = {
  name: "Addis Psychology",
  slug: "addis-psychology",
  version: "1.0.1",
  scheme: "addispsychology",
  platforms: ["android"],
  orientation: "portrait",
  userInterfaceStyle: "dark",
  icon: "./assets/addis-launcher.png",
  android: {
    versionCode: 2,
    package: "com.addispsychology.app",
    allowBackup: false,
    ...(firebase ? { googleServicesFile: "./google-services.json" } : {}),
    adaptiveIcon: {
      foregroundImage: "./assets/addis-launcher.png",
      backgroundColor: "#1f312e",
    },
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    ["expo-build-properties", { android: { minSdkVersion: 28 } }],
    "expo-asset",
    [
      "expo-audio",
      {
        microphonePermission:
          "Allow Addis Psychology to record voice notes and connect private audio calls.",
        enableBackgroundRecording: false,
      },
    ],
    [
      "expo-splash-screen",
      {
        backgroundColor: "#1f312e",
        image: "./assets/addis-mark.png",
        imageWidth: 160,
        resizeMode: "contain",
      },
    ],
    "./plugins/with-addis-android",
  ],
  extra: { nativePushConfigured: firebase },
};
