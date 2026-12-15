import CryptoKit
import Foundation

// Seq43 phone OTA: the phone app's screens/logic (www) update
// over the air, so a new IPA is only needed when the native
// Swift shell itself changes (camera, notifications, Face ID).
//
// Trust model: same Ed25519 key as PC updates. The manifest at
// goldkid1000.github.io/nova-updates/phone-ota.json is
// {"payload_b64": ..., "signature": hex} where the signature
// covers the exact payload bytes (no JSON canonicalisation to
// get wrong). Payload names the bundle URL + its SHA-256; the
// bundle is only used if hash, size, seq and file allowlist all
// check out. Downgrades are refused. Anything failing falls
// back to the www bundled in the IPA, so offline/broken OTA can
// never brick the app.
//
// Pairing is never touched: OTA files live in Application
// Support/NovaOTA, the page origin stays nova://app, so
// localStorage, the Keychain token and settings all persist.
enum NovaOTA {
    // Bump when a new IPA ships with newer bundled www.
    static let bundledWwwSeq = 66
    // Bump only when native Swift changes in a way old shells
    // cannot run new www with. Manifest min_native gates that.
    static let nativeVersion = 2
    static let manifestURL = URL(string:
        "https://goldkid1000.github.io/nova-updates/phone-ota.json")!
    // Muse's update-signing PUBLIC key (same as nova_updates.py).
    static let publicKeyHex =
        "580d7a544e03cb465dfba20f3f546373a41663358aca5456c1548149de6c147e"
    // Lumi's update-signing PUBLIC key (same as nova_updates.py).
    static let lumiPublicKeyHex =
        "d6a3b098a2c0482b71ffd75df780d1c1530a71a59d3f746935610e75bd8afa40"
    // Every sender the phone trusts, by name. The name of the key
    // that verifies the payload is the "sent by" label.
    static let trustedKeys: [(name: String, hex: String)] = [
        ("Muse", publicKeyHex), ("Lumi", lumiPublicKeyHex),
    ]
    // Who signed the payload verifiedPayload last accepted.
    static var lastSigner = "Muse"
    static let maxBundleBytes = 5 * 1024 * 1024
    static let allowedFiles: Set<String> = [
        "index.html", "sw.js", "world3d.js", "manifest.webmanifest",
        "icons/icon-180.png", "icons/icon-192.png",
        "icons/icon-512.png", "icons/splash-750x1334.png",
        "icons/splash-1170x2532.png",
        "icons/splash-1290x2796.png",
    ]

    private static let activeKey = "nova.ota.activeSeq"
    private static let pendingKey = "nova.ota.pendingSeq"
    private static let pendingNotesKey = "nova.ota.pendingNotes"

    struct Payload: Decodable {
        let seq: Int
        let build: String
        let notes: String
        let bundle_url: String
        let sha256: String
        let size: Int
        let min_native: Int
        let signer: String?   // inside the signed bytes
    }
    struct OTABundle: Decodable {
        let seq: Int
        let files: [String: String]  // path -> base64
    }

    static var activeSeq: Int {
        max(bundledWwwSeq,
            UserDefaults.standard.integer(forKey: activeKey))
    }
    static var pendingSeq: Int {
        UserDefaults.standard.integer(forKey: pendingKey)
    }

    static func otaRoot() -> URL? {
        FileManager.default.urls(
            for: .applicationSupportDirectory,
            in: .userDomainMask).first?
            .appendingPathComponent("NovaOTA", isDirectory: true)
    }
    static func dir(forSeq seq: Int) -> URL? {
        otaRoot()?.appendingPathComponent(
            "www-\(seq)", isDirectory: true)
    }

    // Called before the web view loads: a downloaded update
    // applies on next launch even if the banner was ignored.
    static func activatePendingOnLaunch() {
        let pending = pendingSeq
        guard pending > activeSeq,
              let dir = dir(forSeq: pending),
              FileManager.default.fileExists(
                atPath: dir.appendingPathComponent(
                    "index.html").path)
        else { return }
        UserDefaults.standard.set(pending, forKey: activeKey)
        UserDefaults.standard.removeObject(forKey: pendingKey)
        UserDefaults.standard.removeObject(
            forKey: pendingNotesKey)
        pruneOld()
    }

