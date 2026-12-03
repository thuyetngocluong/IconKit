import BootstrapIcons
import HeroiconsOutline // re-exports HeroiconsCore (Heroicon, HeroiconStyle, UIImage.heroicon)
import LucideIcons
import MaterialSymbolsOutlined // re-exports MaterialSymbolsCore (MaterialSymbol, MaterialSymbolStyle, UIImage.materialSymbol)
import MaterialSymbolsOutlinedFill
import MaterialSymbolsRounded
import MaterialSymbolsRoundedFill
import MaterialSymbolsSharp
import MaterialSymbolsSharpFill
import PhosphorIconsRegular // re-exports PhosphorIconsCore (PhosphorIcon, PhosphorIconStyle, UIImage.phosphor)
import SolarIconsLinear // re-exports SolarIconsCore (SolarIcon, SolarIconStyle, Image(solar:))
import TablerIconsFilled
import TablerIconsOutline // re-exports TablerIconsCore (TablerIcon, TablerFilledIcon, UIImage.tabler)
import SwiftUI

/// Hosts a UIImageView (iOS) or NSImageView (macOS) so the UIImage / NSImage API is used for real,
/// not only the SwiftUI one.
#if canImport(UIKit)
import UIKit

struct NativeIconView: UIViewRepresentable {
    let icon: GalleryIcon
    let style: GalleryStyle
    let tint: Color

    private var nativeImage: UIImage {
        if let solar = icon.solar, let solarStyle = style.solar { return UIImage.solar(solar, solarStyle) }
        if let heroicon = icon.heroicon, let heroStyle = style.heroicons { return UIImage.heroicon(heroicon, heroStyle) }
        if let phosphor = icon.phosphor, let phosphorStyle = style.phosphor { return UIImage.phosphor(phosphor, phosphorStyle) }
        if let lucide = icon.lucide { return UIImage.lucide(lucide) }
        if let bootstrap = icon.bootstrap { return UIImage.bootstrap(bootstrap) }
        if let material = icon.material, let materialStyle = style.material { return UIImage.materialSymbol(material, materialStyle) }
        if let tablerFilled = icon.tablerFilled, let filledStyle = style.tablerFilled { return UIImage.tabler(tablerFilled, filledStyle) }
        if let tabler = icon.tabler, let outlineStyle = style.tabler { return UIImage.tabler(tabler, outlineStyle) }
        return UIImage()
    }

    func makeUIView(context: Context) -> UIImageView {
        let view = UIImageView()
        view.contentMode = .scaleAspectFit
        view.setContentHuggingPriority(.defaultLow, for: .horizontal)
        view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        return view
    }

    func updateUIView(_ view: UIImageView, context: Context) {
        view.image = nativeImage
        view.tintColor = UIColor(tint)
        view.isAccessibilityElement = true
        view.accessibilityLabel = icon.accessibilityLabel
    }
}
#else
import AppKit

struct NativeIconView: NSViewRepresentable {
    let icon: GalleryIcon
    let style: GalleryStyle
    let tint: Color

    private var nativeImage: NSImage {
        if let solar = icon.solar, let solarStyle = style.solar { return NSImage.solar(solar, solarStyle) }
        if let heroicon = icon.heroicon, let heroStyle = style.heroicons { return NSImage.heroicon(heroicon, heroStyle) }
        if let phosphor = icon.phosphor, let phosphorStyle = style.phosphor { return NSImage.phosphor(phosphor, phosphorStyle) }
        if let lucide = icon.lucide { return NSImage.lucide(lucide) }
        if let bootstrap = icon.bootstrap { return NSImage.bootstrap(bootstrap) }
        if let material = icon.material, let materialStyle = style.material { return NSImage.materialSymbol(material, materialStyle) }
        if let tablerFilled = icon.tablerFilled, let filledStyle = style.tablerFilled { return NSImage.tabler(tablerFilled, filledStyle) }
        if let tabler = icon.tabler, let outlineStyle = style.tabler { return NSImage.tabler(tabler, outlineStyle) }
        return NSImage()
    }

    func makeNSView(context: Context) -> NSImageView {
        let view = NSImageView()
        view.imageScaling = .scaleProportionallyUpOrDown
        return view
    }

    func updateNSView(_ view: NSImageView, context: Context) {
        view.image = nativeImage
        view.contentTintColor = NSColor(tint)
        view.setAccessibilityLabel(icon.accessibilityLabel)
    }
}
#endif
