import plistlib, pathlib, sys
root = pathlib.Path(__file__).resolve().parent.parent
files = list(root.rglob("*.swift")); assert len(files) >= 10, files
for p in ["ScooterApp/Resources/Info.plist", "exportOptions.plist"]:
    plistlib.load(open(root/p, "rb"))
src = "\n".join(f.read_text() for f in files)
assert "writeValue" not in src, "control write leaked into staged build"
assert "ProtocolGate" in src and "verified = false" in src
assert "UNRECORDED" in src and "NOT CONFIGURED" in src
assert "CBCentralManager" in src and "discoverServices" in src
print(f"PASS {len(files)} Swift files, plists valid, no BLE writes, gates closed")
