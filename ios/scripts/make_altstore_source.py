"""Build the AltStore source JSON for Nova from a built .ipa.

Usage:
  python3 make_altstore_source.py <Nova.ipa> <out source.json> \
      [version] [build] [notes]

Reads bundle id, version and privacy usage descriptions from
the IPA's Info.plist (AltStore refuses installs whose declared
permissions do not match the IPA), and writes a source whose
downloadURL points at the public Pages copy of the IPA.
"""
import datetime
import hashlib
import json
import plistlib
import sys
import zipfile
from pathlib import Path

BASE = "https://goldkid1000.github.io/altstore"
BUNDLE_ID = "com.goldkid1000.nova"


def ipa_info(ipa: Path) -> dict:
    with zipfile.ZipFile(ipa) as z:
        names = [n for n in z.namelist()
                 if n.count("/") == 2
                 and n.endswith(".app/Info.plist")]
        if not names:
            raise SystemExit("no Payload/*.app/Info.plist in IPA")
        return plistlib.loads(z.read(names[0]))


def main() -> None:
    ipa = Path(sys.argv[1])
    out = Path(sys.argv[2])
    info = ipa_info(ipa)
    version = info.get("CFBundleShortVersionString", "1.0.0")
    build = str(info.get("CFBundleVersion", "1"))
    # Args may confirm, never override: a source claiming a
    # version the IPA does not carry makes AltStore reject
    # the install. Fail the build instead (Dec 13, 2026).
    if len(sys.argv) > 3 and sys.argv[3] != version:
        raise SystemExit(
            f"version arg {sys.argv[3]} != IPA plist {version}")
    if len(sys.argv) > 4 and sys.argv[4] != build:
        raise SystemExit(
            f"build arg {sys.argv[4]} != IPA plist {build}")
    notes = (sys.argv[5] if len(sys.argv) > 5
             else "Nova phone app, AltStore build.")
    bundle = info.get("CFBundleIdentifier", BUNDLE_ID)
    privacy = {k: v for k, v in sorted(info.items())
               if k.startswith("NS")
               and k.endswith("UsageDescription")}
    data = ipa.read_bytes()
    date = datetime.datetime.now(
        datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    source = {
        "name": "Nova",
        "identifier": "com.goldkid1000.nova.source",
        "subtitle": "Your own AI, on your iPhone",
        "description": ("Nova's phone app for AltStore. "
                        "Talks to Nova on your PC; pair once "
                        "inside the app (PC: pair phone)."),
        "iconURL": BASE + "/icon-512.png",
        "website": "https://goldkid1000.github.io/",
        "tintColor": "ff7a1a",
        "featuredApps": [bundle],
        "apps": [{
            "name": "Nova",
            "bundleIdentifier": bundle,
            "developerName": "goldkid1000",
            "subtitle": "Your own AI, on your iPhone",
            "localizedDescription": (
                "Chat, approvals, training status, calls and "
                "notifications for Nova running on your PC. "
                "Pair once inside the app (on the PC say "
                "'pair phone'). Free Apple ID installs last "
                "7 days; refresh in AltStore > My Apps."),
            "iconURL": BASE + "/icon-512.png",
            "tintColor": "ff7a1a",
            "category": "utilities",
            "versions": [{
                "version": version,
                "buildVersion": build,
                "date": date,
                "localizedDescription": notes,
                "downloadURL": BASE + "/Nova.ipa",
                "size": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
                "minOSVersion": "16.0",
            }],
            "appPermissions": {
                "entitlements": [],
                "privacy": privacy,
            },
        }],
        "news": [{
            "title": "Nova " + version + " for AltStore",
            "identifier": "nova-" + version + "-" + build,
            "caption": notes,
            "date": date,
            "tintColor": "ff7a1a",
            "appID": bundle,
            "notify": True,
        }],
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(source, indent=2) + "\n")
    print("wrote", out, "version", version, "build", build,
          "size", len(data), "privacy", sorted(privacy))


if __name__ == "__main__":
    main()
