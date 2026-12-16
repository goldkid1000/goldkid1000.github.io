# Nova phone build mirror

Public macOS build mirror for the unsigned Nova IPA (Sideloadly). Contains only the phone app source and build workflow; no tokens, pairing data, backend data, or personal files. Future HUD updates arrive inside the app via OTA, so a new IPA is only needed for native changes.

Build: Codemagic Mac mini M2 workflow `nova-expo-ios`. IPA publishes to `nova-build/Nova.ipa` on GitHub Pages. Embedded OTA updater downloads future HUD updates in-app.
