import CryptoKit
import Foundation

enum Failure: Error { case invalid }

/// One instance per TCP connection. Host commits before learning the console key.
/// Compare the short authentication string out of band. Never use it as a key.
final class Pair {
  private let local = Curve25519.KeyAgreement.PrivateKey()
  private let host: Bool
  private let saved: Data?
  private var commit: Data?
  private var sendKey: SymmetricKey?
  private var receiveKey: SymmetricKey?
  private var sent: UInt64 = 0
  private var received: UInt64 = 0
  private(set) var code: String?
  private(set) var credential: Data?
  private(set) var ready = false
  private(set) var expires: TimeInterval
  private var stage = 0
  private var now: TimeInterval { ProcessInfo.processInfo.systemUptime }
  init(host: Bool, saved: Data?, expires: TimeInterval) {
    self.host = host
    self.saved = saved
    self.expires = expires
  }

  private var publicKey: Data { local.publicKey.rawRepresentation }
  func start() -> Data? {
    host ? Data(SHA256.hash(data: publicKey)) : nil
  }

  private func derive(_ peer: Data) throws {
    let remote = try Curve25519.KeyAgreement.PublicKey(rawRepresentation: peer)
    let shared = try local.sharedSecretFromKeyAgreement(with: remote)
    let transcript = host ? publicKey + peer : peer + publicKey
    func key(_ label: String) -> SymmetricKey {
      shared.hkdfDerivedSymmetricKey(
        using: SHA256.self, salt: saved ?? Data(),
        sharedInfo: Data(("spark-v1-" + label).utf8) + transcript, outputByteCount: 32)
    }
    sendKey = key(host ? "host" : "console")
    receiveKey = key(host ? "console" : "host")
    if saved == nil {
      credential = key("pair").withUnsafeBytes { Data($0) }
      let number = key("compare").withUnsafeBytes { $0.loadUnaligned(as: UInt32.self).bigEndian }
      code = String(format: "%06u", number % 1_000_000)
    }
  }

  func handshake(_ frame: Data) throws -> Data? {
    guard now < expires, !ready else { throw Failure.invalid }
    switch (host, stage) {
    case (false, 0):
      guard frame.count == 32 else { throw Failure.invalid }
      commit = frame
      stage = 1
      return publicKey
    case (true, 0):
      try derive(frame)
      stage = 1
      return publicKey
    case (false, 1):
      guard Data(SHA256.hash(data: frame)) == commit else { throw Failure.invalid }
      try derive(frame)
      stage = 2
      return try seal(Data("hello".utf8))
    case (true, 1):
      guard try open(frame) == Data("hello".utf8) else { throw Failure.invalid }
      stage = 2
      return saved == nil ? nil : try approve(nil)
    case (false, 2):
      guard try open(frame) == Data("approved".utf8) else { throw Failure.invalid }
      ready = true
      code = nil
      return try seal(Data("ready".utf8))
    case (true, 3):
      guard try open(frame) == Data("ready".utf8) else { throw Failure.invalid }
      ready = true
      return nil
    default: throw Failure.invalid
    }
  }

  func approve(_ input: String?) throws -> Data {
    guard host, stage == 2 else { throw Failure.invalid }
    stage = 3
    defer { code = nil }
    guard now < expires, input == code else { throw Failure.invalid }
    return try seal(Data("approved".utf8))
  }

  private func counter(_ n: UInt64) -> Data { withUnsafeBytes(of: n.bigEndian) { Data($0) } }
  func seal(_ data: Data) throws -> Data {
    guard let sendKey else { throw Failure.invalid }
    sent += 1
    return try ChaChaPoly.seal(data, using: sendKey, authenticating: counter(sent)).combined
  }
  func open(_ frame: Data) throws -> Data {
    guard let receiveKey else { throw Failure.invalid }
    received += 1
    return try ChaChaPoly.open(
      ChaChaPoly.SealedBox(combined: frame), using: receiveKey,
      authenticating: counter(received))
  }
}

struct Trust {
  let file: URL
  init(host: Bool, directory: URL? = nil) {
    file =
      (directory
      ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0])
      .appendingPathComponent("WorkshopPair/" + (host ? "host" : "console"))
  }
  func save(_ data: Data) throws {
    try FileManager.default.createDirectory(
      at: file.deletingLastPathComponent(),
      withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    try data.write(to: file, options: .atomic)
    try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
  }
  func forget() throws {
    if FileManager.default.fileExists(atPath: file.path) {
      try FileManager.default.removeItem(at: file)
    }
  }
}
