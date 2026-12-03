# IconKit design

IconKit is a static icon library for iOS/macOS, Android and the web, generated from seven
open-source icon packs by one Node generator, plus an AI agent skill that picks the right
icon and writes the right platform code. This document describes the interface it
presents today and the reasoning behind it. It is a design reference, not a changelog:
it does not name implementation rounds, reviewers, or internal workflow artifacts.

Code and generated output are the source of truth. Where this document and the code
could ever disagree, trust the code and `node tools/cli.mjs check`.

## 1. Goals and non-goals

**Goals**

- Ship native, tree-shakeable icon assets for iOS/macOS, Android and the web from pinned
  upstream icon packages, with one generator producing all of it.
- Keep an icon's geometry identical across platforms. The generator reads each pack's SVG
  once into a shared intermediate representation (IR) and never lets a hand edit touch
  generated output.
- Let an icon be tinted to one colour at the call site (`currentColor` / `tint` /
  `foregroundStyle`); icons never carry colour of their own.
- Let an AI coding agent find the right icon by meaning, in English or Vietnamese, verify
  the name against real data before writing any code, and get a working code snippet for
  whichever platform and style the project already uses.
- Support packs that differ from each other in real ways — a style that only covers part
  of a pack, names that start with a digit, a "filled" look that is a second icon rather
  than a style, an SVG `viewBox` whose origin is not `(0, 0)` — without hard-coding a
  pack's identity anywhere in the naming or search engine. Each such capability is a
  generic, declared feature that any future pack can opt into.

**Non-goals (v1)**

- Two independently-coloured duotone layers at runtime. Solar and Phosphor duotone is a
  fixed-opacity secondary layer baked in at generation time (50% and 20% respectively),
  not two colours an app can set.
- Runtime stroke-width changes beyond what a style's SVG already encodes as a CSS
  variable on the web.
- Publishing to npm or Maven Central. SwiftPM is already configured to resolve the Git URL directly
  (`icons.config.json` → `published.swift`, section 10); npm and Maven are still
  consumed from a local clone today.
- Icon fonts, launcher icons, favicons, splash screens, or any drawing/editing of SVG
  artwork — the skill explicitly says these are out of scope.

## 2. Sources

Seven packs, each pinned to one upstream version with a recorded integrity hash. "Pack"
means two files plus one script, never anything looser:

- `packs/<id>/pack.json` — the pinned upstream source and hash, the list of styles (with
  each style's drawing grid, display size, and `kind`: `stroke` or `fill`), the licence
  shape (one or more pinned licence files, a credit requirement, and who to credit —
  validated in `tools/lib/pack.mjs`, `validatePackMeta`), and any optional capability
  flags a pack needs (`looks`,
  `viewBoxOrigin`, `size`, `identifiers` — introduced as each capability comes up below).
- `tools/packs/<id>.mjs` — the adapter: `readIcons` and `svgPath` are required; a handful
  of hooks are optional and only exist when a pack actually needs them (`isSecondary` /
  `isSecondaryOpacity` for a duotone layer, `isInvisibleBox` for a decorative shape to
  strip, `shapeOpacity` for a constant, non-duotone opacity on one shape,
  `normalizeShape` for a source shape that isn't a plain fill, `twinBase`/`twinPairs` for
  a filled "look" that is a second icon rather than a style, `implicitFill` for source SVG
  that never declares `fill`). An emitter never special-cases a pack id; it only reads
  what the adapter and `pack.json` declare.
- `packs/<id>/metadata.json` (when the npm package itself has no category/tag/alias data,
  or has rename history that needs stating) — vendored once from upstream by a
  `tools/packs/refresh-<id>-metadata.mjs` script, with the source (a tag, a commit, a
  release-notes section) recorded next to the data.

| Pack (`--pack`) | Icons | Styles | Grid | Licence | Visible credit |
|---|---|---|---|---|---|
| `solar` (Solar) | 1,692 | 6: `bold`, `bold-duotone`, `broken`, `line-duotone`, `linear`, `outline` | 24×24 | CC BY 4.0 (480 Design) | required |
| `lucide` (Lucide) | 2,151 | 1 (single-style; no `--style`) | 24×24 | ISC + MIT (Feather-derived icons) | not required |
| `heroicons` (Heroicons) | 316 | 4, each its own display size: `outline`/`solid` 24, `mini` 20, `micro` 16 | per style | MIT (Tailwind Labs) | not required |
| `phosphor` (Phosphor) | 1,512 | 6: `thin`, `light`, `regular`, `bold`, `fill`, `duotone` | drawn on 256, shown at 24 | MIT (Phosphor Icons) | not required |
| `tabler` (Tabler) | 5,525 | 2: `outline` (all 5,525), `filled` (1,056/5,525 — partial coverage) | 24×24 | MIT (Paweł Kuna) | not required |
| `bootstrap` (Bootstrap Icons) | 2,078 | 1 (single-style; 701 icons have an unrelated `-fill` twin icon) | 16×16 | MIT (The Bootstrap Authors) | not required |
| `material` (Material Symbols) | 3,945 | 6: three families (`outlined`, `rounded`, `sharp`) × base/`-fill` | drawn on 960 (origin `0 -960`), shown at 24 | Apache-2.0 (Google; packaged by marella) | not required |

Total: 17,219 icons, generated across 55,696 icon×style files (`node tools/cli.mjs check`
prints the exact count and shape/category/former-name tally for every pack).

**The strict SVG reader.** The IR accepts only markup it has an explicit rule for; it
rejects any shape, attribute or value it doesn't recognize. A pack that genuinely has an
unusual source quirk gets a narrow, pack-scoped exception declared in that pack's
adapter — never a loosened default that every other pack would also fall under. For
example:

- Tabler's source files all start with an invisible 24×24 box shape; `isInvisibleBox`
  matches exactly that shape (same three attributes, same values, first child of the
  root) and nothing else — a different unpainted shape still fails generation.
- Bootstrap Icons has exactly two source files that aren't plain fills (`align-top`, a
  flipped `<rect>`; `opencollective`, a constant `fill-opacity`); `normalizeShape` names
  both explicitly and nothing else is allowed to match that shape.
