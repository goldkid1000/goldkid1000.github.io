import Foundation

/// Real values only. nil = UNRECORDED until Vicont protocol is verified on the user's scooter.
struct ScooterState {
    var speedKmh: Double? = nil
    var batteryPercent: Int? = nil
    var rangeKm: Double? = nil
    var tripKm: Double? = nil
    var totalKm: Double? = nil
    var locked: Bool? = nil
    var lightOn: Bool? = nil
    var mode: String? = nil
    var cruiseOn: Bool? = nil
    var speedLimitKmh: Double? = nil
    var faultCode: String? = nil
    static let unrecorded = ScooterState()
}
enum ProtocolGate {
    /// Flip ONLY after commands are captured/verified on the exact scooter model
    /// and each write is tested stationary, one at a time, with unlock recovery known.
    static let verified = false
    static let reason = "Protocol not verified yet — controls are read-only so the scooter can't be locked out or damaged."
}
