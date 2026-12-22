import AppKit
import CryptoKit

/// A finished game, named by its own hash (tools/workshop/src/bundle.ts packs it).
struct Build {
  let id: String
  let files: [String: Data]

  init(_ data: Data) throws {
    guard data.count <= Pieces.limit else { throw Failure.invalid }
    // Apple's zlib option is raw deflate.
    let plain = try (data as NSData).decompressed(using: .zlib) as Data
    files = try JSONDecoder().decode([String: [String: String]].self, from: plain).mapValues {
      guard let bytes = $0["text"].map({ Data($0.utf8) }) ?? $0["base64"].flatMap({ Data(base64Encoded: $0) })
      else { throw Failure.invalid }
      return bytes
    }
    guard files["index.html"] != nil else { throw Failure.invalid }
    id = Build.hash(data)
  }
  static func hash(_ data: Data) -> String {
    SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
  }
}

/// Builds travel over the encrypted pairing. The console asks for one piece at a time, so a slow
/// network never holds up Stop, and it checks the hash before anything runs.
enum Pieces {
  static let size = 48_000
  static let limit = 16 << 20
  static let marker: UInt8 = 0xfe

  struct Ask: Codable {
    let build: String
    let offset: Int
  }
  static func frame(_ data: Data, at offset: Int) -> Data? {
    guard (0..<data.count).contains(offset), data.count <= limit else { return nil }
    var out = Data([marker])
    for n in [data.count, offset] { withUnsafeBytes(of: UInt32(n).bigEndian) { out.append(contentsOf: $0) } }
    return out + data[(data.startIndex + offset)...].prefix(size)
  }
  static func read(_ frame: Data) -> (total: Int, offset: Int, bytes: Data)? {
    guard frame.first == marker, frame.count > 9 else { return nil }
    let head = [UInt8](frame.dropFirst().prefix(8)).map(Int.init)
    let number = { (at: Int) in head[at..<at + 4].reduce(0) { $0 << 8 | $1 } }
    return (number(0), number(4), Data(frame.dropFirst(9)))
  }
}

/// Host side: hands out pieces of the build the bridge says is current.
final class BuildSource {
  typealias Fetch = (String, @escaping (Data?) -> Void) -> Void
  private let fetch: Fetch
  private var held: (id: String, data: Data)?
  init(fetch: @escaping Fetch) { self.fetch = fetch }

  /// True if the message was a request for a piece.
  func answer(_ message: Data, send: @escaping (Data) -> Void) -> Bool {
    guard let ask = try? JSONDecoder().decode(Pieces.Ask.self, from: message) else { return false }
    let reply = { (data: Data) in if let frame = Pieces.frame(data, at: ask.offset) { send(frame) } }
    if let held, held.id == ask.build {
      reply(held.data)
    } else {
      fetch(ask.build) { [weak self] data in
        guard let data, Build.hash(data) == ask.build else { return }
        self?.held = (ask.build, data)
        reply(data)
      }
    }
    return true
  }
}

/// Console side: collects the pieces and keeps the last good build for offline play.
final class BuildReceiver {
  private let file: URL
  private var id: String?
  private var data = Data()
  private var asked: TimeInterval = 0
  private var now: TimeInterval { ProcessInfo.processInfo.systemUptime }

  init(reveal: Bool, directory: URL = Cache.home) {
    file = directory.appendingPathComponent("WorkshopCache/" + (reveal ? "game.build" : "training.build"))
  }
  func saved() -> Build? { (try? Data(contentsOf: file)).flatMap { try? Build($0) } }
  func forget() { try? FileManager.default.removeItem(at: file) }

  /// Called on every status. Asks again if a piece went missing, from where it left off.
  func want(_ next: String, send: (Data) -> Void) {
    if next != id {
      id = next
      data = Data()
    } else if now - asked < 3 { return }
    ask(send)
  }
  private func ask(_ send: (Data) -> Void) {
    asked = now
    if let id, let message = try? JSONEncoder().encode(Pieces.Ask(build: id, offset: data.count)) { send(message) }
  }
  func accept(_ frame: Data, send: (Data) -> Void) -> Build? {
    guard let id, let piece = Pieces.read(frame), piece.offset == data.count, piece.total <= Pieces.limit
    else { return nil }
    data += piece.bytes
    if data.count < piece.total { ask(send); return nil }
    defer { self.id = nil; data = Data() }
    guard Build.hash(data) == id, let build = try? Build(data) else { return nil }
    try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true,
      attributes: [.posixPermissions: 0o700])
    try? data.write(to: file, options: .atomic)
    return build
  }
  func reset() { id = nil; data = Data() }
}

/// Game code is written by the AI, so it can't be trusted to say that a person asked for something.
/// A finished click or Return allows one request. A press or the V key allows one microphone hold.
/// The words still come from the page, so the daily limit, the checks and undo are the backstop.
struct Gesture {
  enum Use { case request, talk }
  private var last: (use: Use, at: TimeInterval)?

  mutating func note(_ use: Use, _ now: TimeInterval = ProcessInfo.processInfo.systemUptime) { last = (use, now) }
  mutating func take(_ use: Use, _ now: TimeInterval = ProcessInfo.processInfo.systemUptime) -> Bool {
    guard let last, last.use == use else { return false }
    self.last = nil
    return now - last.at < 1
  }
  static func use(_ event: NSEvent) -> Use? {
    switch event.type {
    case .leftMouseUp: return .request
    case .leftMouseDown: return .talk
    case .keyDown where !event.isARepeat && [36, 76].contains(event.keyCode): return .request  // Return, Enter
    case .keyDown where !event.isARepeat && event.keyCode == 9: return .talk  // V
    default: return nil
    }
  }
}

struct Spending: Codable {
  let builder: String
  let spentUsd: Double
  let limitUsd: Double
  /// Whether the next change is a showpiece. Nil if this builder has no such mode.
  var showpiece: Bool? = nil
  var line: String {
    limitUsd > 0 ? String(format: "$%.2f of $%g today", spentUsd, limitUsd) : "ChatGPT plan · no charge"
  }
}
