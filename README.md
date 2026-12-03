<div align="center">

<h1>IconKit</h1>

<p>
  <strong>17,219 open-source icons from seven icon sets, as one library for iOS, macOS, Android and the web.</strong><br>
  It comes with an AI agent skill that finds the right icon by meaning, in English or Vietnamese.
</p>

<p>
  <a href="https://github.com/thuyetngocluong/IconKit/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/thuyetngocluong/IconKit/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/thuyetngocluong/IconKit/tags"><img alt="Release" src="https://img.shields.io/github/v/tag/thuyetngocluong/IconKit?label=release&color=0969da"></a>
  <a href="LICENSE"><img alt="Code licence: MIT" src="https://img.shields.io/badge/code-MIT-0969da"></a>
  <a href="#packs"><img alt="17,219 icons" src="https://img.shields.io/badge/icons-17%2C219-8250df"></a>
  <a href="#packs"><img alt="7 icon sets" src="https://img.shields.io/badge/icon%20sets-7-8250df"></a>
</p>

<p>
  <img alt="Swift 5.9+" src="https://img.shields.io/badge/Swift-5.9%2B-F05138?logo=swift&logoColor=white">
  <img alt="SwiftUI, UIKit, AppKit" src="https://img.shields.io/badge/SwiftUI%20%C2%B7%20UIKit%20%C2%B7%20AppKit-0A84FF?logo=apple&logoColor=white">
  <img alt="Kotlin" src="https://img.shields.io/badge/Kotlin-7F52FF?logo=kotlin&logoColor=white">
  <img alt="Jetpack Compose" src="https://img.shields.io/badge/Jetpack%20Compose-4285F4?logo=jetpackcompose&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white">
  <img alt="Node.js 22+" src="https://img.shields.io/badge/Node.js-22%2B-5FA04E?logo=nodedotjs&logoColor=white">
</p>

<p>
  <img alt="iOS 15+" src="https://img.shields.io/badge/iOS-15%2B-111111?logo=apple&logoColor=white">
  <img alt="macOS 12+" src="https://img.shields.io/badge/macOS-12%2B-111111?logo=apple&logoColor=white">
  <img alt="Android API 24+" src="https://img.shields.io/badge/Android-API%2024%2B-3DDC84?logo=android&logoColor=white">
  <img alt="Web: ESM, SVG, sprites" src="https://img.shields.io/badge/Web-ESM%20%C2%B7%20SVG%20%C2%B7%20sprites-E34F26?logo=html5&logoColor=white">
  <img alt="AI agent skill" src="https://img.shields.io/badge/AI-agent%20skill-D97757">
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/preview-dark.svg">
  <img src="docs/preview-light.svg" width="880" alt="Ten sample icons from each of the seven icon sets: Solar, Lucide, Heroicons, Phosphor, Tabler, Bootstrap Icons and Material Symbols">
</picture>

<p><sub>The same ten ideas in each set, drawn from the data the library ships. Solar icons by 480 Design (CC BY 4.0); the other sets are MIT, ISC or Apache-2.0: see <a href="#licences-attribution-and-trademarks">Licences</a>.</sub></p>

<p>
  <a href="#quick-start"><strong>Quick start</strong></a> ·
  <a href="#packs">Packs</a> ·
  <a href="#ai-skill">AI skill</a> ·
  <a href="#sample-apps">Sample apps</a> ·
  <a href="#building-from-source">Build from source</a> ·
  <a href="#licences-attribution-and-trademarks">Licences</a>
</p>

</div>

## Why IconKit

- **One icon, every platform.** `map-pin` is `Image(lucide: .mapPin)` in SwiftUI, `LucideIcons.MapPin` in Compose, `@drawable/lucide_map_pin` in Android XML and `<MapPinIcon />` in React. The names follow one rule, so nothing has to be looked up twice.
- **The same drawing everywhere.** Every platform's output is generated from one intermediate form of the upstream SVG, and the tests render every icon of every pack against the upstream file.
- **You ship only what you use.** Each style is its own SwiftPM product and its own Gradle module, and the web packages are tree-shakeable down to a single icon (about half a kilobyte).
- **Icons take your colour.** They are template images on Apple platforms, tintable vectors on Android and `currentColor` on the web, including the two-tone styles of Solar and Phosphor.
- **An AI skill that does not invent names.** `skills/icon-kit` searches all seven sets by meaning ("giỏ hàng", "delete", "back arrow"), verifies the name offline and prints the snippet for your platform. It runs with Node alone: no network, no install.
- **Licences handled.** The licence text of every icon set travels with each generated package, and `NOTICE` says which sets need a visible credit (only Solar does).

## At a glance

```swift
import LucideIcons

Image(lucide: .mapPin)
    .foregroundStyle(.tint)
```

```kotlin
import dev.iconkit.lucide.compose.LucideIcons
import dev.iconkit.lucide.compose.MapPin

Icon(imageVector = LucideIcons.MapPin, contentDescription = null)
```

```tsx
import { MapPinIcon } from '@iconkit/icons-lucide/react/icons'

<MapPinIcon size={20} color="crimson" />
```

```sh
# ask the skill, in English or Vietnamese
node skills/icon-kit/scripts/icons.mjs search "giỏ hàng" --pack lucide
node skills/icon-kit/scripts/icons.mjs get shopping-cart --pack lucide --platform swiftui
```

> [!NOTE]
> **Status: version 0.1.0.** Swift works today straight from the Git URL, because the generated `apple/Sources` is committed. Nothing is published to npm, Maven Central or any other registry yet (the names `@iconkit/*` and `dev.iconkit` are not reserved), and the Android and web output is git-ignored: you generate it from a clone, and the steps are below.

IconKit is generated by one Node program from pinned upstream packages. The Swift package keeps each icon as an SVG in an asset catalog, the Android modules ship VectorDrawables and Compose `ImageVector`s, and the web packages ship tree-shakeable data, React components, SVG files and sprites.

