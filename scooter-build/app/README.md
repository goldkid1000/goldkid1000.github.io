# Scooter iOS app (staged v0.1.0)

Native SwiftUI + CoreBluetooth replacement for the Vicont app. **Stage only — not published, no IPA signed yet.**

## What works in source
- Bluetooth tab: scan (strongest first), connect, discover services/characteristics, read readable values, subscribe to notifications, hex log + Share log for protocol decoding. Read-only: no control writes.
- Ride dashboard: speed/battery/range/trip/total/mode/fault — all `UNRECORDED` until byte meanings are verified on the exact scooter. No fake numbers.
- Controls tab: lock/unlock, headlight, ECO/Comfort/Sport, cruise, speed limit — visible but **disabled** (`ProtocolGate.verified = false`) until commands are captured and tested stationary one at a time (lock last, battery-disconnect recovery known first).
- Updates tab:
  - Mobile app: manual **Check for app update** against a hosted JSON manifest (`AppUpdateManifestURL` in Info.plist; empty = NOT CONFIGURED). Manifest: `{"version":"0.2.0","build":2,"downloadURL":"https://…","notes":"…","sha256":"…"}`. iOS cannot silently self-install an IPA — install path is TestFlight/App Store or re-signed sideload.
  - Scooter firmware: pick manufacturer file → SHA-256 computed → must match manufacturer-published hash + confirm manufacturer/exact model/risk. **Send stays disabled** until the OTA protocol is verified. Custom/home-made firmware is never flashed; wrong firmware can brick the scooter.

## Build the IPA (needs a Mac with Xcode)
This Linux VM has no Xcode/Swift and no Apple certificate, so it cannot compile or sign an IPA here.
1. On a Mac: `brew install xcodegen`, copy this folder, run `xcodegen generate`.
2. Open `ScooterApp.xcodeproj`, set your Team + a unique bundle ID (replace `com.example.scooterapp`).
3. Run on your iPhone from Xcode (free Apple ID: 7-day signing, re-run weekly), **or**
4. Paid Apple Developer ($99/yr): TestFlight (best for updates) or Ad Hoc IPA via `TEAM_ID=XXXXXXXXXX ./scripts/build-ipa.sh`.
5. Sideload tools (AltStore/SideStore) can install a development IPA with a free Apple ID, re-signing every 7 days.

## Next step to unlock real controls
Exact scooter model/photo of label → in-app Bluetooth scan beside scooter (Vicont app closed) → connect → Share log. Then decode bytes, verify each command stationary, flip `ProtocolGate.verified`, implement writes + OTA send with the same gates.
