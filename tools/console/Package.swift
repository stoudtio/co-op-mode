// swift-tools-version: 5.9
import PackageDescription

let package = Package(
  name: "Workshop", platforms: [.macOS(.v13)],
  targets: [
    .executableTarget(name: "Console"),
    .testTarget(name: "ConsoleTests", dependencies: ["Console"]),
  ])
