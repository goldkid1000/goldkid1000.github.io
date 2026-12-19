import SwiftUI

@main
struct ScooterApp: App {
    @StateObject private var bluetooth = BluetoothManager()
    var body: some Scene {
        WindowGroup { ContentView().environmentObject(bluetooth) }
    }
}
