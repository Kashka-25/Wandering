// Signs Google Play bundles with Wandering's own upload key, when this computer has it.
//
//   ./gradlew bundleRelease -PwanderingPlay      → .aab signed with the upload key, for Play
//   ./gradlew assembleRelease                    → .apk for your own phone, signed like the
//                                                   development build, so it installs over it
//                                                   and keeps what's on the phone
//
// The key and its passwords never live in the repo. scripts/create-release-key.mjs makes them and
// writes these Gradle properties to the user's ~/.gradle/gradle.properties:
//   WANDERING_UPLOAD_STORE_FILE, WANDERING_UPLOAD_STORE_PASSWORD,
//   WANDERING_UPLOAD_KEY_ALIAS, WANDERING_UPLOAD_KEY_PASSWORD
// Without them (CI, another computer) every release build uses the debug key, as Expo's template
// does, so it still builds but could not be uploaded to Google Play.
const { withAppBuildGradle } = require('expo/config-plugins');

const RELEASE_CONFIG = `
        release {
            if (project.hasProperty('wanderingPlay') && project.hasProperty('WANDERING_UPLOAD_STORE_FILE')) {
                storeFile file(WANDERING_UPLOAD_STORE_FILE)
                storePassword WANDERING_UPLOAD_STORE_PASSWORD
                keyAlias WANDERING_UPLOAD_KEY_ALIAS
                keyPassword WANDERING_UPLOAD_KEY_PASSWORD
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (src.includes('WANDERING_UPLOAD_STORE_FILE')) return cfg;
    // Add a release signing config next to the debug one.
    src = src.replace(
      /signingConfigs\s*\{\s*\n(\s*)debug\s*\{[\s\S]*?\n\1\}/,
      (m) => m + RELEASE_CONFIG,
    );
    // Use it for release builds when the key is present.
    src = src.replace(
      /(release\s*\{\s*\n(?:\s*\/\/.*\n)*\s*)signingConfig signingConfigs\.debug/,
      "$1signingConfig((project.hasProperty('wanderingPlay') && project.hasProperty('WANDERING_UPLOAD_STORE_FILE')) ? signingConfigs.release : signingConfigs.debug)",
    );
    cfg.modResults.contents = src;
    return cfg;
  });
};
