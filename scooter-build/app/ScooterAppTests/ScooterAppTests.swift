import XCTest
@testable import ScooterApp
final class ScooterAppTests: XCTestCase {
    func testVersionCompare() {
        XCTAssertTrue(VersionCompare.isNewer("0.2.0", than: "0.1.9"))
        XCTAssertFalse(VersionCompare.isNewer("0.1.0", than: "0.1.0"))
        XCTAssertFalse(VersionCompare.isNewer("0.0.9", than: "0.1.0"))
    }
    func testFirmwareGateStaysClosed() {
        var g = FirmwareGate(); g.sha256 = FirmwareGate.sha256(of: Data("x".utf8))
        g.expectedSHA256 = g.sha256!; g.manufacturerConfirmed = true; g.modelConfirmed = true; g.riskConfirmed = true
        XCTAssertTrue(g.hashMatches)
        XCTAssertFalse(g.canSend, "Must stay closed until ProtocolGate.verified")
    }
    func testDashboardStartsUnrecorded() { XCTAssertNil(ScooterState.unrecorded.batteryPercent) }
}
