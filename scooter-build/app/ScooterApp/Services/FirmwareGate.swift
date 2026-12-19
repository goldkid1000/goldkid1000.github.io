import Foundation
import CryptoKit
struct FirmwareGate {
    var fileName: String?; var sha256: String?; var expectedSHA256 = ""
    var manufacturerConfirmed = false; var modelConfirmed = false; var riskConfirmed = false
    var hashMatches: Bool {
        guard let h = sha256, !expectedSHA256.isEmpty else { return false }
        return h.lowercased() == expectedSHA256.trimmingCharacters(in: .whitespaces).lowercased()
    }
    /// All gates AND verified protocol required. Custom/home-made firmware is never flashed.
    var canSend: Bool { ProtocolGate.verified && hashMatches && manufacturerConfirmed && modelConfirmed && riskConfirmed }
    static func sha256(of data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }
}
