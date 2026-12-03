import XCTest
import PhosphorIconsThin
import PhosphorIconsLight
import PhosphorIconsRegular
import PhosphorIconsBold
import PhosphorIconsFill
import PhosphorIconsDuotone
#if canImport(SwiftUI)
import SwiftUI
#endif
#if canImport(AppKit)
import AppKit
#endif

final class PhosphorIconsTests: XCTestCase {
    static let styles: [PhosphorIconStyle] = [.thin, .light, .regular, .bold, .fill, .duotone]

    func testEnumHasAllCases() {
        XCTAssertEqual(PhosphorIcon.allCases.count, 1512)
    }

    func testStylesPointAtDistinctBundles() {
        let bundles = Set(Self.styles.map(\.bundle.bundleURL))
        XCTAssertEqual(bundles.count, 6)
        XCTAssertEqual(Self.styles.map(\.name), ["thin", "light", "regular", "bold", "fill", "duotone"])
        XCTAssertEqual(PhosphorIconStyle.duotone.name, "duotone")
    }

    func testAccessibilityLabelIsHumane() {
        XCTAssertEqual(PhosphorIcon.shoppingCart.accessibilityLabel, "shopping cart")
        XCTAssertEqual(PhosphorIcon.heart.accessibilityLabel, "heart")
        XCTAssertEqual(PhosphorIcon.arrowUDownLeft.rawValue, "arrow-u-down-left")
        XCTAssertEqual(PhosphorIcon(rawValue: "shopping-cart"), .shoppingCart)
        for icon in PhosphorIcon.allCases {
            XCTAssertFalse(icon.accessibilityLabel.contains("-"), icon.rawValue)
        }
    }

    func testAssetNameDiffersOnlyForSymbolCollisions() {
        XCTAssertEqual(PhosphorIcon.fileImage.rawValue, "file-image")
        XCTAssertEqual(PhosphorIcon.fileImage.assetName, "file-image-icon")
        XCTAssertEqual(PhosphorIcon.file.assetName, "file")
        XCTAssertEqual(PhosphorIcon.allCases.filter { $0.assetName != $0.rawValue }, [.fileImage])
    }

    func testFormerNamesAreNotCases() {
        // renamed upstream: the old names are only search words, the current names are the cases
        XCTAssertNil(PhosphorIcon(rawValue: "activity"))
        XCTAssertNotNil(PhosphorIcon(rawValue: "pulse"))
        XCTAssertNil(PhosphorIcon(rawValue: "pedestrian"))
        XCTAssertNotNil(PhosphorIcon(rawValue: "person"))
    }

    func testKeywordNamedCases() {
        XCTAssertEqual(PhosphorIcon.`repeat`.rawValue, "repeat")
        XCTAssertEqual(PhosphorIcon(rawValue: "repeat"), .`repeat`)
        #if os(macOS)
        XCTAssertGreaterThan(NSImage.phosphor(.`repeat`, .regular).size.width, 0)
        #endif
    }

    #if canImport(SwiftUI)
    /// The three accessibility forms exist and compile under the Phosphor spelling; label text is checked above.
    func testImageAccessibilityFormsCompile() {
        _ = Image(phosphor: .heart, .regular)
        _ = Image(phosphor: .heart, .fill, label: Text("Yêu thích"))
        _ = Image(decorativePhosphor: .shoppingCart, .duotone)
        _ = Label("Cài đặt", phosphor: .gear, .bold)
    }
    #endif

    #if os(macOS)
    /// Every case must resolve to a real, non-empty, template image in every style.
    func testEveryIconResolvesInEveryStyle() {
        for style in Self.styles {
            var missing: [String] = []
            for icon in PhosphorIcon.allCases {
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

    /// The icons are drawn on a 256 grid but shown at 24 pt, in every style.
    func testIntrinsicSizeIs24PointsInEveryStyle() {
        for style in Self.styles {
            let image = NSImage.phosphor(.heart, style)
            XCTAssertEqual(image.size, NSSize(width: 24, height: 24), style.name)
            XCTAssertTrue(image.isTemplate, style.name)
        }
    }

    /// Rasterize with a tint and verify there are painted pixels in the tint colour, and that duotone has the 20% layer.
    @MainActor
    func testSwiftUIRendersTintedPixels() throws {
        func alphaStats(_ icon: PhosphorIcon, _ style: PhosphorIconStyle) throws -> (opaque: Int, partial: Int, red: Bool) {
            let view = Image(phosphor: icon, style).resizable().frame(width: 48, height: 48).foregroundStyle(Color(.sRGB, red: 1, green: 0, blue: 0))
            let renderer = ImageRenderer(content: view)
            renderer.scale = 1
            let cg = try XCTUnwrap(renderer.cgImage)
            let rep = NSBitmapImageRep(cgImage: cg)
            var opaque = 0, partial = 0, red = true
            for y in 0..<rep.pixelsHigh {
                for x in 0..<rep.pixelsWide {
                    let c = try XCTUnwrap(rep.colorAt(x: x, y: y)?.usingColorSpace(.sRGB))
                    if c.alphaComponent > 0.97 { opaque += 1 } else if c.alphaComponent > 0.1 && c.alphaComponent < 0.3 { partial += 1 }
                    if c.alphaComponent > 0.5 && !(c.redComponent > 0.9 && c.greenComponent < 0.2) { red = false }
                }
            }
            return (opaque, partial, red)
        }
        let thin = try alphaStats(.heart, .thin)
        XCTAssertGreaterThan(thin.opaque, 20)
        XCTAssertTrue(thin.red)
        let regular = try alphaStats(.heart, .regular)
        let bold = try alphaStats(.heart, .bold)
        XCTAssertGreaterThan(regular.opaque, thin.opaque, "regular is heavier than thin")
        XCTAssertGreaterThan(bold.opaque, regular.opaque, "bold is heavier than regular")
        let fill = try alphaStats(.heart, .fill)
        XCTAssertGreaterThan(fill.opaque, 600)
        XCTAssertTrue(fill.red)
        XCTAssertEqual(fill.partial < 200, true)
        let duo = try alphaStats(.heart, .duotone)
        XCTAssertGreaterThan(duo.opaque, 50)
        XCTAssertGreaterThan(duo.partial, 100, "secondary layer should be ~20% alpha, not opaque")
        XCTAssertTrue(duo.red)
    }
    #endif
}
