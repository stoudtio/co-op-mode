import Foundation

enum Field: Codable, Equatable {
  case number(Double)
  case string(String)

  init(from decoder: Decoder) throws {
    let value = try decoder.singleValueContainer()
    if let number = try? value.decode(Double.self) {
      self = .number(number)
    } else {
      self = .string(try value.decode(String.self))
    }
  }

  func encode(to encoder: Encoder) throws {
    var value = encoder.singleValueContainer()
    switch self {
    case .number(let n): try value.encode(n)
    case .string(let s): try value.encode(s)
    }
  }
}

typealias Objects = [[String: Field]]

struct Pad: Codable, Equatable {
  let x, y, z: Double
}

struct Snapshot: Codable, Equatable {
  let bounce: Double
  let scene: Objects
  var pad: Pad? = nil
  var detail: [String: Any] {
    let point = pad ?? Pad(x: 0, y: 0, z: -1.5)
    return [
      "pad": ["x": point.x, "y": point.y, "z": point.z],
      "bounce": bounce,
      "scene": scene.map { object in
        object.mapValues { value -> Any in
          switch value {
          case .number(let n): return n
          case .string(let s): return s
          }
        }
      },
    ]
  }
}

struct Cache {
  let file: URL
  static let home = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
  init(reveal: Bool, directory: URL = Cache.home) {
    file = directory.appendingPathComponent(
      "WorkshopCache/" + (reveal ? "game.json" : "training.json"))
  }
  func read() -> Snapshot? {
    guard let data = try? Data(contentsOf: file), data.count <= 65536,
      let saved = try? JSONDecoder().decode(Snapshot.self, from: data), saved.scene.count <= 24
    else { return nil }
    return saved
  }
  func store(_ value: Snapshot) throws {
    let bytes = try JSONEncoder().encode(value)
    guard value.scene.count <= 24, bytes.count <= 65536 else { throw Failure.invalid }
    try FileManager.default.createDirectory(
      at: file.deletingLastPathComponent(), withIntermediateDirectories: true,
      attributes: [.posixPermissions: 0o700])
    try bytes.write(to: file, options: .atomic)
  }
}
