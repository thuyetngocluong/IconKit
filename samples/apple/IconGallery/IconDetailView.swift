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
import TablerIconsFilled
import TablerIconsOutline // re-exports TablerIconsCore (TablerIcon, TablerFilledIcon, Image(tabler:))
import SwiftUI

struct IconDetailView: View {
    let icon: GalleryIcon
    @ObservedObject var model: GalleryViewModel
    @State private var copied: String?

    private var style: GalleryStyle { model.style }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                preview
                snippet(title: "SwiftUI", code: swiftUISnippet)
                snippet(title: "UIKit", code: uiKitSnippet)
                snippet(title: "AppKit", code: appKitSnippet)
            }
            .padding(16)
        }
        .navigationTitle(icon.name)
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(.visible, for: .navigationBar) // same backdrop as the gallery, at every scroll position
        #endif
    }

    private var preview: some View {
        VStack(spacing: 12) {
            // Automatic label ("cart large 2"); use `label: Text(...)` for a localized one.
            GalleryIconImage(icon: icon, style: style)
                .scaledToFit()
                .frame(width: 96, height: 96)
                .foregroundStyle(model.tint)
            HStack(spacing: 24) {
                VStack {
                    NativeIconView(icon: icon, style: style, tint: model.tint)
                        .frame(width: 48, height: 48)
                    Text(nativeLabel).font(.caption).foregroundStyle(.secondary)
                }
                VStack {
                    iconLabel
                        .foregroundStyle(model.tint)
                        .frame(height: 48)
                    Text("Label").font(.caption).foregroundStyle(.secondary)
                }
            }
            Text(icon.pack.hasStyles ? "\(icon.pack.title) \(style.title) / \(icon.name)" : "\(icon.pack.title) / \(icon.name)")
                .font(.footnote).foregroundStyle(.secondary)
            if let side = style.designSize {
                // Heroicons draws each style at its own size: mini on a 20 pt grid, micro on a 16 pt one. Use them at that size.
                GalleryIconImage(icon: icon, style: style, decorative: true)
                    .frame(width: CGFloat(side), height: CGFloat(side))
                    .foregroundStyle(model.tint)
                    .accessibilityIdentifier("atDesignSize")
                Text("Design size \(side) pt")
                    .font(.footnote).foregroundStyle(.secondary)
                    .accessibilityIdentifier("designSize")
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 20)
        .background(Color.secondary.opacity(0.08), in: RoundedRectangle(cornerRadius: 14))
    }

    @ViewBuilder private var iconLabel: some View {
        if let solar = icon.solar, let solarStyle = style.solar {
            Label("Label", solar: solar, solarStyle)
        } else if let lucide = icon.lucide {
            Label("Label", lucide: lucide)
        } else if let bootstrap = icon.bootstrap {
            Label("Label", bootstrap: bootstrap)
        } else if let material = icon.material, let materialStyle = style.material {
            Label("Label", materialSymbol: material, materialStyle)
        } else if let heroicon = icon.heroicon, let heroStyle = style.heroicons {
            Label("Label", heroicon: heroicon, heroStyle)
        } else if let phosphor = icon.phosphor, let phosphorStyle = style.phosphor {
            Label("Label", phosphor: phosphor, phosphorStyle)
        } else if let tablerFilled = icon.tablerFilled, let filledStyle = style.tablerFilled {
            Label("Label", tabler: tablerFilled, filledStyle)
        } else if let tabler = icon.tabler, let outlineStyle = style.tabler {
            Label("Label", tabler: tabler, outlineStyle)
        }
    }

    private var nativeLabel: String {
        #if canImport(UIKit)
        "UIImage"
        #else
        "NSImage"
        #endif
    }

    private func snippet(title: String, code: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(title).font(.headline)
                Spacer()
                Button { copy(code, as: title) } label: {
                    // The label carries the 44 pt minimum so the bordered button itself is that big.
                    Text(copied == title ? "Copied" : "Copy").frame(minWidth: 52, minHeight: 32)
                }
                    .buttonStyle(.bordered)
                    .accessibilityIdentifier("copy\(title)")
            }
            Text(code)
                .font(.system(.footnote, design: .monospaced))
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(10)
                .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 8))
        }
    }

    private func copy(_ text: String, as title: String) {
        #if canImport(UIKit)
        UIPasteboard.general.string = text
        #else
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
        #endif
        copied = title
    }

    /// Product to import and the argument list that follows the icon, per pack (Solar adds the style).
    private var module: String { style.module }
    private var args: String { icon.pack.hasStyles ? ", .\(style.rawValue)" : "" }
    private var factory: String { icon.pack.label }

    private var swiftUISnippet: String {
        """
        import \(module)

        // Icon-only: VoiceOver reads "\(icon.accessibilityLabel)"
        Image(\(factory): .\(icon.swiftName)\(args))
            .foregroundStyle(.pink)
        // Localized label
        Image(\(factory): .\(icon.swiftName)\(args), label: Text("Title"))
        // Next to text that already says it
        Image(\(icon.pack.decorativeLabel): .\(icon.swiftName)\(args))

        Label("Title", \(factory): .\(icon.swiftName)\(args))
        """
    }

    private var uiKitSnippet: String {
        """
        import UIKit
        import \(module)

        imageView.image = UIImage.\(factory)(.\(icon.swiftName)\(args))
        imageView.tintColor = .systemPink
        imageView.isAccessibilityElement = true
        imageView.accessibilityLabel = \(style.enumName).\(icon.swiftName).accessibilityLabel
        """
    }

    private var appKitSnippet: String {
        """
        import AppKit
        import \(module)

        imageView.image = NSImage.\(factory)(.\(icon.swiftName)\(args))
        imageView.contentTintColor = .systemPink
        imageView.setAccessibilityLabel(\(style.enumName).\(icon.swiftName).accessibilityLabel)
        """
    }
}
