import BootstrapIcons
import HeroiconsMicro
import HeroiconsMini
import HeroiconsOutline
import HeroiconsSolid
import LucideIcons
import MaterialSymbolsOutlined
import MaterialSymbolsOutlinedFill
import MaterialSymbolsRounded
import MaterialSymbolsRoundedFill
import MaterialSymbolsSharp
import MaterialSymbolsSharpFill
import PhosphorIconsBold
import PhosphorIconsDuotone
import PhosphorIconsFill
import PhosphorIconsLight
import PhosphorIconsRegular
import PhosphorIconsThin
import SolarIconsBold
import SolarIconsBoldDuotone
import SolarIconsBroken
import SolarIconsLineDuotone
import SolarIconsLinear
import SolarIconsOutline
import TablerIconsFilled
import TablerIconsOutline

/// The icon packs the gallery links. Solar, Phosphor and Material Symbols have six styles, Heroicons four (drawn at three sizes), Tabler two (its `filled` style
/// covers only part of the icons and has its own icon type); Lucide and Bootstrap have none, so the style picker is hidden for them
/// (Bootstrap's `-fill` icons are ordinary icons of its one enum; Material Symbols' `-fill` is a style: `outlinedFill`, `roundedFill`, `sharpFill`).
/// Adding a pack is one case here plus its switch arms below.
enum GalleryPack: String, CaseIterable, Identifiable {
    case solar, lucide, heroicons, phosphor, tabler, bootstrap, material

    var id: String { rawValue }

    var title: String {
        switch self {
        case .solar: "Solar"
        case .lucide: "Lucide"
        case .heroicons: "Heroicons"
        case .phosphor: "Phosphor"
        case .tabler: "Tabler"
        case .bootstrap: "Bootstrap"
        case .material: "Material Symbols"
        }
    }

    /// Navigation title: "Solar Icons"; a name that already ends in "icons" or "symbols" ("Heroicons", "Material Symbols") is not doubled.
    var galleryTitle: String { title.lowercased().hasSuffix("icons") || title.lowercased().hasSuffix("symbols") ? title : "\(title) Icons" }

    var hasStyles: Bool { self != .lucide && self != .bootstrap }

    var iconCount: Int {
        switch self {
        case .solar: SolarIcon.allCases.count
        case .lucide: LucideIcon.allCases.count
        case .heroicons: Heroicon.allCases.count
        case .phosphor: PhosphorIcon.allCases.count
        case .tabler: TablerIcon.allCases.count
        case .bootstrap: BootstrapIcon.allCases.count
        case .material: MaterialSymbol.allCases.count
        }
    }

    /// Name of the Swift type, e.g. "LucideIcon" or "Heroicon" (the identifier stem of the pack, not always `<Pack>Icon`).
    var enumName: String {
        switch self {
        case .solar: "SolarIcon"
        case .lucide: "LucideIcon"
        case .heroicons: "Heroicon"
        case .phosphor: "PhosphorIcon"
        case .tabler: "TablerIcon"
        case .bootstrap: "BootstrapIcon"
        case .material: "MaterialSymbol"
        }
    }

    /// Swift argument label and static function: `Image(solar:)`, `Image(lucide:)`, `Image(heroicon:)`, `Image(phosphor:)`, `UIImage.heroicon(_:_:)`.
    var label: String {
        switch self {
        case .solar: "solar"
        case .lucide: "lucide"
        case .heroicons: "heroicon"
        case .phosphor: "phosphor"
        case .tabler: "tabler"
        case .bootstrap: "bootstrap"
        case .material: "materialSymbol"
        }
    }

    /// `Image(decorativeSolar:)`, `Image(decorativeHeroicon:)`.
    var decorativeLabel: String { "decorative" + label.prefix(1).uppercased() + label.dropFirst() }

    /// An icon the controls bar draws next to the size slider (a ruler where the pack has one).
    var sizeIconName: String {
        switch self {
        case .heroicons: "arrows-pointing-out"
        case .bootstrap: "rulers"
        default: "ruler"
        }
    }

    /// The module of the pack's one product, for a pack without styles.
    var singleModule: String { self == .bootstrap ? "BootstrapIcons" : "LucideIcons" }

    /// The style a pack starts in.
    var defaultStyle: GalleryStyle {
        switch self {
        case .solar: GalleryStyle(pack: .solar, rawValue: "linear")
        case .lucide: GalleryStyle(pack: .lucide, rawValue: "regular")
        case .heroicons: GalleryStyle(pack: .heroicons, rawValue: "outline")
        case .phosphor: GalleryStyle(pack: .phosphor, rawValue: "regular")
        case .tabler: GalleryStyle(pack: .tabler, rawValue: "outline")
        case .bootstrap: GalleryStyle(pack: .bootstrap, rawValue: "regular")
        case .material: GalleryStyle(pack: .material, rawValue: "outlined")
        }
    }
}

