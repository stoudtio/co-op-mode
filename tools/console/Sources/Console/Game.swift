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

  func make(reveal: Bool) -> WKWebView {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.setURLSchemeHandler(self, forURLScheme: "workshop")
    let scripts = config.userContentController
    scripts.add(self, name: "spark")
    scripts.addUserScript(
      WKUserScript(
        source: """
          const ready = () => window.webkit.messageHandlers.spark.postMessage({name:'spark-ready',detail:{}})
          window.addEventListener('load', ready)
          window.addEventListener('spark-ready', ready)
          for (const name of ['spark-request','spark-mic']) {
            window.addEventListener(name, e => window.webkit.messageHandlers.spark.postMessage({name,detail:e.detail}))
          }
          window.addEventListener('blur', () => window.dispatchEvent(new CustomEvent('spark-mic',{detail:{held:false}})))
          """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    let view = WKWebView(frame: .zero, configuration: config)
    view.navigationDelegate = self
    web = view
    let query = reveal ? "workshop" : "training&workshop"
    view.load(URLRequest(url: URL(string: "workshop://game/index.html?" + query)!))
    return view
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
      guard file.path.hasPrefix(root.path + "/") else { throw Failure.invalid }
      let data = try Data(contentsOf: file)
      let types = ["js": "text/javascript", "mjs": "text/javascript", "wasm": "application/wasm"]
      let mime =
        types[file.pathExtension] ?? UTType(filenameExtension: file.pathExtension)?
        .preferredMIMEType ?? "application/octet-stream"
      let headers = [
        "Content-Type": mime, "Access-Control-Allow-Origin": "*",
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