- Material Symbols' source SVG never declares `fill` or `stroke` at all (relying on the
  SVG default of solid black); `implicitFill` accepts that only for a root that has
  exactly four attributes and one bare `<path>` — any other unpainted shape, anywhere,
  still fails.

**Leniency is always an exact, pack-scoped rule, never a guess.** The same discipline
applies to upstream rename history: a pack's `metadata.json` separates an `upstream`
block (vendored verbatim, with its source recorded) from an optional `authored` block
(written by this project only when upstream has no data at all, e.g. Heroicons has no
category or tag data upstream). A name upstream deprecated without saying what replaced
it fails generation rather than being guessed from a geometry match or a naming
convention. Lucide and Heroicons do use geometry matching, but only to *confirm* a rename
upstream's own data already states, never to invent one.

Short notes on what makes each pack different from a plain single-style, full-coverage,
origin-at-zero pack (full detail in the relevant section below):

- **Solar** requires visible attribution and has two duotone styles (`bold-duotone`,
  `line-duotone`) at a fixed 50% secondary opacity; 55 deprecated names become former
  names.
- **Lucide** is single-style; 314 of its 2,465 source files are old names for a canonical
  icon, resolved from vendored upstream metadata and confirmed by geometry.
- **Heroicons** is the first pack with a different display size per style (24/24/20/16)
  and a non-default identifier stem (`Heroicon`/`Heroicons`, not `HeroiconsIcon`); it has
  128 former names from two separate upstream sources (8 deprecations, 120 v1→v2 renames).
- **Phosphor** is the first pack drawn on a grid larger than its display size (256 drawn,
  24 shown) and the first with duotone marked by an `opacity` attribute on the shape
  itself rather than a dedicated flag; it ships 78 brand logos and 2 undocumented
  aliases (`lemniscate`→`infinity`, `caduceus`→`asclepius`) that are *not* former names,
  because no release note calls them a rename.
- **Tabler** is the first pack where a style — `filled` — covers only part of the pack
  (1,056 of 5,525 names); it has 197 former names from two vendored sources and 378 brand
  logos.
- **Bootstrap Icons** is the first pack with names that can start with a digit
  (`0-circle`, `123`; 41 names) and the first where "filled" is a second, linked icon
  (701 `-fill` twins) rather than a style; it has 85 brand logos.
- **Material Symbols**, the largest pack (3,945 × 6 = 23,670 files), is the first whose
  `viewBox` does not start at `(0, 0)` (`0 -960 960 960`) and the first whose source SVG
  never declares `fill` (implicit fill); its "filled" look is a map from each of three
  families to that family's own `-fill` style, not a single style or a twin icon. It has
  no former names — the npm package has no rename history and Google's public metadata
  endpoint has no `renamed`/`removed` field to vendor one from.

Brand logos (Phosphor, Tabler, Bootstrap Icons) and brand glyphs that live inside a
non-brand category (Solar's `figma` and `file-figma`; Material's `android`, `javascript`,
`flutter`, `chromecast-2`/`chromecast-device` and others) are ordinary, searchable icons
of their pack, but they are trademarks of their respective owners: the MIT/Apache-2.0
licence covers reusing the artwork, not using the mark under the brand's own guidelines.
`NOTICE`'s own Trademarks section carries the full, pack-by-pack list; it is derived from
the brand rule the skill uses (`tools/emit/skill/brand.mjs` and the `glyphs` of
`tools/emit/skill/brand-words.json`), so the NOTICE and the skill cannot disagree.

## 3. Intermediate representation and the emitter contract

Every icon becomes one IR value: `{ pack, name, style, size, display, nodes }`, plus an
optional `origin` when a style's `viewBox` does not start at `(0, 0)` (only Material
Symbols sets this). `size` is the square grid the icon is *drawn* on; `display` is the
size it is *shown* at — the two are equal for most packs but diverge for Phosphor (256
drawn, 24 shown) and Material Symbols (960 drawn, 24 shown). Every emitter reads
`displaySize(ir)` rather than inferring a size from the viewBox, and `pack.sizeOf(style)`
returns both numbers. Introducing `display`, and later `origin`, added optional keys
without changing any key the first six packs already relied on — IR values for packs that
don't use a capability are byte-for-byte what they were before that capability existed.

