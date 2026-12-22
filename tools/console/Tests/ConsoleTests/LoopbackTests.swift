import Combine
import Network
import WebKit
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
      let sender = GamePreview(), receiver = GamePreview()
      let bundle = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("../../games/iron-foundry/dist-console").standardizedFileURL
      let game = Game(root: bundle)
      let web = first ? nil : game.make(reveal: false)
      // A cold WebGL start can take seconds on an old Mac. Hold the first frame
      // past the three-second reply limit: sharing must wait, not switch off.
      web?.configuration.userContentController.addUserScript(WKUserScript(source: """
        const wrap = setInterval(() => {
          const draw = window.__game?.previewFrame;
          if (!draw) return;
          clearInterval(wrap);
          let cold = true;
          window.__game.previewFrame = () => {
            const start = performance.now();
            while (cold && performance.now() - start < 3500);
            cold = false;
            return draw();
          };
        }, 0);
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
      web?.frame = NSRect(x: 0, y: 0, width: 900, height: 540)
      var count = 0
      client.onChange = { [weak client] online in
        guard online, let client else { sender.reset(); return }
        XCTAssertFalse(sender.sharing)
        if first { client.send(payload) }
        else { sender.start(client, game: game) }
      }
      client.onData = { [weak client] data in
        XCTAssertEqual(data, GamePreview.ack)
        sender.acknowledge()
        if count == 2, let client { sender.stop(client) }
      }
      host.onData = { [weak host] data in
        if first {
          XCTAssertEqual(data, payload)
          received.fulfill()
        } else if data == GamePreview.stopped {
          XCTAssertFalse(receiver.accept(data))
          XCTAssertNil(receiver.image)
          XCTAssertFalse(sender.sharing)
          XCTAssertEqual(count, 2)
          received.fulfill()
        } else {
          XCTAssertTrue(receiver.accept(data))
          count += 1
          host?.send(GamePreview.ack)
        }
      }
      listener.newConnectionHandler = { host.connect($0) }
      listener.stateUpdateHandler = { [weak listener] state in
        if case .ready = state, let port = listener?.port {
          client.connect(NWConnection(host: "127.0.0.1", port: port, using: .tcp))
        }
      }
      listener.start(queue: .main)
      withExtendedLifetime((approval,web)) { wait(for: [received], timeout: 40) }
      XCTAssertTrue(host.online && client.online)
      if !first {
        host.revoke()
        XCTAssertFalse(host.online)
        XCTAssertFalse(Link(host: true, directory: directory).paired)
      }
    }
  }
}
