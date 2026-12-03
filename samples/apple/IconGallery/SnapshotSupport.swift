#if os(macOS)
import AppKit

/// `-snapshot /path/out.png` writes the key window to a PNG after launch and quits.
/// Lets the macOS window be captured without Screen Recording permission (used for README screenshots and CI).
enum SnapshotSupport {
    static func scheduleIfRequested() {
        guard let path = UserDefaults.standard.string(forKey: "snapshot") else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) {
            guard let view = NSApp.windows.first(where: { $0.isVisible })?.contentView?.superview,
                  let rep = view.bitmapImageRepForCachingDisplay(in: view.bounds)
            else { exit(2) }
            view.cacheDisplay(in: view.bounds, to: rep)
            try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: path))
            exit(0)
        }
    }
}
#endif
