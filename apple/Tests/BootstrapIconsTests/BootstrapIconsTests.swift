import XCTest
import BootstrapIcons
#if canImport(SwiftUI)
import SwiftUI
#endif
#if canImport(AppKit)
import AppKit
#endif
#if canImport(UIKit)
import UIKit
#endif

final class BootstrapIconsTests: XCTestCase {
    func testEnumHasAllCases() {
        XCTAssertEqual(BootstrapIcon.allCases.count, 2078)
        XCTAssertEqual(Set(BootstrapIcon.allCases.map(\.rawValue)).count, 2078)
    }

    func testAccessibilityLabelIsHumane() {
        XCTAssertEqual(BootstrapIcon.geoAlt.accessibilityLabel, "geo alt")
        XCTAssertEqual(BootstrapIcon.heart.accessibilityLabel, "heart")
        XCTAssertEqual(BootstrapIcon._0Circle.accessibilityLabel, "0 circle")
        for icon in BootstrapIcon.allCases {
            XCTAssertFalse(icon.accessibilityLabel.contains("-"), icon.rawValue)
        }
    }

    /// Names that start with a digit keep the canonical raw value; only the Swift identifier gets one underscore.
    func testDigitLeadingNames() {
        XCTAssertEqual(BootstrapIcon._0Circle.rawValue, "0-circle")
        XCTAssertEqual(BootstrapIcon._1SquareFill.rawValue, "1-square-fill")
        XCTAssertEqual(BootstrapIcon._123.rawValue, "123")
        XCTAssertEqual(BootstrapIcon(rawValue: "0-circle"), ._0Circle)
        let digits = BootstrapIcon.allCases.filter { $0.rawValue.first?.isNumber == true }
        XCTAssertEqual(digits.count, 41)
    }

    /// `heart` / `heart-fill` are an outline and filled pair, two plain cases of one enum.
    func testFilledTwinsAreOrdinaryCases() {
        XCTAssertEqual(BootstrapIcon.heartFill.rawValue, "heart-fill")
        XCTAssertNotEqual(BootstrapIcon.heart, BootstrapIcon.heartFill)
        XCTAssertEqual(BootstrapIcon._0CircleFill.rawValue, "0-circle-fill")
    }

    /// Xcode strips a trailing "Image" from a generated asset symbol, so a name such as "file-image" is stored
    /// under another on-disk name.
    func testAssetNameDiffersOnlyForSymbolCollisions() {
        XCTAssertEqual(BootstrapIcon.file.assetName, "file")
        XCTAssertEqual(BootstrapIcon.image.assetName, "image")
        let renamed = BootstrapIcon.allCases.filter { $0.assetName != $0.rawValue }
        XCTAssertFalse(renamed.isEmpty)
        for icon in renamed {
            XCTAssertEqual(icon.assetName, icon.rawValue + "-icon", icon.rawValue)
        }
    }

    #if canImport(SwiftUI)
    func testImageAccessibilityFormsCompile() {
        _ = Image(bootstrap: .geoAlt)
        _ = Image(bootstrap: ._0Circle)
        _ = Image(bootstrap: .heartFill, label: Text("Yêu thích"))
        _ = Image(decorativeBootstrap: .gear)
        _ = Label("Cài đặt", bootstrap: .gear)
    }
    #endif

    #if os(macOS)
    /// Every case must resolve to a real, non-empty image through the public factory.
    func testEveryIconResolves() {
        var missing: [String] = []
        for icon in BootstrapIcon.allCases {
            let image = NSImage.bootstrap(icon)
            if image.size.width <= 0 || image.size.height <= 0 || !image.isTemplate { missing.append(icon.rawValue) }
        }
        XCTAssertTrue(missing.isEmpty, "missing \(missing.prefix(5)) (\(missing.count) total)")
    }

    func testNSImageHasIntrinsicSize16() {
        let image = NSImage.bootstrap(.heart)
        XCTAssertEqual(image.size, NSSize(width: 16, height: 16))
        XCTAssertTrue(image.isTemplate)
        XCTAssertEqual(NSImage.bootstrap(._0Circle).size, NSSize(width: 16, height: 16))
    }

    /// Rasterize with a tint and check painted pixels: a plain icon, a digit-leading one and a filled twin.
    @MainActor
    func testSwiftUIRendersTintedPixels() throws {
        func alphaStats(_ icon: BootstrapIcon) throws -> (opaque: Int, red: Bool) {
            let view = Image(bootstrap: icon).resizable().frame(width: 48, height: 48).foregroundStyle(Color(.sRGB, red: 1, green: 0, blue: 0))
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
        let outline = try alphaStats(.heart)
        let filled = try alphaStats(.heartFill)
        XCTAssertGreaterThan(outline.opaque, 20)
        XCTAssertTrue(outline.red, "icon must be tinted")
        XCTAssertGreaterThan(filled.opaque, outline.opaque, "the filled twin paints more pixels than the outline")
        XCTAssertTrue(filled.red)
        let digit = try alphaStats(._0Circle)
        XCTAssertGreaterThan(digit.opaque, 20)
        XCTAssertTrue(digit.red)
    }
    #endif

    #if canImport(UIKit)
    func testUIImageAPIReturnsRealImage() {
        let image = UIImage.bootstrap(.heart)
        XCTAssertGreaterThan(image.size.width, 0)
        XCTAssertGreaterThan(UIImage.bootstrap(._0Circle).size.width, 0)
    }
    #endif
}
