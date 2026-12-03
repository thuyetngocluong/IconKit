import XCTest
import LucideIcons
#if canImport(SwiftUI)
import SwiftUI
#endif
#if canImport(AppKit)
import AppKit
#endif
#if canImport(UIKit)
import UIKit
#endif

final class LucideIconsTests: XCTestCase {
    func testEnumHasAllCases() {
        XCTAssertEqual(LucideIcon.allCases.count, 2151)
        XCTAssertEqual(Set(LucideIcon.allCases.map(\.rawValue)).count, 2151)
    }

    func testAccessibilityLabelIsHumane() {
        XCTAssertEqual(LucideIcon.mapPin.accessibilityLabel, "map pin")
        XCTAssertEqual(LucideIcon.heart.accessibilityLabel, "heart")
        XCTAssertEqual(LucideIcon.`import`.accessibilityLabel, "import")
        for icon in LucideIcon.allCases {
            XCTAssertFalse(icon.accessibilityLabel.contains("-"), icon.rawValue)
        }
    }

    /// Lucide has both "file" and "file-image" (and other `<x>-image` pairs): Xcode strips a trailing "Image" from
    /// a generated asset symbol, so those assets are stored under another on-disk name.
    func testAssetNameDiffersOnlyForSymbolCollisions() {
        XCTAssertEqual(LucideIcon.file.assetName, "file")
        XCTAssertEqual(LucideIcon.image.assetName, "image")
        let renamed = LucideIcon.allCases.filter { $0.assetName != $0.rawValue }
        XCTAssertFalse(renamed.isEmpty)
        for icon in renamed {
            XCTAssertEqual(icon.assetName, icon.rawValue + "-icon", icon.rawValue)
        }
    }

    #if canImport(SwiftUI)
    /// The three accessibility forms exist and compile; label text is checked above (VoiceOver itself is not driven here).
    func testImageAccessibilityFormsCompile() {
        _ = Image(lucide: .mapPin)
        _ = Image(lucide: .mapPin, label: Text("Vị trí"))
        _ = Image(decorativeLucide: .mapPin)
        _ = Label("Yêu thích", lucide: .heart)
    }
    #endif

    func testKeywordNamedCases() {
        XCTAssertEqual(LucideIcon.`import`.rawValue, "import")
        XCTAssertEqual(LucideIcon.`repeat`.rawValue, "repeat")
        XCTAssertEqual(LucideIcon.`subscript`.rawValue, "subscript")
        XCTAssertEqual(LucideIcon.mapPin.rawValue, "map-pin")
        XCTAssertEqual(LucideIcon(rawValue: "map-pin"), .mapPin)
        // names that differ only by case stay two different icons
        XCTAssertNotEqual(LucideIcon.letterS, LucideIcon.letters)
    }

    #if os(macOS)
    private func bundleImage(_ icon: LucideIcon) -> NSImage? {
        // The public factory is the only way in from the outside; it never returns nil, so check the size instead.
        NSImage.lucide(icon)
    }

    /// Every case must resolve to a real, non-empty image through the public factory.
    func testEveryIconResolves() {
        var missing: [String] = []
        for icon in LucideIcon.allCases {
            guard let image = bundleImage(icon), image.size.width > 0, image.size.height > 0, image.isTemplate else {
                missing.append(icon.rawValue)
                continue
            }
        }
        XCTAssertTrue(missing.isEmpty, "missing \(missing.prefix(5)) (\(missing.count) total)")
    }

    func testNSImageAPIReturnsRealImage() {
        let image = NSImage.lucide(.heart)
        XCTAssertEqual(image.size, NSSize(width: 24, height: 24))
        XCTAssertTrue(image.isTemplate)
    }

    /// Rasterize with a tint and check painted pixels: a stroke icon, and one with a filled-and-stroked dot.
    @MainActor
    func testSwiftUIRendersTintedPixels() throws {
        func alphaStats(_ icon: LucideIcon) throws -> (opaque: Int, red: Bool) {
            let view = Image(lucide: icon).resizable().frame(width: 48, height: 48).foregroundStyle(Color(.sRGB, red: 1, green: 0, blue: 0))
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
        let heart = try alphaStats(.heart)
        XCTAssertGreaterThan(heart.opaque, 20)
        XCTAssertTrue(heart.red, "stroke icon must be tinted")
        let pin = try alphaStats(.mapPin)
        XCTAssertGreaterThan(pin.opaque, 20)
        XCTAssertTrue(pin.red)
    }
    #endif

    #if canImport(UIKit)
    func testUIImageAPIReturnsRealImage() {
        let image = UIImage.lucide(.heart)
        XCTAssertGreaterThan(image.size.width, 0)
    }
    #endif
}
