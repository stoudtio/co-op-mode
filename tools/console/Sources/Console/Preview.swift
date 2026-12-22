import SwiftUI
import WebKit
import ImageIO

// Binary frames ride inside the existing authenticated pairing. No HTTP route,
// files, audio, screen capture or input events. One image outstanding at most.
final class GamePreview: ObservableObject {
  static let stopped = Data([0xf1])
  static let ack = Data([0xf2])
  static let limit = 48_000
  @Published private(set) var image: NSImage?
  @Published private(set) var sharing = false
  private var generation = 0
  private var timer: Timer?
  private var pendingSince: TimeInterval?
  // Drawing the first frame can be slow on an old Mac. The reply clock starts at send.
  private var patience: TimeInterval = 0
  private var received: TimeInterval = 0
  private var now: TimeInterval { ProcessInfo.processInfo.systemUptime }

  func reset() {
    timer?.invalidate()
    timer = nil
    generation += 1
    sharing = false
    image = nil
    pendingSince = nil
  }

  func stop(_ link: Link) {
    let notify = sharing
    reset()
    if notify { link.send(Self.stopped) }
  }

  func start(_ link: Link, game: Game) {
    guard !link.host, link.online, !sharing else { return }
    sharing = true
    let epoch = generation
    let pulse = Timer(timeInterval: 0.25, repeats: true) { [weak self, weak link, weak game] _ in
      guard let self, let link, let game, self.sharing, self.generation == epoch else { return }
      if let since = self.pendingSince {
        if self.now - since > self.patience { self.stop(link) }
        return
      }
      self.pendingSince = self.now
      self.patience = 10
      game.canvasFrame { [weak self, weak link] frame in
        guard let self, let link, self.generation == epoch, self.sharing, link.online else { return }
        guard let frame else { self.pendingSince = nil; return }
        self.pendingSince = self.now
        self.patience = 3
        link.send(frame)
      }
    }
    timer = pulse
    RunLoop.main.add(pulse, forMode: .common)
  }

  func acknowledge() { pendingSince = nil }

  func expire() {
    if image != nil && now - received > 2 { image = nil }
  }

  func accept(_ data: Data) -> Bool {
    if data == Self.stopped { reset(); return false }
    guard data.count <= Self.limit, data.starts(with: [0xff,0xd8]),
      let source = CGImageSourceCreateWithData(data as CFData, nil),
      CGImageSourceGetCount(source) == 1,
      let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let width = props[kCGImagePropertyPixelWidth] as? Int, (1...640).contains(width),
      let height = props[kCGImagePropertyPixelHeight] as? Int, (1...360).contains(height),
      let frame = CGImageSourceCreateImageAtIndex(source, 0, nil)
    else { return false }
    image = NSImage(cgImage: frame, size: .zero)
    received = now
    return true
  }
}

extension Game {
  // Render and sample in one JavaScript task before WebGL clears the buffer.
  // All editable fields, HUD and speech output are separate DOM/native elements.
  func canvasFrame(_ done: @escaping (Data?) -> Void) {
    guard ready, let web else { done(nil); return }
    web.callAsyncJavaScript("""
      const source = window.__game?.previewFrame?.();
      if (!source?.width || !source.height) return '';
      const scale = Math.min(640/source.width, 360/source.height, 1);
      const thumb = document.createElement('canvas');
      thumb.width = Math.max(1, Math.floor(source.width * scale));
      thumb.height = Math.max(1, Math.floor(source.height * scale));
      thumb.getContext('2d').drawImage(source, 0, 0, thumb.width, thumb.height);
      const jpeg = thumb.toDataURL('image/jpeg', 0.62);
      return jpeg.length <= 64023 ? jpeg : thumb.toDataURL('image/jpeg', 0.32);
      """, arguments: [:], in: nil, in: .page) { result in
        let prefix = "data:image/jpeg;base64,"
        guard case .success(let value) = result, let text = value as? String,
          text.hasPrefix(prefix), text.utf8.count <= 64023,
          let frame = Data(base64Encoded: String(text.dropFirst(prefix.count))),
          frame.count <= GamePreview.limit else { done(nil); return }
        done(frame)
      }
  }
}

struct BuildInfo: Codable {
  let kind: String
  let elapsedMs: Int
  var title: String {
    switch kind {
    case "building": return "Building…"
    case "change": return "Built"
    case "undo": return "Undone"
    case "redo": return "Redone"
    case "no-change": return "No change"
    case "paused": return "Paused"
    case "cancelled": return "Cancelled"
    case "error": return "Build failed"
    default: return "Unknown"
    }
  }
}

struct ShareGame: View {
  @ObservedObject var room: Room
  @ObservedObject var preview: GamePreview
  var body: some View {
    Button {
      if preview.sharing { preview.stop(room.link) }
      else { preview.start(room.link, game: room.game) }
    } label: {
      Label(preview.sharing ? "Stop sharing game" : "Share game",
            systemImage: preview.sharing ? "stop.circle.fill" : "display")
    }
    .disabled(!room.canShare)
    .help("Show the game canvas on the paired host. No desktop or sound.")
  }
}

struct DirectorView: View {
  @ObservedObject var room: Room
  @ObservedObject var preview: GamePreview
  @ObservedObject var link: Link
  var body: some View {
    HStack(spacing: 20) {
      ZStack {
        Color(red: 0.04, green: 0.07, blue: 0.12)
        if let image = preview.image {
          Image(nsImage: image).resizable().scaledToFit().accessibilityLabel("Live game preview")
        } else {
          VStack(spacing: 10) {
            Image(systemName: "display").font(.largeTitle)
            Text(link.online ? "Preview off" : "Waiting for console").font(.title2.bold())
            if link.online { Text("Choose Share game on the MacBook.").foregroundStyle(.secondary) }
          }.foregroundStyle(.white)
        }
      }.aspectRatio(16/9, contentMode: .fit).clipShape(RoundedRectangle(cornerRadius: 12))
        .allowsHitTesting(false)
      VStack(alignment: .leading, spacing: 12) {
        Label(preview.image == nil ? "Game preview off" : "Live · View only", systemImage: "eye")
          .foregroundStyle(preview.image == nil ? Color.secondary : Color.green)
        Divider()
        Text("Build status").foregroundStyle(.secondary)
        Text(room.build?.title ?? "No build yet").font(.title2.bold())
        if let info = room.build {
          Text(String(format: "%.1f s elapsed", Double(info.elapsedMs)/1000)).monospacedDigit()
        }
        Divider()
        if let used = room.reservations {
          Text("\(max(0,10-used)) attempts left").font(.headline)
          ProgressView(value: Double(used), total: 10)
          if Live.installed {
            Text(String(format: "$%.2f unreserved", Double(max(0,10-used))*0.50))
          }
        }
        Text("Timing includes local checks.").font(.caption).foregroundStyle(.secondary)
      }.frame(width: 190, alignment: .leading)
    }.padding(.horizontal).padding(.bottom)
  }
}
