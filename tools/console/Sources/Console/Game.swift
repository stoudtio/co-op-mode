import SwiftUI
import UniformTypeIdentifiers
import WebKit

final class Game: NSObject, WKURLSchemeHandler, WKScriptMessageHandler, WKNavigationDelegate {
  let root: URL
  var event: (String, [String: Any]) -> Void = { _, _ in }
  weak var web: WKWebView?
  var ready = false
  var latest: Snapshot?

  init(root: URL) { self.root = root.resolvingSymlinksInPath() }

  /// The build being played. Nil means the copy inside the app.
  private(set) var build: Build?
  private var query = ""
  private var started: (() -> Void)?
  private var resumed: String?
  private var repairs = [Date]()
  private var repairing = false
  private static let events = """
    const broken = () => window.webkit.messageHandlers.spark.postMessage({name:'spark-graphics',detail:{}})
    const getContext = HTMLCanvasElement.prototype.getContext, watched = new WeakSet()
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      const gl = getContext.call(this, kind, ...rest)
      if (!gl || !String(kind).includes('webgl')) return gl
      if (gl.isContextLost()) broken()
      else if (!watched.has(this)) {
        watched.add(this)
        this.addEventListener('webglcontextlost', () => setTimeout(() => this.isConnected && gl.isContextLost() && broken(), 2000))
      }
      return gl
    }
    const ready = live => window.webkit.messageHandlers.spark.postMessage({name:'spark-ready',detail:{live}})
    window.addEventListener('load', () => ready(false))
    window.addEventListener('spark-ready', () => ready(true))
    for (const name of ['spark-request','spark-mic']) {
      window.addEventListener(name, e => window.webkit.messageHandlers.spark.postMessage({name,detail:e.detail}))
    }
    window.addEventListener('blur', () => window.dispatchEvent(new CustomEvent('spark-mic',{detail:{held:false}})))
    """

  func make(reveal: Bool) -> WKWebView {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.setURLSchemeHandler(self, forURLScheme: "workshop")
    config.userContentController.add(self, name: "spark")
    let view = WKWebView(frame: .zero, configuration: config)
    view.navigationDelegate = self
    web = view
    query = reveal ? "workshop" : "training&workshop"
    load(resume: nil)
    return view
  }

  private func load(resume: String?) {
    guard let web else { return }
    ready = false
    resumed = resume
    let scripts = web.configuration.userContentController
    scripts.removeAllUserScripts()
    for source in [resume.map { "window.__resume = " + $0 }, Self.events].compactMap({ $0 }) {
      scripts.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    // Always the same address, so WebKit replaces the old game instead of keeping it in memory
    // as a page to go back to. Responses are no-store, so the new files are always read.
    web.load(URLRequest(url: URL(string: "workshop://game/index.html?" + query)!))
  }

  /// Start with a saved build, before the view exists.
  func begin(with saved: Build?) { if web == nil { build = saved } }

  /// Swap in another build with the player where they were. Waits, reporting false, while
  /// someone is typing or talking. A game that has stopped answering is replaced anyway.
  func swap(to next: Build?, started: @escaping () -> Void, done: @escaping (Bool) -> Void) {
    guard web != nil else { build = next; return done(true) }
    look { [weak self] busy, player in
      guard let self else { return }
      if busy { return done(false) }
      self.build = next
      self.started = started
      self.load(resume: player)
      done(true)
    }
  }

  /// Whether someone is typing or talking, and where the player is. Answers within two seconds.
  private func look(_ done: @escaping (Bool, String?) -> Void) {
    guard let web else { return done(false, nil) }
    var answered = false
    let go = { (state: [String: Any]?) in
      guard !answered else { return }
      answered = true
      // Not-a-number positions can't be written as JSON. Start fresh instead.
      let player = (state?["player"] as? [String: Any]).flatMap {
        JSONSerialization.isValidJSONObject($0) ? try? JSONSerialization.data(withJSONObject: $0) : nil
      }
      done(state?["busy"] as? Bool == true, player.map { String(decoding: $0, as: UTF8.self) })
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 2) { go(nil) }
    web.callAsyncJavaScript("""
      const typing = document.querySelector('footer form:not([hidden]) input')?.value;
      const talking = document.querySelector('#talk')?.getAttribute('aria-pressed') === 'true';
      const {position, facing, discovered, companion} = window.__game?.state ?? {};
      return {busy: !!typing || talking, player: position ? {position: {x: position.x, y: position.y, z: position.z}, facing, discovered: !!discovered, companion: companion || ''} : null};
      """, arguments: [:], in: nil, in: .page) { result in go((try? result.get()) as? [String: Any]) }
  }

  /// WebKit draws the game in a separate process. WebKit has no public name for it.
  var graphics: pid_t? {
    let name = "_gpuProcessIdentifier"
    guard let pool = web?.configuration.processPool, pool.responds(to: Selector((name))),
      let pid = (pool.value(forKey: name) as? NSNumber)?.int32Value, pid > 1 else { return nil }
    return pid
  }

  /// After the graphics chip hangs, that process gives every page a dead context, and reloading
  /// or a new view doesn't help. End it, so WebKit starts a new one, and put the player back.
  private func repair() {
    repairs.removeAll { Date().timeIntervalSince($0) > 60 }
    guard !repairing, repairs.count < 3 else { return }
    repairing = true
    repairs.append(Date())
    look { [weak self] _, player in
      guard let self else { return }
      if let player { self.resumed = player }
      if let pid = self.graphics { kill(pid, SIGKILL) }
      DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
        guard let self else { return }
        self.repairing = false
        self.load(resume: self.resumed)
      }
    }
  }

