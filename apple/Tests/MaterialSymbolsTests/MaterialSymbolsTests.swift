import XCTest
import MaterialSymbolsOutlined
import MaterialSymbolsOutlinedFill
import MaterialSymbolsRounded
import MaterialSymbolsRoundedFill
import MaterialSymbolsSharp
import MaterialSymbolsSharpFill
#if canImport(SwiftUI)
import SwiftUI
#endif
#if canImport(AppKit)
import AppKit
#endif

final class MaterialSymbolsTests: XCTestCase {
    static let styles: [MaterialSymbolStyle] = [.outlined, .outlinedFill, .rounded, .roundedFill, .sharp, .sharpFill]

    func testEnumHasAllCases() {
        XCTAssertEqual(MaterialSymbol.allCases.count, 3945)
    }

    func testStylesPointAtDistinctBundles() {
        let bundles = Set(Self.styles.map(\.bundle.bundleURL))
        XCTAssertEqual(bundles.count, 6)
        XCTAssertEqual(Self.styles.map(\.name), ["outlined", "outlined-fill", "rounded", "rounded-fill", "sharp", "sharp-fill"])
        XCTAssertEqual(MaterialSymbolStyle.outlinedFill.name, "outlined-fill")
    }

    func testAccessibilityLabelIsHumane() {
        XCTAssertEqual(MaterialSymbol.home.accessibilityLabel, "home")
        XCTAssertEqual(MaterialSymbol.arrowBack.accessibilityLabel, "arrow back")
        XCTAssertEqual(MaterialSymbol(rawValue: "arrow-back"), .arrowBack)
        for icon in MaterialSymbol.allCases {
            XCTAssertFalse(icon.accessibilityLabel.contains("-"), icon.rawValue)
        }
    }

    /// The names that start with a digit get one underscore in the case only; the raw value stays the canonical name.
    func testDigitLeadingNames() {
        XCTAssertEqual(MaterialSymbol._3dRotation.rawValue, "3d-rotation")
        XCTAssertEqual(MaterialSymbol._10k.rawValue, "10k")
        XCTAssertEqual(MaterialSymbol._123.rawValue, "123")
        XCTAssertEqual(MaterialSymbol(rawValue: "3d-rotation"), ._3dRotation)
        XCTAssertEqual(MaterialSymbol._3dRotation.accessibilityLabel, "3d rotation")
        XCTAssertEqual(MaterialSymbol.allCases.filter { $0.rawValue.first?.isNumber == true }.count, 67)
    }

    /// `format-color-fill` is an icon of its own: a name that ends in -fill is not a style (the -fill styles are separate catalogs).
    func testNameEndingInFillIsAnIcon() {
        XCTAssertEqual(MaterialSymbol.formatColorFill.rawValue, "format-color-fill")
        XCTAssertNotNil(MaterialSymbol(rawValue: "format-color-fill"))
        XCTAssertNil(MaterialSymbol(rawValue: "home-fill"))
        XCTAssertNil(MaterialSymbol(rawValue: "home_fill"))
    }

    func testAssetNameDiffersOnlyForSymbolCollisions() {
        XCTAssertEqual(MaterialSymbol.hideImage.rawValue, "hide-image")
        XCTAssertEqual(MaterialSymbol.hideImage.assetName, "hide-image-icon")
        XCTAssertEqual(MaterialSymbol.hide.assetName, "hide")
        XCTAssertEqual(MaterialSymbol.allCases.filter { $0.assetName != $0.rawValue }, [.hideImage])
    }

    func testKeywordNamedCases() {
        XCTAssertEqual(MaterialSymbol.`repeat`.rawValue, "repeat")
        XCTAssertEqual(MaterialSymbol(rawValue: "switch"), .`switch`)
        XCTAssertEqual(MaterialSymbol.`public`.rawValue, "public")
        #if os(macOS)
        XCTAssertGreaterThan(NSImage.materialSymbol(.`repeat`, .outlined).size.width, 0)
        #endif
    }

    #if canImport(SwiftUI)
    /// The three accessibility forms exist and compile under the Material Symbols spelling.
    func testImageAccessibilityFormsCompile() {
        _ = Image(materialSymbol: .home, .outlined)
        _ = Image(materialSymbol: .favorite, .roundedFill, label: Text("Yêu thích"))
        _ = Image(decorativeMaterialSymbol: .settings, .sharp)
        _ = Label("Cài đặt", materialSymbol: .settings, .outlined)
        _ = Image(materialSymbol: ._3dRotation, .sharpFill)
    }
    #endif

