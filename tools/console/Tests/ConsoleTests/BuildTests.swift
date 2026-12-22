import WebKit
import XCTest

@testable import Console

final class BuildTests: XCTestCase {
  private func pack(_ files: [String: [String: String]]) throws -> Data {
    try (JSONEncoder().encode(files) as NSData).compressed(using: .zlib) as Data
  }
  private func folder() throws -> URL {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    addTeardownBlock { try? FileManager.default.removeItem(at: root) }
    return root
  }
  /// Text that does not compress, so the build needs several pieces.
  private var noise: String { Data((0..<120_000).map { _ in UInt8.random(in: 0...255) }).base64EncodedString() }

  func testPiecesArriveCheckedAndSurviveRestart() throws {
    let root = try folder()
    let data = try pack(["index.html": ["text": "<p>☃</p>"], "a.png": ["base64": "AAEC"], "noise.js": ["text": noise]])
    let id = Build.hash(data)
    XCTAssertGreaterThan(data.count, Pieces.size * 2)
    var fetched = 0
    let source = BuildSource { asked, done in
      fetched += 1
      done(asked == id ? data : nil)
    }
    XCTAssertFalse(source.answer(try Message(.request, text: "hello").data) { _ in XCTFail() })
    XCTAssertTrue(source.answer(try JSONEncoder().encode(Pieces.Ask(build: "other", offset: 0))) { _ in XCTFail() })
    XCTAssertTrue(source.answer(try JSONEncoder().encode(Pieces.Ask(build: id, offset: -1))) { _ in XCTFail() })
    let receiver = BuildReceiver(reveal: false, directory: root)
    var asks = [Data]()
    receiver.want(id) { asks.append($0) }
    receiver.want(id) { _ in XCTFail("Asked again while a piece is on its way") }
    var built: Build?
    while let ask = asks.popLast() {
      XCTAssertTrue(source.answer(ask) { frame in
        XCTAssertLessThanOrEqual(frame.count, Pieces.size + 9)
        built = receiver.accept(frame) { asks.append($0) }
        XCTAssertNil(receiver.accept(frame) { _ in XCTFail("Used the same piece twice") })
      })
    }
    XCTAssertEqual(fetched, 2)
    XCTAssertEqual(built?.id, id)
    XCTAssertEqual(built?.files["index.html"], Data("<p>☃</p>".utf8))
    XCTAssertEqual(built?.files["a.png"], Data([0, 1, 2]))
    XCTAssertEqual(BuildReceiver(reveal: false, directory: root).saved()?.id, id)
    XCTAssertNil(BuildReceiver(reveal: true, directory: root).saved())
    receiver.forget()
    XCTAssertNil(receiver.saved())
  }

  func testDamagedOrWrongBuildsNeverRun() throws {
    let receiver = BuildReceiver(reveal: false, directory: try folder())
    let data = try pack(["index.html": ["text": "x"]])
    receiver.want(String(repeating: "0", count: 64)) { _ in }
    XCTAssertNil(receiver.accept(try XCTUnwrap(Pieces.frame(data, at: 0))) { _ in })
    XCTAssertNil(receiver.saved())
    XCTAssertNil(Pieces.read(Data([Pieces.marker, 1])))
    XCTAssertThrowsError(try Build(Data("junk".utf8)))
    XCTAssertThrowsError(try Build(pack(["game.js": ["text": "x"]])))
  }

