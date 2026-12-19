import SwiftUI
import UniformTypeIdentifiers
struct UpdatesView: View {
    @StateObject private var checker = UpdateChecker()
    @State private var gate = FirmwareGate()
    @State private var importing = false
    var body: some View {
        NavigationStack { Form {
            Section("Mobile app update (manual)") {
                Text("Installed \(checker.localVersion)")
                Text(checker.status).font(.footnote)
                Button("Check for app update") { Task { await checker.check() } }
                if let m = checker.available {
                    Text("New: \(m.version)\n\(m.notes)").font(.footnote)
                    Link("Open download / TestFlight", destination: m.downloadURL)
                }
            }
            Section("Scooter firmware (manufacturer file only)") {
                Text("Custom firmware is never flashed. Wrong firmware can brick the scooter.").font(.footnote)
                Button("Choose manufacturer firmware file") { importing = true }
                if let n = gate.fileName { Text(n).font(.footnote) }
                if let h = gate.sha256 { Text("SHA-256 \(h)").font(.caption2.monospaced()).textSelection(.enabled) }
                TextField("Expected SHA-256 from manufacturer", text: $gate.expectedSHA256).font(.caption.monospaced())
                Toggle("File is from the scooter manufacturer", isOn: $gate.manufacturerConfirmed)
                Toggle("File matches my exact scooter model", isOn: $gate.modelConfirmed)
                Toggle("I understand a failed update can brick it; battery charged, scooter stationary", isOn: $gate.riskConfirmed)
                Text(gate.hashMatches ? "Hash matches ✓" : "Hash not verified yet").font(.footnote)
                Button("Send firmware to scooter") { /* gated: no-op until protocol verified */ }
                    .disabled(!gate.canSend)
                if !ProtocolGate.verified { Text("Sending disabled: \(ProtocolGate.reason)").font(.footnote) }
            }
        }.navigationTitle("Updates")
        .fileImporter(isPresented: $importing, allowedContentTypes: [.data]) { result in
            if case .success(let url) = result,
               url.startAccessingSecurityScopedResource(),
               let data = try? Data(contentsOf: url) {
                gate.fileName = url.lastPathComponent; gate.sha256 = FirmwareGate.sha256(of: data)
                url.stopAccessingSecurityScopedResource()
            }
        } }
    }
}
