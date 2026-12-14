import SwiftUI
import WebKit
import UserNotifications

// Nova iOS wrapper: the same phone app (www/index.html) in a
// native shell, for AltStore sideloading. The page is served
// over a custom nova:// scheme so localStorage (pairing,
// settings) persists like a real app, and it talks to Nova on
// the user's PC exactly like the web app does. No cloud.
struct NovaWebView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(
            BundleSchemeHandler(), forURLScheme: "nova")
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        let bridge = context.coordinator
        config.userContentController.add(bridge, name: "novaNotify")
        config.userContentController.add(bridge, name: "novaConfig")
        config.userContentController.add(bridge, name: "novaScanQR")
        config.userContentController.add(bridge, name: "novaSecure")
        config.userContentController.add(bridge, name: "novaLock")
        config.userContentController.add(bridge, name: "novaOTA")
        NovaOTA.activatePendingOnLaunch()
        NovaQRScanner.shared.coordinator = bridge
        NovaNotifications.shared.webView = bridge
        config.userContentController.addUserScript(WKUserScript(
            source: Coordinator.bridgeScript,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true))
        NotificationCenter.default.addObserver(
            bridge, selector: #selector(Coordinator.appBackgrounded),
            name: UIApplication.didEnterBackgroundNotification,
            object: nil)
        NotificationCenter.default.addObserver(
            bridge, selector: #selector(Coordinator.appForegrounded),
            name: UIApplication.didBecomeActiveNotification,
            object: nil)
        let web = WKWebView(frame: .zero, configuration: config)
        bridge.webView = web
        web.navigationDelegate = bridge
        web.uiDelegate = bridge
        web.allowsBackForwardNavigationGestures = true
        web.isOpaque = false
        web.backgroundColor = UIColor(
            red: 0.05, green: 0.06, blue: 0.07, alpha: 1)
        web.scrollView.backgroundColor = web.backgroundColor
        if let url = URL(string: "nova://app/index.html") {
            web.load(URLRequest(url: url))
        }
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate,
        WKUIDelegate, WKScriptMessageHandler {
        weak var webView: WKWebView?
        @objc func appForegrounded() {
            checkOTA()
            // Back from iPhone Settings: permission may have
            // just changed — re-report it (seq43).
            NovaNotifications.shared.reportPermission()
            NovaNotifications.shared.scheduleRefresh()
        }
        func deliverNotifResult(_ words: String) {
            let safe = words.replacingOccurrences(
                of: "'", with: "")
            webView?.evaluateJavaScript(
                "window.dispatchEvent(new CustomEvent(" +
                "'nova-notif-result',{detail:{words:'" +
                safe + "'}}))")
        }
        func checkOTA() {
            NovaOTA.check(progress: { [weak self] pct, words in
                DispatchQueue.main.async {
                    let safe = words.replacingOccurrences(
                        of: "'", with: "")
                    self?.webView?.evaluateJavaScript(
                        "window.dispatchEvent(new CustomEvent(" +
                        "'nova-ota-progress',{detail:{pct:" +
                        "\(Int(pct)),words:'" + safe + "'}}))")
                }
            }) { [weak self] status, ready, latest in
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    let safe = status.replacingOccurrences(
                        of: "'", with: "")
                    self.webView?.evaluateJavaScript(
                        "window.dispatchEvent(new CustomEvent(" +
                        "'nova-ota-status',{detail:{status:'" +
                        safe + "',seq:" +
                        "\(NovaOTA.activeSeq),ready:" +
                        (ready.map(String.init) ?? "null") +
                        ",latest:" +
                        (latest.map(String.init) ?? "null") +
                        "}}))")
                }
            }
        }
        @objc func appBackgrounded() {
            NovaNotifications.shared.scheduleRefresh()
            webView?.evaluateJavaScript(
                "window.dispatchEvent(new Event('nova-lock-now'))")
        }
        func authResult(id: String, ok: Bool) {
            let safe = id.replacingOccurrences(
                of: "'", with: "")
            webView?.evaluateJavaScript(
                "window.dispatchEvent(new CustomEvent(" +
                "'nova-auth-result',{detail:{id:'\(safe)'," +
                "ok:\(ok ? "true" : "false")}}))")
        }
        func deliverNotifPermission(_ state: String) {
            let safe = state.replacingOccurrences(of: "'", with: "")
            webView?.evaluateJavaScript(
                "window.__novaNotifPerm='\(safe)';" +
                "if(window.__novaRefreshChecklist)" +
                "window.__novaRefreshChecklist();")
        }
        func deliverPendingAction() {
            guard let payload = UserDefaults.standard
                    .dictionary(forKey: "nova.pendingAction"),
                  let data = try? JSONSerialization.data(
                    withJSONObject: payload),
                  let json = String(data: data, encoding: .utf8)
            else { return }
            UserDefaults.standard.removeObject(
                forKey: "nova.pendingAction")
            webView?.evaluateJavaScript(
                "window.dispatchEvent(new CustomEvent(" +
                "'nova-native-action',{detail:\(json)}))")
        }
        // Seq40: JS confirm()/alert() panels. Without these
        // WKWebView returns false silently, so tapping
        // Emergency Stop (and Sign out) did NOTHING in the
        // iOS app (Dec 14).
        func webView(_ webView: WKWebView,
                     runJavaScriptConfirmPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo,
                     completionHandler: @escaping (Bool) -> Void) {
            let alert = UIAlertController(
                title: "Nova", message: message,
                preferredStyle: .alert)
            alert.addAction(UIAlertAction(
                title: "Cancel", style: .cancel) { _ in
                completionHandler(false) })
            alert.addAction(UIAlertAction(
                title: "OK", style: .default) { _ in
                completionHandler(true) })
            present(alert)
        }
        func webView(_ webView: WKWebView,
                     runJavaScriptAlertPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo,
                     completionHandler: @escaping () -> Void) {
            let alert = UIAlertController(
                title: "Nova", message: message,
                preferredStyle: .alert)
            alert.addAction(UIAlertAction(
                title: "OK", style: .default) { _ in
                completionHandler() })
            present(alert)
        }
        private func present(_ alert: UIAlertController) {
            var top = UIApplication.shared.connectedScenes
                .compactMap { $0 as? UIWindowScene }
                .flatMap { $0.windows }
                .first { $0.isKeyWindow }?.rootViewController
            while let presented = top?.presentedViewController {
                top = presented
            }
            top?.present(alert, animated: true)
        }
        func webView(_ webView: WKWebView,
                     didFinish navigation: WKNavigation!) {
            deliverPendingAction()
            checkOTA()
            NovaNotifications.shared.reportPermission()
            UIApplication.shared.applicationIconBadgeNumber = 0
        }
        // Notification shim: the web app calls new Notification()
        // and Notification.requestPermission(); route those to
        // real iOS local notifications. Push (closed-app) still
        // needs APNs + a paid developer account, so this covers
        // alerts while Nova is running/recently used.
        static var bridgeScript: String {
            let token = NovaSecurity.loadToken() ?? ""
            let escaped = token
                .replacingOccurrences(of: "\\", with: "\\\\")
                .replacingOccurrences(of: "'", with: "\\'")
            return """
        window.NovaNative = 'ios-altstore';
        window.__novaWwwSeq = \(NovaOTA.activeSeq);
        window.__novaNativeVersion = \(NovaOTA.nativeVersion);
        window.__novaSecureToken = '\(escaped)';
        (function () {
          function post(title, body) {
            try {
              window.webkit.messageHandlers.novaNotify
                .postMessage({ title: String(title || 'Nova'),
                               body: String(body || ''), kind: window.__novaNotifKind || 'update' });
            } catch (e) {}
          }
          function NovaNotification(title, opts) {
            post(title, opts && opts.body);
          }
          NovaNotification.permission = 'granted';
          NovaNotification.requestPermission = function () {
            return Promise.resolve('granted');
          };
          try { window.Notification = NovaNotification; } catch (e) {}
        })();
        """
        }

        func userContentController(
            _ userContentController: WKUserContentController,
            didReceive message: WKScriptMessage
        ) {
            guard let dict = message.body as? [String: Any]
            else { return }
            if message.name == "novaOTA" {
                switch dict["action"] as? String {
                case "check": checkOTA()
                case "apply":
                    if NovaOTA.applyPending() {
                        webView?.load(URLRequest(url: URL(
                            string: "nova://app/index.html")!))
                    }
                case "rollback":
                    _ = NovaOTA.rollback()
                    webView?.load(URLRequest(url: URL(
                        string: "nova://app/index.html")!))
                default: break
                }
                return
            }
            if message.name == "novaScanQR" {
                NovaQRScanner.shared.present(); return
            }
            if message.name == "novaSecure" {
                if (dict["action"] as? String) == "clear" {
                    NovaSecurity.clearToken()
                } else if let token = dict["token"] as? String {
                    NovaSecurity.saveToken(token)
                }
                if let addr = dict["addr"] as? String, !addr.isEmpty {
                    UserDefaults.standard.set(addr, forKey: "nova.base")
                }
                return
            }
            if message.name == "novaLock" {
                let id = dict["id"] as? String ?? "unlock"
                let reason = dict["reason"] as? String ?? "Unlock Nova"
                NovaSecurity.authenticate(reason: reason) {
                    [weak self] ok in self?.authResult(id: id, ok: ok)
                }
                return
            }
            if message.name == "novaConfig" {
                NovaNotifications.shared.saveConfig(dict); return
            }
            guard message.name == "novaNotify" else { return }
            if (dict["action"] as? String) == "request-permission" {
                NovaNotifications.shared.requestPermission(); return
            }
            if (dict["action"] as? String) == "open-settings" {
                NovaNotifications.shared.openSettings(); return
            }
            if (dict["action"] as? String) == "test" {
                NovaNotifications.shared.testNotification()
                return
            }
            NovaNotifications.shared.notify(
                title: dict["title"] as? String ?? "Nova",
                body: dict["body"] as? String ?? "",
                kind: dict["kind"] as? String ?? "update")
        }

        // Mic/camera when the page asks (voice / QR / photo): grant
        // (iOS still shows its own system permission prompt).
        func webView(
            _ webView: WKWebView,
            requestMediaCapturePermissionFor origin: WKSecurityOrigin,
            initiatedByFrame frame: WKFrameInfo,
            type: WKMediaCaptureType,
            decisionHandler: @escaping (WKPermissionDecision) -> Void
        ) {
            decisionHandler(.grant)
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            guard let url = navigationAction.request.url else {
                decisionHandler(.allow)
                return
            }
            if ["tel", "sms", "mailto"].contains(url.scheme ?? "") {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }
    }
}

// Serves www at nova://app/... — OTA copy when newer (seq43),
// bundled www as fallback. Origin never changes, so pairing
// (localStorage + Keychain) survives every OTA update.
final class BundleSchemeHandler: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView,
                 start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(
                URLError(.badURL))
            return
        }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        let rel = String(path.dropFirst())
        guard !rel.contains(".."),
              let data = NovaOTA.data(forRelPath: rel)
        else {
            urlSchemeTask.didFailWithError(
                URLError(.fileDoesNotExist))
            return
        }
        let mime: String
        switch (rel as NSString).pathExtension.lowercased() {
        case "html": mime = "text/html"
        case "js": mime = "text/javascript"
        case "css": mime = "text/css"
        case "png": mime = "image/png"
        case "jpg", "jpeg": mime = "image/jpeg"
        case "svg": mime = "image/svg+xml"
        case "webmanifest": mime = "application/manifest+json"
        case "json": mime = "application/json"
        default: mime = "application/octet-stream"
        }
        let response = URLResponse(
            url: url, mimeType: mime,
            expectedContentLength: data.count,
            textEncodingName: "utf-8")
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView,
                 stop urlSchemeTask: WKURLSchemeTask) {}
}