An emitter — `tools/emit/apple.mjs`, `android.mjs`, `web.mjs`, `skill.mjs` — declares which
optional capabilities it understands by listing them in
`export const supports = ['identifierStems', 'styleSizes', ...]`. `tools/cli.mjs` computes
what a pack actually *needs* (`packNeeds(pack)`, e.g. `fillOnly` for a pack with no stroke
style at all, `partialCoverage` for a pack with a style that doesn't cover every icon) and
refuses to generate for a target whose emitter doesn't support something that pack needs.
This is how a new pack capability is added once, in one emitter at a time, instead of
every emitter needing to understand every pack from day one.

Running `node tools/cli.mjs gen` a second time with no source changes writes zero files
at every target — the whole pipeline is idempotent, which is also how a documentation-only
change (this file, for instance) is confirmed to have touched nothing generated.

## 4. Naming rules

A pack's canonical name is upstream's own kebab-case name (`cart-large-2`, `map-pin`); it
is the only key for an icon inside its pack. Names can repeat between packs (`heart`
exists in six of the seven packs) with different artwork — callers always pick a pack
first. Every platform's identifier is built from that one canonical name by one shared set
of functions in `tools/lib/naming.mjs`, so the same name produces a consistent shape
everywhere:

| Platform | `heart` (Solar `bold`) | `cart-large-2` (Solar `linear`) |
|---|---|---|
| Swift | `.heart` + `.bold` | `.cartLarge2` + `.linear` |
| Android drawable | `solar_heart_bold` | `solar_cart_large_2_linear` |
| Compose | `SolarIcons.Bold.Heart` | `SolarIcons.Linear.CartLarge2` |
| React | `HeartBold` | `CartLarge2Linear` |
| Web data | `heartBold` | `cartLarge2Linear` |

(`cart-large-2` is the example the generator's own tests call out by name — it is also the
one used throughout the Apple, Android and web sections below, and in the skill's own
examples.) Five Swift-keyword-colliding names (`repeat`, `case`, `import`, `export`,
`subscript`) need no special handling: Swift lets a keyword be used as an identifier with
backticks, and the generator already emits that form.

**The one loosened naming rule: digit-leading names.** Bootstrap Icons is the first pack
whose upstream names can start with a digit (`0-circle`, `123`, `1-square-fill`; 41 such
names; Material Symbols later has 67 more of its own, `3d-rotation`, `10k`). No
programming-language identifier (Swift case, Kotlin property, JS/TS export) may start
with a digit, so `digitSafe(id)` in `tools/lib/naming.mjs` prefixes exactly those
identifiers with `_` — and nothing else: resource names, file names and sprite ids are not
identifiers of a programming language, so they keep the plain kebab name unchanged.

| | `0-circle` | `3d-rotation` (Material) |
|---|---|---|
| Swift case | `._0Circle` | `._3dRotation` |
| Kotlin property | `BootstrapIcons._0Circle` | `MaterialSymbols.Outlined._3dRotation` |
| Android resource (unchanged) | `@drawable/bootstrap_0_circle` | `@drawable/material_3d_rotation_outlined` |
| Web export | `_0CircleIcon` | `_3dRotationOutlined` |
| Web deep import / SVG file (unchanged) | `icons/0-circle`, `svg/0-circle.svg` | `svg/outlined/3d-rotation.svg` |

This single function is reused, unmodified, for Material Symbols' digit-leading names —
the rule needs no pack-specific code.

**Non-default identifier stems.** By default a pack's public Swift/Compose type is named
`<Pack>Icon`/`<Pack>Icons` (e.g. `SolarIcon`/`SolarIcons`). `pack.json` can override all
three related names — the enum/union stem, the module/product stem, and the argument
label/factory-function name — with an `identifiers` block:

```json
"identifiers": { "collection": "Heroicons", "icon": "Heroicon", "label": "heroicon" }
```

Heroicons and Material Symbols are the two packs that use this: the default would have
produced the doubled, un-idiomatic `HeroiconsIcon`/`HeroiconsIcons` and
`MaterialSymbolsIcon`, instead of the `Heroicon`/`Heroicons` and `MaterialSymbol`/
`MaterialSymbols` upstream itself uses. Anything keyed by the pack **id** (Gradle module
names, the drawable prefix, the npm package name, `--pack`) never changes — only the
Swift/Compose-facing names do.

**Hard cases in how "a filled look" is named**, one per pack that introduced it — each is a
declared shape in `pack.json` → `looks`, never a hard-coded pack id in the engine:

- **Tabler's partially-covered `filled` style** (`"coverage": "partial"` on the style
  itself, 1,056/5,525 icons). This is a style with missing coverage, not a different kind
  of look: Apple models it as two separate enums (`TablerIcon`, `TablerFilledIcon`) so a
  missing icon is a compile error, not a blank image; Android and the web simply have no
  file/export for a missing combination.
- **Bootstrap Icons' `-fill` twin** (`looks: { filled: { twin: true } }`): the filled form
  is a *second, ordinary icon* of the pack (`heart` / `heart-fill`), linked only by name
  (suffix `X-fill` or infix `A-fill-B`) and resolved by `twinBase`/`twinPairs` in the
  adapter — not a style, and not represented by any special type on any platform. An
  explicit exception list (`LEGACY_FILLS`) names the 3 icons that have both a `-fill`
  suffix and an infix form where only the infix one is the real twin
  (`person-check-fill` is an older drawing of `person-check`, not its twin — the real twin
  is `person-fill-check`).
- **Material Symbols' per-family `-fill`** (`looks: { filled: { family: {...},
  default: "outlined-fill" } } }`): three independent families (`outlined`, `rounded`,
  `sharp`), each with its own `-fill` sibling; every icon has all six, so this is modelled
  as one style enum with six constants, not two linked enums like Tabler's. Material is
  also the only pack where "outline" is itself a valid look word on the *un*-filled side
  (`looks.outline`), because its base styles (`outlined`/`rounded`/`sharp`) are themselves
  a meaningful word choice, unlike Tabler's single `outline` style.
- **Heroicons' four display sizes** (24/24/20/16, one per style) are the first case of a
  display size that varies *between* styles of the same pack rather than between the
  drawing grid and the display size of one style (that is Phosphor's case, section 5/6/7).

## 5. Apple design

One SwiftPM package, `IconKit` (iOS 15+ / macOS 12+), `Package.swift` committed at the
repo root because SwiftPM requires it there. A pack with more than one style gets one
SwiftPM product per style plus a `<Pack>IconsCore` product the style products re-export;
a single-style pack (Lucide, Bootstrap Icons) has one product and no core, because there
is no second style to share code with:

```
SolarIconsBold  SolarIconsBoldDuotone  SolarIconsBroken  SolarIconsLineDuotone
SolarIconsLinear  SolarIconsOutline                              (+ SolarIconsCore)
LucideIcons
HeroiconsOutline  HeroiconsSolid  HeroiconsMini  HeroiconsMicro   (+ HeroiconsCore)
PhosphorIconsThin  PhosphorIconsLight  PhosphorIconsRegular
PhosphorIconsBold  PhosphorIconsFill  PhosphorIconsDuotone        (+ PhosphorIconsCore)
TablerIconsOutline  TablerIconsFilled                             (+ TablerIconsCore)
BootstrapIcons
MaterialSymbolsOutlined  MaterialSymbolsOutlinedFill
MaterialSymbolsRounded   MaterialSymbolsRoundedFill
MaterialSymbolsSharp     MaterialSymbolsSharpFill                 (+ MaterialSymbolsCore)
```

Each product holds an Asset Catalog of template-rendering SVGs (so tint colour comes free,
no `.renderingMode(.template)` needed) plus the generated enum and API:

```swift
import SolarIconsLinear   // re-exports SolarIconsCore

