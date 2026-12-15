import Foundation
import Network

/// All callbacks and state transitions run on the main queue.
final class Link: ObservableObject {
  static let service = "_spark-room._tcp"
  let host: Bool
  private let trust: Trust
  private var saved: Data?
  private var listener: NWListener?
  private var browser: NWBrowser?
  private var connection: NWConnection?
  private var pair: Pair?
  private var deadline: TimeInterval = 0
  private var lastSeen: TimeInterval = 0
  private var now: TimeInterval { ProcessInfo.processInfo.systemUptime }
  private var timer: Timer?
  private var selection = 0
  @Published var state = "Offline"
  @Published var code = ""
  @Published var pending = false
  @Published var online = false
  @Published var paired = false
  @Published var pairing = false
  var onData: (Data) -> Void = { _ in }
  var onChange: (Bool) -> Void = { _ in }

  init(host: Bool, directory: URL? = nil) {
    self.host = host
    trust = Trust(host: host, directory: directory)
    saved = try? Data(contentsOf: trust.file)
    paired = saved != nil
  }

  func start() {
    if timer != nil { return }
    let pulse = Timer(timeInterval: 1, repeats: true) { [weak self] _ in self?.tick() }
    RunLoop.main.add(pulse, forMode: .common)
    timer = pulse
    tick()
  }

  func suspend() {
    timer?.invalidate()
    timer = nil
    drop()
  }

  func arm() {
    guard !paired else { return }
    drop()
    pairing = true
    deadline = now + 90
  }

  func revoke() {
    drop()
    do {
      try trust.forget()
      saved = nil
      paired = false
      state = "Unpaired"
    } catch { state = "Could not remove pairing" }
  }

  func approve(_ digits: String) {
    guard pending, let pair else { return }
    pending = false
    do { write(try pair.approve(digits)) } catch { drop("Pairing rejected") }
  }

  private func tick() {
    if pairing && now >= deadline { return drop("Pairing expired") }
    guard paired || pairing else { return }
    if online {
      if now - lastSeen > 5 { return drop("Connection lost") }
      send(Data())
    } else if let pair {
      if now >= pair.expires { drop("Handshake expired") }
    } else if host {
      if listener == nil { advertise() }
    } else {
      if browser == nil { discover() }
      if let results = browser?.browseResults, !results.isEmpty {
        let endpoints = results.map(\.endpoint).sorted {
          String(describing: $0) < String(describing: $1)
        }
        connect(NWConnection(to: endpoints[selection % endpoints.count], using: .tcp))
        selection += 1
      }
    }
  }

  private func advertise() {
    do {
      let server = try NWListener(using: .tcp)
      listener = server
      server.service = .init(
        name: "Workshop-" + String(UUID().uuidString.prefix(8)), type: Self.service)
      server.newConnectionHandler = { [weak self, weak server] c in
        guard let self, server != nil, self.listener === server, self.connection == nil
        else { return c.cancel() }
        self.connect(c)
      }
      server.stateUpdateHandler = { [weak self, weak server] s in
        if case .failed = s, server != nil, self?.listener === server {
          self?.drop("Network unavailable")
        }
      }
      server.start(queue: .main)
      state = "Waiting for console"
    } catch { state = "Cannot advertise" }
  }

  private func discover() {
    let search = NWBrowser(for: .bonjour(type: Self.service, domain: nil), using: .tcp)
    browser = search
    search.stateUpdateHandler = { [weak self, weak search] s in
      if case .failed = s, search != nil, self?.browser === search {
        self?.drop("Discovery unavailable")
      }
    }
    search.browseResultsChangedHandler = { _, _ in }
    search.start(queue: .main)
    state = "Finding host"
  }

  func connect(_ c: NWConnection) {
    guard paired || pairing else { return c.cancel() }
    connection = c
    let session = Pair(host: host, saved: saved, expires: pairing ? deadline : now + 8)
    pair = session
    c.stateUpdateHandler = { [weak self, weak c] s in
      guard let self, let c, self.connection === c else { return }
      switch s {
      case .ready:
        if let first = session.start() { self.write(first) }
        self.read(c)
      case .failed, .cancelled: self.drop()
      default: break
      }
    }
    c.start(queue: .main)
  }

  private func read(_ c: NWConnection, length: Int? = nil) {
    let count = length ?? 4
    c.receive(minimumIncompleteLength: count, maximumLength: count) {
      [weak self, weak c] data, _, _, error in
      guard let self, let c, self.connection === c else { return }
      guard error == nil, let data, data.count == count else { return self.drop() }
      if length == nil {
        let size = Int(data.withUnsafeBytes { $0.loadUnaligned(as: UInt32.self).bigEndian })
        guard (1...65536).contains(size) else { return self.drop() }
        return self.read(c, length: size)
      }
      do { try self.receive(data) } catch { return self.drop("Pairing or connection failed") }
      if self.connection === c { self.read(c) }
    }
  }

  private func receive(_ frame: Data) throws {
    guard let pair else { throw Failure.invalid }
    if online {
      let data = try pair.open(frame)
      lastSeen = now
      if !data.isEmpty { onData(data) }
      return
    }
    let response = try pair.handshake(frame)
    if pair.ready {
      if let key = pair.credential {
        try trust.save(key)
        saved = key
      }
      if let response { write(response) }
      paired = true
      pairing = false
      code = ""
      lastSeen = now
      online = true
      state = "Connected"
      onChange(true)
    } else {
      if let response { write(response) }
      if !host { code = pair.code ?? "" }
      if host && response == nil { pending = true }
    }
  }

  func send(_ data: Data) {
    guard online, let pair else { return }
    do { write(try pair.seal(data)) } catch { drop() }
  }

  private func write(_ frame: Data) {
    guard let c = connection, frame.count <= 65536 else { return drop() }
    let header = withUnsafeBytes(of: UInt32(frame.count).bigEndian) { Data($0) }
    c.send(
      content: header + frame,
      completion: .contentProcessed { [weak self, weak c] error in
        if error != nil, c != nil, self?.connection === c { self?.drop() }
      })
  }

  func drop(_ message: String = "Offline") {
    connection?.cancel()
    listener?.cancel()
    browser?.cancel()
    connection = nil
    listener = nil
    browser = nil
    pair = nil
    pairing = false
    pending = false
    code = ""
    state = message
    if online {
      online = false
      onChange(false)
    }
  }
}
