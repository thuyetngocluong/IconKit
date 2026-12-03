import SwiftUI

@main
struct IconGalleryApp: App {
    init() {
        #if os(macOS)
        SnapshotSupport.scheduleIfRequested()
        #endif
    }

    var body: some Scene {
        WindowGroup {
            GalleryView()
            #if os(macOS)
                .frame(minWidth: 520, minHeight: 480)
            #endif
        }
    }
}
