import ServiceManagement
import SwiftUI

struct Update: Codable {
  let command: String
  let result: Reply?
  var previewSupported: Bool? = nil
}

final class Room: ObservableObject {
  let args: [String]
  var host: Bool { Live.installed || args.contains("--host") }
  var bench: Bool { args.contains("--benchmark") }
  let link: Link
  let game = Game(root: Bundle.main.resourceURL!.appendingPathComponent("Game"))
  private let cache: Cache
  private let speech = Speech()
  private let relay: Relay
  private let source: BuildSource
  private let receiver: BuildReceiver
  // A finished build waiting for a good moment, and the answer to show once it is playing.
  private var arrived: Build?
  private var swapping = false
  private var answer: Reply?
  var gesture = Gesture()
  private var monitor: Any?
  private var timer: Timer?
  private var target: Any?
  private var displayedRevision: String?
  func versioned(_ target: Any?) -> Any? {
    guard var aim = target as? [String: Any], let revision = displayedRevision else { return target }
    aim["version"] = revision
    return aim
  }
  private var lastStatus = Date.distantPast
  @Published var recording: Bool?
  @Published var enabled = false
  let preview = GamePreview()
  @Published var canShare = false
  @Published var build: BuildInfo?
  @Published var spending: Spending?
  @Published var note = ""
  @Published var benchmark = Benchmark()
  @Published var stopping = false

  init(args: [String] = CommandLine.arguments, directory: URL? = nil,
       post: Bridge.Post? = nil, fetch: BuildSource.Fetch? = nil) {
    let bridge = Bridge(), reveal = args.contains("--reveal"), home = directory ?? Cache.home
    self.args = args
    link = Link(host: Live.installed || args.contains("--host"), directory: directory)
    cache = Cache(reveal: reveal, directory: home)
    receiver = BuildReceiver(reveal: reveal, directory: home)
    relay = Relay(post: post ?? bridge.post)
    source = BuildSource(fetch: fetch ?? bridge.bundle)
  }

  func start() {
    connect()
    if !bench { link.start() }
  }

