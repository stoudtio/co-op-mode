import AVFoundation
import Foundation
import Speech

struct Benchmark {
  static let phrases = [
    "undo", "redo", "pause", "cancel", "move left", "move right", "go forward",
    "go back", "turn around", "make it blue", "make it green", "make it taller",
    "make it wider", "move the box", "add a circle", "remove the square",
    "double the size", "lift it up", "lower it", "start again",
  ]
  private var warm = [Double]()
  private var cold = 0.0
  private var errors = 0
  private(set) var count = 0
  var prompt: String { count < Self.phrases.count ? Self.phrases[count] : summary }
  var summary: String {
    "Cold \(Int(cold)) ms · Warm mean \(Int(warm.reduce(0,+)/Double(max(1,warm.count)))) ms · \(errors)/\(count) errors"
  }
  mutating func score(_ text: String?, milliseconds: Double) {
    guard count < Self.phrases.count else { return }
    let words = text?.lowercased().split(whereSeparator: { !$0.isLetter }).joined(separator: " ")
    if words != prompt { errors += 1 }
    if count == 0 { cold = milliseconds } else { warm.append(milliseconds) }
    count += 1
  }
}

final class Speech {
  private let voice = AVSpeechSynthesizer()
  private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
  private let audio = AVAudioEngine()
  private var task: SFSpeechRecognitionTask?
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var generation = 0
  private var released: TimeInterval?
  private var held = false
  var hints = false
  var notice: (String) -> Void = { _ in }
  var finish: (String?, Double) -> Void = { _, _ in }
  private var now: TimeInterval { ProcessInfo.processInfo.systemUptime }

  func speak(_ text: String) {
    guard !held, task == nil, !text.isEmpty,
      let local = AVSpeechSynthesisVoice.speechVoices().first(where: {
        $0.language == "en-US" && !$0.identifier.contains("personal")
      })
    else { return }
    let line = AVSpeechUtterance(string: text)
    line.voice = local
    voice.speak(line)
  }

  func cancel() {
    held = false
    generation += 1
    voice.stopSpeaking(at: .immediate)
    if request != nil {
      audio.stop()
      audio.inputNode.removeTap(onBus: 0)
      request?.endAudio()
      request = nil
    }
    task?.cancel()
    task = nil
    released = nil
  }

  func hold(_ down: Bool) {
    guard down != held else { return }
    if !down {
      held = false
      guard let request else {
        cancel()
        return notice("Hold again after permission")
      }
      released = now
      audio.stop()
      audio.inputNode.removeTap(onBus: 0)
      self.request = nil
      request.endAudio()
      notice("Transcribing locally…")
      let id = generation
      DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
        if self?.generation == id { self?.complete(nil) }
      }
      return
    }
    cancel()
    held = true
    guard let recognizer, recognizer.supportsOnDeviceRecognition, recognizer.isAvailable else {
      return notice("Local speech unavailable")
    }
    let id = generation
    SFSpeechRecognizer.requestAuthorization { status in
      guard status == .authorized else {
        DispatchQueue.main.async {
          if id == self.generation { self.notice("Speech permission required") }
        }
        return
      }
      AVCaptureDevice.requestAccess(for: .audio) { allowed in
        DispatchQueue.main.async {
          guard id == self.generation, self.held else { return }
          guard allowed else { return self.notice("Microphone permission required") }
          self.start(recognizer, id)
        }
      }
    }
  }

  private func start(_ recognizer: SFSpeechRecognizer, _ id: Int) {
    let input = audio.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.channelCount > 0, format.sampleRate > 0 else { return notice("No input") }
    let req = SFSpeechAudioBufferRecognitionRequest()
    req.requiresOnDeviceRecognition = true
    req.shouldReportPartialResults = false
    if hints { req.contextualStrings = Benchmark.phrases }
    request = req
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in req.append(buffer) }
    task = recognizer.recognitionTask(with: req) { result, error in
      DispatchQueue.main.async {
        guard self.generation == id else { return }
        if error != nil {
          self.complete(nil)
        } else if let result, result.isFinal {
          self.complete(result.bestTranscription.formattedString)
        }
      }
    }
    do {
      try audio.start()
      notice("Listening locally")
    } catch {
      cancel()
      notice("Cannot start input")
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self] in
      if self?.generation == id && self?.held == true {
        self?.cancel()
        self?.notice("Hold timed out")
      }
    }
  }

  private func complete(_ text: String?) {
    let elapsed = released.map { (now - $0) * 1000 }
    cancel()
    guard let elapsed else { return notice("Speech interrupted") }
    finish(text, elapsed)
  }
}
