import WebKit
import XCTest
@testable import Console

final class PreviewTests: XCTestCase {
  @MainActor func testCanvasOnlyExcludesDOM() throws {
    _ = NSApplication.shared
    let url = URL(fileURLWithPath: #filePath)
      .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
      .appendingPathComponent("../../games/iron-foundry/dist-console").standardizedFileURL
    let game = Game(root: url)
    let web = game.make(reveal: false)
    web.frame = NSRect(x: 0, y: 0, width: 900, height: 540)
    let received = expectation(description: "nonblank game with DOM covered")
    let end = Date().addingTimeInterval(15)
    func probe() {
      web.evaluateJavaScript("""
        if(window.__game) {
          const cover=document.createElement('div');
          cover.style='position:fixed;inset:0;z-index:999999;background:magenta';
          document.body.append(cover);
        }
        !!window.__game
        """) { value, error in
        if let error { XCTFail(error.localizedDescription); received.fulfill(); return }
        if (value as? Bool) == true {
          game.canvasFrame { frame in
            defer { received.fulfill() }
            guard let frame else { XCTFail("No frame"); return }
            let monitor = GamePreview()
            XCTAssertFalse(monitor.sharing)
            XCTAssertLessThanOrEqual(frame.count, GamePreview.limit)
            XCTAssertNil(try? Message(peer: frame))
            XCTAssertTrue(monitor.accept(frame))
            XCTAssertNotNil(monitor.image)
            guard let bitmap = NSBitmapImageRep(data: frame) else { XCTFail("Invalid JPEG"); return }
            var colors = Set<Int>()
            for x in stride(from: 0, to: bitmap.pixelsWide, by: 16) {
              for y in stride(from: 0, to: bitmap.pixelsHigh, by: 16) {
                if let color = bitmap.colorAt(x: x, y: y)?.usingColorSpace(.deviceRGB) {
                  colors.insert(Int(color.greenComponent * 255))
                }
              }
            }
            XCTAssertGreaterThan(colors.count, 10)
            XCTAssertFalse(monitor.accept(GamePreview.stopped))
            XCTAssertNil(monitor.image)
          }
        } else if Date() < end { DispatchQueue.main.asyncAfter(deadline: .now()+0.2) { probe() } }
      }
    }
    probe()
    withExtendedLifetime((web,game)) { wait(for: [received], timeout: 18) }
  }

  func testInvalidFramesAndDiagnosticLabels() throws {
    let preview = GamePreview()
    for bad in [Data(), Data([255,216,0]), Data(repeating: 255, count: 48001), Data("secret".utf8)] {
      XCTAssertFalse(preview.accept(bad))
      XCTAssertNil(preview.image)
    }
    let json = #"{"kind":"status","say":"","bounce":0,"enabled":true,"recording":false,"recordingKnown":true,"scene":[],"spending":{"builder":"Opus 5.6","spentUsd":1.25,"limitUsd":5},"build":{"kind":"change","elapsedMs":1902}}"#
    let reply = try JSONDecoder().decode(Reply.self, from: Data(json.utf8))
    XCTAssertEqual(reply.build?.elapsedMs, 1902)
    XCTAssertNil(reply.spending?.showpiece)
    let on = json.replacingOccurrences(of: #""limitUsd":5"#, with: #""limitUsd":5,"showpiece":true"#)
    XCTAssertEqual(try JSONDecoder().decode(Reply.self, from: Data(on.utf8)).spending?.showpiece, true)
    XCTAssertEqual(reply.build?.title, "Built")
    XCTAssertEqual(BuildInfo(kind: "arbitrary", elapsedMs: 0).title, "Unknown")
  }
}
