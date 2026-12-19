import Foundation
struct AppUpdateManifest: Codable, Equatable {
    let version: String; let build: Int; let downloadURL: URL; let notes: String; let sha256: String?
}
enum VersionCompare {
    static func isNewer(_ remote: String, than local: String) -> Bool {
        let r = remote.split(separator: ".").map { Int($0) ?? 0 }
        let l = local.split(separator: ".").map { Int($0) ?? 0 }
        for i in 0..<max(r.count, l.count) {
            let a = i < r.count ? r[i] : 0, b = i < l.count ? l[i] : 0
            if a != b { return a > b }
        }; return false
    }
}