    // File for a www-relative path: active OTA copy first,
    // bundled copy as fallback. Nil only if neither exists.
    static func data(forRelPath rel: String) -> Data? {
        guard !rel.contains("..") else { return nil }
        if activeSeq > bundledWwwSeq, let dir = dir(forSeq: activeSeq),
           let data = try? Data(contentsOf:
               dir.appendingPathComponent(rel)) {
            return data
        }
        guard let root = Bundle.main.resourceURL?
            .appendingPathComponent("www") else { return nil }
        return try? Data(contentsOf:
            root.appendingPathComponent(rel))
    }

    private static func pruneOld() {
        guard let root = otaRoot(),
              let names = try? FileManager.default
                .contentsOfDirectory(atPath: root.path)
        else { return }
        for name in names where name.hasPrefix("www-") {
            let seq = Int(name.dropFirst(4)) ?? 0
            // Keep active + one previous for rollback.
            if seq < activeSeq - 1 {
                try? FileManager.default.removeItem(
                    at: root.appendingPathComponent(name))
            }
        }
    }

    static func rollback() -> Bool {
        // Drop back to bundled www; pairing/settings untouched.
        UserDefaults.standard.removeObject(forKey: activeKey)
        UserDefaults.standard.removeObject(forKey: pendingKey)
        return true
    }

    // MARK: - Check / download

    // completion: (statusLine, readySeq or nil, latestSeq or nil)
    // progress: (percent 0-100, plain words)
    static func check(
        progress: @escaping (Double, String) -> Void = { _, _ in },
        completion: @escaping (String, Int?, Int?) -> Void) {
        progress(5, "Checking for the latest phone update…")
        var req = URLRequest(url: manifestURL)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.timeoutInterval = 20
        URLSession.shared.dataTask(with: req) { data, _, err in
            guard let data = data, err == nil else {
                completion("offline — could not check. You are on update \(activeSeq); try again with internet on.", nil, nil); return
            }
            guard let payload = verifiedPayload(data) else {
                completion("update check failed verification — "
                           + "staying on update \(activeSeq)",
                           nil, nil)
                return
            }
            if payload.min_native > nativeVersion {
                completion("latest is update \(payload.seq) but "
                           + "it needs a new Nova IPA (native "
                           + "change). You are on \(activeSeq).",
                           nil, payload.seq)
                return
            }
            if payload.seq <= activeSeq {
                completion("up to date", nil, payload.seq)
                return
            }
            if payload.seq == pendingSeq {
                progress(100, "Downloaded phone update "
                         + "\(payload.seq) — tap Restart.")
                completion("downloaded — tap Restart to apply",
                           payload.seq, payload.seq)
                return
            }
            progress(15, "Latest is phone update \(payload.seq)"
                     + " (sent by \(lastSigner)) — downloading…")
            download(payload, progress: progress,
                     completion: completion)
        }.resume()
    }

    // Name of the trusted key that verifies these exact bytes.
    // A payload that names a signer only counts for that key.
    static func signerName(_ bytes: Data, signature: Data,
                           claimed: String?) -> String? {
        for key in trustedKeys {
            if let claimed = claimed, claimed != key.name {
                continue
            }
            guard let raw = Data(hexString: key.hex),
                  let pub = try? Curve25519.Signing.PublicKey(
                    rawRepresentation: raw)
            else { continue }
            if pub.isValidSignature(signature, for: bytes) {
                return key.name
            }
        }
        return nil
    }

    static func verifiedPayload(_ data: Data) -> Payload? {
        struct Envelope: Decodable {
            let payload_b64: String
            let signature: String
        }
        guard let env = try? JSONDecoder().decode(
                Envelope.self, from: data),
              let payloadBytes = Data(
                base64Encoded: env.payload_b64),
              let sig = Data(hexString: env.signature),
              let payload = try? JSONDecoder().decode(
                Payload.self, from: payloadBytes),
              let signer = signerName(
                payloadBytes, signature: sig,
                claimed: payload.signer),
              payload.seq >= 1,
              payload.bundle_url.hasPrefix(
                "https://goldkid1000.github.io/nova-updates/"),
              payload.size > 0,
              payload.size <= maxBundleBytes,
              payload.sha256.count == 64
        else { return nil }
        lastSigner = signer
        return payload
    }

