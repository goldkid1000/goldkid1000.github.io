import Foundation
import CoreBluetooth

struct DiscoveredDevice: Identifiable {
    let id: UUID; let name: String; var rssi: Int; let peripheral: CBPeripheral
}
struct CharacteristicInfo: Identifiable {
    let id = UUID(); let service: String; let characteristic: String
    let properties: String; var lastValueHex: String?
}

/// Read-only CoreBluetooth: scan, connect, discover services/characteristics,
/// read readable values, subscribe to notifications, log hex for protocol research.
/// It NEVER writes control commands until ProtocolGate.verified is true.
final class BluetoothManager: NSObject, ObservableObject {
    @Published var stateText = "Bluetooth starting…"
    @Published var devices: [DiscoveredDevice] = []
    @Published var connectedName: String?
    @Published var characteristics: [CharacteristicInfo] = []
    @Published var log: [String] = []
    @Published var scooter = ScooterState.unrecorded
    private var central: CBCentralManager!
    private var connected: CBPeripheral?
    override init() { super.init(); central = CBCentralManager(delegate: self, queue: .main) }
    func scan() {
        guard central.state == .poweredOn else { stateText = "Turn Bluetooth on first."; return }
        devices = []; central.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
        stateText = "Scanning… (scooter on, Vicont app closed so it doesn't hold the connection)"
    }
    func stopScan() { central.stopScan(); stateText = "Scan stopped." }
    func connect(_ d: DiscoveredDevice) { stopScan(); connected = d.peripheral; d.peripheral.delegate = self; central.connect(d.peripheral) }
    func disconnect() { if let p = connected { central.cancelPeripheralConnection(p) } }
    /// Gated write path — intentionally refuses today.
    func sendControl(_ name: String) -> String {
        guard ProtocolGate.verified else { return "Blocked: \(name) — \(ProtocolGate.reason)" }
        return "Protocol verified path not implemented in staged build."
    }
    private func addLog(_ s: String) { log.insert("\(Date()) \(s)", at: 0); if log.count > 300 { log.removeLast() } }
}
extension BluetoothManager: CBCentralManagerDelegate {
    func centralManagerDidUpdateState(_ c: CBCentralManager) {
        stateText = c.state == .poweredOn ? "Bluetooth ready. Tap Scan." : "Bluetooth state: \(c.state.rawValue) — check Settings/permissions."
    }
    func centralManager(_ c: CBCentralManager, didDiscover p: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let name = p.name ?? (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? "Unnamed"
        if let i = devices.firstIndex(where: { $0.id == p.identifier }) { devices[i].rssi = RSSI.intValue }
        else { devices.append(DiscoveredDevice(id: p.identifier, name: name, rssi: RSSI.intValue, peripheral: p)) }
        devices.sort { $0.rssi > $1.rssi }
    }
    func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) {
        connectedName = p.name ?? "Scooter"; stateText = "Connected — discovering services (read-only)…"; p.discoverServices(nil)
    }
    func centralManager(_ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        connectedName = nil; characteristics = []; stateText = "Disconnected."
    }
    func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        stateText = "Connect failed: \(error?.localizedDescription ?? "unknown")"
    }
}
extension BluetoothManager: CBPeripheralDelegate {
    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        for s in p.services ?? [] { addLog("Service \(s.uuid)"); p.discoverCharacteristics(nil, for: s) }
    }
    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        for ch in service.characteristics ?? [] {
            var props: [String] = []
            if ch.properties.contains(.read) { props.append("read") }
            if ch.properties.contains(.notify) { props.append("notify") }
            if ch.properties.contains(.write) { props.append("write") }
            if ch.properties.contains(.writeWithoutResponse) { props.append("writeNoResp") }
            characteristics.append(CharacteristicInfo(service: service.uuid.uuidString, characteristic: ch.uuid.uuidString, properties: props.joined(separator: ","), lastValueHex: nil))
            if ch.properties.contains(.read) { p.readValue(for: ch) }
            if ch.properties.contains(.notify) { p.setNotifyValue(true, for: ch) }
        }
    }
    func peripheral(_ p: CBPeripheral, didUpdateValueFor ch: CBCharacteristic, error: Error?) {
        guard let v = ch.value else { return }
        let hex = v.map { String(format: "%02x", $0) }.joined(separator: " ")
        addLog("\(ch.uuid) = \(hex)")
        if let i = characteristics.firstIndex(where: { $0.characteristic == ch.uuid.uuidString }) { characteristics[i].lastValueHex = hex }
        // Values stay UNRECORDED on dashboard until byte meanings are verified — no invented speed/battery.
    }
}
