import WebKit
import XCTest

@testable import Console

final class ConsoleTests: XCTestCase {
  private var deadline: TimeInterval { ProcessInfo.processInfo.systemUptime + 60 }
  func connect(_ host: Pair, _ client: Pair) throws -> Data? {
    let pub = try XCTUnwrap(client.handshake(host.start()!))
    let reveal = try XCTUnwrap(host.handshake(pub))
    let hello = try XCTUnwrap(client.handshake(reveal))
    return try host.handshake(hello)
  }

  func testPairReconnectRevokeReplay() throws {
    let host = Pair(host: true, saved: nil, expires: deadline)
    let client = Pair(host: false, saved: nil, expires: deadline)
    XCTAssertNil(try connect(host, client))
    XCTAssertEqual(client.code?.count, 6)
    XCTAssertFalse(host.ready)
    let approval = try host.approve(client.code)
    XCTAssertThrowsError(try host.approve(client.code))
    _ = try host.handshake(client.handshake(approval)!)
    XCTAssertTrue(host.ready && client.ready)
    XCTAssertEqual(host.credential, client.credential)
    let text = Data("move left".utf8)
    let frame = try client.seal(text)
    XCTAssertEqual(try host.open(frame), text)
    XCTAssertThrowsError(try host.open(frame))
    let next = Pair(host: true, saved: host.credential, expires: deadline)
    let peer = Pair(host: false, saved: client.credential, expires: deadline)
    let accepted = try XCTUnwrap(connect(next, peer))
    _ = try next.handshake(peer.handshake(accepted)!)
    XCTAssertTrue(next.ready && peer.ready)
    XCTAssertThrowsError(try next.open(frame))
    XCTAssertThrowsError(
      try connect(
        Pair(host: true, saved: nil, expires: deadline),
        Pair(host: false, saved: client.credential, expires: deadline)))
  }

  func testOneAttemptAndExpiry() throws {
    let host = Pair(host: true, saved: nil, expires: deadline)
    let peer = Pair(host: false, saved: nil, expires: deadline)
    _ = try connect(host, peer)
    XCTAssertThrowsError(try host.approve(peer.code == "111111" ? "222222" : "111111"))
    XCTAssertThrowsError(try host.approve(peer.code))
    XCTAssertThrowsError(try Pair(host: false, saved: nil, expires: 0).handshake(Data(count: 32)))
  }

  func testBridgeIsolation() throws {
    XCTAssertThrowsError(try Message(peer: Message(.disconnect).data))
    XCTAssertThrowsError(try Message(peer: Message(.status).data))
    XCTAssertThrowsError(try Message(.request, text: ""))
    let message = try Message(.request, text: "move left", target: ["x": 2])
    let obj =
      try JSONSerialization.jsonObject(with: Message(peer: message.data).data) as! [String: Any]
    XCTAssertEqual(obj["target"] as? [String: Int], ["x": 2])
  }

  func testIndependentStopHeartbeatAndStaleBuild() throws {
    var calls = [Command]()
    var replies = [Bridge.Completion]()
    var delivered = [Command]()
    let relay = Relay {
      calls.append($0.kind)
      replies.append($1)
    }
    relay.deliver = { command, _ in delivered.append(command) }
    let ok = Reply(
      kind: "ok", say: "", bounce: 2, enabled: true, recording: false, recordingKnown: false,
      scene: [])
    relay.connection(true)
    replies[0](ok)
    try relay.accept(Message(.request, text: "undo"))
    relay.poll()
    relay.stop()
    XCTAssertEqual(calls, [.status, .request, .status, .stop])
    replies[3](ok)
    replies[2](ok)
    XCTAssertEqual(delivered, [.status, .stop])
    relay.connection(false)
    XCTAssertEqual(calls.suffix(2), [.stop, .disconnect])
    relay.connection(true)
    replies[1](ok)
    XCTAssertFalse(delivered.contains(.request))
  }

  func testTrainingIgnoresRevealChanges() {
    let room = Room()
    let reply = Reply(kind: "status", say: "", bounce: 10, enabled: true, recording: true,
                      recordingKnown: true, scene: [], room: "reveal")
    room.apply(Update(command: "status", result: reply))
    XCTAssertTrue(room.recording == true)
    XCTAssertFalse(room.enabled)
    XCTAssertNil(room.game.latest)
  }

  func testUnknownCapture() {
    let room = Room()
    let reply = Reply(
      kind: "stop", say: "", bounce: 0, enabled: true, recording: false, recordingKnown: false,
      scene: [])
    room.game.latest = reply.snapshot
    room.apply(Update(command: "stop", result: reply))
    XCTAssertNil(room.recording)
    XCTAssertTrue(room.stopping)
    room.apply(Update(command: "status", result: reply))
    XCTAssertNil(room.recording)
    XCTAssertTrue(room.enabled)
  }

  func testOfflineSceneIsolation() throws {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: root) }
    let cache = Cache(reveal: false, directory: root)
    let point = Pad(x: 3, y: 1, z: -3)
    let snapshot = Snapshot(bounce: 1, scene: [["type": .string("box"), "x": .number(2)]], pad: point)
    try cache.store(snapshot)
    XCTAssertEqual(Cache(reveal: false, directory: root).read(), snapshot)
    XCTAssertEqual(cache.read()?.detail["pad"] as? [String: Double], ["x": 3, "y": 1, "z": -3])
    XCTAssertNil(Cache(reveal: true, directory: root).read())
    XCTAssertThrowsError(
      try cache.store(Snapshot(bounce: 0, scene: Array(repeating: [:], count: 25))))
    XCTAssertEqual(cache.read(), snapshot)
  }
  func testScoreWithoutAudio() {
    var run = Benchmark()
    run.score("Undo!", milliseconds: 300)
    run.score(nil, milliseconds: 100)
    XCTAssertEqual(run.summary, "Cold 300 ms · Warm mean 100 ms · 1/2 errors")
  }

  @MainActor func testBundledModuleAndEvents() throws {
    _ = NSApplication.shared
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: root) }
    try Data(#"<script type="module" crossorigin src="./game.js"></script>"#.utf8).write(
      to: root.appendingPathComponent("index.html"))
    try Data(
      """
      new WebAssembly.Module(new Uint8Array([0,97,115,109,1,0,0,0]))
      window.addEventListener("spark-change",e=>{
        window.dispatchEvent(new CustomEvent("spark-request",{detail:{text:location.search,target:e.detail.bounce + e.detail.scene[0].x}}))
      })
      """.utf8
    ).write(to: root.appendingPathComponent("game.js"))
    let game = Game(root: root)
    let done = expectation(description: "module received native change")
    game.event = { name, detail in
      XCTAssertEqual(name, "spark-request")
      XCTAssertEqual(detail["text"] as? String, "?training&workshop")
      XCTAssertEqual(detail["target"] as? Int, 6)
      done.fulfill()
    }
    let web = game.make(reveal: false)
    game.change(Snapshot(bounce: 4, scene: [["x": .number(2)]]))
    withExtendedLifetime(web) { wait(for: [done], timeout: 8) }
  }
}
