import SwiftUI

@main
struct NovaApp: App {
    init() { NovaNotifications.shared.start() }
    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}

struct ContentView: View {
    var body: some View {
        NovaWebView()
            .ignoresSafeArea(.container, edges: .bottom)
            .background(Color(red: 0.05, green: 0.06, blue: 0.07))
    }
}
