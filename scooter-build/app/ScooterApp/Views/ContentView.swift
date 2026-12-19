import SwiftUI
struct ContentView: View {
    var body: some View {
        TabView {
            DashboardView().tabItem { Label("Ride", systemImage: "gauge") }
            ControlsView().tabItem { Label("Controls", systemImage: "switch.2") }
            BluetoothView().tabItem { Label("Bluetooth", systemImage: "antenna.radiowaves.left.and.right") }
            UpdatesView().tabItem { Label("Updates", systemImage: "arrow.down.circle") }
        }
    }
}
func shown(_ v: Double?, _ unit: String) -> String { v.map { String(format: "%.1f %@", $0, unit) } ?? "UNRECORDED" }