/// One style of one pack. `rawValue` is the Swift constant (`.boldDuotone`); Lucide and Bootstrap have the one placeholder style "regular"
/// that is never shown or used in code. The two packs that both have an `outline` style stay apart through `pack`.
struct GalleryStyle: Hashable, Identifiable {
    let pack: GalleryPack
    let rawValue: String

    var id: String { "\(pack.rawValue)/\(rawValue)" }

    /// The styles a pack offers, in the order of its picker.
    static func all(_ pack: GalleryPack) -> [GalleryStyle] {
        let raw: [String]
        switch pack {
        case .solar: raw = ["bold", "boldDuotone", "broken", "lineDuotone", "linear", "outline"]
        case .lucide: raw = ["regular"]
        case .heroicons: raw = ["outline", "solid", "mini", "micro"]
        case .phosphor: raw = ["thin", "light", "regular", "bold", "fill", "duotone"]
        case .tabler: raw = ["outline", "filled"]
        case .bootstrap: raw = ["regular"]
        case .material: raw = ["outlined", "outlinedFill", "rounded", "roundedFill", "sharp", "sharpFill"]
        }
        return raw.map { GalleryStyle(pack: pack, rawValue: $0) }
    }

    /// The style a launch argument (`-style boldDuotone`) names in the given pack.
    init?(pack: GalleryPack, launchValue: String) {
        guard Self.all(pack).contains(where: { $0.rawValue == launchValue }) else { return nil }
        self.init(pack: pack, rawValue: launchValue)
    }

    init(pack: GalleryPack, rawValue: String) {
        self.pack = pack
        self.rawValue = rawValue
    }

    var solar: SolarIconStyle? {
        guard pack == .solar else { return nil }
        switch rawValue {
        case "bold": return .bold
        case "boldDuotone": return .boldDuotone
        case "broken": return .broken
        case "lineDuotone": return .lineDuotone
        case "outline": return .outline
        default: return .linear
        }
    }

    var heroicons: HeroiconStyle? {
        guard pack == .heroicons else { return nil }
        switch rawValue {
        case "solid": return .solid
        case "mini": return .mini
        case "micro": return .micro
        default: return .outline
        }
    }

    var phosphor: PhosphorIconStyle? {
        guard pack == .phosphor else { return nil }
        switch rawValue {
        case "thin": return .thin
        case "light": return .light
        case "bold": return .bold
        case "fill": return .fill
        case "duotone": return .duotone
        default: return .regular
        }
    }

    var material: MaterialSymbolStyle? {
        guard pack == .material else { return nil }
        switch rawValue {
        case "outlinedFill": return .outlinedFill
        case "rounded": return .rounded
        case "roundedFill": return .roundedFill
        case "sharp": return .sharp
        case "sharpFill": return .sharpFill
        default: return .outlined
        }
    }

    /// Tabler's `outline` style: the one that covers every icon (`TablerIcon`). `.filled` takes the other type, `TablerFilledIcon`.
    var tabler: TablerIconStyle? { pack == .tabler && rawValue == "outline" ? .outline : nil }

    /// Tabler's `filled` style, which covers only part of the icons and has its own icon and style types.
    var tablerFilled: TablerFilledIconStyle? { pack == .tabler && rawValue == "filled" ? .filled : nil }

    /// The Swift type of the icons this style takes: `TablerFilledIcon` for Tabler's partial style, the pack's own enum otherwise.
    var enumName: String { tablerFilled != nil ? "TablerFilledIcon" : pack.enumName }

    /// Said next to the grid when the style has icons for only some of the pack (nil for a style that covers every icon).
    var coverageNote: String? {
        tablerFilled == nil ? nil : "Only \(GalleryViewModel.formatted(count: TablerFilledIcon.allCases.count)) of \(GalleryViewModel.formatted(count: TablerIcon.allCases.count)) Tabler icons have a Filled style."
    }

    /// Product name to put in `import`, e.g. SolarIconsBoldDuotone, HeroiconsMini or LucideIcons.
    var module: String {
        switch pack {
        case .solar: "SolarIcons" + rawValue.prefix(1).uppercased() + rawValue.dropFirst()
        case .heroicons: "Heroicons" + rawValue.prefix(1).uppercased() + rawValue.dropFirst()
        case .phosphor: "PhosphorIcons" + rawValue.prefix(1).uppercased() + rawValue.dropFirst()
        case .tabler: "TablerIcons" + rawValue.prefix(1).uppercased() + rawValue.dropFirst()
        case .material: "MaterialSymbols" + rawValue.prefix(1).uppercased() + rawValue.dropFirst()
        case .lucide, .bootstrap: pack.singleModule
        }
    }

    var title: String {
        switch (pack, rawValue) {
        case (.solar, "boldDuotone"): "Bold Duotone"
        case (.solar, "lineDuotone"): "Line Duotone"
        case (.material, "outlinedFill"): "Outlined Fill"
        case (.material, "roundedFill"): "Rounded Fill"
        case (.material, "sharpFill"): "Sharp Fill"
        default: rawValue.prefix(1).uppercased() + rawValue.dropFirst()
        }
    }

