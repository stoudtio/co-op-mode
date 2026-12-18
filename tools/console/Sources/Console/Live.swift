import SwiftUI

// The signed host bundle, never the MacBook or a network message, owns this pipe.
final class Live: ObservableObject {
  static let installed = Bundle.main.object(forInfoDictionaryKey: "WorkshopLive") as? Bool == true
  static let token = UUID().uuidString + UUID().uuidString
  @Published var supervised = false
  @Published var pricing = false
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
    guard Self.installed, supervised, pricing, !starting, child == nil else { return }
    let task = Process(), input = Pipe(), output = Pipe()
    let path = "/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/local/opt/node@24/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
    let script = Bundle.main.resourceURL!.appendingPathComponent("tools/first-spark/live.mjs")
    task.executableURL = URL(fileURLWithPath: "/usr/bin/env")
    task.arguments = ["node", script.path]
    task.currentDirectoryURL = Bundle.main.resourceURL
    task.environment = ["PATH": path, "HOME": NSHomeDirectory(), "TMPDIR": NSTemporaryDirectory(),
      "LANG": "en_US.UTF-8", "WORKSHOP_BRIDGE_TOKEN": Self.token,
      "WORKSHOP_ASTRA_VERIFIED": "supervised-game-only-and-cost"]
    task.standardInput = input
    task.standardOutput = output
    task.standardError = FileHandle.nullDevice
    child = task
    commands = input
    starting = true
    message = "Checking the host, 1Password and Astra access…"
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
        self.pricing = false
        if self.ready {
          // Never leave a paired bridge pointed at a port that we no longer own.
          NSApp.terminate(nil)
          return
        }
        switch result {
        case "busy": self.message = "Practice is running. Quit Workshop Host on this Mac, then try again."
        case "key": self.message = "Unlock 1Password and check the Workshop key in Private."
        case "access": self.message = "Could not verify Astra 6.3 access. Check the project key and network."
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
      Text("Astra 6.3   •   Training room   •   First Spark")
      Label("Game-only requests", systemImage: "checkmark.shield").font(.headline)
      Text("The host checks each request before sending game actions, design options and relative shapes. Audio, transcripts and pointing coordinates stay on your Macs.")
      Text("OpenAI receives account and network metadata. Standard abuse monitoring may retain requests and responses for up to 30 days, with exceptions.").foregroundStyle(.secondary)
      Toggle("I’ll supervise play and keep personal information out of this session.", isOn: $live.supervised)
      Toggle("I verified standard rates are at most $8 input and $40 output per million tokens.", isOn: $live.pricing)
      Text("Each attempt reserves $0.50. The 10-attempt limit survives restart. Approval expires after four hours.")
      HStack {
        SwiftUI.Link("Data controls", destination: URL(string:"https://developers.openai.com/api/docs/guides/your-data")!)
        SwiftUI.Link("Astra pricing", destination: URL(string:"https://developers.openai.com/api/docs/models/gpt-6.3-astra")!)
        Spacer()
        Button("Start paused") { live.start() }
          .buttonStyle(.borderedProminent).disabled(!live.supervised || !live.pricing || live.starting)
      }
      Text(live.message).foregroundStyle(.secondary)
    }.padding(32).frame(width: 660).disabled(live.starting)
  }
}

struct LiveControls: View {
  @ObservedObject var room: Room
  @ObservedObject var link: Link
  let live: Live
  var body: some View {
    Button("Enable Create") { live.send("enable") }
      .disabled(!link.online || room.enabled || room.reservations == nil)
      .buttonStyle(.borderedProminent)
    Button("Pause") { live.send("pause") }
  }
}