    #if os(macOS)
    /// Every case must resolve to a real, non-empty, template image in every style (23,670 images).
    func testEveryIconResolvesInEveryStyle() {
        for style in Self.styles {
            var missing: [String] = []
            for icon in MaterialSymbol.allCases {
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

    /// The icons are drawn on a 960 grid whose viewBox starts at 0 -960, but shown at 24 pt, in every style.
    func testIntrinsicSizeIs24PointsInEveryStyle() {
        for style in Self.styles {
            let image = NSImage.materialSymbol(.home, style)
            XCTAssertEqual(image.size, NSSize(width: 24, height: 24), style.name)
            XCTAssertTrue(image.isTemplate, style.name)
        }
    }

    /// The viewBox origin is not 0,0: if the asset catalog compiler ignored it, the drawing would sit above the canvas and nothing would be painted. The result is compared with a render of the upstream SVG.
    @MainActor
    func testViewBoxOriginIsHonoured() throws {
        func painted(_ icon: MaterialSymbol, _ style: MaterialSymbolStyle) throws -> (box: (x0: Int, y0: Int, x1: Int, y1: Int), opaque: Int, red: Bool) {
            let view = Image(materialSymbol: icon, style).resizable().frame(width: 48, height: 48).foregroundStyle(Color(.sRGB, red: 1, green: 0, blue: 0))
            let renderer = ImageRenderer(content: view)
            renderer.scale = 1
            let cg = try XCTUnwrap(renderer.cgImage)
            let rep = NSBitmapImageRep(cgImage: cg)
            var box = (x0: Int.max, y0: Int.max, x1: -1, y1: -1)
            var opaque = 0
            var red = true
            for y in 0..<rep.pixelsHigh {
                for x in 0..<rep.pixelsWide {
                    let c = try XCTUnwrap(rep.colorAt(x: x, y: y)?.usingColorSpace(.sRGB))
                    guard c.alphaComponent > 0.5 else { continue }
                    box = (min(box.x0, x), min(box.y0, y), max(box.x1, x), max(box.y1, y))
                    if c.alphaComponent > 0.97 { opaque += 1 }
                    if !(c.redComponent > 0.9 && c.greenComponent < 0.2) { red = false }
                }
            }
            return (box, opaque, red)
        }
        // What the upstream SVG gives for `home` at 48 px (rendered with resvg, `viewBox="0 -960 960 960"` honoured): bounding box of the pixels above 50% alpha and
        // the number of pixels above 97% alpha. The asset catalog compiler must land on the same drawing, within one pixel.
        let upstream: [(style: MaterialSymbolStyle, box: (x0: Int, y0: Int, x1: Int, y1: Int), opaque: Int)] = [
            (.outlined, (8, 6, 39, 41), 324), (.outlinedFill, (8, 6, 39, 41), 824),
            (.rounded, (8, 7, 39, 41), 310), (.roundedFill, (8, 7, 39, 41), 810),
            (.sharp, (8, 6, 39, 41), 324), (.sharpFill, (8, 6, 39, 41), 824),
        ]
        for expected in upstream {
            let home = try painted(.home, expected.style)
            XCTAssertTrue(home.red, expected.style.name)
            XCTAssertTrue(abs(home.box.x0 - expected.box.x0) <= 1 && abs(home.box.y0 - expected.box.y0) <= 1 && abs(home.box.x1 - expected.box.x1) <= 1 && abs(home.box.y1 - expected.box.y1) <= 1,
                          "\(expected.style.name): box \(home.box), upstream \(expected.box)")
            XCTAssertTrue(abs(home.opaque - expected.opaque) * 10 <= expected.opaque, "\(expected.style.name): \(home.opaque) opaque pixels, upstream \(expected.opaque)")
        }
        // a filled style paints more than its outline
        let outline = try painted(.favorite, .outlined)
        let filled = try painted(.favorite, .outlinedFill)
        XCTAssertGreaterThan(filled.opaque, outline.opaque)
        // a digit-leading icon draws too
        XCTAssertGreaterThan(try painted(._3dRotation, .rounded).opaque, 100)
    }
    #endif
}
