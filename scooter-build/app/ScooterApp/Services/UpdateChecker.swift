import Foundation
@MainActor final class UpdateChecker: ObservableObject {
    @Published var status = "Not checked. Updates are manual only."
    @Published var available: AppUpdateManifest?
    var localVersion: String { Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0.1.0" }
    /// Set AppUpdateManifestURL in Info.plist to your hosted JSON. Empty = NOT CONFIGURED (honest).
    func check() async {
        guard let s = Bundle.main.infoDictionary?["AppUpdateManifestURL"] as? String,
              let url = URL(string: s), !s.isEmpty else {
            status = "NOT CONFIGURED: no update manifest URL set yet."; return
        }
        status = "Checking…"
        do {
            let (data, _) = try await URLSession.shared.data(from: url)
            let m = try JSONDecoder().decode(AppUpdateManifest.self, from: data)
            if VersionCompare.isNewer(m.version, than: localVersion) {
                available = m; status = "Update \(m.version) available. iOS installs via TestFlight/App Store or re-signed sideload — apps cannot silently self-install an IPA."
            } else { available = nil; status = "Up to date (\(localVersion))." }
        } catch { status = "Check failed: \(error.localizedDescription)" }
    }
}
