import Combine
import Network
import XCTest

@testable import Console

final class LoopbackTests: XCTestCase {
  @MainActor func testPairedTCPAndDiskReconnect() throws {
    let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: directory) }
    for first in [true, false] {
      let host = Link(host: true, directory: directory)
      let client = Link(host: false, directory: directory)
      XCTAssertEqual(host.paired, !first)
      XCTAssertEqual(client.paired, !first)
      if first {
        host.arm()
        client.arm()
      }
      let params = NWParameters.tcp
      params.requiredInterfaceType = .loopback
      let listener = try NWListener(using: params)
      defer {
        listener.cancel()
        host.drop()
        client.drop()
      }
      let received = expectation(description: "encrypted request")
      let approval = host.$pending.sink { pending in
        if pending { DispatchQueue.main.async { host.approve(client.code) } }
      }
      let payload = Data("synthetic".utf8)
      client.onChange = { if $0 { client.send(payload) } }
      host.onData = { data in
        XCTAssertEqual(data, payload)
        received.fulfill()
      }
      listener.newConnectionHandler = { host.connect($0) }
      listener.stateUpdateHandler = { [weak listener] state in
        if case .ready = state, let port = listener?.port {
          client.connect(NWConnection(host: "127.0.0.1", port: port, using: .tcp))
        }
      }
      listener.start(queue: .main)
      withExtendedLifetime(approval) { wait(for: [received], timeout: 5) }
      XCTAssertTrue(host.online && client.online)
      if !first {
        host.revoke()
        XCTAssertFalse(host.online)
        XCTAssertFalse(Link(host: true, directory: directory).paired)
      }
    }
  }
}