  func connect() {
    guard monitor == nil else { return }
    monitor = NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .keyUp, .leftMouseDown, .leftMouseUp]) { [weak self] event in
      guard let self else { return event }
      if let use = Gesture.use(event) { self.gesture.note(use) }
      guard event.type == .keyDown || event.type == .keyUp else { return event }
      if event.keyCode == 100 && !self.host {  // F8
        if !event.isARepeat {
          if event.type == .keyDown { self.target = nil }
          self.mic(event.type == .keyDown)
        }
        return nil
      }
      if event.keyCode == 111 && !self.bench {  // F12
        if event.type == .keyDown && !event.isARepeat { self.stop() }
        return nil
      }
      return event
    }
    speech.hints = args.contains("--hints")
    speech.notice = { [weak self] in self?.note = $0 }
    speech.finish = { [weak self] text, elapsed in
      guard let self else { return }
      self.note = ""
      if self.bench {
        self.benchmark.score(text, milliseconds: elapsed)
      } else if let text, self.enabled && self.link.online {
        self.hear(text)
      } else {
        self.note = "Try again"
      }
    }
    if bench { return }
    if host && !Live.installed && ProcessInfo.processInfo.environment["WORKSHOP_BRIDGE_TOKEN"]?.isEmpty != false {
      note = "Bridge token missing"
    }
    if !host {
      game.begin(with: receiver.saved())
      if let saved = cache.read() { game.change(saved) }
    }
    game.event = { [weak self] name, detail in
      guard let self else { return }
      if name == "spark-mic", let held = detail["held"] as? Bool, !held || self.gesture.take(.talk) {
        if held { self.target = self.versioned(detail["target"]) }
        self.mic(held)
      }
      if name == "spark-request", let text = detail["text"] as? String, self.gesture.take(.request) {
        self.submit(text, target: self.versioned(detail["target"]))
      }
    }
    link.onChange = { [weak self] online in
      guard let self else { return }
      self.preview.reset()
      self.canShare = false
      self.build = nil
      self.spending = nil
      self.receiver.reset()
      self.answer = nil
      self.speech.cancel()
      self.enabled = false
      self.recording = nil
      self.lastStatus = .distantPast
      self.target = nil
      self.note = online ? "Checking host" : "Offline · check capture on host"
      if self.host { self.relay.connection(online) }
    }
    if host {
      relay.deliver = { [weak self] command, result in
        guard let self else { return }
        let update = Update(command: command.rawValue, result: result, previewSupported: true)
        self.apply(update)
        if let data = try? JSONEncoder().encode(update) { self.link.send(data) }
      }
      link.onData = { [weak self] data in
        if data.first == 0xff || data == GamePreview.stopped {
          if self?.preview.accept(data) == true { self?.link.send(GamePreview.ack) }
          return
        }
        guard let self, !self.source.answer(data, send: { [weak self] in self?.link.send($0) }) else { return }
        guard let message = try? Message(peer: data) else { return }
        self.relay.accept(message)
      }
    } else {
      link.onData = { [weak self] data in
        if data == GamePreview.ack { self?.preview.acknowledge(); return }
        if let self, data.first == Pieces.marker {
          if let build = self.receiver.accept(data, send: self.link.send) {
            self.arrived = build
            self.swap()
          }
          return
        }
        if let update = try? JSONDecoder().decode(Update.self, from: data) { self?.apply(update) }
      }
    }
    let pulse = Timer(timeInterval: 1, repeats: true) { [weak self] _ in
      guard let self else { return }
      if self.host { self.relay.poll(); self.preview.expire() }
      if Date().timeIntervalSince(self.lastStatus) > 4 {
        self.canShare = false
        if self.preview.sharing { self.preview.stop(self.link) }
        self.recording = nil
        if self.note == "Capture stopped" { self.note = "Check capture on host" }
        self.disable()
      }
    }
    RunLoop.main.add(pulse, forMode: .common)
    timer = pulse
  }

  /// Practice acts on speech. A live builder is outside this Mac, so only undo, redo and cancel
  /// go through by voice. Anything else has to be typed by the operator.
  func hear(_ text: String) {
    let words = text.lowercased().trimmingCharacters(in: CharacterSet.letters.inverted)
    if spending != nil && !["undo", "undo that", "redo", "redo that", "cancel", "pause"].contains(words) {
      note = "Type that one. Speech stays on this Mac."
      return
    }
    game.dispatch("spark-transcript", ["text": text])
    submit(text, target: target)
  }

  func submit(_ text: String, target: Any?) {
    send(text.lowercased() == "cancel" ? .cancel : .request, text: text, target: target)
  }
  func disable() {
    if enabled { speech.cancel() }
    enabled = false
  }
  func mic(_ held: Bool) {
    guard !host else { return }
    if held && !bench && (!enabled || !link.online || !args.contains("--speech")) {
      note = "Local speech off"
      return
    }
    if bench && benchmark.count == Benchmark.phrases.count { return }
    speech.hold(held)
  }
  func blur() { speech.cancel() }
  func send(_ command: Command, text: String? = nil, target: Any? = nil) {
    guard link.online, command != .request || enabled,
      let message = try? Message(command, text: text, target: target)
    else {
      return game.dispatch(
        "spark-reply", ["kind": "offline", "say": "Workshop unavailable. Keep playing."])
    }
    if host { relay.accept(message) } else { link.send(message.data) }
  }
  func stop() {
    stopping = true
    recording = nil
    note = "Stop unconfirmed"
    if host { relay.stop() } else { send(.stop) }
  }

  func restore(_ result: Reply) {
    guard !host, game.latest != result.snapshot, result.scene.count <= 24 else { return }
    game.change(result.snapshot)
    do { try cache.store(result.snapshot) } catch { note = "Offline save failed" }
  }

  /// Play the build that matches the host's revision, or the app's own copy in practice.
  private func follow(_ result: Reply) {
    if result.bundle == game.build?.id {
      arrived = nil
      if !swapping { announce() }
    } else if let id = result.bundle {
      if arrived?.id == id { swap() } else { receiver.want(id, send: link.send) }
    } else {
      receiver.forget()
      swap(home: true)
    }
  }
  private func swap(home: Bool = false) {
    guard !swapping, home || arrived != nil else { return }
    swapping = true
    let next = home ? nil : arrived
    game.swap(to: next, started: { [weak self] in
      self?.swapping = false
      self?.announce()
      self?.swap()
    }) { [weak self] moved in
      guard let self else { return }
      if !moved { self.swapping = false; return }
      self.arrived = nil
      DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
        guard let self, self.swapping, self.game.build?.id == next?.id else { return }
        self.swapping = false
        self.note = "This build did not start. Choose Undo above."
      }
    }
  }
  private func announce() {
    guard let result = answer, result.bundle == game.build?.id else { return }
    answer = nil
    game.dispatch("spark-reply", ["kind": result.kind, "say": result.say])
    if args.contains("--speech") { speech.speak(result.say) }
  }

  func apply(_ update: Update) {
    if !host {
      canShare = link.online && update.previewSupported == true && update.result != nil
        && update.result?.room == (args.contains("--reveal") ? "reveal" : "training")
      if !canShare && preview.sharing { preview.stop(link) }
    }
    guard let result = update.result else {
      build = nil
      spending = nil
      recording = nil
      disable()
      note = "Bridge unavailable · check capture on host"
      if !host { game.dispatch("spark-reply", ["kind": "error", "say": "Host unavailable"]) }
      return
    }
    if !host, let room = result.room, room != (args.contains("--reveal") ? "reveal" : "training") {
      disable()
      recording = result.recordingKnown ? result.recording : nil
      lastStatus = Date()
      note = "Different room · check the host"
      return
    }
    build = result.build
    spending = result.spending
    displayedRevision = result.revision
    switch update.command {
    case "stop":
      recording = result.recordingKnown ? result.recording : nil
      lastStatus = Date()
      stopping = recording != false
      note = stopping ? "Stop unconfirmed" : "Capture stopped"
    case "status":
      recording = result.recordingKnown ? result.recording : nil
      lastStatus = Date()
      if result.enabled { enabled = true } else { disable() }
      if stopping && recording == false {
        stopping = false
        note = "Capture stopped"
      }
      if note == "Capture stopped" && recording != false { note = "" }
      restore(result)
      if !host { follow(result) }
      if note == "Checking host" || note.hasPrefix("Bridge unavailable") { note = "" }
    default:
      guard !host else { return }
      restore(result)
      // Hold "Ready!" until the new build is on screen.
      answer = result
      follow(result)
    }
  }
}

