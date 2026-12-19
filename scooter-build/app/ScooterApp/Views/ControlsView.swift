import SwiftUI
struct ControlsView: View {
    @EnvironmentObject var bt: BluetoothManager
    @State private var message = ProtocolGate.reason
    let controls = ["Lock","Unlock","Headlight","ECO mode","Comfort mode","Sport mode","Cruise on/off","Set speed limit"]
    var body: some View {
        NavigationStack { List {
            Section { Label(message, systemImage: "lock.shield").font(.footnote) }
            Section("Controls (gated)") {
                ForEach(controls, id: \.self) { name in
                    Button(name) { message = bt.sendControl(name) }.disabled(!ProtocolGate.verified)
                }
            }
            Section { Text("Unlock path: capture Vicont commands / verify bytes stationary, test one control at a time, know battery-disconnect recovery first. Lock is tested last.").font(.footnote) }
        }.navigationTitle("Controls") }
    }
}
