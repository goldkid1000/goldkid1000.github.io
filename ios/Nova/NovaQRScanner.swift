import AVFoundation
import UIKit

// Native QR pairing scanner for the AltStore app.
//
// The web gate posts to the novaScanQR bridge; this presents
// the real iPhone camera, reads one QR code, and hands the
// text back to the page as a `nova-qr-scanned` event. The
// pairing QR carries the PC address + 6-digit code together,
// which is what the AltStore app was missing (it starts with
// no PC address, so a typed code alone could not pair).
// Keeps the camera preview filling the screen on rotation.
// (Preview layers do not autoresize; layout resizes them.)
private final class ScannerViewController: UIViewController {
    var previewLayer: AVCaptureVideoPreviewLayer?
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        previewLayer?.frame = view.bounds
    }
}

final class NovaQRScanner: NSObject,
    AVCaptureMetadataOutputObjectsDelegate {
    static let shared = NovaQRScanner()
    weak var coordinator: NovaWebView.Coordinator?
    private var session: AVCaptureSession?
    private var presenter: UIViewController?
    private var finished = false

    func present() {
        finished = false
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            showScanner()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) {
                [weak self] granted in
                DispatchQueue.main.async {
                    if granted {
                        self?.showScanner()
                    } else {
                        self?.deliver(error:
                            "Camera was not allowed. Allow " +
                            "camera for Nova in Settings, or " +
                            "type the 6-digit code instead.")
                    }
                }
            }
        default:
            deliver(error:
                "Camera is off for Nova. Settings > Nova > " +
                "Camera on, then tap Scan QR again — or " +
                "type the 6-digit code instead.")
        }
    }

    private func showScanner() {
        guard let device = AVCaptureDevice.default(
                for: .video),
              let input = try? AVCaptureDeviceInput(
                device: device)
        else {
            deliver(error: "No camera found on this iPhone.")
            return
        }
        let session = AVCaptureSession()
        guard session.canAddInput(input) else {
            deliver(error: "Camera could not start.")
            return
        }
        session.addInput(input)
        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else {
            deliver(error: "Camera could not start.")
            return
        }
        session.addOutput(output)
        output.setMetadataObjectsDelegate(
            self, queue: DispatchQueue.main)
        output.metadataObjectTypes = [.qr]
        self.session = session

        let vc = ScannerViewController()
        vc.view.backgroundColor = .black
        let preview = AVCaptureVideoPreviewLayer(
            session: session)
        preview.videoGravity = .resizeAspectFill
        preview.frame = vc.view.bounds
        vc.previewLayer = preview
        vc.view.layer.addSublayer(preview)

        let label = UILabel()
        label.text = "Point at the QR Nova shows at the PC"
        label.textColor = .white
        label.font = .boldSystemFont(ofSize: 17)
        label.textAlignment = .center
        label.numberOfLines = 2
        label.translatesAutoresizingMaskIntoConstraints = false
        vc.view.addSubview(label)

        let cancel = UIButton(type: .system)
        cancel.setTitle("Cancel", for: .normal)
        cancel.titleLabel?.font = .boldSystemFont(ofSize: 18)
        cancel.setTitleColor(.white, for: .normal)
        cancel.backgroundColor = UIColor(
            red: 0.85, green: 0.42, blue: 0.08, alpha: 1)
        cancel.layer.cornerRadius = 14
        cancel.translatesAutoresizingMaskIntoConstraints = false
        cancel.addTarget(
            self, action: #selector(cancelTapped),
            for: .touchUpInside)
        vc.view.addSubview(cancel)

        NSLayoutConstraint.activate([
            label.topAnchor.constraint(
                equalTo: vc.view.safeAreaLayoutGuide.topAnchor,
                constant: 24),
            label.leadingAnchor.constraint(
                equalTo: vc.view.leadingAnchor, constant: 24),
            label.trailingAnchor.constraint(
                equalTo: vc.view.trailingAnchor, constant: -24),
            cancel.bottomAnchor.constraint(
                equalTo: vc.view.safeAreaLayoutGuide
                    .bottomAnchor, constant: -32),
            cancel.centerXAnchor.constraint(
                equalTo: vc.view.centerXAnchor),
            cancel.widthAnchor.constraint(equalToConstant: 200),
            cancel.heightAnchor.constraint(equalToConstant: 52),
        ])
        vc.modalPresentationStyle = .fullScreen
        presenter = vc
        topViewController()?.present(vc, animated: true) {
            DispatchQueue.global(qos: .userInitiated).async {
                session.startRunning()
            }
        }
    }

    @objc private func cancelTapped() {
        finish(text: nil, error:
            "QR scan cancelled — tap Scan QR to try again, " +
            "or type the 6-digit code.")
    }

    func metadataOutput(
        _ output: AVCaptureMetadataOutput,
        didOutput metadataObjects: [AVMetadataObject],
        from connection: AVCaptureConnection
    ) {
        guard !finished,
              let object = metadataObjects.first
                as? AVMetadataMachineReadableCodeObject,
              object.type == .qr,
              let text = object.stringValue,
              !text.isEmpty
        else { return }
        UINotificationFeedbackGenerator()
            .notificationOccurred(.success)
        finish(text: text, error: nil)
    }

    private func finish(text: String?, error: String?) {
        guard !finished else { return }
        finished = true
        session?.stopRunning()
        session = nil
        let vc = presenter
        presenter = nil
        if let vc {
            vc.dismiss(animated: true) { [weak self] in
                self?.deliver(text: text, error: error)
            }
        } else {
            deliver(text: text, error: error)
        }
    }

    private func deliver(text: String? = nil,
                         error: String? = nil) {
        var payload: [String: Any] = [:]
        if let text { payload["text"] = text }
        if let error { payload["error"] = error }
        guard let data = try? JSONSerialization.data(
                withJSONObject: payload),
              let json = String(data: data, encoding: .utf8)
        else { return }
        DispatchQueue.main.async { [weak self] in
            self?.coordinator?.webView?.evaluateJavaScript(
                "window.dispatchEvent(new CustomEvent(" +
                "'nova-qr-scanned',{detail:\(json)}))")
        }
    }

    private func topViewController() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
        var top = scenes.flatMap { $0.windows }
            .first { $0.isKeyWindow }?.rootViewController
        while let presented = top?.presentedViewController {
            top = presented
        }
        return top
    }
}