  func webView(
    _ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    let url = navigationAction.request.url
    decisionHandler(
      url?.scheme == "workshop" && url?.host == "game" && url?.path == "/index.html"
        && navigationAction.targetFrame?.isMainFrame == true ? .allow : .cancel)
  }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    do {
      guard let url = task.request.url, url.host == "game" else { throw Failure.invalid }
      let file = root.appendingPathComponent(url.path).standardizedFileURL.resolvingSymlinksInPath()
      let data: Data
      if let build {
        guard let bytes = build.files[String(url.path.dropFirst())] else { throw Failure.invalid }
        data = bytes
      } else {
        guard file.path.hasPrefix(root.path + "/") else { throw Failure.invalid }
        data = try Data(contentsOf: file)
      }
      let types = ["js": "text/javascript", "mjs": "text/javascript", "wasm": "application/wasm"]
      let mime =
        types[file.pathExtension] ?? UTType(filenameExtension: file.pathExtension)?
        .preferredMIMEType ?? "application/octet-stream"
      let headers = [
        "Content-Type": mime, "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*",
        "Content-Security-Policy":
          "default-src workshop: data: blob:; script-src workshop: blob: 'wasm-unsafe-eval'; style-src workshop: 'unsafe-inline'; frame-src 'none'; form-action 'none'",
      ]
      guard
        let response = HTTPURLResponse(
          url: url, statusCode: 200, httpVersion: nil, headerFields: headers)
      else { throw Failure.invalid }
      task.didReceive(response)
      task.didReceive(data)
      task.didFinish()
    } catch { task.didFailWithError(error) }
  }
  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

  func userContentController(
    _ userContentController: WKUserContentController, didReceive message: WKScriptMessage
  ) {
    guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any],
      let name = body["name"] as? String, let detail = body["detail"] as? [String: Any]
    else { return }
    if name == "spark-ready" {
      ready = true
      if let latest { change(latest) }
      if detail["live"] as? Bool == true {
        started?()
        started = nil
      }
    } else if name == "spark-graphics" {
      repair()
    } else {
      event(name, detail)
    }
  }

  func change(_ snapshot: Snapshot) {
    latest = snapshot
    if ready { dispatch("spark-change", snapshot.detail) }
  }
  func dispatch(_ name: String, _ detail: [String: Any]) {
    web?.callAsyncJavaScript(
      "window.dispatchEvent(new CustomEvent(name,{detail}))",
      arguments: ["name": name, "detail": detail], in: nil, in: .page, completionHandler: nil)
  }
}

struct GameView: NSViewRepresentable {
  let game: Game
  let reveal: Bool
  func makeNSView(context: Context) -> WKWebView { game.make(reveal: reveal) }
  func updateNSView(_ nsView: WKWebView, context: Context) {}
}
