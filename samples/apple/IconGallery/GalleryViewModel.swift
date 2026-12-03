import BootstrapIcons
import HeroiconsOutline // re-exports HeroiconsCore
import LucideIcons
import MaterialSymbolsOutlined // re-exports MaterialSymbolsCore
import PhosphorIconsRegular // re-exports PhosphorIconsCore
import SolarIconsLinear // re-exports SolarIconsCore (SolarIcon, SolarIconStyle, Image(solar:))
import TablerIconsOutline // re-exports TablerIconsCore (TablerIcon, TablerFilledIcon)
import SwiftUI

@MainActor
final class GalleryViewModel: ObservableObject {
    @Published var pack: GalleryPack = .solar {
        didSet {
            guard pack != oldValue else { return }
            cache = GalleryIcon.all(pack)
            entries = GallerySearch.loadEntries(pack: pack)
            style = pack.defaultStyle // a style belongs to one pack
        }
    }
    /// The style of the selected pack; only meaningful for a pack with styles (Solar, Heroicons).
    /// A style that covers only part of a pack (Tabler filled) shows only the icons it has.
    @Published var style: GalleryStyle = GalleryPack.solar.defaultStyle {
        didSet {
            guard style != oldValue else { return }
            cache = GalleryIcon.all(style)
            ranked = nil
        }
    }
    @Published var search = ""
    @Published var tint: Color = .pink
    @Published var size: Double = 32

    private var cache = GalleryIcon.all(.solar)
    private var entries = GallerySearch.loadEntries(pack: .solar)
    /// The last ranking, so a redraw for another reason (size, tint) does not rank 1,692 / 2,151 icons again.
    private var ranked: (pack: GalleryPack, query: String, icons: [GalleryIcon])?

    /// Icons the grid has before searching: the whole pack, or the part a partial style covers.
    var iconCount: Int { cache.count }

    /// A count written for the interface language (the sample ships English only: "3,945"), not for the device's region format
    /// ("3.945"): a number interpolated into a string literal that SwiftUI localizes uses the region's grouping separator.
    nonisolated static func formatted(count: Int) -> String {
        count.formatted(.number.locale(Locale(identifier: Bundle.main.preferredLocalizations.first ?? "en")))
    }

    /// Icons of the selected pack that match the search, best first (see GallerySearch); all of them, alphabetical, when it is empty.
    var icons: [GalleryIcon] {
        let query = GallerySearch.normalize(search)
        if query.isEmpty { return cache }
        if let ranked, ranked.pack == pack, ranked.query == query { return ranked.icons }
        let result = GallerySearch.ranked(cache, query: query, name: \.name, entry: { entries[$0.name] })
        ranked = (pack, query, result)
        return result
    }

    init() {
        // Launch arguments (-pack heroicons, -style mini, -search heart, -size 16) make screenshots reproducible.
        let defaults = UserDefaults.standard
        if let raw = defaults.string(forKey: "pack"), let pack = GalleryPack(rawValue: raw) {
            self.pack = pack
            cache = GalleryIcon.all(pack)
            entries = GallerySearch.loadEntries(pack: pack)
            style = pack.defaultStyle
        }
        if let raw = defaults.string(forKey: "style"), let style = GalleryStyle(pack: self.pack, launchValue: raw) { self.style = style }
        cache = GalleryIcon.all(self.style) // (property observers do not run inside the initializer)
        if let query = defaults.string(forKey: "search") { search = query }
        if defaults.object(forKey: "size") != nil { size = min(max(defaults.double(forKey: "size"), 16), 64) } // (-size 16: the slider's smallest value, the native size of a 16-point pack)
    }

    static let swatches: [Color] = [.pink, .orange, .green, .blue, .purple, .primary]
}
