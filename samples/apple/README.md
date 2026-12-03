# IconGallery

Part of [IconKit](https://github.com/thuyetngocluong/IconKit). Clone the repository first (`git clone https://github.com/thuyetngocluong/IconKit.git`); the sample uses the package in the same clone, so it needs no generation step (`apple/Sources` is committed).

SwiftUI sample (iOS 16+ / macOS 13+) for the `IconKit` Swift package (Solar, Lucide, Heroicons, Phosphor, Tabler, Bootstrap Icons and Material Symbols). It depends on the package by relative
path (`../..`) and links all twenty-six products (the six Solar styles, `LucideIcons`, the four Heroicons styles, the six Phosphor styles, the two Tabler styles, `BootstrapIcons` and the six Material Symbols styles) so the packs and styles can be compared;
a real app links only the one it uses.

## Run

```sh
open samples/apple/IconGallery.xcodeproj   # pick an iPhone simulator or "My Mac", press Run
```

Or from the command line:

```sh
xcodebuild -project samples/apple/IconGallery.xcodeproj -scheme IconGallery \
  -destination 'generic/platform=iOS Simulator' build
xcodebuild -project samples/apple/IconGallery.xcodeproj -scheme IconGallery -destination 'platform=macOS' build
```

## What it shows

- Pack switcher (Solar, Lucide, Heroicons, Phosphor, Tabler, Bootstrap, Material Symbols): a horizontally scrolling row of 44 pt chips at the top of the bottom bar, so it stays usable
  with many packs on an iPhone-wide screen (the selected chip scrolls into view).
- Style picker over the six Solar styles (Bold, Bold Duotone, Broken, Line Duotone, Linear, Outline) the four Heroicons styles
  (Outline, Solid, Mini, Micro; the detail view states the design size, 24 / 24 / 20 / 16 pt) or the six Phosphor weights
  (Thin, Light, Regular, Bold, Fill, Duotone; drawn on a 256 grid, every image is 24 pt by itself). Lucide has one style,
  so the picker is replaced by a short note while Lucide is selected. Bootstrap Icons is the same (one style, drawn at 16 pt: its detail view also shows the icon at
  16 pt, "Design size 16 pt"); its `-fill` twins (`heart` / `heart-fill`) are ordinary icons of the one `BootstrapIcon` enum, and a name that starts with a digit is
  written `._0Circle` (`Image(bootstrap: ._0Circle)`).
  Material Symbols has six styles (Outlined, Outlined Fill, Rounded, Rounded Fill, Sharp, Sharp Fill; weight 400 only: this is the icon set drawn as static
  vectors, not the variable font). A `-fill` style is a style of the same `MaterialSymbol` enum (`Image(materialSymbol: .home, .outlinedFill)`), not a second icon; use
  `.outlined` when idle and `.outlinedFill` when selected. A name that starts with a digit is written `._3dRotation`, `._10k`, `._123`. Every image is drawn on a 960 grid
  (`viewBox="0 -960 960 960"`, which the asset catalog compiler honours: the unit test compares the render with the upstream SVG) and is 24 pt by itself.
- Searchable grid of all 1,692 Solar, 2,151 Lucide, 316 Heroicons, 1,512 Phosphor, 5,525 Tabler, 2,078 Bootstrap or 3,945 Material Symbols icons (x 6 styles) (search by name words, e.g. `heart pulse`). The grid is lazy
  (`LazyVGrid`), so 5,525 icons stay responsive. Tabler has two styles, Outline and Filled; Filled covers only 1,056 of the 5,525 icons (its own `TablerFilledIcon` type),
  so with Filled selected the grid shows just those, the search prompt says "Search 1.056 icons" and a note above the grid says how many of the pack have the style.
- The grid goes back to the top when the pack, the style or the search text changes (a `ScrollView` keeps its offset when its content changes, so without this Material Symbols would open part-way down after another pack and the best matches of a new search would sit off screen); opening an icon and coming back keeps the position.
- Tint colour (swatches and a colour picker) and icon size slider.
- Detail view (tap an icon): the icon through `Image(solar:_:)` / `Image(lucide:)` / `Image(bootstrap:)` / `Image(heroicon:_:)` / `Image(phosphor:_:)` / `Image(materialSymbol:_:)`, `Label`, and a `UIImage` /
  `NSImage` hosted in a `UIImageView` / `NSImageView` (`NativeIconView.swift`), plus copyable
  Swift snippets for SwiftUI, UIKit and AppKit in the shape of the selected pack (for Material Symbols the snippets contain what `icons.mjs get <name> --pack material --style <style> --platform swiftui|uikit|appkit` prints; `tools/test/apple.test.mjs` checks it).
- Controls live in a bottom `safeAreaInset`, so nothing sits under the Dynamic Island, status bar or home indicator.

## Accessibility: three ways to use an icon

| Form | VoiceOver | Use it for |
| --- | --- | --- |
| `Image(solar: .cartLarge2, .linear)` / `Image(lucide: .mapPin)` | reads "cart large 2" / "map pin" (name, hyphens as spaces) | icon-only buttons when no better text exists |
| `Image(solar: .cartLarge2, .linear, label: Text("Cart"))` / `Image(lucide: .mapPin, label: Text("Vị trí"))` | reads your text | icon-only buttons with a proper (localized) label |
| `Image(decorativeSolar: .cartLarge2, .linear)` / `Image(decorativeLucide: .mapPin)` | hidden | an icon next to text that already says the same thing |

`Label("Cart", solar: .cartLarge2, .linear)` and `Label("Yêu thích", lucide: .heart)` take its accessibility text from the title; its icon is decorative, so
nothing is announced twice. For UIKit / AppKit, `SolarIcon.cartLarge2.accessibilityLabel` gives the same "cart large 2"
string to assign to the image view. The sample uses the decorative form inside grid cells (the cell is one element
labelled with the icon name) and the automatic form for the detail preview.

## Tap targets

Every control is at least 44 x 44 pt (the pack switcher is 44 pt high; the 24 pt colour swatches sit in 44 pt buttons;
the system colour well is scaled up). All controls sit in a bottom `safeAreaInset`; no view uses `ignoresSafeArea`.

## Launch arguments (for screenshots)

`-pack lucide` (or `solar`, the default, `heroicons`, `phosphor`, `tabler`, `bootstrap` or `material`), `-style boldDuotone` (Solar; `outline`, `solid`, `mini`, `micro` for Heroicons; `thin`, `light`, `regular`, `bold`, `fill`, `duotone` for Phosphor; `outline`, `filled` for Tabler; `outlined`, `outlinedFill`, `rounded`, `roundedFill`, `sharp`, `sharpFill` for Material Symbols), `-search heart`, `-size 16` (the icon size in points, 16 to 64), `-detail cart-large-2` (opens that icon's detail view in the selected pack), and on macOS `-snapshot /path/out.png` (writes the window to a PNG and quits).

A duotone style (Solar, Phosphor) is one tint with the secondary layer at the pack's own opacity (50% for Solar, 20% for Phosphor); the gallery has no separate secondary colour control for any pack.
