#!/bin/zsh
# macOS + Xcode only. Usage: TEAM_ID=XXXXXXXXXX ./scripts/build-ipa.sh
set -euo pipefail
cd "$(dirname "$0")/.."
command -v xcodegen >/dev/null && xcodegen generate || echo "Install XcodeGen (brew install xcodegen) or open/create project in Xcode."
xcodebuild -project ScooterApp.xcodeproj -scheme ScooterApp -configuration Release \
  -destination 'generic/platform=iOS' -archivePath build/ScooterApp.xcarchive archive \
  DEVELOPMENT_TEAM="${TEAM_ID:?Set TEAM_ID to your Apple Developer Team ID}" CODE_SIGN_STYLE=Automatic
xcodebuild -exportArchive -archivePath build/ScooterApp.xcarchive -exportPath build/ipa \
  -exportOptionsPlist exportOptions.plist
echo "IPA: build/ipa/ScooterApp.ipa"