Image(solar: .heart, .linear).foregroundStyle(.pink)
Image(solar: .cartLarge2, .bold, label: Text("Cart"))     // custom accessibility label
Image(decorativeSolar: .cartLarge2, .bold)                // hidden from VoiceOver
Label("Cart", solar: .cartLarge2, .bold)
UIImage.solar(.heart, .linear)   /   NSImage.solar(.heart, .linear)
```

`.linear` only exists once `SolarIconsLinear` is imported, so using an unlinked style is a
compile error, not a blank image at runtime; every enum case is backed by an asset in every
style, enforced by a test. A single-style pack drops the style parameter everywhere
(`Image(lucide: .mapPin)`, `Image(bootstrap: .heart)`): there is nothing to choose.

**Colour and duotone.** Assets are template images, tinted at the call site. Solar's two
duotone styles (`bold-duotone`, `line-duotone`) bake a secondary layer at 50% opacity;
Phosphor's `duotone` style does the same at 20% — both are a fixed look baked into the
asset, not two colours an app can set independently (section 1).

**ViewBox handling.** Every SVG keeps the grid it was actually drawn on. Phosphor's assets
carry `width="24" height="24" viewBox="0 0 256 256"` — the display size is the frame, the
coordinates inside are untouched. Material Symbols keeps its upstream origin verbatim,
`viewBox="0 -960 960 960"`, with the same 24pt intrinsic size as every other pack; Apple
needs no coordinate translation because SVG (unlike `VectorDrawable`/`ImageVector`) has no
requirement that a viewport start at `(0, 0)`.

**Accessibility.** Three forms, identical across every pack: `Image(pack: icon, style)`
(auto-generated label from the name), the same initializer with a `label: Text(...)`
override, and `Image(decorativePack: icon, style)` for an icon sitting next to text that is
already the label. `Label(_:pack:_:)` always uses the decorative form, because the label's
title is already the accessible text. A fourth form exists only for Tabler's partial
style: `Image(tabler: icon, filled: Bool)` toggles outline/filled from a plain `Bool`.

**Tabler's partial coverage is the one case needing two separate enums.** `TablerIcon`
(5,525 cases, style `outline`) and `TablerFilledIcon` (1,056 cases, style `filled`) are
different types with different style types, so the compiler itself rejects an icon that
has no `filled` form — there is no runtime check to get wrong. `TablerIconsFilled` depends
on `TablerIconsOutline` (the only pair of Apple products that depend on each other),
because the `Bool` toggle needs the outline asset for the "off" state; linking `Filled`
therefore always pulls in `Outline`'s Asset Catalog too. A toggle written as a ternary on
the style parameter (`isOn ? .filled : .outline`) does not compile — `TablerIconStyle` and
`TablerFilledIconStyle` are unrelated types with no common type for the conditional
expression to have — which is exactly why the `Bool`-typed overload exists.

**Material Symbols needs no second enum.** All six styles cover every icon, so
`MaterialSymbolStyle` is one type with six constants, and the ternary that doesn't compile
for Tabler works here as ordinary Swift:

```swift
Image(materialSymbol: .home, isSelected ? .outlinedFill : .outlined)
```

**Bootstrap Icons' twin needs no special type either.** `heart` and `heartFill` are two
plain cases of the same `BootstrapIcon` enum; there is no `BootstrapFilledIcon` and no
generated toggle helper, because a twin is not a missing style the compiler needs to
guard — it is just two icons an app chooses between by hand. `info <name> --pack bootstrap`
is how an agent checks whether a twin exists before writing that logic.

## 6. Android design

minSdk 24. Every style of a multi-style pack is a separate Gradle module, both as a
`VectorDrawable` artifact and as a Jetpack Compose `ImageVector` artifact; a single-style
pack (Lucide, Bootstrap Icons) has exactly the two modules, no per-style suffix, and no
core module:

```
<group>:solar-drawable-bold      <group>:solar-compose-bold      (+ solar-compose-core)
<group>:lucide-drawable          <group>:lucide-compose
<group>:heroicons-drawable-outline  <group>:heroicons-compose-outline  (+ heroicons-compose-core)
<group>:phosphor-drawable-regular  <group>:phosphor-compose-regular   (+ phosphor-compose-core)
<group>:tabler-drawable-outline  <group>:tabler-compose-outline  (+ tabler-compose-core)
<group>:tabler-drawable-filled   <group>:tabler-compose-filled
<group>:bootstrap-drawable       <group>:bootstrap-compose
<group>:material-drawable-outlined  <group>:material-compose-outlined  (+ material-compose-core)
```

(13 Material modules in all: 6 styles × 2 artifact kinds, plus core — the same shape as
Solar and Phosphor, just with six styles instead of six.)

```kotlin
Icon(imageVector = SolarIcons.Bold.Heart, contentDescription = "Cart", tint = MaterialTheme.colorScheme.primary)
```

No platform exposes a string→icon lookup API: every reference is a static
drawable/`ImageVector` reference, so R8/the linker keeps only the icons an app actually
uses. VectorDrawable and Compose have no per-group opacity, so a duotone secondary layer
is baked per-leaf as `fillAlpha`/`strokeAlpha`; the generator checks real pixel overlap
before doing this (seven Solar duotone icons whose secondary shapes overlap themselves
need their paths merged so the overlap doesn't render twice as dark — Phosphor's 1,510
duotone icons have no such overlap and need no merging).

**Material Symbols' origin compensation.** VectorDrawable and Compose viewports must start
at `(0, 0)`, unlike SVG, so Android is the one platform that has to compensate for
Material's `viewBox="0 -960 960 960"`: every path is wrapped in one group translated by
the origin, inverted (`android:translateY="960"` / `addGroup(translationY = 960f)`), with
the viewport declared as `960 x 960` and the displayed size still 24dp. Because the source
never declares `fill`, the generator writes it explicitly (`fill="#FF000000"` /
`SolidColor(Color.Black)`) and lets the call site tint it, rather than treating implicit
fill as an Android-specific special case.

**Build cost.** Building all 13 Material modules needs more heap than any pack before it:
`gradle.properties` sets both the Gradle daemon and the Kotlin compile daemon to 8 GB
(the 4 GB default fails with "GC overhead limit exceeded"/"Java heap space" once six
Compose modules compile in parallel). A clean
`./gradlew clean buildLibraries publishLibraries :sample:assembleGalleryDebug
:sample:assembleMinimalRelease --no-build-cache` takes about 13 minutes 43–47 seconds
(4,735–4,740 tasks, measured on an 11-core/36 GB machine), with peak RSS around 6.6–8.1 GB
for the Gradle daemon and 4.9–5.6 GB for the Kotlin daemon. Keep at least 10 GB free before
a clean build; `*/build` holds about 5.5 GB afterwards, 2.0 GB of it the 13 Material
modules. `:sample:assembleGalleryRelease` (R8 across all seven packs) is not needed by any
test or by the skill and takes about 28 minutes on its own — only run it to confirm shrink
behaviour by hand. Full detail, including two runs that were externally interrupted rather
than failed by the build itself, is in `android/README.md`.

Renaming the Maven group (`icons.config.json` → `mavenGroup`) requires hand-editing the
sample app's own hard-coded imports; see `android/README.md`.

## 7. Web design

One npm package per pack (`@<scope>/icons-<pack>`), ESM-only, `sideEffects: false`, with
TypeScript types and React as an optional peer dependency, all sharing one small runtime
(`toSvg`, `toElement`):

| Import path | Solar | Lucide | Material Symbols |
|---|---|---|---|
| one icon's data | `.../bold/heart` | `.../icons/map-pin` (no style folder) | `.../outlined/favorite` |
| barrel | `.../bold` → `heartBold` | `.../icons` → `mapPinIcon` | `.../outlined` → `FavoriteOutlined` |
| runtime | `.../` → `toSvg`, `toElement` | same | same |
| React component | `.../react/bold/heart` | `.../react/icons/map-pin` | `.../react/outlined/favorite` |
| plain SVG file | `.../svg/bold/heart.svg` | `.../svg/map-pin.svg` | `.../svg/outlined/favorite.svg` |
| sprite | `.../sprite/bold.svg` | `.../sprite.svg` | `.../sprite/outlined.svg` |

```tsx
import { HeartBold } from '@<scope>/icons-solar/react/bold'
import { MapPinIcon } from '@<scope>/icons-lucide/react/icons'   // "Icon" suffix is mandatory

