import WebKit
import XCTest
@testable import Console

final class GameBundleTests: XCTestCase {
  @MainActor func testPracticeInPrivateWebKitBundle() throws {
    _ = NSApplication.shared
    let url = URL(fileURLWithPath: #filePath)
      .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
      .appendingPathComponent("../../games/iron-foundry/dist-console").standardizedFileURL
    XCTAssertTrue(FileManager.default.fileExists(atPath: url.appendingPathComponent("index.html").path),
      "Build the console game first")
    let game = Game(root: url)
    let web = game.make(reveal: false)
    web.frame = NSRect(x: 0, y: 0, width: 1000, height: 700)
    let running = expectation(description: "Private game module, WebGL, Rapier and Workshop controls")
    game.change(Snapshot(bounce: 10, scene: [], pad: Pad(x: 3, y: 1, z: -3)))
    let end = Date().addingTimeInterval(18)
    func probe() {
      web.evaluateJavaScript("""
        window.__game?.state.levelName === 'Practice room' &&
        !!document.querySelector('#talk') && !!document.querySelector('canvas') &&
        window.__game?.state.pad.x === 3 && window.__game?.state.pad.z === -3 &&
        window.__game?.state.bounce === 10
        """) { value, _ in
        if (value as? Bool) == true { running.fulfill() }
        else if Date() < end { DispatchQueue.main.asyncAfter(deadline: .now()+0.2) { probe() } }
      }
    }
    probe()
    withExtendedLifetime((web,game)) { wait(for: [running], timeout: 20) }
  }
}
