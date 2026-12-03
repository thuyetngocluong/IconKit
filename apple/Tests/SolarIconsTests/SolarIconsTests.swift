import XCTest
import SolarIconsBold
import SolarIconsBoldDuotone
import SolarIconsBroken
import SolarIconsLineDuotone
import SolarIconsLinear
import SolarIconsOutline
#if canImport(SwiftUI)
import SwiftUI
#endif
#if canImport(AppKit)
import AppKit
#endif

final class SolarIconsTests: XCTestCase {
    static let styles: [SolarIconStyle] = [.bold, .boldDuotone, .broken, .lineDuotone, .linear, .outline]

    func testEnumHasAllCases() {
        XCTAssertEqual(SolarIcon.allCases.count, 1692)
    }

    func testStylesPointAtDistinctBundles() {
        let bundles = Set(Self.styles.map(\.bundle.bundleURL))
        XCTAssertEqual(bundles.count, 6)
        XCTAssertEqual(Set(Self.styles.map(\.name)).count, 6)
        XCTAssertEqual(SolarIconStyle.linear.name, "linear")
        XCTAssertEqual(SolarIconStyle.boldDuotone.name, "bold-duotone")
        XCTAssertEqual(SolarIconStyle.lineDuotone.name, "line-duotone")
        XCTAssertEqual(Set(Self.styles.map(\.name)), ["bold", "bold-duotone", "broken", "line-duotone", "linear", "outline"])
    }

    func testAccessibilityLabelIsHumane() {
        XCTAssertEqual(SolarIcon.cartLarge2.accessibilityLabel, "cart large 2")
        XCTAssertEqual(SolarIcon.heart.accessibilityLabel, "heart")
        XCTAssertEqual(SolarIcon.`import`.accessibilityLabel, "import")
        for icon in SolarIcon.allCases {
            XCTAssertFalse(icon.accessibilityLabel.contains("-"), icon.rawValue)
        }
    }

    func testAssetNameDiffersOnlyForSymbolCollisions() {
        XCTAssertEqual(SolarIcon.fileImage.rawValue, "file-image")
        XCTAssertEqual(SolarIcon.fileImage.assetName, "file-image-icon")
        XCTAssertEqual(SolarIcon.file.assetName, "file")
        XCTAssertEqual(SolarIcon.allCases.filter { $0.assetName != $0.rawValue }, [.fileImage])
    }

    #if canImport(SwiftUI)
    /// The three accessibility forms exist and compile; label text is checked above (VoiceOver itself is not driven here).
    func testImageAccessibilityFormsCompile() {
        _ = Image(solar: .cartLarge2, .linear)
        _ = Image(solar: .cartLarge2, .linear, label: Text("Cart"))
        _ = Image(decorativeSolar: .cartLarge2, .linear)
        _ = Label("Cart", solar: .cartLarge2, .linear)
    }
    #endif

    func testKeywordNamedCases() {
        XCTAssertEqual(SolarIcon.`repeat`.rawValue, "repeat")
        XCTAssertEqual(SolarIcon.`case`.rawValue, "case")
        XCTAssertEqual(SolarIcon.`import`.rawValue, "import")
        XCTAssertEqual(SolarIcon.`export`.rawValue, "export")
        XCTAssertEqual(SolarIcon.`subscript`.rawValue, "subscript")
        XCTAssertEqual(SolarIcon.cartLarge2.rawValue, "cart-large-2")
        XCTAssertEqual(SolarIcon(rawValue: "cart-large-2"), .cartLarge2)
        for icon in [SolarIcon.`repeat`, .`case`, .`import`, .`export`, .`subscript`] {
            #if os(macOS)
            XCTAssertGreaterThan(NSImage.solar(icon, .linear).size.width, 0, icon.rawValue)
            #endif
        }
    }

    #if os(macOS)
    /// Every case must resolve to a real, non-empty, template image in every style.
    func testEveryIconResolvesInEveryStyle() {
        for style in Self.styles {
            var missing: [String] = []
            for icon in SolarIcon.allCases {
                guard let image = style.bundle.image(forResource: NSImage.Name(icon.assetName)),
                      image.size.width > 0, image.size.height > 0, image.isTemplate
                else {
                    missing.append(icon.rawValue)
                    continue
                }
            }
            XCTAssertTrue(missing.isEmpty, "\(style.name): missing \(missing.prefix(5)) (\(missing.count) total)")
        }
    }

    func testNSImageAPIReturnsRealImage() {
        let image = NSImage.solar(.heart, .linear)
        XCTAssertEqual(image.size, NSSize(width: 24, height: 24))
        XCTAssertTrue(image.isTemplate)
    }

    /// Rasterize with a tint and verify there are painted pixels, and that duotone has partial alpha.
    @MainActor
    func testSwiftUIRendersTintedPixels() throws {
        func alphaStats(_ icon: SolarIcon, _ style: SolarIconStyle) throws -> (opaque: Int, partial: Int, red: Bool) {
            let view = Image(solar: icon, style).resizable().frame(width: 48, height: 48).foregroundStyle(Color(.sRGB, red: 1, green: 0, blue: 0))
            let renderer = ImageRenderer(content: view)
            renderer.scale = 1
            let cg = try XCTUnwrap(renderer.cgImage)
            let rep = NSBitmapImageRep(cgImage: cg)
            var opaque = 0, partial = 0, red = true
            for y in 0..<rep.pixelsHigh {
                for x in 0..<rep.pixelsWide {
                    let c = try XCTUnwrap(rep.colorAt(x: x, y: y)?.usingColorSpace(.sRGB))
                    if c.alphaComponent > 0.97 { opaque += 1 } else if c.alphaComponent > 0.2 { partial += 1 }
                    if c.alphaComponent > 0.5 && !(c.redComponent > 0.9 && c.greenComponent < 0.2) { red = false }
                }
            }
            return (opaque, partial, red)
        }
        let linear = try alphaStats(.heart, .linear)
        XCTAssertGreaterThan(linear.opaque, 20)
        XCTAssertTrue(linear.red, "stroke style must be tinted")
        let bold = try alphaStats(.heart, .bold)
        XCTAssertGreaterThan(bold.opaque, 200)
        XCTAssertTrue(bold.red)
        let duo = try alphaStats(.heart, .boldDuotone)
        XCTAssertGreaterThan(duo.opaque, 100)
        XCTAssertGreaterThan(duo.partial, 100, "secondary layer should be ~50% alpha, not opaque")
        XCTAssertTrue(duo.red)
    }
    #endif
}