<HeartBold />
<MapPinIcon size={20} color="#e11d48" strokeWidth={2} />
```

Lucide's and Bootstrap Icons' React exports always carry an `Icon` suffix
(`MapPinIcon`, `HeartFillIcon`) because both packs have icons named after common JS
identifiers or keywords (`map`, `image`, `link`, `delete`, `package`); packs whose barrel
already carries a style suffix (`HeartBold`) don't need it.

**`strokeWidth` only exists where a stroke style exists.** A pack whose every style is
`kind: "fill"` (Phosphor, Bootstrap Icons, Material Symbols) declares the generic
capability `fillOnly`; its `IconProps`/`RenderOptions` type omits `strokeWidth`,
`secondaryColor` and `secondaryOpacity` entirely rather than including them with no
effect. Heroicons and Tabler keep `strokeWidth` in their types because they have at least
one stroke style, even though it has no effect on their fill styles (`solid`/`mini`/
`micro`, `filled`).

**Tree-shaking** comes from the same static-import discipline as the other platforms:
nothing is looked up by a runtime string, so a bundler only keeps the icons actually
imported.

**Sizes.** Components render at a style's display size by default (no `size` prop needed):
24 for most styles, 20/16 for Heroicons' `mini`/`micro`, 16 for Bootstrap Icons, 24 for
Phosphor and Material Symbols even though they're drawn on 256 and 960 respectively.
Material's runtime constant for `viewBox` is `"0 -960 960 960"`, not the `"0 0 24 24"`
every other pack uses — applied to the data, `toSvg`, the sprite and the React component
alike, not just the raw SVG file.

**Package size.** `@<scope>/icons-material` has 71,053 files (9.5 MB compressed, 54.2 MB
uncompressed via `npm pack --dry-run`) — about 2.3× Solar's file count — because 23,670
icon×style combinations are multiplied across three targets (data, `toSvg`/sprite, React)
under the same export-map shape every other pack uses. Splitting the package by family, or
dropping the loose `svg/` files, were both considered and not done: the package keeps the
export-map shape every other pack follows rather than drifting from it on its own, and
says so plainly in its own README.

Tabler's `filled` barrel/type only contains the 1,056 names that actually have a filled
form (`TablerIconFilledName` is a 1,056-member union, not 5,525); a missing name fails at
bundle time on a deep import and at `tsc` time through the type.

## 8. The AI skill

`skills/icon-kit/` is generated, installed by copying it into a project (or
`npx skills add <owner>/<repo> --skill icon-kit`) — not published separately:

```
skills/icon-kit/
  SKILL.md                 required workflow + when to activate (step 1: choose a pack)
  LICENSE                   this repository's own LICENSE, copied in so a folder copied
                            out on its own (plugin, `npx skills`, manual copy) still
                            carries the MIT notice `SKILL.md`'s `license:` front matter
                            points at
  NOTICE                    licence/credit text, same content as every package's NOTICE
  scripts/icons.mjs         offline CLI, no dependency beyond Node
  catalog/<pack>.json       name, category, tags, aliases, use cases, former names, vi glossary
  references/ios.md, android.md, web.md, styles.md, attribution.md
