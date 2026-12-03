import XCTest
import TablerIconsOutline
import TablerIconsFilled
#if canImport(SwiftUI)
import SwiftUI
#endif
#if canImport(AppKit)
import AppKit
#endif

final class TablerIconsTests: XCTestCase {
    func testEnumsHaveAllCases() {
        XCTAssertEqual(TablerIcon.allCases.count, 5525)
        XCTAssertEqual(TablerFilledIcon.allCases.count, 1056)
    }

    func testStylesPointAtDistinctBundles() {
        XCTAssertNotEqual(TablerIconStyle.outline.bundle.bundleURL, TablerFilledIconStyle.filled.bundle.bundleURL)
        XCTAssertEqual(TablerIconStyle.outline.name, "outline")
        XCTAssertEqual(TablerFilledIconStyle.filled.name, "filled")
    }

    func testAccessibilityLabelIsHumane() {
        XCTAssertEqual(TablerIcon.shoppingCart.accessibilityLabel, "shopping cart")
        XCTAssertEqual(TablerFilledIcon.heart.accessibilityLabel, "heart")
        XCTAssertEqual(TablerIcon(rawValue: "shopping-cart"), .shoppingCart)
        for icon in TablerIcon.allCases {
            XCTAssertFalse(icon.accessibilityLabel.contains("-"), icon.rawValue)
        }
    }

    func testFilledIsAStrictSubsetOfOutline() {
        let outline = Set(TablerIcon.allCases.map(\.rawValue))
        let filled = Set(TablerFilledIcon.allCases.map(\.rawValue))
        XCTAssertTrue(filled.isSubset(of: outline))
        XCTAssertLessThan(filled.count, outline.count)
    }

    func testConversionsBetweenTheTwoTypes() {
        // heart exists in both styles; the round trip keeps the icon
        XCTAssertEqual(TablerFilledIcon(.heart), .heart)
        XCTAssertEqual(TablerFilledIcon.heart.outline, .heart)
        // an icon without a filled version converts to nil
        XCTAssertNil(TablerFilledIcon(rawValue: "a-b"))
        XCTAssertNil(TablerFilledIcon(TablerIcon.aB))
        for icon in TablerFilledIcon.allCases {
            XCTAssertEqual(icon.outline.rawValue, icon.rawValue)
            XCTAssertEqual(TablerFilledIcon(icon.outline), icon)
        }
        let withFilled = TablerIcon.allCases.filter { TablerFilledIcon($0) != nil }
        XCTAssertEqual(withFilled.count, 1056)
    }

    func testFormerNamesAreNotCases() {
        // renamed upstream: the old names are only search words, the current names are the cases
        XCTAssertNil(TablerIcon(rawValue: "braces-asterix"))
        XCTAssertNotNil(TablerIcon(rawValue: "code-asterisk"))
    }

    func testKeywordNamedCases() {
        XCTAssertEqual(TablerIcon.`repeat`.rawValue, "repeat")
        XCTAssertEqual(TablerIcon(rawValue: "switch"), .`switch`)
    }

    #if canImport(SwiftUI)
    /// The accessibility forms exist for both icon types and compile under the Tabler spelling.
    func testImageAccessibilityFormsCompile() {
        _ = Image(tabler: .heart, .outline)
        _ = Image(tabler: .heart, .filled)
        _ = Image(tabler: .heart, .filled, label: Text("Yêu thích"))
        _ = Image(decorativeTabler: .shoppingCart, .outline)
        _ = Image(decorativeTabler: .heart, .filled)
        _ = Label("Cài đặt", tabler: .settings, .outline)
        _ = Label("Yêu thích", tabler: .heart, .filled)
    }

    /// The style toggle: a Bool, because a ternary on the style argument has no single type (two icon enums).
    func testToggleFormsCompile() {
        for isSelected in [false, true] {
            _ = Image(tabler: .heart, filled: isSelected)
            _ = Image(tabler: .heart, filled: isSelected, label: Text("Yêu thích"))
            _ = Image(decorativeTabler: .heart, filled: isSelected)
            _ = Label("Yêu thích", tabler: .heart, filled: isSelected)
        }
        // an icon that may have no filled version: convert, and keep the outline when it has none
        let icon = TablerIcon.aB
        if let filledIcon = TablerFilledIcon(icon) { _ = Image(tabler: filledIcon, filled: true) } else { _ = Image(tabler: icon, .outline) }
    }
    #endif