**Contents:** [Packs](#packs) | [Quick start](#quick-start) ([iOS / macOS](#ios--macos-swiftpm), [Android](#android), [Web](#web)) | [AI skill](#ai-skill) | [Sample apps](#sample-apps) | [Building from source](#building-from-source) | [Adding an icon pack](#adding-an-icon-pack) | [Renaming the library](#renaming-the-library) | [Repository layout](#repository-layout) | [Licences, attribution and trademarks](#licences-attribution-and-trademarks) | [Verified and not verified](#verified-and-not-verified) | [Contributing](#contributing)

## Packs

Counts come from `skills/icon-kit/catalog/*.json` and `packs/*/pack.json`; `node skills/icon-kit/scripts/icons.mjs packs` prints the same table from the command line.

| Pack (`--pack`) | Upstream package and version | Icons | Styles | Artwork licence | Visible credit in your product |
|---|---|---|---|---|---|
| `solar` (Solar) | `@solar-icons/static` 2.8.0 | 1,692 | 6: `bold`, `bold-duotone`, `broken`, `line-duotone`, `linear`, `outline` | CC BY 4.0 (480 Design) | **required** |
| `lucide` (Lucide) | `lucide-static` 1.84.0 | 2,151 | 1 (no style in any name) | ISC; MIT for the icons derived from Feather | not required |
| `heroicons` (Heroicons) | `heroicons` 2.2.0 | 316 | 4: `outline` (24), `solid` (24), `mini` (20), `micro` (16); each style has its own display size | MIT | not required |
| `phosphor` (Phosphor) | `@phosphor-icons/core` 2.1.1 | 1,512 | 6: `thin`, `light`, `regular`, `bold`, `fill`, `duotone`; drawn on a 256 grid, shown at 24 | MIT | not required |
| `tabler` (Tabler) | `@tabler/icons` 3.54.0 | 5,525 | 2: `outline` (all 5,525), `filled` (only 1,056 of them) | MIT | not required |
| `bootstrap` (Bootstrap Icons) | `bootstrap-icons` 1.13.2 | 2,078 | 1 (701 icons have a `-fill` twin); drawn and shown at 16 | MIT | not required |
| `material` (Material Symbols) | `@material-symbols/svg-400` 0.49.0 | 3,945 | 6: `outlined`, `outlined-fill`, `rounded`, `rounded-fill`, `sharp`, `sharp-fill`; weight 400 only | Apache-2.0 (Google) | not required |

"Not required" means no visible credit in the app. The licence text of every pack you use must still travel with the icons (the generated packages, AARs and the skill folder already carry it). Details and the exact Solar credit line are in [Licences, attribution and trademarks](#licences-attribution-and-trademarks).

Notes that matter when you pick a pack:

- Tabler `filled` covers 1,056 of 5,525 icons. An icon without a filled form does not compile (Swift, Kotlin) or does not resolve (web) in that style; it never renders blank at run time.
- Bootstrap Icons has no styles. The filled form of an icon is a separate icon, `heart` and `heart-fill`.
- Material Symbols here is the icon set drawn as static vectors (weight 400), not the variable font. It is independent of `androidx.compose.material.icons`.
- Brand logos exist in Phosphor (78), Tabler (378) and Bootstrap Icons (85), and as individual glyphs in Solar (`figma`, `file-figma`) and Material Symbols (`android`, `chromecast-2`, `chromecast-device`, `flutter`, `flutter-dash`, `g-translate`, `home-app-logo`, `ios`, `javascript`, `logo-dev`, `php`, `upi-pay`). They are trademarks of their owners; see the [trademark note](#trademarks).

## Quick start

Nothing below needs a registry account. Swift needs only the Git URL. Android and web need a clone, because their generated output is not committed:

```sh
git clone https://github.com/thuyetngocluong/IconKit.git
cd IconKit
pnpm install
```

You need Node 22 or newer and pnpm (the repository pins `pnpm@12.21.0` in `package.json`).

### iOS / macOS (SwiftPM)

Requirements: Swift 5.9 or newer, iOS 15 or macOS 12 as the minimum deployment target. Build the app with Xcode or `xcodebuild`, which compile the asset catalogs the icons live in; the plain `swift build` command line does that only with a recent toolchain (see [Building from source](#building-from-source)).

**Install.** Add the package and link only the products you use. In Xcode: File > Add Package Dependencies, paste `https://github.com/thuyetngocluong/IconKit.git`. In a `Package.swift`:

```swift
dependencies: [
    .package(url: "https://github.com/thuyetngocluong/IconKit", from: "0.1.0"),
],
targets: [
    .target(name: "MyApp", dependencies: [
        .product(name: "LucideIcons", package: "IconKit"),
        .product(name: "SolarIconsLinear", package: "IconKit"),
    ]),
]
```

This is the exact form `icons.mjs get ... --platform swiftui` prints: `apple/Sources` is committed, so the package resolves from the Git URL and the `0.1.0` tag with nothing to build first. To follow unreleased changes use `branch: "main"`, or a local clone with `.package(path: "../IconKit")`.

**Size of the first resolve.** SwiftPM clones the whole repository. `apple/Sources` alone holds about 110,000 files (54,968 SVG files, each in an image set with a `Contents.json`) and is about 430 MB on disk in a working tree. Link only the products you need: an unlinked product costs your app nothing, and every style is its own product.

**Products.** One Swift package, `IconKit`, with one product per style:

| Pack | Products | Enum | Image form |
|---|---|---|---|
| Solar | `SolarIconsBold`, `SolarIconsBoldDuotone`, `SolarIconsBroken`, `SolarIconsLineDuotone`, `SolarIconsLinear`, `SolarIconsOutline` | `SolarIcon` | `Image(solar: .heart, .linear)` |
| Lucide | `LucideIcons` | `LucideIcon` | `Image(lucide: .mapPin)` |
| Heroicons | `HeroiconsOutline`, `HeroiconsSolid`, `HeroiconsMini`, `HeroiconsMicro` | `Heroicon` | `Image(heroicon: .cog6Tooth, .mini)` |
| Phosphor | `PhosphorIconsThin`, `PhosphorIconsLight`, `PhosphorIconsRegular`, `PhosphorIconsBold`, `PhosphorIconsFill`, `PhosphorIconsDuotone` | `PhosphorIcon` | `Image(phosphor: .heart, .regular)` |
| Tabler | `TablerIconsOutline`, `TablerIconsFilled` (depends on `TablerIconsOutline`) | `TablerIcon`, `TablerFilledIcon` | `Image(tabler: .heart, .outline)` |
| Bootstrap Icons | `BootstrapIcons` | `BootstrapIcon` | `Image(bootstrap: .heart)` |
| Material Symbols | `MaterialSymbolsOutlined`, `MaterialSymbolsOutlinedFill`, `MaterialSymbolsRounded`, `MaterialSymbolsRoundedFill`, `MaterialSymbolsSharp`, `MaterialSymbolsSharpFill` | `MaterialSymbol` | `Image(materialSymbol: .favorite, .outlined)` |

**Smallest working code.**

```swift
import SwiftUI
import SolarIconsLinear

struct ContentView: View {
    var body: some View {
        Image(solar: .heart, .linear)
    }
}
```

**Variations.**

```swift
import SwiftUI
import LucideIcons
import SolarIconsLinear
import SolarIconsBoldDuotone
import HeroiconsMini
import TablerIconsOutline
import TablerIconsFilled
import MaterialSymbolsOutlined
import MaterialSymbolsOutlinedFill

struct Variations: View {
    @State private var isSelected = false

    var body: some View {
        VStack {
            Image(lucide: .mapPin)                                         // single-style pack: no style argument
            Image(solar: .heart, .linear).foregroundStyle(.pink)           // tint: images are template images already
            Image(solar: .heart, .linear)
                .resizable().scaledToFit().frame(width: 32, height: 32)    // size
            Image(solar: .heart, .boldDuotone)                             // duotone: one tint, secondary layer at a fixed opacity
            Image(heroicon: .cog6Tooth, .mini)                             // intrinsic size is the style's design size (20 pt)
            Image(solar: .heart, .linear, label: Text("Favorite"))         // icon-only control: your own accessibility label
            Image(decorativeSolar: .heart, .linear)                        // hidden from VoiceOver: next to text that says the same
            Label("Favorites", solar: .heart, .linear)                     // the title is the accessibility text
            Image(tabler: .heart, filled: isSelected)                      // outline/filled toggle for Tabler
            Image(materialSymbol: .home, isSelected ? .outlinedFill : .outlined)   // same family, `-fill` for the selected state
        }
    }
}
```

UIKit and AppKit use the same names on `UIImage` and `NSImage`:

```swift
imageView.image = UIImage.solar(.heart, .linear)       // UIKit
imageView.tintColor = .systemPink
imageView.accessibilityLabel = SolarIcon.heart.accessibilityLabel   // icon-only control; the image itself carries no label

nsImageView.image = NSImage.solar(.heart, .linear)     // AppKit
nsImageView.contentTintColor = .systemPink
```

Rules worth knowing:

- Icons are single-tint. Duotone styles (Solar, Phosphor) draw the secondary layer at a fixed opacity (Solar 50 percent, Phosphor 20 percent) and have no second colour. Stroke width is fixed per pack and cannot change at run time.
- Do not call `.renderingMode`; the images are template images already. Colour them with `.foregroundStyle` or `tintColor`.
- Accessibility has three forms: the plain `Image(solar: ...)` reads the icon name ("cart large 2"), `label: Text(...)` reads your text, and `Image(decorativeSolar: ...)` or `Label` is silent. For UIKit/AppKit, `SolarIcon.cartLarge2.accessibilityLabel` gives the same name string. The VoiceOver output itself has not been listened to (see [Verified and not verified](#verified-and-not-verified)).
- A name that starts with a digit gets one leading underscore in the Swift case: `Image(bootstrap: ._0Circle)`, `Image(materialSymbol: ._3dRotation, .outlined)`.
- Heroicons uses `Heroicon`/`Heroicons` and Material Symbols uses `MaterialSymbol`/`MaterialSymbols` as identifier stems, not `HeroiconsIcon` or `MaterialSymbolIcon`.
- Tabler `filled` is its own enum, `TablerFilledIcon` (1,056 cases). `Image(tabler: .heart, .filled)` compiles; an icon without a filled form is a compile error with a readable message. For a toggle use `Image(tabler: .heart, filled: isSelected)`; when an icon may lack a filled form, go through `TablerFilledIcon(icon)`, which is optional.
- Each Material Symbols style is about 31 MB on disk in the package, because the drawing grid is 960; link only the family you use.

Design details: [DESIGN.md, section 5](DESIGN.md#5-apple-design). Running example app: [`samples/apple`](samples/apple/README.md).

### Android

Requirements: JDK 17 or newer to run Gradle, the Android SDK, a consuming app with `minSdk` 24 or higher. The icon modules are built with `compileSdk` 37.

Android artifacts are not on any Maven repository. You generate the modules from a clone and publish them into a Maven directory inside the clone (`android/build/localRepo`); nothing leaves that directory.

**1. Generate and publish from a clone.**

```sh
# inside the clone, after `pnpm install`
node tools/cli.mjs gen --only android
echo "sdk.dir=/path/to/Android/sdk" > android/local.properties   # git-ignored; use your SDK path
cd android
./gradlew publishLibraries                                        # writes android/build/localRepo (57 modules, version 0.1.0)
```

**2. Point the consuming project at that directory.** In the app's `settings.gradle.kts`:

```kotlin
dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
        maven { url = uri("/path/to/IconKit/android/build/localRepo") }
    }
}
```

**3. Add the modules you use** to the app module's `build.gradle.kts`. Group `dev.iconkit`, version `0.1.0`:

| Pack | View / XML | Compose |
|---|---|---|
| Solar | `solar-drawable-<style>` | `solar-compose-<style>` (pulls in `solar-compose-core`) |
| Lucide | `lucide-drawable` | `lucide-compose` |
| Heroicons | `heroicons-drawable-<style>` | `heroicons-compose-<style>` |
| Phosphor | `phosphor-drawable-<style>` | `phosphor-compose-<style>` |
| Tabler | `tabler-drawable-outline`, `tabler-drawable-filled` | `tabler-compose-outline`, `tabler-compose-filled` |
| Bootstrap Icons | `bootstrap-drawable` | `bootstrap-compose` |
| Material Symbols | `material-drawable-<style>` | `material-compose-<style>` |

`<style>` is the style id: `bold`, `bold-duotone`, `broken`, `line-duotone`, `linear`, `outline` (Solar); `outline`, `solid`, `mini`, `micro` (Heroicons); `thin`, `light`, `regular`, `bold`, `fill`, `duotone` (Phosphor); `outlined`, `outlined-fill`, `rounded`, `rounded-fill`, `sharp`, `sharp-fill` (Material Symbols). One module per style means an app pays only for the styles it names.

```kotlin
dependencies {
    implementation("dev.iconkit:lucide-compose:0.1.0")        // Compose, single-style pack
    implementation("dev.iconkit:solar-drawable-bold:0.1.0")   // View / XML, one style
}
```

**Compose.**

```kotlin
import dev.iconkit.lucide.compose.LucideIcons
import dev.iconkit.lucide.compose.MapPin

Icon(
    imageVector = LucideIcons.MapPin,
    contentDescription = null,   // null only for decorative icons; give a string when the icon carries meaning
    tint = MaterialTheme.colorScheme.primary,
)
```

Other packs follow the same shape with a style object: `SolarIcons.Bold.Heart`, `Heroicons.Outline.Heart`, `PhosphorIcons.Regular.Heart`, `TablerIcons.Filled.Heart`, `BootstrapIcons.HeartFill`, `MaterialSymbols.Outlined.Favorite`. A name that starts with a digit gets a leading underscore (`BootstrapIcons._0Circle`, `MaterialSymbols.Outlined._3dRotation`). `Icon`, `MaterialTheme` and `tint` come from `androidx.compose.material3`.

**View / XML.**

```xml
<ImageView
    android:layout_width="24dp"
    android:layout_height="24dp"
    android:src="@drawable/lucide_map_pin"
    app:tint="?attr/colorOnSurface" />
```

From code: `import dev.iconkit.lucide.R as LucideR` then `imageView.setImageResource(LucideR.drawable.lucide_map_pin)`. Resource names are `<pack>_<name>_<style>` (`solar_heart_bold`, `material_favorite_outlined`), or `<pack>_<name>` for a single-style pack. Always reference icons statically: there is deliberately no name-to-icon lookup, because it would keep every icon alive and stop R8 and the resource shrinker from removing the unused ones.

What a consuming app needs (measured against the published artifacts, see [`android/README.md`](android/README.md#requirements-of-an-app-that-uses-the-artifacts)): the View modules have no dependencies; the Compose modules need `androidx.compose.ui:ui` 1.7.0 or newer and Kotlin 2.1 or newer, and bring `kotlin-stdlib` 2.2.0.

**Memory and time.** `android/gradle.properties` sets an 8 GB heap for the Gradle daemon and 8 GB for the Kotlin compile daemon; the 4 GB defaults failed on the Material Symbols modules with "GC overhead limit exceeded" and "Java heap space". Plan for about 10 GB of RAM taken by the two daemons during a clean build, and keep 10 GB of disk free (all `build/` folders together were 5.5 GB after a clean build, of which Material Symbols is 2 GB). Material Symbols is 13 modules and 23,670 drawables; the six Material Compose modules compile in parallel in about 87 seconds. On an 11-core, 36 GB machine a clean `./gradlew clean buildLibraries publishLibraries :sample:assembleGalleryDebug :sample:assembleMinimalRelease --no-build-cache` took 13 min 43 s and 13 min 47 s in two runs. Publishing alone was not timed separately. Run a clean build from a terminal of its own: it is longer than most tool timeouts.

All coordinates, build cost, the sample app and the known limits: [`android/README.md`](android/README.md). Design: [DESIGN.md, section 6](DESIGN.md#6-android-design).

### Web

Requirements: Node 22 or newer and pnpm to generate; the packages themselves are ESM-only with TypeScript declarations, `"sideEffects": false`, and React as an optional peer dependency.

**1. Generate the packages from a clone.**

```sh
# inside the clone
pnpm install
pnpm gen:web        # same as: node tools/cli.mjs gen --only web
```

This writes `dist/` into each of the seven packages `web/icons-<pack>/` (`dist/` is git-ignored). With a warm cache a run takes about 18 seconds; the first run also downloads the pinned source packages into `.cache/`.

**2. Use a package from the clone in your app.** Three ways work. The first two were run for this document in a throwaway app (details in [Verified and not verified](#verified-and-not-verified)).

- **Tarball** (copies the package; the most portable for bundlers):

  ```sh
  cd web/icons-lucide && npm pack          # writes iconkit-icons-lucide-0.1.0.tgz
  cd /path/to/your-app && npm install /path/to/IconKit/web/icons-lucide/iconkit-icons-lucide-0.1.0.tgz
  ```

- **Folder dependency** (npm symlinks the package folder; edits after `pnpm gen:web` are visible at once):

  ```sh
  cd /path/to/your-app && npm install /path/to/IconKit/web/icons-lucide
  # or in package.json: "@iconkit/icons-lucide": "file:/path/to/IconKit/web/icons-lucide"
  ```

- **Inside the clone's own pnpm workspace** (`pnpm-workspace.yaml` lists `web/*` and `samples/web`): add `"@iconkit/icons-lucide": "workspace:*"` to a workspace package. [`samples/web`](samples/web/README.md) does this for all seven packs.

`npm install @iconkit/icons-lucide` from the registry does not work yet: nothing is published. The `README.md` inside each `web/icons-<pack>/` is generated and already prints the same three routes, under its own "Install" heading.

**Smallest working code (React).**

```tsx
import { MapPinIcon } from '@iconkit/icons-lucide/react/icons'

export function Example() {
  return <MapPinIcon />
}
```

**Main variations.**

```tsx
import { MapPinIcon } from '@iconkit/icons-lucide/react/icons'
import HeartIcon from '@iconkit/icons-lucide/react/icons/heart'            // deep import: smallest bundle
import { Cog6ToothMini } from '@iconkit/icons-heroicons/react/mini'        // a pack with styles: one path per style
import { HeartOutline } from '@iconkit/icons-heroicons/react/outline'

export function Variations() {
  return (
    <>
      <MapPinIcon size={32} color="#e11d48" strokeWidth={1.5} />   {/* size, colour, stroke width */}
      <HeartIcon aria-label="Favorite" />                            {/* icon-only control: role="img" and a name */}
      <Cog6ToothMini />                                              {/* no size: rendered at the style's design size (20) */}
      <HeartOutline size={20} />
    </>
  )
}
```

```ts
// No framework: icon data plus a renderer
import mapPinIcon from '@iconkit/icons-lucide/icons/map-pin'
import { toElement, toSvg } from '@iconkit/icons-lucide'

document.body.append(toElement(mapPinIcon, { size: 24 }))      // SVGSVGElement
const markup: string = toSvg(mapPinIcon, { size: 24 })         // string, for SSR and templates
```

```html
<!-- Sprite: serve node_modules/@iconkit/icons-lucide/dist/sprite.svg same-origin at /sprite.svg -->
<svg width="24" height="24" style="color: currentColor">
  <use href="/sprite.svg#lucide-map-pin" />
</svg>
```

Colour comes from CSS `color`. `--icon-stroke-width` sets the stroke width on any ancestor (also through `<use>`); duotone styles also read `--icon-secondary-color` and `--icon-secondary-opacity`. Without `title`, `aria-label` or `aria-labelledby` an icon is `aria-hidden`; with one it becomes `role="img"`.

**Import paths per pack** (the barrel names are the icon name in PascalCase plus the style, or plus `Icon` for a single-style pack):

| Pack | React barrel (one per style) | Data (one icon) | Sprite id |
|---|---|---|---|
| `@iconkit/icons-solar` | `react/bold` (`HeartBold`), `react/linear` (`HeartLinear`), ... | `bold/heart` | `/sprite/bold.svg#solar-heart-bold` |
| `@iconkit/icons-lucide` | `react/icons` (`HeartIcon`) | `icons/heart` | `/sprite.svg#lucide-heart` |
| `@iconkit/icons-heroicons` | `react/outline` (`HeartOutline`), `react/mini`, ... | `outline/heart` | `/sprite/outline.svg#heroicons-heart-outline` |
| `@iconkit/icons-phosphor` | `react/regular` (`HeartRegular`), ... | `regular/heart` | `/sprite/regular.svg#phosphor-heart-regular` |
| `@iconkit/icons-tabler` | `react/outline` (`HeartOutline`), `react/filled` (1,056 exports) | `outline/heart`, `filled/heart` | `/sprite/filled.svg#tabler-heart-filled` |
| `@iconkit/icons-bootstrap` | `react/icons` (`HeartFillIcon`) | `icons/heart-fill` | `/sprite.svg#bootstrap-heart-fill` |
| `@iconkit/icons-material` | `react/outlined` (`FavoriteOutlined`), `react/outlinedfill`, ... | `outlined/favorite` | `/sprite/outlined.svg#material-favorite-outlined` |

Rules worth knowing:

- Every package renders with the same runtime but its own defaults: stroke width 1.5 (Solar, Heroicons) or 2 (Lucide, Tabler `outline`); no stroke at all for Phosphor, Bootstrap Icons, Material Symbols and Tabler `filled`. Do not pass `strokeWidth` to a style that has none.
- Without `size`, an icon renders at its design size: 24 for most, 20 for Heroicons `mini`, 16 for Heroicons `micro` and Bootstrap Icons. Pick the style by the size you will show; do not scale `mini` or `micro` up.
- Names that start with a digit get a leading underscore in the export name only (`_0CircleIcon`, `_3dRotationOutlined`); the deep path, the SVG file name and the sprite id keep the plain name.
- Material Symbols keeps the upstream `viewBox="0 -960 960 960"` in data, React, SVG files and sprites.
- `@iconkit/icons-material` has 71,053 files (9.5 MB packed, 54.2 MB unpacked): the largest package here, deliberately not split yet. Use deep imports or one barrel; never import a whole pack or style as a namespace.
- Tabler `filled` has only 1,056 icons: a deep import of a missing one fails at bundle time, and a missing name through the barrel fails in `tsc`.

Design: [DESIGN.md, section 7](DESIGN.md#7-web-design). Running example app: [`samples/web`](samples/web/README.md).

## AI skill

`skills/icon-kit` is an [Agent Skills](https://agentskills.io/specification) folder: a `SKILL.md` that tells an AI coding agent how to choose an icon pack, find the right icon, check the name, and paste the right code for the project's platform. It is meant to stop two failure modes: an invented icon name that does not compile, and a plausible but wrong icon.

What is in the folder (it is generated; do not edit it):

```
skills/icon-kit/
  SKILL.md            the workflow the agent follows (its `license:` front matter points at LICENSE)
  scripts/icons.mjs   the offline CLI: search, get, verify, info, list, packs, attribution
  catalog/<pack>.json one catalog per pack: names, categories, tags, former names, Vietnamese vocabulary
  references/         ios.md, android.md, web.md, styles.md, attribution.md
  LICENSE             this repository's own LICENSE, copied in so a copy of this folder still carries it
  NOTICE              the licence and credit text
```

It needs Node 18 or newer (the script declares 18; it has been run on Node 22 only) and nothing else: no install step, no network, no files written, no files read outside its own folder. Without Node the agent can grep `catalog/<pack>.json` (one icon per line) and spell the identifier by the rules in `references/`.

### Install

Pick the one that matches your agent. Which of them were run is stated on each line.

- **Claude Code plugin.** This repository is both a plugin marketplace and a single plugin (`.claude-plugin/marketplace.json`, `.claude-plugin/plugin.json`; the skill is found at `skills/icon-kit`). In a Claude Code session:

  ```
  /plugin marketplace add thuyetngocluong/IconKit
  /plugin install iconkit@iconkit
  ```

  The one-step form is `/plugin install iconkit --marketplace thuyetngocluong/IconKit` (Claude Code 2.1.275 or newer). Pin a release with `/plugin marketplace add thuyetngocluong/IconKit#0.1.0`. The skill then runs as `/iconkit:icon-kit`, and Claude also loads it when a task matches its description. Both manifests pass `claude plugin validate` (plain and `--strict`). The install itself could not be run before the repository is public, so it is checked against the documentation only. A root-level plugin means Claude Code clones the whole repository, about 430 MB of it generated Apple output, to get a 5.6 MB skill; if that is too heavy, use the manual copy below.
- **`npx skills`** (a third-party installer, [vercel-labs/skills](https://github.com/vercel-labs/skills), not made by the agent vendors):

  ```sh
  npx skills add thuyetngocluong/IconKit --skill icon-kit
  ```

  Add `-a claude-code` to pick the agent, or `-g` to install globally. The command follows that tool's documented examples and has not been run against this repository.
- **OpenAI Codex.** Copy the folder to `.agents/skills/icon-kit` in your repository, or to `~/.agents/skills/icon-kit` for all projects (the locations in OpenAI's Codex skills documentation; not run).
- **Gemini CLI.** `gemini skills install https://github.com/thuyetngocluong/IconKit.git --path skills/icon-kit` (the `--path` option installs a sub-folder of a Git repository; add `--scope workspace` for the current project; not run).
- **Manual copy, any agent.** Clone the repository and copy the folder into the agent's skills folder:

  ```sh
  git clone https://github.com/thuyetngocluong/IconKit.git
  cp -R IconKit/skills/icon-kit ~/.claude/skills/icon-kit        # all projects (Claude Code)
  cp -R IconKit/skills/icon-kit your-project/.claude/skills/icon-kit   # one project (Claude Code)
  ```

  If the agent does not load skills by itself, tell it: "Read `skills/icon-kit/SKILL.md` and follow it" (adjust the path). Cursor and other agents read this kind of folder too; check their own documentation for the folder, because this repository did not verify those locations.

A copy outside the repository was exercised in a user-level and a project-level layout next to three throwaway consumer projects (a `Package.swift` app, a Gradle module, a React `package.json`): 31 invocations of `packs`, `search`, `info`, `get` for all nine platforms, `list`, `categories`, `verify`, `attribution` and `styles` worked, with identical output in both layouts and no network.

The dependency note that `get` prints is per channel: for SwiftPM it is the live Git URL shown in the [iOS / macOS quick start](#ios--macos-swiftpm) (`.package(url: ..., from: "0.1.0")`), because `published.swift` is already true; for npm and Gradle, nothing is on a registry yet, so the note instead walks through the route that works from a clone (`git clone https://github.com/thuyetngocluong/IconKit.git`, then `npm pack` or `android/build/localRepo`), starting with that clone step itself. A skill-only user who has not already cloned the repository needs to run that clone step before the npm/Gradle routes apply.

### How an agent uses it

The CLI is `node <skill-folder>/scripts/icons.mjs`. From the repository root that is `node skills/icon-kit/scripts/icons.mjs`:

```
packs                                                  the packs, licence, brand logos, and how to recognise a pack in a project
search "<intent>" [--pack ID] [--style S] [--platform P] [--category C] [--limit N] [--json]
get <name> [--pack ID] --platform P [--style S] [--json]    imports, usage and dependency for one icon
verify <name...> [--pack ID] [--json]                   exit 1 on a name that is missing, renamed or an alias
info <name> [--pack ID] [--style S]                     category, tags, styles, former names, notes
list [--pack ID] [--category C]  |  categories  |  styles  |  attribution [--pack ID]
```

Platforms: `swiftui uikit appkit android-xml android-view compose react web sprite`. The workflow in `SKILL.md`, in short:

1. **Pick the pack.** Use the one the project already uses (`packs` prints the strings to grep for), else the one the user named, else ask or state the choice. Never mix packs in one UI unless asked. Pass `--pack` on every later command: a name such as `heart` exists in six packs and `get`, `verify` and `info` refuse to guess (error `ambiguous_pack`). `search` without `--pack` covers all packs and labels each row.
2. **Pick the platform** from the project (a `Package.swift`, a `build.gradle.kts` plus Compose or XML, a `package.json` with or without React), and the style with `--style` for a pack that has styles. A single-style pack rejects `--style` (error `no_styles`).
3. **Search with the short intent**, one to three words, not the whole request: `"backup success"`, not "toast saying the cloud backup completed successfully". Two things in one request mean two searches.
4. **Read the confidence line and the notes** and act on them:

   | Confidence | What the agent does |
   |---|---|
   | `high` | Every part of the request matched. Take the first row, then verify the name. If two rows have nearly the same name or a row says "differs from", read both first. |
   | `medium` | Most of it matched. Read the list and choose the row that says what the user asked; search once more with the head noun or a synonym if the top rows are variants of one base. |
   | `low` or `none`, or anything in `unmatched` (the text says NO CONFIDENT MATCH) | The pack may not have it. If `unmatched` holds a brand logo or a specific object the user asked for, stop and say the set has no such icon (suggest a custom SVG or the brand's own asset) instead of presenting a stand-in. Otherwise try another word for the same thing. |

   **The retry rule:** at most three searches for one request, then browse one category with `list --category`, then say the pack has no such icon. A fourth search for the same icon is a loop.
5. **Verify** every name before writing code: `verify heart map-pin --pack lucide`. Exit 0 is required. A `renamed` or `alias` line names the current icon; `MISSING` lists the nearest names and the agent never guesses.
6. **Get the snippet** and paste it: `get map-pin --pack lucide --platform compose`. Add the dependency if the project lacks it.
7. **Attribution:** `attribution --pack <id>` prints the exact credit sentence. Solar needs a visible credit in the product; the others need their licence text kept with the icons.
8. **Build** when the project allows it.

`--json` makes every command machine-readable (`{ok, ...}`; on an error the JSON goes to stdout with a code such as `not_found`, `ambiguous_pack`, `style_unavailable`, `renamed`, `alias`).

Vietnamese works with and without diacritics: `"giỏ hàng"` and `"gio hang"` both find `shopping-cart` in Lucide. A single word typed without diacritics that is two Vietnamese words (`tim` the heart, `tìm` search) is capped below `high` and both readings are shown. Words that name the filled look (`filled`, `tô đặc`) are read as `--style` or as the pack's filled twin, never as a search word. Pass the style with `--style` instead of typing it.

### A worked example

Real output, run from the repository root with the checked-in skill (the skill-specific note lines are part of the output):

```
$ node skills/icon-kit/scripts/icons.mjs search "giỏ hàng" --pack lucide
"giỏ hàng" -> 8 results   (confidence: high)
 1  shopping-cart        shopping
 2  shopping-cart-minus  shopping
 3  shopping-cart-plus   shopping
 4  shopping-basket      shopping
 5  van                  transportation
 6  hand-truck           transportation
 7  shopping-bag         shopping
 8  barcode              shopping
next: verify <name>, then get <name> --platform <p>

$ node skills/icon-kit/scripts/icons.mjs verify heart nope --pack lucide
ok       heart
MISSING  nope   did you mean: (nothing close; try search)
(exit 1)

$ node skills/icon-kit/scripts/icons.mjs get map-pin --pack lucide --platform compose
map-pin · navigation · lucide
import dev.iconkit.lucide.compose.LucideIcons
import dev.iconkit.lucide.compose.MapPin

Icon(
    imageVector = LucideIcons.MapPin,
    contentDescription = null,
    tint = MaterialTheme.colorScheme.primary,
)
(the dependency and note lines that follow are omitted here)
```

A sentence is read less reliably than a short intent, and the output says so:

```
$ node skills/icon-kit/scripts/icons.mjs search "toast saying the cloud backup completed successfully" --pack lucide --limit 3
... -> 3 results   (confidence: medium)
 1  circle-check  notifications
 2  cloud         weather
 3  check         notifications
note: Long request (7 words): ... Search again with the short intent ...

$ node skills/icon-kit/scripts/icons.mjs search "backup success" --pack lucide --limit 3
"backup success" -> 3 results   (confidence: high)
 1  cloud-check   development
 2  circle-check  notifications
 3  cloud-backup  arrows
```

An icon whose name says one thing and whose drawing another is flagged, and a brand the pack does not have ends the search:

```
$ node skills/icon-kit/scripts/icons.mjs search delete --pack lucide --limit 3
"delete" -> 3 results   (confidence: high)
 1  trash       files
 2  delete      text
    note: "delete" draws the backspace key (a key with an x, deletes one character to the left), not a bin. For its usual meaning use trash.
 3  trash-leaf  files

$ node skills/icon-kit/scripts/icons.mjs search "zalo logo" --pack lucide
NO CONFIDENT MATCH for "zalo logo": nothing in this icon set matches (unknown to this icon set: zalo).
This is a brand request: the pack has no such logo ("lucide" ships no brand logos at all, only generic glyphs); ...
```

And the credit line:

```
$ node skills/icon-kit/scripts/icons.mjs attribution --pack solar
Solar: credit REQUIRED in the product (about screen / licences page).
Icons: Solar Icon Set by 480 Design, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).

(the full NOTICE text, with every licence verbatim, as shipped with the packages: /path/to/IconKit/skills/icon-kit/NOTICE)
```

### Limits

- **It is a keyword matcher, not a language model.** It answers a short intent of one to three words reliably and a long sentence only roughly. A request of six words or more is never answered above `medium` unless the top icon is the pack's own pick or an exact name. The agent is expected to reduce the request first; the output says so with a "Long request" note.
- **A word it does not know is reported, not guessed.** An unknown word goes to `unmatched` and the answer is not confident. A brand logo a pack does not ship ends in "the pack has no such logo".
- **Blind end-to-end evaluations**, each by an agent that read only `SKILL.md` and chose icons for a fixed set of UI requests against an answer key frozen before the run: Heroicons, Lucide, Solar and Phosphor 79 of 80 (20 requests each); Tabler 76 of 80; Bootstrap Icons 80 of 80; Material Symbols 77 of 80. The Bootstrap Icons and Material Symbols scores were measured before later rounds of search-data fixes and have not been re-measured; later fixes address specific misses the evaluation found, but no fresh blind run has confirmed the current engine's score.
- **The generated tests do not stand in for those runs.** The suite generates queries from each pack's own data (about 3,800 short queries across the seven packs, plus frozen queries from past evaluations), which checks that rules hold, not that a real user's wording is understood.
- **The `description` in `SKILL.md` is 1,014 characters**, close to the Agent Skills limit of 1,024. An eighth pack needs a shorter way to list the packs.

How the engine reads a sentence, the data files that tune it and how to review them: [DESIGN.md, section 8](DESIGN.md#8-the-ai-skill), [`tools/emit/skill/preferred/README.md`](tools/emit/skill/preferred/README.md) and [`tools/emit/skill/glossary/README.md`](tools/emit/skill/glossary/README.md).

## Sample apps

| App | Where | Run |
|---|---|---|
| iOS / macOS gallery (SwiftUI) | [`samples/apple`](samples/apple/README.md) | `open samples/apple/IconGallery.xcodeproj`, pick an iPhone simulator or "My Mac", press Run. It links all 26 Swift products by the relative path `../..`. |
| Web gallery (Vite + React) | [`samples/web`](samples/web/README.md) | `pnpm install && pnpm gen:web && pnpm --filter icons-solar-sample-web dev`, then open http://localhost:5173. Also `build`, `preview`, `typecheck` and `e2e`. |
| Android gallery (Compose) | [`android/sample`](android/README.md#sample) | Set `android/local.properties`, run `node tools/cli.mjs gen --only android`, then `cd android && ./gradlew :sample:assembleGalleryDebug` and install the debug APK. A second flavor, `minimal`, names a few icons statically so you can measure shrinking. |

Each gallery has a pack switcher for all seven packs, search, tint and size controls, and a detail view with copyable snippets. The Android gallery takes intent extras for reproducible screenshots (see its README). The web `e2e` check drives the system Google Chrome.

## Building from source

**Prerequisites.**

| For | You need |
|---|---|
| Generating anything, running the default tests, the web packages | Node 22 or newer, pnpm 12 (`pnpm@12.21.0`) |
| Apple build, Swift tests, the iOS/macOS sample | macOS with Xcode, Swift 5.9 or newer |
| Android build and sample | JDK 17 or newer, the Android SDK in `android/local.properties`, about 10 GB of RAM for the Gradle and Kotlin daemons |
| Web browser check of the sample | system Google Chrome |

**Generator commands** (repository root):

```sh
pnpm install
pnpm gen               # = node tools/cli.mjs gen: all four targets for every pack
pnpm gen:apple         # or gen:android, gen:web, gen:skill (= gen --only <target>)
pnpm check             # = node tools/cli.mjs check: reads every source icon into the intermediate form, writes nothing
node tools/cli.mjs lint-search      # review aid for the search data; always exits 0, prints the error count
node tools/cli.mjs gen --pack lucide --only skill    # one pack, one target
```

`gen` downloads the pinned source packages into `.cache/` the first time and verifies each against the integrity hash in `packs/<id>/pack.json`. A second run writes nothing (excerpt: web prints one line per pack, omitted here):

```
[apple] apple: 110010 files (0 written, 0 removed)
...
[android] 0 files written, 110181 unchanged, 0 removed
...
[web] done in 17.2s
...
[skill] skills/icon-kit: 16 files (0 written, 16 unchanged, 0 removed)
```

The skill and the shared parts of the Android gallery are always regenerated for every configured pack, even when `--pack` names one, so a run for one pack never removes another from the skill.

**Tests.**

```sh
pnpm test              # = node --test "tools/test/*.test.mjs"; the default suite, about 15 minutes
```

The default suite reads the generated files, renders icons from every target and compares them with the upstream SVG, and runs the generated search tests; it needs no Xcode, Gradle or browser. Four opt-in switches build real throwaway projects and are skipped unless set:

| Variable | What it adds | Needs |
|---|---|---|
| `ICONKIT_SWIFT=1` | compiles a throwaway Swift package with each pack's printed snippets (macOS `swift build` and an iOS Simulator `xcodebuild`) | macOS, Xcode |
| `ICONKIT_ANDROID_CONSUMER=1` | publishes the libraries and builds a throwaway Gradle app (debug and release with R8) that compiles the skill's Android snippets | JDK, Android SDK, Gradle (run `./gradlew publishLibraries` first) |
| `ICONKIT_WEB_CONSUMER=1` | packs every web package, installs the tarballs in a throwaway project and compiles, bundles and renders the skill's web snippets | the npm registry |
| `ICONKIT_CONSUMER_COMPOSE_BOM=<version>` | picks another Compose BOM for the Android consumer | with the Android switch |

For example `ICONKIT_WEB_CONSUMER=1 node --test tools/test/web.test.mjs`. Every test that needs a temporary directory takes it from `tools/test/helpers/tmp.mjs`, which removes it when the test ends.

**Platform builds.**

```sh
swift build && swift test                     # Apple; apple/Sources is committed, no gen needed (Swift 6.4 / Xcode 27.2, see below)
xcodebuild test -scheme IconKit-Package -destination 'platform=macOS'   # the same tests with any Xcode
cd android && ./gradlew buildLibraries        # Android; run `node tools/cli.mjs gen --only android` first
cd web/icons-lucide && npm pack --dry-run     # what a web package would publish
```

The icons live in asset catalogs. Xcode and `xcodebuild` compile them with every Xcode version. The `swift build` command line compiles them only with a recent toolchain (verified with Swift 6.4 / Xcode 27.2); with the Xcode on GitHub's `macos-26` runner image it copies the catalogs uncompiled, the build still succeeds, and no icon resolves at run time. CI therefore runs the `xcodebuild` line.

**What is committed and what is generated.** Hand-written: `tools/`, `packs/*/pack.json`, `icons.config.json`, the samples' own sources, the Gradle build logic, this documentation. Vendored (committed, but not written by this project): `packs/*/metadata.json`, upstream categories/tags/rename history refreshed by a `tools/packs/refresh-*.mjs` script; `packs/material/metadata.json` specifically is Google's fonts-metadata response, kept so generation is reproducible, and it is not covered by this repository's MIT licence (see [Licences, attribution and trademarks](#licences-attribution-and-trademarks)). Generated and committed (never edit by hand; change `tools/` and run `gen`): `apple/Sources`, `Package.swift`, `NOTICE`, `skills/icon-kit/**`, `web/*/package.json`, `web/*/README.md`, `web/*/LICENSE` and `web/*/NOTICE`, the per-module `build.gradle.kts`, and the sample catalogs. Generated and git-ignored: `web/*/dist`, `android/*/src/main/res/drawable`, the Android generated Kotlin and per-module `META-INF`, `.cache/`, build folders. Generated trees are marked in `.gitattributes`.

**Expected durations and sizes** (a no-op `gen` on a warm cache, measured on an Apple-silicon Mac; a run that writes files takes longer): `gen` about 1 minute (Apple 22 s, Android 11 s, web 18 s, skill 1 s), `check` 14 s. On disk, the `android/` folder (generated sources plus build outputs) was 7.4 GB and the `web/` folder 700 MB in the working tree used for this document; keep 10 GB of disk free before a clean Android build.

## Adding an icon pack

A pack is data plus one small adapter; everything else (naming, Swift, Kotlin, web, skill, notices) is derived. The generator rejects any SVG structure it does not understand instead of letting it through, so a very different pack may need `tools/lib/ir.mjs` extended first.

1. **`packs/<id>/pack.json`**: the pinned npm source with its `integrity` hash; the style list (one style means a single-style pack and no style appears in any public identifier); the drawing grid `viewBox`, optionally a different `viewBox` per style (Heroicons: 24, 24, 20, 16); the display `size`, separate from the grid, at pack level and optionally per style (Phosphor draws on 256 and shows at 24; precedence `style.size ?? pack.size ?? style.viewBox ?? pack.viewBox`, `styleDisplaySize` in `tools/lib/pack.mjs`); the licence (`license.attribution` is `"required"` for a Solar-like credit or `"none"`); and a `docExample`, a multi-word icon name used in generated comments. Add what the pack needs: `"coverage": "partial"` on a style that covers only some icons (Tabler `filled`); an `identifiers` block (`collection`, `icon`, `label`) for Swift and Compose stems other than `<Pack>Icon` (Heroicons, Material Symbols); `viewBoxOrigin` when the grid does not start at 0,0 (Material Symbols); `"looks": { "filled": { "twin": true } }` when the filled look is a separate `-fill` icon (Bootstrap Icons), or `{ "style": "<id>" }` when it is a real style. A name that starts with a digit needs nothing: `digitSafe` (`tools/lib/naming.mjs`) adds one leading underscore to identifiers and keeps resource, file and sprite names plain.
2. **`tools/packs/<id>.mjs`** with the two required functions `readIcons` and `svgPath`. Optional hooks, each accepting only exactly what it declares and failing generation on anything similar: `isSecondary` (a duotone layer marked by an attribute, as in Solar), `isSecondaryOpacity(value, style)` (a layer marked by `opacity`, Phosphor), `isInvisibleBox({ tag, attrs, first })` (an unpainted frame shape first in every file, Tabler), `shapeOpacity(value, style)` (a constant opacity on one named shape), `normalizeShape({ tag, attrs }, name)` (a fixed odd shape on named icons, Bootstrap Icons), and `twinBase(name, names)` with `twinPairs(names)` for `-fill` twins. Give brand logos the category `brands` in `readIcons` (`BRAND_CATEGORY` in the Tabler and Bootstrap adapters); the skill's `packs` command, its logo rules and the notices then pick them up.
3. **Metadata**, if the source package lacks categories, tags or rename history: vendor the upstream data once into `packs/<id>/metadata.json` with a script under `tools/packs/` (see `refresh-lucide-metadata.mjs`, `refresh-tabler-metadata.mjs`) that records the ref it fetched. Keep upstream data and anything the project wrote itself in separate blocks (`upstream`, `authored`). Never guess: a removed name whose replacement the metadata does not state fails generation, and an upstream alias with no documented rename is searchable but reported as `alias`, not `renamed` (`ALIAS_ONLY` in the Phosphor adapter). If metadata is executable JavaScript, the adapter reads it in an isolated `vm` context, never with `import()`. `gen` itself never calls the network apart from downloading the pinned tarballs.
4. **Register it**: add the id to `packs` in `icons.config.json`, then `pnpm check` and `pnpm gen`.
5. **Search data** so the skill finds the pack's icons in English and Vietnamese: `tools/emit/skill/preferred/<id>.json` (which icons answer which intent, every key of `synonyms.json` answered, `[]` when the pack has none) and optionally `tools/emit/skill/glossary/<id>.vi.json`. Both have a README in their folder, and generation fails on a missing key or an unknown icon name. Then run `node tools/cli.mjs lint-search --pack <id>` until it reports 0 errors: preferred keys that clash with another icon's glossary phrase, keys equal to an icon name that do not list that icon first, icons declared in `misleading.json` (a name that is a common UI intent but draws something else), and empty keys that need a reason in `empty-reviewed.json`. The tests `skill.test.mjs` and `looks.test.mjs` hold the same lists at zero.
6. **Update the samples by hand** (the generator does not): `samples/web/package.json` (the dependency), `samples/web/src/packs.ts`, `samples/web/src/sprite.ts`, `samples/apple/IconGallery/GalleryStyle.swift` and the Xcode project's linked products. The Android sample reads `icons.config.json` itself.
7. Run `gen` twice (the second writes 0 files), `check`, `lint-search` and the test suite. New tests that need a temporary directory use `tempDir` from `tools/test/helpers/tmp.mjs`.

The short version also lives in [DESIGN.md, section 12](DESIGN.md#12-adding-a-pack).

## Renaming the library

The public names come from `icons.config.json`: `npmScope` (`@iconkit`), `mavenGroup` (`dev.iconkit`), `swiftPackage` (`IconKit`), `skillName` (`icon-kit`), `version` (`0.1.0`), `project.repository` (the Git URL) and `published` (per channel: `swift`, `npm`, `maven`). Change them and run `pnpm gen`; the generator rewrites the Swift package name, the web package names, the Android coordinates and namespaces, and the skill folder. A different `mavenGroup` also removes the `generated/` directories the previous group left behind.

Each switch of `published` turns one channel to its plain install wording: `swift` once the repository is pushed and tagged (the Git URL is `project.repository`), `npm` and `maven` once the packages are on a registry. A channel that is `false` prints the route that works from a clone of the repository. The project block (`project.repository`, `homepage`, `bugs`, `author`) also feeds the package metadata.

Some files name the library and are hand-written, so a rename needs a manual pass over them: the Android sample (`android/sample`, see [`android/README.md`](android/README.md#renaming-the-maven-group)), the web sample (`samples/web/package.json`, `src/`, `e2e/`, `vanilla.html`), the root `package.json` dev dependencies and `pnpm-lock.yaml`, `.claude-plugin/*.json`, the issue templates, and the documentation. `grep -rIl "@iconkit\|dev.iconkit\|icon-kit" .` (excluding generated folders) lists them. This procedure was not re-run for this document.

## Repository layout

| Path | Contents | In Git |
|---|---|---|
| `tools/` | the generator (`cli.mjs`, `lib/`, `packs/`, `emit/`) and its tests (`test/`) | yes |
| `packs/<id>/` | `pack.json` (pinned source, styles, licence) and, for most packs, `metadata.json` (vendored upstream categories, tags, renames) | yes |
| `icons.config.json` | the pack list, names, version, minimum OS versions | yes |
| `Package.swift`, `apple/Sources/` | the Swift package `IconKit`: a `<Pack>Core` target per multi-style pack plus one target per style | yes (generated; SwiftPM needs it) |
| `android/` | the Gradle project: `<pack>-drawable[-<style>]`, `<pack>-compose[-<style>]`, `<pack>-compose-core`, `build-logic/`, `sample/` | scripts yes; generated icons no |
| `web/icons-<pack>/` | the seven npm packages | `package.json`, `README.md`, `LICENSE`, `NOTICE` yes; `dist/` no |
| `skills/icon-kit/` | the AI skill and its per-pack catalogs | yes (generated) |
| `samples/apple`, `samples/web` | the SwiftUI and Vite + React galleries | yes |
| `.claude-plugin/` | Claude Code marketplace and plugin manifests | yes |
| `.github/` | CI workflow, issue and pull-request templates | yes |
| `docs/` | the preview pictures at the top of this README, drawn by `node tools/readme-preview.mjs` | yes (generated by that script) |
| `LICENSE`, `NOTICE` | code licence; artwork licences, credits and trademarks of every pack | yes |
| `DESIGN.md`, `CONTRIBUTING.md`, `SECURITY.md` | design document, contribution rules, security policy | yes |

The full tree, with what each part is for, is in [DESIGN.md, section 13](DESIGN.md#13-repository-layout).

## Licences, attribution and trademarks

**Code.** The generator, the platform wrapper code and the AI skill are under the MIT licence: [`LICENSE`](LICENSE), "Copyright (c) 2026 Zoro4rk and the IconKit contributors".

**Icon artwork** keeps each icon set's own licence. [`NOTICE`](NOTICE) has the licence texts verbatim, per pack, and the same text is shipped inside every web package, every Android artifact and the skill folder:

| Pack | Artwork licence | Holder | Visible credit in a product |
|---|---|---|---|
| Solar | CC BY 4.0 (artwork); MIT (npm packaging) | 480 Design (artwork); Hakim Saoudi (packaging) | **required** |
| Lucide | ISC (the icons derived from Feather are MIT) | Lucide Icons and Contributors | not required |
| Heroicons | MIT | Tailwind Labs, Inc. | not required |
| Phosphor | MIT | Phosphor Icons | not required |
| Tabler | MIT | Paweł Kuna | not required |
| Bootstrap Icons | MIT | The Bootstrap Authors | not required |
| Material Symbols | Apache-2.0 | Google (the weight 400 files are repackaged by marella as `@material-symbols/svg-400`, also Apache-2.0) | not required |

"Not required" means no visible credit in the app; the licence text still has to accompany any redistribution of the icons, as for any MIT, ISC or Apache-2.0 dependency, and Apache-2.0 also asks you to say what was changed. The generated `NOTICE` lists the changes made to each pack (the SVG sources were converted mechanically to platform formats; inherited paint attributes were resolved; the exact wording is per pack).

Solar's SVG files are a repackaging of the artwork by Hakim Saoudi (`@solar-icons/static`), published under the MIT License; the artwork itself is by 480 Design under CC BY 4.0. `NOTICE` carries both licence texts verbatim (the package's `LICENSE` and `LICENSE-THIRD-PARTY`), and only the artwork's CC BY 4.0 credit needs to be visible in a product that uses its icons (an about screen or a licences page):

> Icons: Solar Icon Set by 480 Design, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).

`node skills/icon-kit/scripts/icons.mjs attribution --pack <id>` prints the right sentence for any pack.

**Search metadata.** The categories and tags that make Material Symbols searchable are not part of the artwork. They were read from Google's public fonts metadata endpoint (`https://fonts.google.com/metadata/icons?key=material_symbols&incomplete=true`) and are carried in the search catalogs as search words. The tag and category data is not in Google's Apache-2.0 repository, whose own update script reads the same endpoint, and no licence terms were found for the endpoint's data. No licence is claimed for it: the data remains Google's and is used only to find icons. This repository keeps a copy of that response in `packs/material/metadata.json` so that generation is reproducible; that file is Google's data and is not covered by this repository's MIT licence.

### Trademarks

Some icons are logos of other companies and products: two brand glyphs in Solar (`figma`, `file-figma`), logos in the Phosphor, Tabler and Bootstrap Icons `brands` categories (Phosphor also has `pix-logo` and `sketch-logo` outside it), and brand and product glyphs in Material Symbols (`android`, `chromecast-2`, `chromecast-device`, `flutter`, `flutter-dash`, `g-translate`, `home-app-logo`, `ios`, `javascript`, `logo-dev`, `php`, `upi-pay`). The list is derived from the same brand data the AI skill uses, so the two agree. Other icons may depict symbols that are trademarks too (for example Bluetooth, USB or cast marks), and the same applies to them. These logos and symbols are trademarks of their respective owners and are provided for identification only. Using one may require the owner's permission and must follow the owner's brand guidelines. The icon sets' licences cover the drawings; they do not grant any trademark rights. Every `NOTICE` (the root one and each package's own) carries this general sentence, and the per-pack logo list only when that NOTICE covers a pack with brand logos.

"Solar", "Lucide", "Heroicons", "Phosphor", "Tabler", "Bootstrap" and "Material Symbols" are the names of the upstream projects, used here to say where the icons come from. IconKit is not affiliated with or endorsed by their authors.

## Verified and not verified

Verified, and how:

- **903 tests** in the default suite (generated and hand-written): 879 pass, 24 skipped, 0 fail, at the last full run before this README was written. The 24 skips are 12 opt-in consumer builds (10 Swift, 1 Android, 1 web; set `ICONKIT_SWIFT`, `ICONKIT_ANDROID_CONSUMER` or `ICONKIT_WEB_CONSUMER` to run them) and 12 "no partial style" checks that don't apply to the six packs with no partial-coverage style (2 each). A second `gen` writes 0 files; `check` and `lint-search` pass (0 errors).
- **Rendering parity**: for every Material Symbols icon and style, the generated SVG, VectorDrawable/Compose and web output are compared with the upstream drawing at three targets, with a deliberately wrong translation as a negative control that the check must catch. The other packs are covered by per-pack render and structure tests in `tools/test`.
- **Real builds**: the Swift package builds with `swift build` and `xcodebuild` for the iOS Simulator, and a throwaway package that depends on the Git URL of this repository resolves and builds; the Android libraries build, publish, and are consumed by a throwaway Gradle app in debug and release with R8; the web packages are packed, installed from the tarball and bundled in a throwaway project.
- **Environments**: the iOS Simulator, an Android emulator and Google Chrome.
- **CI**: the workflow in `.github/workflows` runs on GitHub for every push and pull request. On Linux it regenerates everything from a fresh clone and compares the result with the committed files byte for byte, checks that a second run writes nothing, and runs the Node tests in five shards; on a macOS runner it runs the Swift tests through `xcodebuild`. The badge at the top of this page shows the state of the latest run.

Not verified:

- **Physical devices.** No build, run or screenshot is from a real iPhone, iPad or Android device.
- **Older OS versions.** iOS 15, macOS 12 and `minSdk` 24 are the declared minimums; nothing was run on a simulator or emulator image that old.
- **Browsers other than Chrome.** Safari, Firefox and other engines were not tried.
- **VoiceOver and TalkBack speech.** Tests check the accessibility label strings; nobody listened to a screen reader read them.
- **Registries.** Nothing is published to a registry, so `npm install` and a Maven Central dependency are untested. The Claude Code plugin install, `npx skills add` and the Gemini and Codex install paths are checked against their documentation only.
- **Node 18** for the skill CLI (the script declares it; Node 22 is what was run).
- **The licence of the Material Symbols tag and category data** (see [Licences](#licences-attribution-and-trademarks)).

Known limits, such as the size of the Material Symbols web package and the search leftovers, are listed in [DESIGN.md, section 10](DESIGN.md#10-known-limits).

## Contributing

Bug reports, wrong search answers and new-pack proposals are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) for the rules (never edit generated output, regeneration must be stable, do not weaken a test) and the issue templates in `.github/ISSUE_TEMPLATE`. Report security problems privately as described in [SECURITY.md](SECURITY.md). The design, with the reasons behind it, is in [DESIGN.md](DESIGN.md).
