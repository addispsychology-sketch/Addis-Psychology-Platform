const { withAndroidManifest } = require("expo/config-plugins");
module.exports = (config) =>
  withAndroidManifest(config, (result) => {
    const app = result.modResults.manifest.application[0];
    app.$["android:allowBackup"] = "false";
    app.$["android:usesCleartextTraffic"] = "false";
    return result;
  });
