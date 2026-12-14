import Foundation
import LocalAuthentication
import Security

// Keychain token storage + Face ID / passcode auth.
// The pairing session token never lives in UserDefaults or
// web localStorage in the native app. Background refresh
// reads it from here too.
enum NovaSecurity {
    private static let service = "com.goldkid1000.nova"
    private static let account = "nova-session-token"

    static func saveToken(_ token: String) {
        if token.isEmpty { clearToken(); return }
        let data = Data(token.utf8)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
        var add = query
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] =
            kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
        // Migration: an older build kept the token in defaults.
        UserDefaults.standard.removeObject(forKey: "nova.token")
    }

    static func loadToken() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item)
                == errSecSuccess,
              let data = item as? Data,
              let token = String(data: data, encoding: .utf8),
              !token.isEmpty
        else {
            // One-time migration from the old defaults copy.
            if let old = UserDefaults.standard
                .string(forKey: "nova.token"), !old.isEmpty {
                saveToken(old)
                return old
            }
            return nil
        }
        return token
    }

    static func clearToken() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
        UserDefaults.standard.removeObject(forKey: "nova.token")
    }

    static func authenticate(reason: String,
                             completion: @escaping (Bool) -> Void) {
        let context = LAContext()
        context.localizedFallbackTitle = "Use passcode"
        var error: NSError?
        // deviceOwnerAuthentication = Face ID / Touch ID with
        // iPhone passcode fallback, so the PIN path exists too.
        guard context.canEvaluatePolicy(
            .deviceOwnerAuthentication, error: &error) else {
            DispatchQueue.main.async { completion(false) }
            return
        }
        context.evaluatePolicy(
            .deviceOwnerAuthentication,
            localizedReason: reason.isEmpty
                ? "Unlock Nova" : reason) { ok, _ in
            DispatchQueue.main.async { completion(ok) }
        }
    }
}
