import BootstrapIcons
import HeroiconsOutline // re-exports HeroiconsCore (Heroicon, HeroiconStyle, Image(heroicon:))
import LucideIcons
import MaterialSymbolsOutlined // re-exports MaterialSymbolsCore (MaterialSymbol, MaterialSymbolStyle, Image(materialSymbol:))
import MaterialSymbolsOutlinedFill
import MaterialSymbolsRounded
import MaterialSymbolsRoundedFill
import MaterialSymbolsSharp
import MaterialSymbolsSharpFill
import PhosphorIconsRegular // re-exports PhosphorIconsCore (PhosphorIcon, PhosphorIconStyle, Image(phosphor:))
import SolarIconsLinear // re-exports SolarIconsCore (SolarIcon, SolarIconStyle, Image(solar:))
import TablerIconsFilled // TablerFilledIcon + `.filled`
import TablerIconsOutline // re-exports TablerIconsCore (TablerIcon, TablerIconStyle, Image(tabler:))
import SwiftUI

/// The icon through its pack's own API: `Image(solar:_:)`, `Image(heroicon:_:)` or `Image(phosphor:_:)` with a style, `Image(lucide:)` / `Image(bootstrap:)` without one.
struct GalleryIconImage: View {
    let icon: GalleryIcon
    let style: GalleryStyle
    /// Hidden from VoiceOver (for icons inside a cell that is labelled as a whole).
    var decorative = false

    var body: some View {
        switch icon.pack {
        case .solar:
            if let solar = icon.solar, let solarStyle = style.solar {
                if decorative { Image(decorativeSolar: solar, solarStyle).resizable() } else { Image(solar: solar, solarStyle).resizable() }
            }
        case .lucide:
            if let lucide = icon.lucide {
                if decorative { Image(decorativeLucide: lucide).resizable() } else { Image(lucide: lucide).resizable() }
            }
        case .heroicons:
            if let heroicon = icon.heroicon, let heroStyle = style.heroicons {
                if decorative { Image(decorativeHeroicon: heroicon, heroStyle).resizable() } else { Image(heroicon: heroicon, heroStyle).resizable() }
            }
        case .phosphor:
            if let phosphor = icon.phosphor, let phosphorStyle = style.phosphor {
                if decorative { Image(decorativePhosphor: phosphor, phosphorStyle).resizable() } else { Image(phosphor: phosphor, phosphorStyle).resizable() }
            }
        case .bootstrap:
            if let bootstrap = icon.bootstrap {
                if decorative { Image(decorativeBootstrap: bootstrap).resizable() } else { Image(bootstrap: bootstrap).resizable() }
            }
        case .material:
            if let material = icon.material, let materialStyle = style.material {
                if decorative { Image(decorativeMaterialSymbol: material, materialStyle).resizable() } else { Image(materialSymbol: material, materialStyle).resizable() }
            }
        case .tabler:
            // Two icon types: an icon without a filled version is not a `TablerFilledIcon`, so it cannot be drawn in `.filled` (nothing is drawn).
            if let tablerFilled = icon.tablerFilled, let filledStyle = style.tablerFilled {
                if decorative { Image(decorativeTabler: tablerFilled, filledStyle).resizable() } else { Image(tabler: tablerFilled, filledStyle).resizable() }
            } else if let tabler = icon.tabler, let outlineStyle = style.tabler {
                if decorative { Image(decorativeTabler: tabler, outlineStyle).resizable() } else { Image(tabler: tabler, outlineStyle).resizable() }
            }
        }
    }
}