    private static func download(
        _ payload: Payload,
        progress: @escaping (Double, String) -> Void,
        completion: @escaping (String, Int?, Int?) -> Void
    ) {
        guard let url = URL(string: payload.bundle_url)
        else { completion("bad update address", nil,
                          payload.seq); return }
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.timeoutInterval = 60
        // Delegate (not completion handler) so progress fires.
        let delegate = OTADownloadDelegate(
            total: payload.size, seq: payload.seq,
            progress: progress) { data, err in
            guard let data = data, err == nil else {
                completion("download failed — staying on "
                           + "update \(activeSeq)", nil,
                           payload.seq); return
            }
            guard data.count == payload.size,
                  SHA256.hash(data: data).hexString
                    == payload.sha256.lowercased(),
                  let bundle = try? JSONDecoder().decode(
                    OTABundle.self, from: data),
                  bundle.seq == payload.seq,
                  bundle.files["index.html"] != nil,
                  bundle.files.keys.allSatisfy({
                      allowedFiles.contains($0) }),
                  install(bundle)
            else {
                completion("update \(payload.seq) failed its "
                           + "checks — staying on update "
                           + "\(activeSeq)", nil, payload.seq)
                return
            }
            UserDefaults.standard.set(
                payload.seq, forKey: pendingKey)
            UserDefaults.standard.set(
                payload.notes, forKey: pendingNotesKey)
            progress(100, "Downloaded phone update "
                     + "\(payload.seq) — tap Restart to apply.")
            completion("downloaded — tap Restart to apply",
                       payload.seq, payload.seq)
        }
        let session = URLSession(
            configuration: .ephemeral, delegate: delegate,
            delegateQueue: nil)
        delegate.session = session
        session.dataTask(with: req).resume()
    }

    private static func install(_ bundle: OTABundle) -> Bool {
        guard let root = otaRoot(),
              let dest = dir(forSeq: bundle.seq)
        else { return false }
        let tmp = root.appendingPathComponent(
            "www-\(bundle.seq).tmp", isDirectory: true)
        let fm = FileManager.default
        try? fm.removeItem(at: tmp)
        do {
            for (rel, b64) in bundle.files {
                guard let bytes = Data(base64Encoded: b64)
                else { return false }
                let file = tmp.appendingPathComponent(rel)
                try fm.createDirectory(
                    at: file.deletingLastPathComponent(),
                    withIntermediateDirectories: true)
                try bytes.write(to: file, options: .atomic)
            }
            try? fm.removeItem(at: dest)
            try fm.moveItem(at: tmp, to: dest)
            return fm.fileExists(atPath: dest
                .appendingPathComponent("index.html").path)
        } catch {
            try? fm.removeItem(at: tmp)
            return false
        }
    }

    // Banner tap: switch active + caller reloads the web view.
    static func applyPending() -> Bool {
        let pending = pendingSeq
        guard pending > activeSeq,
              let dir = dir(forSeq: pending),
              FileManager.default.fileExists(
                atPath: dir.appendingPathComponent(
                    "index.html").path)
        else { return false }
        UserDefaults.standard.set(pending, forKey: activeKey)
        UserDefaults.standard.removeObject(forKey: pendingKey)
        UserDefaults.standard.removeObject(
            forKey: pendingNotesKey)
        pruneOld()
        return true
    }
}

extension Data {
    init?(hexString: String) {
        let chars = Array(hexString)
        guard chars.count % 2 == 0 else { return nil }
        var bytes = [UInt8]()
        bytes.reserveCapacity(chars.count / 2)
        var i = 0
        while i < chars.count {
            guard let byte = UInt8(
                String(chars[i...i + 1]), radix: 16)
            else { return nil }
            bytes.append(byte)
            i += 2
        }
        self = Data(bytes)
    }
}

extension SHA256.Digest {
    var hexString: String {
        map { String(format: "%02x", $0) }.joined()
    }
}

final class OTADownloadDelegate: NSObject, URLSessionDataDelegate {
    let total: Int
    let seq: Int
    let progress: (Double, String) -> Void
    let done: (Data?, Error?) -> Void
    var session: URLSession?
    private var received = 0
    private var body = Data()
    init(total: Int, seq: Int,
         progress: @escaping (Double, String) -> Void,
         done: @escaping (Data?, Error?) -> Void) {
        self.total = max(total, 1); self.seq = seq
        self.progress = progress; self.done = done
    }
    func urlSession(_ session: URLSession,
                    dataTask: URLSessionDataTask,
                    didReceive data: Data) {
        received += data.count
        body.append(data)
        let pct = 15 + 80 * Double(received) / Double(total)
        progress(min(pct, 95),
                 "Downloading phone update \(seq)… "
                 + "\(Int(min(pct, 95)))%")
    }
}
extension OTADownloadDelegate {
    func urlSession(_ session: URLSession,
                    task: URLSessionTask,
                    didCompleteWithError error: Error?) {
        let data = body.isEmpty ? nil : body
        session.finishTasksAndInvalidate()
        done(data, error)
    }
}

// nova update pad xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx 00000038