    #if os(macOS)
    /// Every case must resolve to a real, non-empty, template image in its style.
    func testEveryIconResolvesInItsStyle() {
        var missing: [String] = []
        for icon in TablerIcon.allCases {
            guard let image = TablerIconStyle.outline.bundle.image(forResource: NSImage.Name(icon.assetName)),
                  image.size.width > 0, image.size.height > 0, image.isTemplate
            else { missing.append(icon.rawValue); continue }
        }
        XCTAssertTrue(missing.isEmpty, "outline: missing \(missing.prefix(5)) (\(missing.count) total)")
        missing = []
        for icon in TablerFilledIcon.allCases {
            guard let image = TablerFilledIconStyle.filled.bundle.image(forResource: NSImage.Name(icon.assetName)),
                  image.size.width > 0, image.size.height > 0, image.isTemplate
            else { missing.append(icon.rawValue); continue }
        }
        XCTAssertTrue(missing.isEmpty, "filled: missing \(missing.prefix(5)) (\(missing.count) total)")
    }

    /// An icon the filled style lacks has no image in the filled bundle: the type system is the only thing that keeps it out.
    func testFilledBundleHoldsOnlyFilledIcons() {
        XCTAssertNil(TablerFilledIconStyle.filled.bundle.image(forResource: NSImage.Name("a-b")))
        XCTAssertNotNil(TablerIconStyle.outline.bundle.image(forResource: NSImage.Name("a-b")))
    }

    /// The toggle picks the bundle: true draws the filled style, false the outline style, for UIImage's counterpart NSImage too.
    func testToggleSelectsTheStyle() {
        let outlineImage = NSImage.tabler(.heart, .outline)
        let filledImage = NSImage.tabler(.heart, .filled)
        XCTAssertEqual(NSImage.tabler(.heart, filled: false).tiffRepresentation, outlineImage.tiffRepresentation)
        XCTAssertEqual(NSImage.tabler(.heart, filled: true).tiffRepresentation, filledImage.tiffRepresentation)
        XCTAssertNotEqual(NSImage.tabler(.heart, filled: false).tiffRepresentation, NSImage.tabler(.heart, filled: true).tiffRepresentation)
        XCTAssertEqual(NSImage.tabler(.heart, filled: true).size, NSSize(width: 24, height: 24))
    }

    func testIntrinsicSizeIs24Points() {
        XCTAssertEqual(NSImage.tabler(.heart, .outline).size, NSSize(width: 24, height: 24))
        XCTAssertEqual(NSImage.tabler(.heart, .filled).size, NSSize(width: 24, height: 24))
        XCTAssertTrue(NSImage.tabler(.heart, .filled).isTemplate)
    }

    @MainActor
    private func alphaStats(_ image: Image) throws -> (opaque: Int, half: Int, red: Bool) {
        let renderer = ImageRenderer(content: image.resizable().frame(width: 48, height: 48).foregroundStyle(Color(.sRGB, red: 1, green: 0, blue: 0)))
        renderer.scale = 1
        let cg = try XCTUnwrap(renderer.cgImage)
        let rep = NSBitmapImageRep(cgImage: cg)
        var opaque = 0, half = 0, red = true
        for y in 0..<rep.pixelsHigh {
            for x in 0..<rep.pixelsWide {
                let c = try XCTUnwrap(rep.colorAt(x: x, y: y)?.usingColorSpace(.sRGB))
                if c.alphaComponent > 0.97 { opaque += 1 } else if c.alphaComponent > 0.4 && c.alphaComponent < 0.6 { half += 1 }
                if c.alphaComponent > 0.3 && !(c.redComponent > 0.9 && c.greenComponent < 0.2) { red = false }
            }
        }
        return (opaque, half, red)
    }

    /// Rasterize with a tint: the outline strokes, the filled style fills, and the one icon with a half-transparent arc keeps it.
    @MainActor
    func testSwiftUIRendersTintedPixels() throws {
        let outline = try alphaStats(Image(tabler: .heart, .outline))
        XCTAssertGreaterThan(outline.opaque, 20)
        XCTAssertTrue(outline.red, "the stroke style must be tinted")
        let filled = try alphaStats(Image(tabler: .heart, .filled))
        XCTAssertGreaterThan(filled.opaque, 200)
        XCTAssertTrue(filled.red)
        XCTAssertGreaterThan(filled.opaque, outline.opaque, "filled covers the heart, outline only strokes it")
        let parsinta = try alphaStats(Image(tabler: .brandParsinta, .outline))
        XCTAssertGreaterThan(parsinta.half, 10, "the arc with opacity .5 must stay half transparent")
        XCTAssertTrue(parsinta.red)
        XCTAssertLessThan(outline.half, 40)
        // the toggle draws the same pixels as the explicit style
        let toggledOn = try alphaStats(Image(tabler: .heart, filled: true))
        let toggledOff = try alphaStats(Image(tabler: .heart, filled: false))
        XCTAssertEqual(toggledOn.opaque, filled.opaque)
        XCTAssertEqual(toggledOff.opaque, outline.opaque)
    }
    #endif
}

