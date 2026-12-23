import Combine
import Network
import WebKit
import XCTest

@testable import Console

/// The host and the MacBook app together: a typed request comes back as a new build that is
/// fetched over the encrypted pairing and playing before "Ready!" is shown.
final class RoomTests: XCTestCase {
  @MainActor func testRequestBecomesAPlayableBuildAndUndoBringsTheOldOneBack() throws {
    _ = NSApplication.shared
    let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: directory) }
    // A tiny stand-in game that keeps the real page's event names, controls and state shape.
    func pack(_ name: String) throws -> Data {
      let script = """
        window.__game = {state: {position: {x: 0, y: 0, z: 2, ...window.__resume?.position}, facing: 0}};
        window.said = [];
        window.addEventListener('spark-reply', e => window.said.push(e.detail.say));
        document.body.dataset.build = '\(name)';
        setTimeout(() => window.dispatchEvent(new CustomEvent('spark-ready')), 200);
        """
      let files = ["index.html": ["text": "<body><script type=module src=./game.js></script>"], "game.js": ["text": script],
        "noise.js": ["text": Data((0..<90_000).map { _ in UInt8.random(in: 0...255) }).base64EncodedString()]]
      return try (JSONEncoder().encode(files) as NSData).compressed(using: .zlib) as Data
    }
    let builds = [try pack("first"), try pack("second")]
    var current = 0
    var requests = 0
    let post: Bridge.Post = { message, done in
      if message.kind == .request {
        requests += 1
        let body = try! JSONSerialization.jsonObject(with: message.data) as! [String: Any]
        current = body["text"] as? String == "undo" ? 0 : 1
      }
      done(Reply(kind: message.kind == .request ? "change" : "status", say: message.kind == .request ? "Ready \(current)!" : "",
        bounce: 0, enabled: true, recording: false, recordingKnown: true, scene: [],
        spending: Spending(builder: "Fixture", spentUsd: 0.25, limitUsd: 5), bundle: Build.hash(builds[current]), room: "training"))
    }
    let fetch: BuildSource.Fetch = { id, done in done(builds.first { Build.hash($0) == id }) }
    let host = Room(args: ["--host"], directory: directory, post: post, fetch: fetch)
    let console = Room(args: [], directory: directory)
    host.connect()
    console.connect()
    let web = console.game.make(reveal: false)
    host.link.arm()
    console.link.arm()
    let approval = host.link.$pending.sink { [weak host, weak console] pending in
      if pending { DispatchQueue.main.async { host?.link.approve(console?.link.code ?? "") } }
    }
    let params = NWParameters.tcp
    params.requiredInterfaceType = .loopback
    let listener = try NWListener(using: params)
    defer { listener.cancel(); host.link.drop(); console.link.drop() }
    listener.newConnectionHandler = { host.link.connect($0) }
    listener.stateUpdateHandler = { [weak listener] state in
      if case .ready = state, let port = listener?.port {
        console.link.connect(NWConnection(host: "127.0.0.1", port: port, using: .tcp))
      }
    }
    listener.start(queue: .main)

    func until(_ script: String, _ what: String) {
      let met = expectation(description: what)
      let end = Date().addingTimeInterval(12)
      func probe() {
        web.evaluateJavaScript("!!(\(script))") { value, _ in
          if value as? Bool == true { met.fulfill() }
          else if Date() < end { DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { probe() } }
        }
      }
      probe()
      wait(for: [met], timeout: 14)
    }
    until("document.body?.dataset.build === 'first'", "the host's build replaces the app's own copy")
    XCTAssertEqual(console.spending?.line, "$0.25 of $5 today")
    until("Object.assign(window.__game.state.position, {x: 3})", "walk away from the start")
    console.submit("a second build", target: nil)
    until("document.body?.dataset.build === 'second' && window.said.join() === 'Ready 1!'", "new build plays, then says so")
    until("window.__game.state.position.x === 3", "same place")
    console.hear("Build something for a real name")
    XCTAssertEqual(console.note, "Type that one. Speech stays on this Mac.")
    // The page can't ask by itself. One click allows one request.
    let ask = "window.dispatchEvent(new CustomEvent('spark-request', {detail: {text: 'undo'}})) && window.dispatchEvent(new CustomEvent('spark-request', {detail: {text: 'undo'}}))"
    until(ask, "the page asks on its own")
    RunLoop.main.run(until: Date().addingTimeInterval(0.3))
    XCTAssertEqual(requests, 1)
    console.gesture.note(.request)
    until(ask, "the page asks after a click")
    until("document.body?.dataset.build === 'first' && window.said.join() === 'Ready 0!' && window.__game.state.position.x === 3", "undo")
    XCTAssertEqual(requests, 2)
    XCTAssertEqual(BuildReceiver(reveal: false, directory: directory).saved()?.id, Build.hash(builds[0]))
    withExtendedLifetime((approval, web)) {}
  }
}