```

```
icons.mjs packs                                                         # list packs, counts, licences, brand logos
icons.mjs search "shopping cart" [--pack solar] [--style bold] [--platform swiftui]
icons.mjs get cart-large-2 --pack solar --style bold --platform compose
icons.mjs verify heart cart-large-2 --pack solar       # exit 1 on any name that is missing, renamed, or an alias
icons.mjs info <name> --pack <id>   |   icons.mjs attribution --pack <id>
```

**Short intent is the supported path.** `SKILL.md` tells an agent to search a short
intent (1–3 words, matching the user's own language and diacritics) before trying a full
sentence. A query of this shape is covered by a generated property-test matrix for every
configured pack (`tools/test/search-short.test.mjs`): verbs crossed with objects, objects
crossed with status words, objects crossed with an "off"/disabled variant, and the pack's
own ambiguous words — so a new pack is covered automatically, with no new test code. A
full sentence is still read, by a small set of shared rules (strip a request frame like
"give me an icon for", read a verb-plus-object as an action on an object, read a negation
as a crossed-out variant, split a handful of Vietnamese separable verbs) rather than a
language model — and a sentence that is only answered through a bare object noun is never
reported at `high` confidence.

**Confidence levels and what each promises.**

- `high` — take the first result as-is, except when the request names a specific
  gesture/variant the top result doesn't draw.
- `medium` — read the short note and the next couple of results before picking; the top
  result can still be wrong for a reason the note usually names (an ambiguous word, a
  corrected typo, a style the icon doesn't have).
- `low` / `none` — not confident enough to use without checking by hand; try a different
  word for the same thing, up to a small number of attempts, before telling the user no
  icon fits.

**Data before rules.** Nearly every fact the engine uses is a data file, not a branch in
the code, and the same engine file (`tools/emit/skill/icons.mjs.tpl`) runs for every pack:

| File | What it is for |
|---|---|
| `synonyms.json` | shared intent keys (English/Vietnamese phrase → extra English search terms), not tied to any pack |
| `preferred/<pack>.json` | which icon(s) of *this* pack answer each `synonyms.json` key, in order; `[]` means "this pack has none" |
| `glossary/<pack>.<lang>.json` | per-icon vocabulary for one pack and language (optional, doesn't need full coverage) |
| `misleading.json` | icons whose name is a common UI intent but whose artwork means something else (e.g. Lucide `delete`, a backspace key, not trash) |
| `ambiguous.json` | words with more than one real meaning (`report`, `pin`, `block`) that alone never reach `high` |
| `differs.json` | a one-line note on each near-twin pair of names whose artwork actually differs (`volume-mute`/`volume-off`) |
| `inflection.json` | verb forms (`booked`, `shipped`) that must not fall back to a same-named noun icon that means something unrelated |
| `vi-spellings.json` | every valid accented spelling of a Vietnamese key, so a typed-with-diacritics word only matches through a stored spelling |
| `empty-reviewed.json` | the recorded reason a `preferred/<pack>.json` key is `[]` even though the pack has an icon whose *name* matches |

`node tools/cli.mjs lint-search --pack <id>` is a review aid (never fails the build) that
flags all of the above for a human to re-check: preferred keys that collide with another
icon's glossary phrase, a key that equals an icon's own name but doesn't list that icon
first, every `misleading.json` entry, and any empty preferred key without a recorded
reason.

**Every rule has a generated property test that fails under mutation.** Rules are proven
by generating every relevant query across every configured pack and asserting an
invariant (e.g. "a negated object never returns the crossed-out variant below `low`"),
not by hand-picking a handful of example sentences; each such test file has at least one
commit showing it catches a deliberately broken version of the rule it checks
(`tools/test/search-short.test.mjs`, `search-honesty.test.mjs`, and several
`search-roundN.test.mjs` files, one per batch of rules).

**A regression gate.** Before any change to the search engine or its data, the current
engine is run over tens of thousands of queries (every preferred key and every icon name
of every pack, plus the frozen queries from past blind evaluations) and the result is
snapshotted; the same run after the change is diffed against it, so a change that was
meant to fix one case but silently changed an unrelated one is caught before it ships.

**Vietnamese support.** A word typed with diacritics only matches through a stored,
accented spelling (`vi-spellings.json`) — it never silently falls back to whatever
diacritic-stripped key happens to collide with it. Some diacritic-stripped forms are
genuinely ambiguous between two different accented words (`tim`, typed without diacritics,
could be `tim` "heart" or `tìm` "search"); the engine shows the best row for each reading
and caps the result at `medium`, with a one-line note explaining both readings, rather
than guessing one.

## 9. Verification

The generator and search engine are covered by 903 tests
(`node --test "tools/test/*.test.mjs"`), covering: IR parsing for every icon of every pack
against `node tools/cli.mjs check`'s own counts; naming collisions within and across packs;
former-name/alias resolution; every generated identifier existing and matching an asset;
Tabler's partial-coverage enum containing exactly 1,056 cases with no case for a missing
combination; and the generated search-engine rules described in section 8.

A handful of consumer-style tests are opt-in, because they build a real, disposable
project rather than just reading generated files: `ICONKIT_SWIFT=1` compiles a tiny
consumer package against each pack's printed snippets; `ICONKIT_ANDROID_CONSUMER=1` and
`ICONKIT_WEB_CONSUMER=1` do the same for a Gradle and an npm consumer. All three write their
scratch build output under a test-local temp directory that is always removed, even on
failure.

Render parity is checked at two layers, both by rasterizing two sides and counting a pixel
as differing only once its alpha channel is off by more than a stated tolerance
(`tools/test/helpers/render.mjs`). First, for every pack, the IR itself is checked once
against the real upstream SVG, exhaustively (`tools/test/ir.test.mjs`): at a tolerance of
8, no icon may have more than a handful of differing pixels, and none at all beyond a
tolerance of 16; the only icons allowed any difference are ones whose upstream file wraps
the artwork in a now-dropped, no-op clip path (a pack with none of those, such as Lucide,
is held to 0 differing pixels everywhere). Second, each platform's own emitter output is
checked against a reference, per pack and target: on the web, Phosphor, Tabler, Bootstrap
Icons and Material Symbols are checked directly against the upstream file at an exact pixel
match (tolerance 0), and Lucide and Heroicons at a tolerance of 8 with 0 pixels allowed over
it; Solar's web output is checked the same way, at a tolerance of 8, but against the IR's
own serialization rather than the raw upstream file a second time (the IR itself was already
checked against upstream in the first layer). Android's VectorDrawable/Compose output is
checked directly against the upstream file, at a tolerance of 8 with 0 pixels allowed over
it, for Lucide, Heroicons, Phosphor, Tabler, Bootstrap Icons and Material Symbols; Solar has
no such check on Android. Apple's own per-pack check compares every style's output directly
against the upstream file too, sampling a subset for Solar, Phosphor, Tabler and Material
Symbols and running exhaustively for Lucide, Heroicons and Bootstrap Icons; it allows a
tolerance of 16, with up to 6 differing pixels tolerated per icon, except the two
single-style packs, Lucide and Bootstrap Icons, which must have none. For Material
Symbols specifically, all 23,670 icon×style combinations are checked exhaustively, not
sampled, at the emitter layer on Android and on the web. A deliberately-wrong translation is
used as a negative control to confirm the check itself would catch a real mistake.

**Blind end-to-end search evaluations**, each run by an agent that reads only `SKILL.md`
(not this document or the source) and picks icons for a fixed set of UI requests through
the CLI, scored against an answer key frozen before the run:

| Evaluation | Score |
|---|---|
| Four single-style/early packs (Heroicons, Lucide, Solar, Phosphor; 20 requests each) | 79/80 |
| Tabler (64 Tabler + 16 cross-check requests) | 76/80 as keyed |
| Bootstrap Icons (60 Bootstrap Icons + 20 cross-check requests) | 80/80 |
| Material Symbols (62 Material + 18 cross-check requests) | 77/80 as keyed |

The Bootstrap Icons and Material Symbols scores were measured before later rounds of
search-data fixes and have not been re-measured since — later fixes address specific
misses the evaluation found, but no fresh blind run has confirmed the fixed engine's score.

## 10. Known limits

Stated plainly rather than implied:

- **Not verified on a physical device.** Every build, run, and screenshot is from an iOS
  Simulator, an Android emulator, or the development machine itself — never a real
  iPhone/iPad/Android device.
- **Not verified on an older OS than the one used to build.** iOS 15 / macOS 12 /
  minSdk 24 are the declared minimums; nothing has actually been run on a simulator or
  emulator image that old.
- **Not verified in a browser other than Chrome.** The web test suite drives a real
  Chrome only; Safari, Firefox and other engines have not been tried.
- **VoiceOver/TalkBack speech is not verified.** Tests check that
  `accessibilityLabel`/`contentDescription` strings are correct, as strings — no one has
  listened to a screen reader actually speak them.
- **Nothing is published to npm or Maven Central.** See section 1 and the consumption
  notes in each platform's README. SwiftPM is already configured to resolve the Git URL directly
  (`published.swift` in `icons.config.json`); npm and Maven are reached from a local
  clone, a local Maven repo, or `npm pack` until their own `published` switches turn true.
- **The `@<scope>/icons-material` npm package has 71,053 files** (section 7) — the largest
  package this project produces, by a wide margin, and deliberately not split further yet.
- **Known search leftovers:** a diacritic-stripped word that is genuinely ambiguous
  between two accented Vietnamese words (e.g. `tim`, section 8) is capped at `medium` with
  both readings shown rather than resolved; a sentence long enough to count as a "long
  request" is answered, but never above `medium`, even when the short-intent form of the
  same request would be `high`.
- **`SKILL.md`'s front-matter `description` is near the format's 1,024-character limit**
  with seven packs listed by name. An eighth pack will need a shorter way to list packs
  (for example, pointing to the `packs` command instead of naming every pack) before it fits.

## 11. Decisions and their reasons

1. **Names, scope and version live in one config file** (`icons.config.json`): the npm
   scope, Maven group, Swift package name, skill name and version are read from there by
   every emitter, so renaming the project is one edit plus `pnpm gen` (except the
   hand-written Android sample, which needs a manual import fix — `android/README.md`).
2. **One minimum OS/SDK version for every pack** (iOS 15 / macOS 12 / minSdk 24): no pack
   raises or lowers this baseline.
3. **Apple assets are committed to git** because SwiftPM requires it; Android and web
   output is generated at build time and is not committed. SwiftPM is already configured
   to resolve the Git URL directly once `published.swift` is true; npm and Maven are not
   published yet (section 10), so their consumption is documented for a local clone instead.
4. **Two-colour duotone is deferred past v1** (section 1): it would increase asset size for
   the only two packs that have duotone (Solar, Phosphor) for a feature nothing currently
   needs.
5. **`icons.config.json` → `packs` is the single source of truth for "which packs exist."**
   The skill and the shared parts of the Android sample are always generated for every
   pack listed there, regardless of what a single `--pack` invocation of `gen` asked for —
   so generating for one pack can never accidentally drop another pack from the skill.
6. **Upstream data is never guessed** (section 2): a pack's `metadata.json` separates
   vendored `upstream` data from `authored` data written by this project, and geometry
   matching only confirms a rename upstream's own data already states — it never
   discovers one on its own.
7. **A style not covering every icon of a pack is a generator capability, not a
   Tabler-specific exception.** `"coverage": "partial"` and the matching `pack.has`/
   `namesIn`/`stylesOf` API work the same way for every pack (trivially "always full" for
   packs that don't need it); a future pack with a partial style reuses this with no new
   concept.
8. **A pack's "filled" look is declared data (`pack.json` → `looks`), not a hard-coded
   table of pack ids in the engine.** Each pack states its own shape — a style, a twin, or
   a per-family map — and the engine reads whichever shape is declared; a pack that
   declares no `looks` (Lucide) simply has no filled look, with no exception list needed.
9. **Digit-leading names are handled by one shared function** (`digitSafe`, section 4),
   reused unmodified by Material Symbols after being introduced for Bootstrap Icons.
10. **A non-zero `viewBox` origin is an optional IR key, not a branch for one pack.**
    `ir.origin` only appears when it isn't `(0, 0)`, so the first six packs' IR is
    unchanged; each platform decides independently whether it needs to compensate (Apple
    and the web keep the `viewBox` as-is; Android wraps the path in a translated group).

**Why Remix Icon and Font Awesome are not among the seven packs:** no decision record in
this project states a reason for leaving either one out. Searching the repository finds
no note that either was considered and rejected for a specific reason — only one unrelated
example line in `SKILL.md` ("if the project already uses Font Awesome, follow its
conventions instead"), which is advice about an existing project, not a statement about
this project's own pack list. The seven packs implemented are the seven the original plan
named; no further pack is currently planned.

## 12. Adding a pack

In outline (full detail, including every optional adapter hook, is in the root
`README.md`, in its "adding a new icon pack" section):

1. Add `packs/<id>/pack.json`: the pinned source and hash, its style list (grid, optional
   per-style display size, optional `"coverage": "partial"`), its licence shape
   (section 2), and any of the optional capability flags from sections 2–4 the pack
   actually needs (`identifiers`, `looks`, `viewBoxOrigin`, `size`).
2. Write `tools/packs/<id>.mjs` with `readIcons` and `svgPath`; add only the optional hooks
   the pack's source actually requires (section 2).
3. Add the id to `packs` in `icons.config.json`, then run `pnpm check` and `pnpm gen`.
4. Add `tools/emit/skill/preferred/<id>.json` (every `synonyms.json` key answered, or
   `[]`) and, optionally, a `glossary/<id>.<lang>.json`; run
   `node tools/cli.mjs lint-search --pack <id>` to self-review before shipping.

The generator rejects any SVG structure it doesn't already understand, so a sufficiently
different new pack may need `tools/lib/ir.mjs` extended first — which is itself normal:
every capability in sections 2–4 was added exactly this way, one pack at a time.

## 13. Repository layout

```
icons.config.json          packs, names, swiftPackage, version, minimum OS versions
packs/<id>/pack.json        pinned source, styles, licence, capability flags
packs/<id>/metadata.json    vendored upstream data (category/tag/alias/rename history),
                            where the npm package doesn't ship enough on its own
