const {
  withAndroidManifest,
  withAppBuildGradle,
} = require("expo/config-plugins");
module.exports = (config) => {
  config = withAndroidManifest(config, (result) => {
    const app = result.modResults.manifest.application[0];
    app.$["android:allowBackup"] = "false";
    app.$["android:usesCleartextTraffic"] = "false";
    return result;
  });
  return withAppBuildGradle(config, (result) => {
    if (result.modResults.contents.includes("// ADDIS_RELEASE_SIGNING"))
      return result;
    const signing = `
        // ADDIS_RELEASE_SIGNING
        release {
            if (System.getenv('ADDIS_ANDROID_KEYSTORE')) {
                storeFile file(System.getenv('ADDIS_ANDROID_KEYSTORE'))
                storePassword System.getenv('ADDIS_ANDROID_KEYSTORE_PASSWORD')
                keyAlias 'addis-psychology'
                keyPassword System.getenv('ADDIS_ANDROID_KEYSTORE_PASSWORD')
            }
        }
`;
    result.modResults.contents = result.modResults.contents
      .replace("signingConfigs {", "signingConfigs {" + signing)
      .replace(
        /(buildTypes\s*\{[\s\S]*?\brelease\s*\{[\s\S]*?signingConfig signingConfigs\.)debug/,
        "$1release",
      );
    result.modResults.contents += `
// Never publish an APK using the template debug signing key.
gradle.taskGraph.whenReady { graph ->
    if (graph.allTasks.any { it.project == project && it.name.toLowerCase().contains('release') }
        && (!System.getenv('ADDIS_ANDROID_KEYSTORE') || !System.getenv('ADDIS_ANDROID_KEYSTORE_PASSWORD'))) {
        throw new GradleException('Release signing credentials are required. See mobile/README.md.')
    }
}
`;
    return result;
  });
};
