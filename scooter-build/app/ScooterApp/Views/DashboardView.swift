import SwiftUI
struct DashboardView: View {
    @EnvironmentObject var bt: BluetoothManager
    var body: some View {
        NavigationStack { List {
            Section("Scooter") {
                Text(bt.connectedName ?? "Not connected — Bluetooth tab → Scan")
                Text(bt.stateText).font(.footnote).foregroundStyle(.secondary)
            }
            Section("Live (real values only)") {
                row("Speed", shown(bt.scooter.speedKmh, "km/h"))
                row("Battery", bt.scooter.batteryPercent.map { "\($0)%" } ?? "UNRECORDED")
                row("Range", shown(bt.scooter.rangeKm, "km"))
                row("Trip", shown(bt.scooter.tripKm, "km"))
                row("Total", shown(bt.scooter.totalKm, "km"))
                row("Mode", bt.scooter.mode ?? "UNRECORDED")
                row("Fault", bt.scooter.faultCode ?? "UNRECORDED")
            }
            Section { Text("Dashboard fills in after Bluetooth bytes are verified on your exact scooter. No fake numbers.").font(.footnote) }
        }.navigationTitle("Scooter") }
    }
    func row(_ a: String, _ b: String) -> some View { HStack { Text(a); Spacer(); Text(b).monospacedDigit() } }
}