tools/                      the generator and its tests (Node, ESM)
tools/cli.mjs               entry point: gen | check | lint-search
tools/lib/                  IR, naming, pack loading, licence/NOTICE text — shared code
tools/packs/<id>.mjs        per-pack source adapter
tools/emit/apple.mjs        Apple emitter (this document, section 5)
tools/emit/android.mjs      Android emitter (section 6)
tools/emit/web.mjs          web emitter (section 7)
tools/emit/skill.mjs        skill emitter (section 8)
tools/emit/skill/           skill's static templates and per-pack search data files
tools/test/                 903 tests, including generated property-test matrices
Package.swift               SwiftPM manifest (repo root, required by SwiftPM)
apple/Sources/              generated Swift targets (committed; SwiftPM needs them)
apple/Tests/                hand-written Swift tests (not generated)
android/                    Gradle project: per-pack drawable/Compose modules, sample app
web/icons-<pack>/            one npm package per pack (dist/ generated, not committed)
skills/icon-kit/             the generated AI skill (section 8)
samples/apple/, samples/web/  sample apps with a pack switcher for all seven packs
                            (the Android sample lives under android/sample)
LICENSE, NOTICE             MIT for this project's own code; per-pack artwork licences
README.md                   quick-start usage for all three platforms and the skill
android/README.md           Android build cost, consumer verification, renaming notes
```
