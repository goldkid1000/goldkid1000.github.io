// Embedded HUD version shipped inside the IPA. OTA bundles newer than this
// are downloaded from the public manifest and stored in AsyncStorage.
export const EMBEDDED_OTA_VERSION = 'v5.3.4-ios';
export const EMBEDDED_WHATS_NEW =
  'Fixes PC pairing address: removes fake nova-pc.local default, use 192.168.x.x:8765 from Nova PC. OTA updates inside the app, no new IPA.';
export const OTA_MANIFEST_URL = 'https://goldkid1000.github.io/nova-ota/manifest.json';
