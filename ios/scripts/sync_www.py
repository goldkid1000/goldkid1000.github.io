"""Copy the phone app into www/ before building the IPA.

www/ is generated from ../nova-phone-app (the same files the
web app ships). Never edit www/ by hand.
"""
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
SRC = HERE.parent / "nova-phone-app"
DST = HERE / "www"

for name in ("index.html", "manifest.webmanifest", "sw.js",
             "world3d.js"):  # seq63: lazy-loaded 3D town
    shutil.copy2(SRC / name, DST / name)
(DST / "icons").mkdir(exist_ok=True)
for name in ("icon-180.png", "icon-192.png", "icon-512.png",
             "splash-750x1334.png", "splash-1170x2532.png",
             "splash-1290x2796.png"):
    shutil.copy2(SRC / "icons" / name, DST / "icons" / name)
print("synced www from", SRC)
