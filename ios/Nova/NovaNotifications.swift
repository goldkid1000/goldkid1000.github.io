import BackgroundTasks
import Foundation
import UIKit
import UserNotifications

// Native AltStore notification/call/message support.
//
// Honest iOS limit: a free-Apple-ID sideloaded (Sideloadly/AltStore) app cannot use
// APNs/VoIP PushKit/CallKit incoming-call push. Nova therefore
// uses (1) real local notifications while running, (2) iOS
// Background App Refresh to poll Nova on the user's PC when iOS
// grants time, and (3) the existing HTTPS Home Screen Web Push
// route for reliable closed-app alerts. No fake push claim.
final class NovaNotifications: NSObject,
    UNUserNotificationCenterDelegate {
    static let shared = NovaNotifications()
    static let refreshID = "com.goldkid1000.nova.refresh"
    weak var webView: NovaWebView.Coordinator?

    private override init() { super.init() }

    func start() {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        let answer = UNNotificationAction(
            identifier: "NOVA_ANSWER", title: "Answer",
            options: [.foreground])
        let decline = UNNotificationAction(
            identifier: "NOVA_DECLINE", title: "Decline",
            options: [.destructive])
        let reply = UNTextInputNotificationAction(
            identifier: "NOVA_REPLY", title: "Reply",
            options: [], textInputButtonTitle: "Send",
            textInputPlaceholder: "Message Nova")
        let open = UNNotificationAction(
            identifier: "NOVA_OPEN", title: "Open Nova",
            options: [.foreground])
        center.setNotificationCategories([
            UNNotificationCategory(
                identifier: "NOVA_CALL", actions: [answer, decline],
                intentIdentifiers: [], options: []),
            UNNotificationCategory(
                identifier: "NOVA_MESSAGE", actions: [reply, open],
                intentIdentifiers: [], options: []),
            UNNotificationCategory(
                identifier: "NOVA_UPDATE", actions: [open],
                intentIdentifiers: [], options: []),
        ])
        requestPermission()
        BGTaskScheduler.shared.register(
            forTaskWithIdentifier: Self.refreshID, using: nil) {
            [weak self] task in
            guard let refresh = task as? BGAppRefreshTask else {
                task.setTaskCompleted(success: false); return
            }
            self?.handleRefresh(refresh)
        }
        scheduleRefresh()
    }

    func requestPermission() {
        // iOS only prompts once. If already denied, asking again
        // shows nothing — open Nova's Settings page instead and
        // say so plainly (seq43).
        UNUserNotificationCenter.current()
            .getNotificationSettings { [weak self] settings in
            switch settings.authorizationStatus {
            case .denied:
                DispatchQueue.main.async {
                    self?.webView?.deliverNotifResult(
                        "Notifications are OFF for Nova. Opening "
                        + "iPhone Settings — turn on Allow "
                        + "Notifications, Sounds and Badges, "
                        + "then come back to Nova.")
                    self?.openSettings()
                }
                self?.reportPermission()
            case .authorized, .provisional, .ephemeral:
                DispatchQueue.main.async {
                    self?.webView?.deliverNotifResult(
                        "Notifications already allowed for Nova.")
                }
                self?.reportPermission()
            default:
                UNUserNotificationCenter.current()
                    .requestAuthorization(
                        options: [.alert, .sound, .badge]) {
                        [weak self] granted, _ in
                        DispatchQueue.main.async {
                            self?.webView?.deliverNotifResult(
                                granted
                                ? "Notifications allowed. Tap Test "
                                  + "notification to check."
                                : "Notifications not allowed. Tap "
                                  + "Open iPhone Settings for Nova "
                                  + "and turn them on.")
                        }
                        self?.reportPermission()
                    }
            }
        }
    }
    func testNotification() {
        UNUserNotificationCenter.current()
            .getNotificationSettings { [weak self] settings in
            guard settings.authorizationStatus == .authorized
                    || settings.authorizationStatus == .provisional
            else {
                DispatchQueue.main.async {
                    self?.webView?.deliverNotifResult(
                        "Test not sent: notifications are not "
                        + "allowed yet. Tap Allow iPhone "
                        + "notifications, or Open iPhone Settings "
                        + "for Nova.")
                }
                self?.reportPermission(); return
            }
            self?.notify(
                title: "Nova test",
                body: "Notifications work on this iPhone.",
                kind: "update",
                identifier: "nova-test-\(UUID().uuidString)")
        }
    }
    func reportPermission() {
        UNUserNotificationCenter.current()
            .getNotificationSettings { settings in
            let state: String
            switch settings.authorizationStatus {
            case .authorized, .provisional, .ephemeral:
                var parts = ["allowed"]
                if settings.alertSetting != .enabled {
                    parts.append("banners OFF in Settings") }
                if settings.soundSetting != .enabled {
                    parts.append("sounds OFF in Settings") }
                if settings.badgeSetting != .enabled {
                    parts.append("badges OFF in Settings") }
                state = parts.joined(separator: ", ")
            case .denied: state = "denied"
            default: state = "not asked yet"
            }
            DispatchQueue.main.async { [weak self] in
                self?.webView?.deliverNotifPermission(state)
            }
        }
    }
    func openSettings() {
        if let url = URL(string: UIApplication.openSettingsURLString) {
            UIApplication.shared.open(url)
        }
    }
    func scheduleRefresh() {
        let request = BGAppRefreshTaskRequest(
            identifier: Self.refreshID)
        // iOS chooses the real time; 15 minutes is only the
        // earliest allowed request, never a promise.
        request.earliestBeginDate = Date(
            timeIntervalSinceNow: 15 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }

    func saveConfig(_ dict: [String: Any]) {
        let defaults = UserDefaults.standard
        if let token = dict["token"] as? String {
            NovaSecurity.saveToken(token)
        }
        for key in ["base", "quietStart", "quietEnd"] {
            if let value = dict[key] as? String {
                defaults.set(value, forKey: "nova.\(key)")
            }
        }
        if let last = dict["lastId"] as? NSNumber {
            defaults.set(last.intValue, forKey: "nova.lastId")
        }
        if let notify = dict["notify"] as? Bool {
            defaults.set(notify, forKey: "nova.notify")
        }
        scheduleRefresh()
    }

    func notify(title: String, body: String, kind: String,
                identifier: String = UUID().uuidString) {
        let content = UNMutableNotificationContent()
        content.title = title.isEmpty ? "Nova" : title
        content.body = body
        content.sound = .default
        // Silent switch mutes sound (iOS rule); banner + badge
        // still show when allowed. Badge counts unread Nova alerts.
        UIApplication.shared.applicationIconBadgeNumber += 1
        content.badge = NSNumber(
            value: UIApplication.shared.applicationIconBadgeNumber)
        content.categoryIdentifier =
            kind == "call" ? "NOVA_CALL" :
            (kind == "message" ? "NOVA_MESSAGE" : "NOVA_UPDATE")
        content.userInfo = ["kind": kind, "body": body]
        content.threadIdentifier = "nova-\(kind)"
        if #available(iOS 15.0, *) {
            content.interruptionLevel =
                kind == "call" ? .active : .active
            content.relevanceScore = kind == "call" ? 1 : 0.7
        }
        let request = UNNotificationRequest(
            identifier: identifier, content: content,
            trigger: UNTimeIntervalNotificationTrigger(
                timeInterval: 0.5, repeats: false))
        UNUserNotificationCenter.current().add(request) {
            [weak self] error in
            DispatchQueue.main.async {
                if let error = error {
                    self?.webView?.deliverNotifResult(
                        "Notification failed: "
                        + error.localizedDescription)
                } else if identifier.hasPrefix("nova-test-") {
                    self?.webView?.deliverNotifResult(
                        "Test sent — banner should show now "
                        + "(sound unless silent switch is on). "
                        + "Badge counts on the Nova icon.")
                }
            }
        }
    }

    private func handleRefresh(_ task: BGAppRefreshTask) {
        scheduleRefresh()
        let defaults = UserDefaults.standard
        guard defaults.bool(forKey: "nova.notify"),
              let base = defaults.string(forKey: "nova.base"),
              let token = NovaSecurity.loadToken(),
              !base.isEmpty, !token.isEmpty,
              let url = URL(string:
                "\(base)/api/updates?since=\(defaults.integer(forKey: "nova.lastId"))")
        else {
            task.setTaskCompleted(success: true); return
        }
        var request = URLRequest(url: url)
        request.timeoutInterval = 20
        request.setValue(token, forHTTPHeaderField: "X-Nova-Token")
        request.setValue("1", forHTTPHeaderField: "X-Nova-Chat")
        let dataTask = URLSession.shared.dataTask(with: request) {
            [weak self] data, _, error in
            guard let self, error == nil, let data,
                  let root = try? JSONSerialization.jsonObject(
                    with: data) as? [String: Any],
                  let updates = root["updates"] as? [[String: Any]]
            else {
                task.setTaskCompleted(success: false); return
            }
            var last = defaults.integer(forKey: "nova.lastId")
            for update in updates {
                let id = (update["id"] as? NSNumber)?.intValue ?? 0
                if id > 0 && id <= last { continue }
                last = max(last, id)
                let kind = update["kind"] as? String ?? "update"
                let title = update["title"] as? String ??
                    (kind == "call" ? "Nova is calling" : "Nova")
                let body = update["body"] as? String ?? ""
                self.notify(title: title, body: body, kind: kind,
                            identifier: "nova-update-\(id)")
            }
            defaults.set(last, forKey: "nova.lastId")
            task.setTaskCompleted(success: true)
        }
        task.expirationHandler = { dataTask.cancel() }
        dataTask.resume()
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler:
            @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        // Foreground banners too: test calls/notifications must
        // be visible even while Nova is open.
        if #available(iOS 14.0, *) {
            completionHandler([.banner, .list, .sound, .badge])
        } else {
            completionHandler([.alert, .sound, .badge])
        }
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let info = response.notification.request.content.userInfo
        var action = "open"
        var text = ""
        switch response.actionIdentifier {
        case "NOVA_ANSWER": action = "answer-call"
        case "NOVA_DECLINE": action = "decline-call"
        case "NOVA_REPLY":
            action = "reply"
            text = (response as? UNTextInputNotificationResponse)?
                .userText ?? ""
        default: break
        }
        let payload: [String: Any] = [
            "action": action, "text": text,
            "kind": info["kind"] as? String ?? "update",
            "body": info["body"] as? String ?? "",
        ]
        UserDefaults.standard.set(
            payload, forKey: "nova.pendingAction")
        DispatchQueue.main.async { [weak self] in
            self?.webView?.deliverPendingAction()
        }
        completionHandler()
    }
}
