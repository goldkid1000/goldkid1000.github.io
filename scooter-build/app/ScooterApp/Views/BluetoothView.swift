import SwiftUI
struct BluetoothView: View {
    @EnvironmentObject var bt: BluetoothManager
    var body: some View {
        NavigationStack { List {
            Section {
                Text(bt.stateText).font(.footnote)
                HStack { Button("Scan") { bt.scan() }; Spacer(); Button("Stop") { bt.stopScan() }; Spacer(); Button("Disconnect") { bt.disconnect() } }
            }
            Section("Nearby (strongest first — scooter is usually strongest beside it)") {
                ForEach(bt.devices) { d in
                    Button { bt.connect(d) } label: { HStack { Text(d.name); Spacer(); Text("\(d.rssi) dBm").monospacedDigit() } }
                }
            }
            Section("Services / characteristics (read-only)") {
                ForEach(bt.characteristics) { c in
                    VStack(alignment: .leading) {
                        Text(c.characteristic).font(.caption.monospaced())
                        Text("service \(c.service) · \(c.properties)").font(.caption2)
                        if let v = c.lastValueHex { Text(v).font(.caption.monospaced()) }
                    }
                }
            }
            Section("Log (share this for protocol decoding)") {
                ShareLink(item: bt.log.joined(separator: "\n")) { Text("Share log") }
                ForEach(bt.log.prefix(50), id: \.self) { Text($0).font(.caption2.monospaced()) }
            }
        }.navigationTitle("Bluetooth") }
    }
}
