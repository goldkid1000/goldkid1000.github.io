// Embedded HUD version shipped inside the IPA. OTA bundles newer than this
// are downloaded from the public manifest and stored in AsyncStorage.
// v5.6.1 embedded 2026-12-28: silent startup + 3D moving body + ota-healthy
// signal, so rollback can never land on an older HUD than this.
export const EMBEDDED_OTA_VERSION = 'v5.6.1-ios';
export const EMBEDDED_WHATS_NEW =
  'Silent startup, 3D moving body, no rollback to older version. Manual updates only.';
export const OTA_MANIFEST_URL = 'https://goldkid1000.github.io/nova-ota/manifest.json';