    /// The size, in points, an image of this style has by itself (its design size); nil for a pack whose styles share the 24 pt grid
    /// and are not worth a mention. Bootstrap is drawn at 16, so its detail view shows that size.
    var designSize: Int? {
        if pack == .bootstrap { return 16 }
        guard pack == .heroicons else { return nil }
        switch rawValue {
        case "mini": return 20
        case "micro": return 16
        default: return 24
        }
    }
}

/// One icon of one pack. The packs have different enums (`SolarIcon`, `LucideIcon`, `Heroicon`, `PhosphorIcon`); the gallery handles all through this.
struct GalleryIcon: Hashable, Identifiable {
    let pack: GalleryPack
    /// Canonical kebab-case name, the raw value of the pack's enum.
    let name: String

    var id: String { "\(pack.rawValue)/\(name)" }

    /// The icons that exist in the style: for Tabler's `filled` that is `TablerFilledIcon` (1,056 of 5,525), for every other style the whole pack.
    static func all(_ style: GalleryStyle) -> [GalleryIcon] {
        if style.tablerFilled != nil { return TablerFilledIcon.allCases.map { GalleryIcon(pack: .tabler, name: $0.rawValue) } }
        return all(style.pack)
    }

    static func all(_ pack: GalleryPack) -> [GalleryIcon] {
        switch pack {
        case .solar: SolarIcon.allCases.map { GalleryIcon(pack: .solar, name: $0.rawValue) }
        case .lucide: LucideIcon.allCases.map { GalleryIcon(pack: .lucide, name: $0.rawValue) }
        case .heroicons: Heroicon.allCases.map { GalleryIcon(pack: .heroicons, name: $0.rawValue) }
        case .phosphor: PhosphorIcon.allCases.map { GalleryIcon(pack: .phosphor, name: $0.rawValue) }
        case .tabler: TablerIcon.allCases.map { GalleryIcon(pack: .tabler, name: $0.rawValue) }
        case .bootstrap: BootstrapIcon.allCases.map { GalleryIcon(pack: .bootstrap, name: $0.rawValue) }
        case .material: MaterialSymbol.allCases.map { GalleryIcon(pack: .material, name: $0.rawValue) }
        }
    }

    init(pack: GalleryPack, name: String) {
        self.pack = pack
        self.name = name
    }

    /// nil when the pack has no icon of that name.
    init?(pack: GalleryPack, rawValue: String) {
        switch pack {
        case .solar: guard SolarIcon(rawValue: rawValue) != nil else { return nil }
        case .lucide: guard LucideIcon(rawValue: rawValue) != nil else { return nil }
        case .heroicons: guard Heroicon(rawValue: rawValue) != nil else { return nil }
        case .phosphor: guard PhosphorIcon(rawValue: rawValue) != nil else { return nil }
        case .tabler: guard TablerIcon(rawValue: rawValue) != nil else { return nil }
        case .bootstrap: guard BootstrapIcon(rawValue: rawValue) != nil else { return nil }
        case .material: guard MaterialSymbol(rawValue: rawValue) != nil else { return nil }
        }
        self.init(pack: pack, name: rawValue)
    }

    var solar: SolarIcon? { pack == .solar ? SolarIcon(rawValue: name) : nil }
    var lucide: LucideIcon? { pack == .lucide ? LucideIcon(rawValue: name) : nil }
    var heroicon: Heroicon? { pack == .heroicons ? Heroicon(rawValue: name) : nil }
    var phosphor: PhosphorIcon? { pack == .phosphor ? PhosphorIcon(rawValue: name) : nil }
    var tabler: TablerIcon? { pack == .tabler ? TablerIcon(rawValue: name) : nil }
    var bootstrap: BootstrapIcon? { pack == .bootstrap ? BootstrapIcon(rawValue: name) : nil }
    var material: MaterialSymbol? { pack == .material ? MaterialSymbol(rawValue: name) : nil }
    /// nil for an icon that has no filled version: it cannot be drawn in Tabler's `filled` style.
    var tablerFilled: TablerFilledIcon? { pack == .tabler ? TablerFilledIcon(rawValue: name) : nil }

    /// Whether the icon exists in the style (every icon does, except in a partial style such as Tabler's `filled`).
    func exists(in style: GalleryStyle) -> Bool { style.tablerFilled == nil || tablerFilled != nil }

    var accessibilityLabel: String { name.replacingOccurrences(of: "-", with: " ") }

    /// Swift case name as written at the call site, e.g. "cartLarge2" (never backticked in `.member` form).
    var swiftName: String {
        switch pack {
        case .solar: solar.map { String(describing: $0) } ?? name
        case .lucide: lucide.map { String(describing: $0) } ?? name
        case .heroicons: heroicon.map { String(describing: $0) } ?? name
        case .phosphor: phosphor.map { String(describing: $0) } ?? name
        case .tabler: tabler.map { String(describing: $0) } ?? name
        case .bootstrap: bootstrap.map { String(describing: $0) } ?? name
        case .material: material.map { String(describing: $0) } ?? name
        }
    }
}
