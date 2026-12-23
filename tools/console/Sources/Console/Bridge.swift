import Foundation

struct Reply: Codable {
  let kind: String
  let say: String
  let bounce: Double
  let enabled: Bool
  let recording: Bool
  let recordingKnown: Bool
  let scene: Objects
  var build: BuildInfo? = nil
  var spending: Spending? = nil
  /// The build that matches this revision. Practice sends none and uses the game inside the app.
  var bundle: String? = nil
  var pad: Pad? = nil
  var room: String? = nil
  var revision: String? = nil
  var snapshot: Snapshot { Snapshot(bounce: bounce, scene: scene, pad: pad) }
}

enum Command: String { case request, cancel, disconnect, stop, status }

struct Message {
  let kind: Command
  let data: Data
  init(_ kind: Command, text: String? = nil, target: Any? = nil) throws {
    var body: [String: Any] = ["kind": kind.rawValue]
    if kind == .request {
      guard let text, (1...4096).contains(text.utf8.count) else { throw Failure.invalid }
      body["text"] = text
      body["target"] = target
    }
    self.kind = kind
    data = try JSONSerialization.data(withJSONObject: body)
    guard data.count < 32768 else { throw Failure.invalid }
  }
  init(peer: Data) throws {
    guard let obj = try JSONSerialization.jsonObject(with: peer) as? [String: Any],
      let name = obj["kind"] as? String, let kind = Command(rawValue: name),
      [.request, .stop, .cancel].contains(kind)
    else { throw Failure.invalid }
    try self.init(kind, text: obj["text"] as? String, target: obj["target"])
  }
}

final class Bridge: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
  typealias Completion = (Reply?) -> Void
  typealias Post = (Message, @escaping Completion) -> Void
  private lazy var builds = URLSession(
    configuration: .ephemeral, delegate: self, delegateQueue: .main)
  private lazy var emergency = URLSession(
    configuration: .ephemeral, delegate: self, delegateQueue: .main)
  private lazy var session = URLSession(
    configuration: .ephemeral, delegate: self, delegateQueue: .main)
  func urlSession(
    _ session: URLSession, task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
  ) {
    completionHandler(nil)
  }
  private func request(_ body: Data, timeout: TimeInterval) -> URLRequest? {
    guard let token = Live.installed ? Live.token : ProcessInfo.processInfo.environment["WORKSHOP_BRIDGE_TOKEN"], !token.isEmpty
    else { return nil }
    var request = URLRequest(url: URL(string: "http://127.0.0.1:4190/console")!)
    request.httpMethod = "POST"
    request.timeoutInterval = timeout
    request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = body
    return request
  }
  func bundle(_ id: String, completion: @escaping (Data?) -> Void) {
    guard let body = try? JSONEncoder().encode(["kind": "bundle", "id": id]),
      let request = request(body, timeout: 10) else { return completion(nil) }
    session.dataTask(with: request) { data, response, _ in
      completion((response as? HTTPURLResponse)?.statusCode == 200 ? data : nil)
    }.resume()
  }
  func post(_ message: Message, completion: @escaping Completion) {
    if message.kind == .disconnect || message.kind == .cancel {
      builds.invalidateAndCancel()
      builds = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: .main)
    }
    // The host gives up on a change after four minutes, or fifteen for a showpiece. Then it checks it.
    guard let request = request(message.data, timeout: message.kind == .request ? 1020 : 3)
    else { return completion(nil) }
    let channel = message.kind == .request ? builds : (message.kind == .stop ? emergency : session)
    channel.dataTask(with: request) { data, response, error in
      guard error == nil, (response as? HTTPURLResponse)?.statusCode == 200, let data,
        data.count < 32768
      else { return completion(nil) }
      completion(try? JSONDecoder().decode(Reply.self, from: data))
    }.resume()
  }
}

/// A separate HTTP request for every control, including while a build is pending.
/// A disconnect must be acknowledged before enabling the next session.
final class Relay {
  let post: Bridge.Post
  var deliver: (Command, Reply?) -> Void = { _, _ in }
  private var generation = 0
  private var revision = 0
  private var attached = false
  private var cleared = true
  private var disconnecting = false
  private var latestPoll = 0
  private var issued = 0
  private var stopping = false
  private var enabled = false

  init(post: @escaping Bridge.Post) { self.post = post }

  func connection(_ online: Bool) {
    attached = online
    generation += 1
    enabled = false
    stopping = false
    if !online {
      cleared = false
      disconnecting = false
      stop()
    }
    poll()
  }

  func poll() {
    if !cleared && !disconnecting {
      disconnecting = true
      let loss = generation
      post(try! Message(.disconnect)) { [weak self] result in
        guard let self, loss == self.generation || (self.attached && loss + 1 == self.generation)
        else { return }
        self.disconnecting = false
        self.cleared = result != nil
        if !self.cleared { self.deliver(.disconnect, nil) }
      }
    }
    guard attached else { return }
    issued += 1
    let id = generation
    let version = revision
    let sequence = issued
    let valid = cleared
    post(try! Message(.status)) { [weak self] result in
      guard let self, id == self.generation, version == self.revision,
        sequence > self.latestPoll, valid, self.cleared
      else { return }
      self.latestPoll = sequence
      self.enabled = result?.enabled == true
      self.deliver(.status, result)
    }
  }

  func stop() {
    guard !stopping else { return }
    stopping = true
    let id = generation
    revision += 1
    post(try! Message(.stop)) { [weak self] result in
      guard let self, self.generation == id else { return }
      self.stopping = false
      self.revision += 1
      self.deliver(.stop, result)
    }
  }

  private var edit = 0
  private var issuedEdit = 0
  private var appliedEdit = 0
  func accept(_ message: Message) {
    guard attached else { return }
    if message.kind == .stop { return stop() }
    guard cleared, message.kind == .cancel || enabled else {
      return deliver(message.kind, nil)
    }
    if message.kind == .cancel { edit += 1 }
    issuedEdit += 1
    let id = generation
    let work = edit
    let sequence = issuedEdit
    post(message) { [weak self] result in
      guard let self, id == self.generation, work == self.edit, sequence > self.appliedEdit else {
        return
      }
      self.appliedEdit = sequence
      // Polls are authoritative for OBS state, including after a concurrent stop.
      self.revision += 1
      self.deliver(message.kind, result)
    }
  }
}
