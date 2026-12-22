import SwiftUI

// The signed host bundle, never the MacBook or a network message, owns this pipe.
final class Live: ObservableObject {
  static let installed = Bundle.main.object(forInfoDictionaryKey: "WorkshopLive") as? Bool == true
  static let token = UUID().uuidString + UUID().uuidString
  @Published var supervised = false
  @Published var builder = "opus"
  @Published var room = "training"
  @Published var dailyUsd = 5
  @Published var ready = false
  @Published var starting = false
  @Published var message = NSRunningApplication.runningApplications(withBundleIdentifier: "io.stoudt.WorkshopHost").isEmpty
    ? "" : "Practice is open. Quit Workshop Host with ⌘Q before starting live."
  private var child: Process?
  private var commands: Pipe?

  func send(_ command: String) {
    guard child?.isRunning == true else { return }
    try? commands?.fileHandleForWriting.write(contentsOf: Data((command + "\n").utf8))
  }

  func start() {
    guard Self.installed, supervised, !starting, child == nil else { return }
    let task = Process(), input = Pipe(), output = Pipe()
    let path = NSHomeDirectory() + "/.local/bin:/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/local/opt/node@24/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
    let script = Bundle.main.resourceURL!.appendingPathComponent("tools/first-spark/live.mjs")
    task.executableURL = URL(fileURLWithPath: "/usr/bin/env")
    task.arguments = ["node", script.path]
    task.currentDirectoryURL = Bundle.main.resourceURL
    task.environment = ["PATH": path, "HOME": NSHomeDirectory(), "TMPDIR": NSTemporaryDirectory(),
      "LANG": "en_US.UTF-8", "WORKSHOP_BRIDGE_TOKEN": Self.token,
      "WORKSHOP_APPROVED": "supervised-no-personal-details",
      "WORKSHOP_BUILDER": builder, "WORKSHOP_ROOM": room, "WORKSHOP_DAILY_USD": String(dailyUsd)]
    task.standardInput = input
    task.standardOutput = output
    task.standardError = FileHandle.nullDevice
    child = task
    commands = input
    starting = true
    message = builder == "opus" ? "Checking 1Password, Opus 5.6 and the game…" : "Checking the Codex sign-in and the game…"
    do { try task.run() } catch {
      starting = false
      child = nil
      message = "Could not start the host. Check Node 24."
      return
    }
    DispatchQueue.global().async {
      let data = output.fileHandleForReading.availableData
      let result = String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
      if result == "ready" {
        DispatchQueue.main.async {
          self.ready = true
          self.starting = false
        }
      }
      task.waitUntilExit()
      DispatchQueue.main.async {
        self.starting = false
        self.child = nil
        self.commands = nil
        self.supervised = false
        if self.ready {
          // Never leave a paired bridge pointed at a port that we no longer own.
          NSApp.terminate(nil)
          return
        }
        switch result {
        case "busy": self.message = "Practice is running. Quit Workshop Host on this Mac, then try again."
        case "key": self.message = "Unlock 1Password and check the Workshop key in Private."
        case "access": self.message = "Could not reach Opus 5.6. Check the Workshop key and network."
        case "codex": self.message = "Sign in to Codex on this Mac, then try again."
        case "game": self.message = "The game did not build or open. Check Node 24, the session and Chromium in the setup guide."
        default: self.message = "Check Node 24 and the installed First Spark session."
        }
      }
    }
  }
}

struct LiveSetup: View {
  @ObservedObject var live: Live
  var body: some View {
    VStack(alignment: .leading, spacing: 16) {
      Text("Live Workshop").font(.largeTitle.bold())
      Text("The AI writes real game code")
      Picker("Room", selection: $live.room) {
        Text("Practice room").tag("training")
        Text("Foundry (saved for filming)").tag("reveal")
      }
      if live.room == "reveal" {
        Text("The MacBook must open the foundry too. See the setup guide. Practice changes don’t appear here.")
          .foregroundStyle(.secondary)
      }
      Picker("Builder", selection: $live.builder) {
        Text("Opus 5.6 (Workshop key)").tag("opus")
        Text("Astra 6.3 (backup, Codex sign-in)").tag("astra")
      }
      if live.builder == "opus" {
        Picker("Most to spend today", selection: $live.dailyUsd) {
          ForEach([5, 10, 20], id: \.self) { Text("$\($0)").tag($0) }
        }
      }
      Text("Each change is written in a separate copy of the game. It must pass its checks and open in a browser before the MacBook gets it.")
      Text(live.builder == "opus"
        ? "The words you type, where you pointed and the game code go to Anthropic, which keeps them for up to 30 days."
        : "The words you type, where you pointed and the game code go to OpenAI under your ChatGPT account and its data settings.")
        .foregroundStyle(.secondary)
      Toggle("I’ll type the requests, supervise play and leave out names and personal details.", isOn: $live.supervised)
      Text("A stopped change counts as $1, or $4 for a showpiece, because its real cost is unknown. Approval ends after four hours.")
        .foregroundStyle(.secondary)
      HStack {
        Spacer()
        Button("Start paused") { live.start() }
          .buttonStyle(.borderedProminent).disabled(!live.supervised || live.starting)
      }
      Text(live.message).foregroundStyle(.secondary)
    }.padding(32).frame(width: 660).disabled(live.starting)
  }
}

struct LiveControls: View {
  @ObservedObject var room: Room
  @ObservedObject var link: Link
  @ObservedObject var live: Live
  @State private var showpiece = false
  var body: some View {
    if room.spending?.showpiece != nil {
      Toggle("Showpiece", isOn: Binding(get: { showpiece }, set: {
        showpiece = $0
        live.send("showpiece " + ($0 ? "on" : "off"))
      }))
      .toggleStyle(.switch).fixedSize()
      .help("Makes the next change look its best. Up to 15 minutes and $4. Turns itself off once that change starts.")
      // Every status has the host's own answer, so the switch can't drift from it.
      .onReceive(room.$spending) { showpiece = $0?.showpiece == true }
    }
    if live.builder == "opus" {
      Picker("Daily limit", selection: $live.dailyUsd) {
        ForEach([5, 10, 20], id: \.self) { Text("$\($0)").tag($0) }
      }.fixedSize().onChange(of: live.dailyUsd) { live.send("limit \($0)") }
    }
    Button("Enable Create") { live.send("enable") }
      .disabled(!link.online || room.enabled || room.spending == nil)
      .buttonStyle(.borderedProminent)
    Button("Pause") { live.send("pause") }
  }
}