  @MainActor func testSwapKeepsThePlayerAndWaitsForTyping() throws {
    _ = NSApplication.shared
    let url = URL(fileURLWithPath: #filePath)
      .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
      .appendingPathComponent("../../games/iron-foundry/dist-console").standardizedFileURL
    var files = [String: [String: String]]()
    for case let file as URL in try XCTUnwrap(FileManager.default.enumerator(at: url, includingPropertiesForKeys: nil))
    where !file.hasDirectoryPath {
      let name = String(file.standardizedFileURL.path.dropFirst(url.path.count + 1))
      files[name] = ["base64": try Data(contentsOf: file).base64EncodedString()]
    }
    let page = try String(contentsOf: url.appendingPathComponent("index.html"), encoding: .utf8)
    files["index.html"] = ["text": page.replacingOccurrences(of: "<body>", with: "<body data-build=\"new\">")]
    let next = try Build(pack(files))
    let game = Game(root: url)
    let web = game.make(reveal: false)
    web.frame = NSRect(x: 0, y: 0, width: 1000, height: 700)
    game.change(Snapshot(bounce: 10, scene: []))

    func until(_ script: String, _ what: String) {
      let met = expectation(description: what)
      let end = Date().addingTimeInterval(20)
      func probe() {
        web.evaluateJavaScript("!!(\(script))") { value, _ in
          if value as? Bool == true { met.fulfill() }
          else if Date() < end { DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { probe() } }
        }
      }
      probe()
      wait(for: [met], timeout: 22)
    }
    func swap(_ build: Build?, expect moved: Bool) {
      let decided = expectation(description: "swap decided")
      let started = moved ? expectation(description: "new build playing") : nil
      game.swap(to: build, started: { started?.fulfill() }) { XCTAssertEqual($0, moved); decided.fulfill() }
      wait(for: [decided] + (started.map { [$0] } ?? []), timeout: 22)
    }
    until("window.__game?.state.bounce === 10", "first build")
    until("Object.assign(window.__game.state.position, {x: -4, z: 5}) && document.querySelector('#type').click() === undefined && (document.querySelector('footer input').value = 'half a thought')", "typing")
    swap(next, expect: false)
    XCTAssertNil(game.build)
    until("document.querySelector('footer input').value === 'half a thought' && document.querySelector('#type').click() === undefined", "draft kept")
    swap(next, expect: true)
    XCTAssertEqual(game.build?.id, next.id)
    until("document.body.dataset.build === 'new' && window.__game.state.position.x === -4 && window.__game.state.position.z === 5 && window.__game.state.bounce === 10", "same place in the new build")
    swap(nil, expect: true)
    until("!document.body.dataset.build && window.__game.state.position.x === -4", "back to the app's own copy")
    // A frozen game can't hold up its own replacement.
    web.evaluateJavaScript("setTimeout(() => { const end = Date.now() + 5000; while (Date.now() < end); }, 0)")
    swap(next, expect: true)
    XCTAssertTrue(web.backForwardList.backList.isEmpty, "Old games stay in memory")
    withExtendedLifetime((web, game)) {}
  }

  /// The game must come back by itself, with the player in the same place, when graphics die.
  @MainActor func testDeadGraphicsAreRestartedInPlace() throws {
    _ = NSApplication.shared
    let url = URL(fileURLWithPath: #filePath)
      .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
      .appendingPathComponent("../../games/iron-foundry/dist-console").standardizedFileURL
    let game = Game(root: url)
    let web = game.make(reveal: false)
    web.frame = NSRect(x: 0, y: 0, width: 900, height: 540)
    func until(_ script: String, _ what: String) {
      let met = expectation(description: what)
      let end = Date().addingTimeInterval(20)
      func probe() {
        web.evaluateJavaScript("!!(\(script))") { value, _ in
          if value as? Bool == true { met.fulfill() }
          else if Date() < end { DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { probe() } }
        }
      }
      probe()
      wait(for: [met], timeout: 22)
    }
    until("window.__game?.previewFrame && Object.assign(window.__game.state.position, {x: -4, z: 5}) && (window.old = true)", "playing")
    let before = try XCTUnwrap(game.graphics)
    until("document.querySelector('#app canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext() === undefined", "graphics die")
    until("!window.old && window.__game?.previewFrame && window.__game.state.position.x === -4 && window.__game.state.position.z === 5", "back in the same place")
    let drawn = expectation(description: "drawing again")
    game.canvasFrame { XCTAssertNotNil($0); drawn.fulfill() }
    wait(for: [drawn], timeout: 15)
    XCTAssertNotEqual(game.graphics, before)
    withExtendedLifetime((web, game)) {}
  }

  func testOnlyDeliberateInputCountsAndEachIsUsedOnce() throws {
    var gesture = Gesture()
    XCTAssertFalse(gesture.take(.request, 5))
    gesture.note(.talk, 5)
    XCTAssertFalse(gesture.take(.request, 5.1))
    gesture.note(.request, 5.2)
    XCTAssertTrue(gesture.take(.request, 5.5))
    XCTAssertFalse(gesture.take(.request, 5.6))
    gesture.note(.request, 6)
    XCTAssertFalse(gesture.take(.request, 7.5))
    func key(_ code: UInt16, repeating: Bool = false) throws -> NSEvent {
      try XCTUnwrap(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0,
        context: nil, characters: "x", charactersIgnoringModifiers: "x", isARepeat: repeating, keyCode: code))
    }
    XCTAssertEqual(Gesture.use(try key(36)), .request)
    XCTAssertEqual(Gesture.use(try key(9)), .talk)
    XCTAssertNil(Gesture.use(try key(36, repeating: true)))
    for play: UInt16 in [49, 13, 0, 1, 2] { XCTAssertNil(Gesture.use(try key(play)), "Moving and jumping never count") }
  }
}