struct Controls: View {
  @ObservedObject var room: Room
  @ObservedObject var link: Link
  @State private var digits = ""
  var body: some View {
    VStack {
      HStack {
        Text(link.state)
        if link.paired {
          Button("Forget pair") { link.revoke() }
        } else if link.pairing {
          if link.pending {
            SecureField("Six digits", text: $digits).frame(width: 100)
            Button("Approve") {
              link.approve(digits)
              digits = ""
            }.disabled(digits.count != 6)
          }
          if !link.code.isEmpty { Text(link.code).font(.title.monospacedDigit()) }
          Button("Cancel pairing") {
            digits = ""
            link.drop()
          }
        } else {
          Button("Pair") {
            digits = ""
            link.arm()
          }
        }
        Spacer()
        Text(room.enabled ? "Create enabled" : "Play")
        Text(room.recording.map { $0 ? "● RECORDING" : "Capture off" } ?? "Capture unknown")
          .foregroundStyle(room.recording == false ? Color.secondary : .red).bold()
        Button("Stop Recording · F12") { room.stop() }.tint(.red).buttonStyle(.borderedProminent)
      }
      HStack {
        Text(room.note)
        Spacer()
        if !room.host {
          ShareGame(room: room, preview: room.preview)
          Button("Launch at login") {
            do {
              try SMAppService.mainApp.register()
              room.note = "Check Login Items in Settings"
            } catch { room.note = "Login registration failed · check Login Items" }
          }
          // Outside the game, so it works even if a build breaks the controls inside it.
          Button("Undo") { room.submit("undo", target: nil) }.disabled(!room.enabled)
          Button("Cancel build") { room.send(.cancel) }.disabled(!link.online)
        }
      }
    }.padding().onChange(of: link.pending) { _ in digits = "" }
  }
}

@main struct WorkshopApp: App {
  @StateObject private var room = Room()
  @StateObject private var live = Live()
  var body: some Scene {
    Window("Workshop", id: "workshop") {
      if Live.installed && !live.ready {
        LiveSetup(live: live)
      } else {
        VStack(spacing: 0) {
          if Live.installed {
            HStack {
              Text("Live Workshop" + (room.spending.map { " · " + $0.builder } ?? "")).font(.title2.bold())
              Spacer()
              if let spending = room.spending { Text(spending.line) }
              LiveControls(room: room, link: room.link, live: live)
            }.padding()
          }
          if room.bench {
            Text("Local speech · Hold F8").font(.headline)
            Text(room.benchmark.prompt).font(.largeTitle).padding()
            Text(room.note)
          } else {
            Controls(room: room, link: room.link)
            if room.host { DirectorView(room: room, preview: room.preview, link: room.link) }
            else { GameView(game: room.game, reveal: room.args.contains("--reveal")) }
          }
        }.frame(minWidth: 900, minHeight: 160)
          .onAppear {
            room.start()
            if !room.host && !room.bench {
              DispatchQueue.main.async {
                if let window = NSApp.windows.first(where: { $0.canBecomeKey }),
                  !window.styleMask.contains(.fullScreen)
                {
                  window.toggleFullScreen(nil)
                }
              }
            }
          }
          .onReceive(
            NotificationCenter.default.publisher(for: NSApplication.willResignActiveNotification)
          ) { _ in room.blur() }
          .onReceive(
            NSWorkspace.shared.notificationCenter.publisher(
              for: NSWorkspace.willSleepNotification, object: nil)
          ) { _ in room.link.drop() }
          .onDisappear {
            room.blur()
            room.link.suspend()
            if Live.installed {
              live.send("quit")
              NSApp.terminate(nil)
            }
          }
      }
    }
  }
}
