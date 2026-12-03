import XCTest
import HeroiconsOutline
import HeroiconsSolid
import HeroiconsMini
import HeroiconsMicro
#if canImport(SwiftUI)
import SwiftUI
#endif
#if canImport(AppKit)
import AppKit
#endif

final class HeroiconsTests: XCTestCase {
    static let styles: [HeroiconStyle] = [.outline, .solid, .mini, .micro]
    /// The size each style is drawn and shown at, in points.
    static let designSizes: [String: CGFloat] = ["outline": 24, "solid": 24, "mini": 20, "micro": 16]

    func testEnumHasAllCases() {
        XCTAssertEqual(Heroicon.allCases.count, 316)
    }

    func testStylesPointAtDistinctBundles() {
        let bundles = Set(Self.styles.map(\.bundle.bundleURL))
        XCTAssertEqual(bundles.count, 4)
        XCTAssertEqual(Set(Self.styles.map(\.name)), ["outline", "solid", "mini", "micro"])
        XCTAssertEqual(HeroiconStyle.mini.name, "mini")
        XCTAssertEqual(HeroiconStyle.micro.name, "micro")
    }

    func testAccessibilityLabelIsHumane() {
        XCTAssertEqual(Heroicon.arrowPath.accessibilityLabel, "arrow path")
        XCTAssertEqual(Heroicon.heart.accessibilityLabel, "heart")
        XCTAssertEqual(Heroicon.bars3.accessibilityLabel, "bars 3")
        XCTAssertEqual(Heroicon.cog6Tooth.rawValue, "cog-6-tooth")
        XCTAssertEqual(Heroicon(rawValue: "cog-6-tooth"), .cog6Tooth)
        for icon in Heroicon.allCases {
            XCTAssertFalse(icon.accessibilityLabel.contains("-"), icon.rawValue)
        }
    }

    func testNoAssetNeedsRenaming() {
        // no two Heroicons names make Xcode generate the same asset symbol, so assetName is always rawValue
        XCTAssertTrue(Heroicon.allCases.allSatisfy { $0.assetName == $0.rawValue })
    }

    func testFormerNamesAreNotCases() {
        // the eight icons upstream deprecated are not shipped; their replacements are
        for former in ["arrow-left-on-rectangle", "arrow-right-on-rectangle", "arrow-small-down", "arrow-small-left",
                       "arrow-small-right", "arrow-small-up", "minus-small", "plus-small"] {
            XCTAssertNil(Heroicon(rawValue: former), former)
        }
        XCTAssertNotNil(Heroicon(rawValue: "arrow-left-end-on-rectangle"))
        XCTAssertNotNil(Heroicon(rawValue: "arrow-right-start-on-rectangle"))
    }

    #if canImport(SwiftUI)
    /// The accessibility forms exist and compile under the Heroicons spelling; label text is checked above.
    func testImageAccessibilityFormsCompile() {
        _ = Image(heroicon: .heart, .outline)
        _ = Image(heroicon: .heart, .solid, label: Text("Yêu thích"))
        _ = Image(decorativeHeroicon: .bars3, .mini)
        _ = Label("Cài đặt", heroicon: .cog6Tooth, .outline)
    }
    #endif

    #if os(macOS)
    /// Every case must resolve to a real, non-empty, template image in every style.
    func testEveryIconResolvesInEveryStyle() {
        for style in Self.styles {
            var missing: [String] = []
            for icon in Heroicon.allCases {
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

    /// The intrinsic size of an image is the style's design size: 24, 24, 20 and 16 pt.
    func testIntrinsicSizeIsTheStylesDesignSize() {
        for style in Self.styles {
            let side = Self.designSizes[style.name]!
            let image = NSImage.heroicon(.heart, style)
            XCTAssertEqual(image.size, NSSize(width: side, height: side), style.name)
            XCTAssertTrue(image.isTemplate, style.name)
        }
        XCTAssertEqual(NSImage.heroicon(.heart, .mini).size, NSSize(width: 20, height: 20))
        XCTAssertEqual(NSImage.heroicon(.heart, .micro).size, NSSize(width: 16, height: 16))
        // all four styles, all three sizes, for an icon with digits in its name too
        XCTAssertEqual(Set(Self.styles.map { NSImage.heroicon(.bars3, $0).size.width }), [24, 20, 16])
    }

    /// Rasterize with a tint and verify there are painted pixels in the tint colour, for the stroke and for the fill styles.
    @MainActor
    func testSwiftUIRendersTintedPixels() throws {
        func alphaStats(_ icon: Heroicon, _ style: HeroiconStyle) throws -> (opaque: Int, red: Bool) {
            let view = Image(heroicon: icon, style).resizable().frame(width: 48, height: 48).foregroundStyle(Color(.sRGB, red: 1, green: 0, blue: 0))
            let renderer = ImageRenderer(content: view)
            renderer.scale = 1
            let cg = try XCTUnwrap(renderer.cgImage)
            let rep = NSBitmapImageRep(cgImage: cg)
            var opaque = 0, red = true
            for y in 0..<rep.pixelsHigh {
                for x in 0..<rep.pixelsWide {
                    let c = try XCTUnwrap(rep.colorAt(x: x, y: y)?.usingColorSpace(.sRGB))
                    if c.alphaComponent > 0.97 { opaque += 1 }
                    if c.alphaComponent > 0.5 && !(c.redComponent > 0.9 && c.greenComponent < 0.2) { red = false }
                }
            }
            return (opaque, red)
        }
        let outline = try alphaStats(.heart, .outline)
        XCTAssertGreaterThan(outline.opaque, 20)
        XCTAssertTrue(outline.red, "the stroke style must be tinted")
        let solid = try alphaStats(.heart, .solid)
        XCTAssertGreaterThan(solid.opaque, 200)
        XCTAssertTrue(solid.red)
        XCTAssertGreaterThan(solid.opaque, outline.opaque, "solid fills the heart, outline only strokes it")
        for style in [HeroiconStyle.mini, .micro] {
            let small = try alphaStats(.heart, style)
            XCTAssertGreaterThan(small.opaque, 100, style.name)
            XCTAssertTrue(small.red, style.name)
        }
    }
    #endif
}
