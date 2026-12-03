# Android

Part of [IconKit](https://github.com/thuyetngocluong/IconKit) (MIT code; the icon artwork keeps each set's own licence, see the repository `NOTICE`).

Icon packs (Solar, Lucide, Heroicons, Phosphor, Tabler, Bootstrap Icons, Material Symbols) for Android in two delivery mechanisms. Solar has six styles and one Gradle module per
style, so an app only pays for the styles it uses; Heroicons has four styles on the same layout (and its own sizes, below); Phosphor has six on the same layout (drawn on a 256 grid, shown at 24 dp); Lucide has one style and therefore no style anywhere in its
names. Coordinates, group, version and `minSdk` all come from [`../icons.config.json`](../icons.config.json).

| Artifact | Contents |
|---|---|
| `dev.iconkit:solar-drawable-<style>` | 1692 VectorDrawables, `res/drawable/solar_<name>_<style>.xml` |
| `dev.iconkit:solar-compose-<style>` | one Kotlin file per icon, a lazily built `ImageVector`; no Android resources; depends on `androidx.compose.ui:ui` (minimum version, no BOM) |
| `dev.iconkit:solar-compose-core` | `object SolarIcons { Bold, BoldDuotone, Broken, LineDuotone, Linear, Outline }` (generated from `pack.json`) |

Styles: `bold`, `bold-duotone`, `broken`, `line-duotone`, `linear`, `outline`. minSdk 24.

Heroicons (MIT, Tailwind Labs) is laid out like Solar, with three differences: its styles are `outline`, `solid`, `mini` and `micro`; each style has its own
design size, so `android:width/height` of a drawable and `defaultWidth/Height` of an `ImageVector` are 24 / 24 / 20 / 16 dp (the viewport is the
same number, the icon's own grid; `Icon(...)` without a `Modifier.size` therefore draws mini at 20 dp and micro at 16 dp); and the Compose object is
spelled `Heroicons` (an identifier stem of its `pack.json`), never `HeroiconsIcons`. Everything keyed by the pack id stays `heroicons`.

| Artifact | Contents |
|---|---|
| `dev.iconkit:heroicons-drawable-<style>` | 316 VectorDrawables, `res/drawable/heroicons_<name>_<style>.xml`, R class `dev.iconkit.heroicons.<style>.R` |
| `dev.iconkit:heroicons-compose-<style>` | one Kotlin file per icon in package `dev.iconkit.heroicons.compose.<style>`; same requirements as the Solar compose modules |
| `dev.iconkit:heroicons-compose-core` | `object Heroicons { Outline, Solid, Mini, Micro }` |

The 8 icons upstream deprecated are not shipped; their names are searchable in the skill and the sample gallery.

Phosphor (MIT, "Copyright (c) 2023 Phosphor Icons") is laid out like Solar: six styles, `thin`, `light`, `regular`, `bold`, `fill` and `duotone`, each its own pair of
modules. Every icon is drawn on a 256 x 256 grid and shown at 24 dp: `android:width/height` of a drawable and `defaultWidth/Height` of an `ImageVector` are
24 dp, the viewport is 256, so `Icon(...)` without a `Modifier.size` draws 24 dp in every style. All six styles are filled outlines (no stroke anywhere);
`duotone` carries its secondary layer as a path at 20% alpha painted under the primary path, and 1510 of its 1512 icons have one (`cell-signal-none` and
`wifi-none` are drawn opaque, as Solar's two equivalents are).

| Artifact | Contents |
|---|---|
| `dev.iconkit:phosphor-drawable-<style>` | 1512 VectorDrawables, `res/drawable/phosphor_<name>_<style>.xml`, R class `dev.iconkit.phosphor.<style>.R` |
| `dev.iconkit:phosphor-compose-<style>` | one Kotlin file per icon in package `dev.iconkit.phosphor.compose.<style>`; same requirements as the Solar compose modules |
| `dev.iconkit:phosphor-compose-core` | `object PhosphorIcons { Thin, Light, Regular, Bold, Fill, Duotone }` |

The 19 former names (18 upstream aliases and `pedestrian`) are not shipped; they are searchable in the skill and the sample gallery. The ~78 brand logos
(`*-logo`) are drawings under the MIT licence; the brands' trademarks stay with their owners.

Tabler (MIT, "Copyright (c) 2020-2026 Paweł Kuna") has two styles on the Solar layout: `outline` (5525 icons, stroke width 2, round caps and joins; 68 shapes are
filled and stroked, so both paints are kept; the arc of `brand-parsinta` has a constant alpha of 0.5, written as `strokeAlpha` / `strokeAlpha =`) and `filled`
(1056 icons: a **partial style**). A combination that does not exist has no file: there is no `tabler_a_b_filled.xml` and no `TablerIcons.Filled.AB`, so a
reference to it is an unresolved reference at build time (the opt-in consumer test checks this). Both styles are 24 dp on a 24 grid.

| Artifact | Contents |
|---|---|
| `dev.iconkit:tabler-drawable-outline` | 5525 VectorDrawables, `res/drawable/tabler_<name>_outline.xml`, R class `dev.iconkit.tabler.outline.R` (AAR 2.9 MB) |
| `dev.iconkit:tabler-drawable-filled` | 1056 VectorDrawables, `tabler_<name>_filled.xml` (AAR 0.63 MB) |
| `dev.iconkit:tabler-compose-outline` / `-filled` | one Kotlin file per icon in `dev.iconkit.tabler.compose.<style>` (AAR 10.4 MB / 1.8 MB) |
| `dev.iconkit:tabler-compose-core` | `object TablerIcons { Outline, Filled }` |

Measured on this machine: the five Tabler modules (`build` and `publishReleasePublicationToLocalRepoRepository`) take 2 min 39 s with a warm Gradle daemon;
their `build/` folders hold 422 MB (compose-outline 238 MB). The 133 + 64 former names are not shipped; they are searchable in the skill and the sample gallery.

Lucide (a pack whose `pack.json` lists exactly one style) has two artifacts and no core module:

| Artifact | Contents |
|---|---|
| `dev.iconkit:lucide-drawable` | 2151 VectorDrawables, `res/drawable/lucide_<name>.xml`, R class `dev.iconkit.lucide.R` |
| `dev.iconkit:lucide-compose` | `object LucideIcons` plus one Kotlin file per icon, all in package `dev.iconkit.lucide.compose`; same requirements as the Solar compose modules |

Bootstrap Icons (MIT, "Copyright (c) 2019-2024 The Bootstrap Authors"; one style, filled shapes only, drawn on a 16 grid and shown at 16 dp) has the same two-artifact layout:

| Artifact | Contents |
|---|---|
| `dev.iconkit:bootstrap-drawable` | 2078 VectorDrawables, `res/drawable/bootstrap_<name>.xml` at 16 dp, R class `dev.iconkit.bootstrap.R` (AAR 1.2 MB) |
| `dev.iconkit:bootstrap-compose` | `object BootstrapIcons` plus one Kotlin file per icon, all in package `dev.iconkit.bootstrap.compose`, 16 dp by default (AAR 3.5 MB) |

An icon and its `-fill` twin (701 pairs) are two ordinary icons: `BootstrapIcons.Heart` / `BootstrapIcons.HeartFill`, `@drawable/bootstrap_heart` / `@drawable/bootstrap_heart_fill`;
use the outline one by default and the `-fill` one for the selected state. 41 names start with a digit: the Kotlin accessor and file get one underscore
(`BootstrapIcons._0Circle`, `import dev.iconkit.bootstrap.compose._0Circle`, file and JVM class `_0Circle` / `_0CircleKt`), the drawable does not (`@drawable/bootstrap_0_circle`;
a resource name starts with the pack prefix). 387 icons use the even-odd fill rule (`fillType="evenOdd"` / `PathFillType.EvenOdd`); `opencollective` has a constant
opacity of 0.4 (`fillAlpha`). The 11 former names are not shipped; they are searchable in the skill and the sample gallery.

Material Symbols (Apache-2.0, Google's icon set, packaged by marella as `@material-symbols/svg-400`; six styles of 3,945 icons = 23,670 drawables) is laid out like Phosphor: one pair of
modules per style plus a core. The styles are `outlined`, `outlined-fill`, `rounded`, `rounded-fill`, `sharp` and `sharp-fill`; a `-fill` style is a style of its own (the files `<name>-fill.svg`
upstream), so the module is `material-drawable-outlined-fill`, the drawable `@drawable/material_home_outlined_fill` and the Compose accessor `MaterialSymbols.OutlinedFill.Home`
(`format-color-fill` is the one icon whose name ends in `-fill`: `@drawable/material_format_color_fill_outlined`). Weight 400 only.

**This is the Material Symbols icon set drawn as static vectors, not the variable font** (no weight, grade or optical-size axis), and it is independent of
`androidx.compose.material.icons`: different group (`dev.iconkit`), different packages (`dev.iconkit.material.compose...` against `androidx.compose.material.icons...`), so both can be in one app without a clash.
Use `outlined` as the default family; `rounded` and `sharp` are the same icons with other corners (pick one family per product); use the `-fill` style of the family you chose for selected or active states.

| Artifact | Contents |
|---|---|
| `dev.iconkit:material-drawable-<style>` | 3945 VectorDrawables, `res/drawable/material_<name>_<style>.xml` (`material_home_outlined_fill`, `material_3d_rotation_outlined`), R class `dev.iconkit.material.<style without dashes>.R` (AAR 2.3 to 2.9 MB) |
| `dev.iconkit:material-compose-<style>` | one Kotlin file per icon in package `dev.iconkit.material.compose.<style without dashes>`, e.g. `import dev.iconkit.material.compose.outlinedfill.Home` (AAR 6.8 to 7.5 MB) |
| `dev.iconkit:material-compose-core` | `object MaterialSymbols { Outlined, OutlinedFill, Rounded, RoundedFill, Sharp, SharpFill }` |

The upstream files are drawn on a 960 grid and their viewBox is `0 -960 960 960`: its origin is not 0,0. A VectorDrawable or `ImageVector` viewport always starts at 0,0 and the path data is
never rewritten, so every drawable wraps its one path in `<group android:translateX="0" android:translateY="960">` (Compose: `addGroup(translationX = 0f, translationY = 960f)`), with a
`960 x 960` viewport at 24 dp. The upstream files have no `fill` attribute (SVG's default black): the drawables are filled with `#FF000000` and tinted at the use site. 67 names start
with a digit: the Kotlin accessor and file get one underscore (`MaterialSymbols.Outlined._3dRotation`, `import dev.iconkit.material.compose.outlined._3dRotation`, file and JVM class `_3dRotation` /
`_3dRotationKt`), the drawable does not (`@drawable/material_3d_rotation_outlined`). The package has no rename history, so there are no former names. Measured on this machine (36 GB, 11 cores): the 13 Material modules'
`build/` folders hold 2.06 GB (drawables 98 to 120 MB each, Compose 203 to 275 MB each); building them needs a Kotlin daemon heap of 8 GB because the six Compose modules compile in parallel
(`kotlin.daemon.jvmargs` in `gradle.properties`; the 4 GB it inherited ran out of memory), and linking the sample needs 8 GB in the Gradle daemon (`org.gradle.jvmargs`).

**What a developer needs to know about build cost** (same machine; the numbers are measurements, not promises):

- Heaps: `gradle.properties` sets 8 GB for the Gradle daemon and 8 GB for the Kotlin compile daemon, and nothing else was needed (no worker limit, no metaspace limit). Peak RSS in two clean runs of the full command below: Gradle daemon 6.6 GB and 8.1 GB, Kotlin daemon 4.9 GB and 5.6 GB, both together at most 9.2 GB (sampled every 5 s). The Gradle daemon's RSS reaches its 8 GB heap setting, so do not lower it; the 4 GB defaults failed with "GC overhead limit exceeded" (Kotlin) and "Java heap space" (Gradle). Plan for about 10 GB of RAM taken by the two daemons during a clean build; free memory never fell below 34 percent on a 36 GB machine.
- Clean build, one command: `./gradlew --stop; ./gradlew clean buildLibraries publishLibraries :sample:assembleGalleryDebug :sample:assembleMinimalRelease --no-build-cache` took 13 min 43 s and 13 min 47 s (4,735 and 4,740 tasks, two runs, both BUILD SUCCESSFUL, 11 cores). Compiling the six Material Compose modules in parallel takes about 87 s of that (measured earlier with `--rerun-tasks`). With the build cache warm, `:sample:assembleGalleryDebug :sample:assembleMinimalRelease` takes about 30 s to 1.5 min.
- `:sample:assembleGalleryRelease` (R8 over seven packs) took 28 min 17 s once, clean. Nothing in this repository needs it: the tests, the skill's Android consumer check and the build command above use `buildLibraries`, `publishLibraries`, `assembleGalleryDebug` and `assembleMinimalRelease`. Do not run it casually. To prove shrinking use the minimal flavor (`:sample:assembleMinimalRelease`, 3.7 MB, keeps only the 4 Material drawables it references out of 23,670); for day-to-day work build `:sample:assembleGalleryDebug` (93 MB).
- Disk after the clean build: 5.5 GB in all `*/build` folders, of which the 13 Material modules 2.0 GB (drawables about 100 to 120 MB each, Compose 203 to 275 MB each), `sample/build` 0.5 GB (it was 1.4 GB before the clean) and `android/build` 265 MB. `clean` frees these first. Keep 10 GB free before a clean build.
- Two earlier clean `:sample:assembleMinimalRelease --no-build-cache --rerun-tasks` runs ended with "Gradle build daemon disappeared unexpectedly" after 501 s and 374 s. Both were ended from outside, not by the build: the daemon log of one shows "Daemon vm is shutting down... terminated in response to a user interrupt" (a SIGTERM or SIGINT, at the length of the command timeout it was started with), the other was running when the session that started it was stopped, and the system log shows no jetsam or memory-pressure kill of a java process. The same settings then built clean twice. A clean build takes longer than the usual command timeouts: run it from a terminal of its own, or in the background, and make sure nothing else stops the daemons (`gradlew --stop`).

Lucide icons that Solar draws as strokes only are drawn here the same way; the 29 circles that upstream both fills and
strokes keep both paints (`fillColor` and `strokeColor` on one `<path>`, `fill` and `stroke` in one `addPath`).
The 314 old upstream names are not shipped; they are searchable in the skill and the sample gallery.
`letter-s` and `letters` differ only by letter case, so their Kotlin files are `LetterS_letter_s.kt` and
`Letters_letters.kt` with a pinned `@file:JvmName`; without that macOS would fold the two files and class files into one.

## Requirements of an app that uses the artifacts

Measured on the artifacts published by `./gradlew publishLibraries` (0.1.0): their POM / Gradle module metadata /
`aar-metadata.properties`, and throwaway consumer apps built against them. Not taken from memory.

| | `solar-drawable-<style>` (View / XML) | `solar-compose-<style>` + `solar-compose-core` (Compose) |
|---|---|---|
| minSdk | 24 | 24 |
| Dependencies | none (the AAR holds resources only; `classes.jar` has only `META-INF` licence files) | `androidx.compose.ui:ui:1.7.0` as a minimum (**no BOM, no platform** in the metadata), `kotlin-stdlib:2.2.0` |
| compileSdk | 24 declared in the AAR (`minCompileSdk=24`); a consumer with `compileSdk 33` built | what the Compose UI in the app needs: `ui` 1.7.0 declares 34, 1.8-1.9 declare 35, 1.13 declares 37. The icon AARs themselves declare 24 |
| Kotlin | not needed (a Java-only app builds, no `kotlin/` classes in its dex) | 2.1 or newer: classes carry Kotlin metadata 2.2.0 (`-language-version 2.2`); Kotlin 2.0.21 fails with "binary version of its metadata is 2.2.0" |
| AGP | `minAndroidGradlePluginVersion=1.0.0` declared; built with 8.7.3 | built with 8.7.3 |
| Compose compiler plugin | not applicable | not required by the icons (no `@Composable` code); the app's own Compose code needs it as usual |
| Bytecode | no classes | Java 11 (class file major 55), so any JDK 11+ target works |

Consumer builds that produced these numbers (debug and release with R8 + resource shrinking, all green):

- View-only: Gradle 8.9, AGP 8.7.3, JDK 17, `compileSdk 33`, `solar-drawable-linear` only. The resolved
  runtime classpath is just the drawable AAR; no Kotlin stdlib.
- Compose: Gradle 8.9, AGP 8.7.3, Kotlin 2.1.0, JDK 17, `compileSdk 34`, **Compose BOM 2024.09.00** (ui 1.7.0, material3 1.3.0),
  `solar-compose-linear`. The set of resolved `androidx.*` coordinates (119) is identical with and without the icon
  module, i.e. adding it does not move any other Compose artifact. The only change is `kotlin-stdlib` 2.1.0 -> 2.2.0
  (the module requires 2.2.0). The release APK rendered `qr-code` correctly on an API 36 emulator.
- Same, with Kotlin 2.0.21: fails (see the table).
- The other direction, a newer Compose than the one the icons were compiled against: the sample uses BOM 2026.09.00
  (ui 1.13.0), release build, rendered on an API 36 emulator (Compose and Drawable modes).

The library modules are compiled against the oldest supported versions on purpose (`composeLibMin`, `kotlinLibMin` in
`gradle/libs.versions.toml`): AndroidX keeps binary compatibility upwards, so a newer Compose or Kotlin in the app
simply wins, while compiling against a new one would force every app up to it.

## Use

Compose (a pure Compose app needs only `solar-compose-*` or `lucide-compose`):

```kotlin
implementation("dev.iconkit:solar-compose-bold:0.1.0")

import dev.iconkit.solar.compose.SolarIcons
import dev.iconkit.solar.compose.bold.Heart

Icon(SolarIcons.Bold.Heart, contentDescription = "Favourite", tint = MaterialTheme.colorScheme.primary)
```

Lucide (no style in the coordinates, packages or names):

```kotlin
implementation("dev.iconkit:lucide-compose:0.1.0")      // Compose
implementation("dev.iconkit:lucide-drawable:0.1.0")     // View / XML

import dev.iconkit.lucide.compose.LucideIcons
import dev.iconkit.lucide.compose.Heart

Icon(LucideIcons.Heart, contentDescription = "Favourite")
// XML: android:src="@drawable/lucide_heart"      View: import dev.iconkit.lucide.R as Lucide; Lucide.drawable.lucide_heart
```

Bootstrap Icons (one style, drawn at 16 dp; a name that starts with a digit gets an underscore in Kotlin only):

```kotlin
implementation("dev.iconkit:bootstrap-compose:0.1.0")      // Compose
implementation("dev.iconkit:bootstrap-drawable:0.1.0")     // View / XML

import dev.iconkit.bootstrap.compose.BootstrapIcons
import dev.iconkit.bootstrap.compose.HeartFill
import dev.iconkit.bootstrap.compose._0Circle

Icon(BootstrapIcons.HeartFill, contentDescription = "Favourite")
Icon(BootstrapIcons._0Circle, contentDescription = null)
// XML: android:src="@drawable/bootstrap_heart_fill"      View: import dev.iconkit.bootstrap.R as BootstrapR; BootstrapR.drawable.bootstrap_0_circle
```

Heroicons (four styles, each its own module and size):

```kotlin
implementation("dev.iconkit:heroicons-compose-outline:0.1.0")

import dev.iconkit.heroicons.compose.Heroicons
import dev.iconkit.heroicons.compose.outline.Heart

Icon(Heroicons.Outline.Heart, contentDescription = "Favourite")   // 24 dp by default; Heroicons.Mini is 20 dp, Heroicons.Micro 16 dp
// XML: android:src="@drawable/heroicons_heart_outline"      View: import dev.iconkit.heroicons.outline.R as HeroiconsOutline
```

Tabler (two styles; `Filled` exists only for the icons that have it):

```kotlin
implementation("dev.iconkit:tabler-compose-filled:0.1.0")

import dev.iconkit.tabler.compose.TablerIcons
import dev.iconkit.tabler.compose.filled.Heart

Icon(TablerIcons.Filled.Heart, contentDescription = "Favourite")
// XML: android:src="@drawable/tabler_heart_filled"      View: import dev.iconkit.tabler.filled.R as TablerFilled
```

Phosphor (six styles, each its own module; 24 dp by default in all of them):

```kotlin
implementation("dev.iconkit:phosphor-compose-regular:0.1.0")

import dev.iconkit.phosphor.compose.PhosphorIcons
import dev.iconkit.phosphor.compose.regular.Heart

Icon(PhosphorIcons.Regular.Heart, contentDescription = "Favourite")
// XML: android:src="@drawable/phosphor_heart_regular"      View: import dev.iconkit.phosphor.regular.R as PhosphorRegular
```

Material Symbols (six styles; `-fill` is a style; a name that starts with a digit gets an underscore in Kotlin only):

```kotlin
implementation("dev.iconkit:material-compose-outlined:0.1.0")
implementation("dev.iconkit:material-compose-outlined-fill:0.1.0")

import dev.iconkit.material.compose.MaterialSymbols
import dev.iconkit.material.compose.outlined.Home
import dev.iconkit.material.compose.outlinedfill.Home as HomeFill   // optional: both are extension properties of different style objects, so the plain `Home` import of each also compiles
import dev.iconkit.material.compose.outlined._3dRotation

Icon(if (selected) MaterialSymbols.OutlinedFill.Home else MaterialSymbols.Outlined.Home, contentDescription = "Home")
Icon(MaterialSymbols.Outlined._3dRotation, contentDescription = null)
// XML: android:src="@drawable/material_home_outlined_fill"      View: import dev.iconkit.material.outlinedfill.R as MaterialOutlinedFill
```

Views / XML (a View app needs only `solar-drawable-*`):

```kotlin
implementation("dev.iconkit:solar-drawable-bold:0.1.0")
```

```xml
<ImageView
    android:layout_width="24dp"
    android:layout_height="24dp"
    android:src="@drawable/solar_heart_bold"
    app:tint="?attr/colorOnSurface" />
```

```kotlin
import dev.iconkit.solar.bold.R as SolarBold   // namespace dev.iconkit.solar.<style without dashes>

imageView.setImageResource(SolarBold.drawable.solar_heart_bold)
```

Icons carry no colour: they are drawn in opaque black and tinted where they are used.
Duotone styles are one tint with the secondary layer baked at the pack's alpha (50% for Solar, 20% for Phosphor).

There is deliberately **no name -> icon lookup** in any library. Such an API would keep every
icon reachable and stop R8 and the resource shrinker from removing the unused ones. Reference
icons statically and the app keeps only those (see [Measured](#measured)).

## Nothing is published yet

No artifact of this project is on Maven Central or any other registry, and the group `dev.iconkit` is not reserved by the project.
Use the artifacts by building them from a clone (the Build section below has the full commands):

```sh
git clone https://github.com/thuyetngocluong/IconKit.git && cd IconKit
pnpm install
node tools/cli.mjs gen --only android      # writes the modules' generated sources
echo "sdk.dir=/path/to/Android/sdk" > android/local.properties
cd android && ./gradlew publishLibraries   # writes android/build/localRepo (about 57 modules)
```

Then, in the app's `settings.gradle.kts`, add that directory as a repository next to `google()` and `mavenCentral()`:

```kotlin
dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
        maven { url = uri("/path/to/IconKit/android/build/localRepo") }
    }
}
```

and depend on the modules by coordinates, for example `implementation("dev.iconkit:lucide-compose:0.1.0")`.

## Build

The icons are generated, not committed. Generate them first, then build:

```sh
node tools/cli.mjs gen --only android      # from the repo root, ~3 s, writes ~20 000 files
cd android
./gradlew buildLibraries                   # build + lint + test every library module
./gradlew publishLibraries                 # publishes to android/build/localRepo only
./gradlew :sample:assembleGalleryDebug :sample:assembleMinimalRelease
# :sample:assembleGalleryRelease also works but takes 28 minutes clean and nothing needs it (see build cost below)
```

`android/local.properties` (git-ignored) must point at the SDK: `sdk.dir=/path/to/Android/sdk`.

**JDK 17 or newer** must be the JDK Gradle runs with: `JAVA_HOME` pointing at it, or `java` first on `PATH`
(`./gradlew -version` shows the "Launcher JVM"). Verified here: JDK 21.0.11 (the whole pipeline: `buildLibraries`,
`publishLibraries`, the sample, the emulator run) and JDK 17.0.21 (`assembleRelease` of the core, one drawable and one
Compose module with the pinned Gradle 9.9.3 / AGP 9.5.3). The minimum is Gradle's: under JDK 11 the wrapper stops with
`Gradle requires JVM 17 or later to run. Your build is currently configured to use JVM 11.` Nothing in this build sets a
toolchain, so the JDK of the shell is the JDK used.

The libraries are built with `compileSdk` 37 (Compose 1.13 declares it); `minSdk` stays 24, and apps need less than that
(see [Requirements](#requirements-of-an-app-that-uses-the-artifacts)).

Layout:

```
build-logic/                 convention plugin `iconkit.library` (namespace, publishing, lint)
solar-drawable-<style>/      src/main/res/drawable/*.xml            generated
solar-compose-<style>/       src/main/kotlin/.../generated/*.kt     generated
solar-compose-core/          .../generated/SolarIcons.kt            generated (one <Pack>Icons object per pack)
heroicons-drawable-<style>/  src/main/res/drawable/*.xml            generated (24 / 24 / 20 / 16 dp)
heroicons-compose-<style>/   src/main/kotlin/.../generated/*.kt     generated
heroicons-compose-core/      .../generated/Heroicons.kt             generated
phosphor-drawable-<style>/   src/main/res/drawable/*.xml            generated (24 dp, viewport 256)
phosphor-compose-<style>/    src/main/kotlin/.../generated/*.kt     generated
phosphor-compose-core/       .../generated/PhosphorIcons.kt         generated
lucide-drawable/             src/main/res/drawable/*.xml            generated (single-style pack: no style, no core)
lucide-compose/              src/main/kotlin/.../generated/*.kt     generated, including LucideIcons.kt
material-drawable-<style>/   src/main/res/drawable/*.xml            generated (24 dp, viewport 960, path in a group translated by 960)
material-compose-<style>/    src/main/kotlin/.../generated/*.kt     generated
material-compose-core/       .../generated/MaterialSymbols.kt       generated
bootstrap-drawable/          src/main/res/drawable/*.xml            generated (16 dp, viewport 16; single-style pack)
bootstrap-compose/           src/main/kotlin/.../generated/*.kt     generated, including BootstrapIcons.kt
<module>/build.gradle.kts    generated for every module (the module list itself comes from settings.gradle.kts)
<module>/src/main/resources/META-INF/<group>/<module>/{LICENSE,NOTICE}   generated, see Licences
sample/                      gallery + minimal flavors, View screen       hand-written (+ generated gallery index)
```

Everything in the library modules follows `icons.config.json` and `packs/<id>/pack.json`: a second pack
(`"packs": ["solar", "sun"]`) gets its own `sun-drawable-*`, `sun-compose-*` and `sun-compose-core` modules
(object `SunIcons`) with no hand-written file (a pack with a single style gets just `<pack>-drawable` and `<pack>-compose`); a different `mavenGroup` changes every package, namespace and
coordinate, and `gen` removes `generated/` directories left behind by the previous group. Generated
`build.gradle.kts` files are overwritten by `gen`.

Everything under `generated/`, `res/drawable/` of the drawable modules and the sample's
`src/gallery/.../generated` and `src/gallery/assets` is produced by
`tools/emit/android.mjs` from the intermediate representation in `tools/lib/ir.mjs`.
Re-running the generator writes nothing when nothing changed.

## Licences

Every AAR and every sources jar contains `META-INF/<mavenGroup>/<module>/LICENSE` (MIT, the repository's
`LICENSE`) and `META-INF/<mavenGroup>/<module>/NOTICE` (artwork attribution, `tools/lib/notice.mjs`, for the
pack of that module). The path is unique per artifact, so an app that depends on several modules packages
all of them without a merge conflict (AGP's default excludes only cover top-level `META-INF/LICENSE`).
The POM lists MIT for the code, the artwork licence from `pack.json` and any `license.additional` entry (Lucide: MIT for
the icons derived from Feather). The Lucide NOTICE contains the `LICENSE` of the pinned `lucide-static` source verbatim (ISC);
no in-app credit is required for Lucide.

## Renaming the Maven group

`gen` and the Gradle build follow `mavenGroup`. What stays hand-written and has to be edited when it changes
(the sample is an app that legitimately names its dependencies; nothing in the libraries needs a manual edit):

- `sample/src/main/kotlin/dev/iconkit/sample/ViewActivity.kt`: `import dev.iconkit.solar.bold.R as SolarBold`
- `sample/src/minimal/kotlin/dev/iconkit/sample/minimal/MinimalActivity.kt`: the `dev.iconkit.solar.compose...` imports
- `sample/src/gallery/kotlin/dev/iconkit/sample/gallery/GalleryScreen.kt`: the `dev.iconkit.solar.compose...` imports
- `sample/src/gallery/.../Snippets.kt` takes the group from the generated index and needs no edit.

The sample's own `dev.iconkit.sample` package / `applicationId` are independent of the group and may stay.
Also outside this directory: the root `README.md` and `DESIGN.md` snippets. The sample's module list
(`sample/build.gradle.kts`) lists the modules of every pack of the config; `minimal` names `linear`, `bold`, `bold-duotone` of Solar, `outline`, `solid`, `mini` of Heroicons, `regular`, `fill`, `duotone` of Phosphor (the per-pack list `sampleScreenStyles` in that script) two icons of Lucide and three of Bootstrap Icons (a -fill twin and a digit-leading name) by hand
(`ViewActivity` and `activity_view.xml` use `dev.iconkit.lucide.R` and `@drawable/lucide_*`; `MinimalActivity` imports `dev.iconkit.lucide.compose...`).

## Verifying the published artifacts

`node tools/emit/android/consumer-check.mjs <scratch-dir>` (or `ICONKIT_ANDROID_CONSUMER=1 node --test tools/test/android.test.mjs`; `ICONKIT_CONSUMER_COMPOSE_BOM=<version>` picks another Compose BOM for the consumer)
builds a throwaway app that resolves `<mavenGroup>:*` from `android/build/localRepo` and compiles the AI skill's Android
snippets verbatim for 41 icon cases (ten Solar icon/style pairs, seven Lucide icons, four Heroicons icon/style pairs, seven Phosphor icon/style pairs, six Tabler icon/style pairs, seven Bootstrap icons including `0-circle`, `1-square-fill` and `123`) (debug and release with R8 + resource shrinking). Run `./gradlew publishLibraries`
first. A consumer needs the repository line `maven { url = uri("<path>/android/build/localRepo") }` until the artifacts are hosted;
`icons.mjs get ... --platform compose` prints it as step 2 of the dependency note.

## Sample

`sample` has two flavors so the pay-for-what-you-use claim can be measured:

- `gallery` (launcher `GalleryActivity`): Compose gallery of every icon of every pack (Solar, Lucide, Heroicons, Phosphor, Tabler, Bootstrap Icons, Material Symbols) and style, with a pack
  switcher (a horizontally scrolling row of chips, so it stays usable with any number of packs), a style picker (hidden for Lucide and Bootstrap Icons, which have no styles), search (name, tags, category), tint and size controls, a Compose/Drawable render switch and
  a detail sheet with copyable XML, View, Compose and Gradle snippets. A style that covers only part of the icons (Tabler `filled`: 1,056 of 5,525) shows only those and says how many.
  It uses a generated index of all icons. That index lives in the sample only; the libraries do not offer it.
  - **The index is lazy**, per pack and per style, because a debug build pays for every class the process loads. `generated/Gallery<Pack><Style>Index.kt` holds only the metadata of a
    style and its icon count as a constant (the counts shown in the UI come from it); the entries are built by `Gallery<Pack><Style>Entries.kt` the first time that style is shown
    (`GalleryStyle.entries` is `by lazy`). Nothing of a pack or style that is not shown is built, and an entry holds a name, a drawable id and a position, not a lambda: the
    `ImageVector` of an icon comes from a generated `when` over the position (`VectorSource`), because one lambda per icon is one class per icon to load. A style with more than
    3,000 icons (Tabler outline, 5,525) continues in `Gallery<Pack><Style>EntriesPart<N>.kt`, which keeps every file under the JVM class limit ("Class too large"). Emitter: `tools/emit/android/sample.mjs`;
    the shape is pinned in `tools/test/android.test.mjs`.
  - **Search runs off the main thread and is debounced**: the pack's search catalog (`assets/<pack>-catalog.tsv`, 0.5 MB for Tabler) is read on `Dispatchers.Default`, and ranking a style
    (up to 5,525 icons) runs there too, 120 ms after the last keystroke; the grid keeps showing the previous result of the same style until the new one is ready. The result is the same as ranking on the main thread.
- `minimal` (launcher `MinimalActivity`): names five Solar, two Lucide, three Heroicons, three Phosphor, three Tabler and three Bootstrap Compose icons statically (the Bootstrap ones: `GeoAlt`, `HeartFill`, `_0Circle`).

Both flavors include the View/XML screen (`ViewActivity`, `res/layout/activity_view.xml`): six
`@drawable/solar_*`, two `@drawable/lucide_*`, three `@drawable/heroicons_*` and four `@drawable/phosphor_*` references from layout XML plus one icon of each pack set through the library's `R` class.

Intent extras make screenshots reproducible, for example
`adb shell am start -n dev.iconkit.sample/.gallery.GalleryActivity --es style bold-duotone --es mode drawable --es query layers`
or `--es pack lucide --es query map`
(`pack` = `solar`|`lucide`|`heroicons`|`phosphor`|`tabler`|`bootstrap`|`material`, `style`, `query`, `mode` = `compose`|`drawable`, `tint` = `\#RRGGBB`, `size` in dp, clamped to 8..256, `detail` = icon name).

## Measured

`./gradlew :sample:assembleGalleryRelease :sample:assembleMinimalRelease` (R8 + resource shrinking, Solar, Lucide, Heroicons and Phosphor in the build):

| APK | size | `heroicons_*` drawables | `lucide_*` drawables | `phosphor_*` drawables | `solar_*` drawables |
|---|---|---|---|---|---|
| `gallery` release (every icon reachable through the generated index) | 28,097,876 bytes | 1264 | 2151 | 9072 | 10152 |
| `minimal` release (13 Compose icons + 17 drawables named by hand) | 2,806,115 bytes | 4 (`heart` x3 styles, `bell`) | 3 (`heart`, `bell`, `map_pin`) | 4 (`heart` x3 styles, `bell`) | 6 |

Published Phosphor AARs (`./gradlew publishLibraries`): drawable modules 0.87 to 1.0 MB each (`duotone` 1,000,260 bytes, `fill` 871,020), Compose modules 2.6 to 2.8 MB each
(`duotone` 2,795,098 bytes, `fill` 2,606,586), `phosphor-compose-core` 6,948 bytes.

Counted with `aapt2 dump resources`. The libraries offer no name -> icon lookup, so everything the app does not name is removed.

## Known limits

- **Duotone overlap (handled).** `VectorDrawable <group>` and Compose `ImageVector` groups have no alpha, so
  the 50% secondary layer is baked into each leaf, which would paint overlapping children of one
  secondary group twice (darker than the SVG, which composites the group once). The generator detects
  overlapping children on rendered pixels and rewrites only those groups: strokes that share
  width/cap/join become one multi-subpath path, fills become their geometric union (`path-bool`,
  generation time only). 7 icons are rewritten (`bold-duotone/layers-arrow-up`, `file-stack`, `wheel`,
  `line-duotone/like`, `dislike`, `branching-paths-up`, `branching-paths-down`); the generator warns if a
  group cannot be fixed. What is left against the SVG is anti-aliasing noise at shape edges (at most
  32/255 per pixel at 64 px, 8 icons, pinned in `tools/test/android.test.mjs`).
- **Phosphor duotone needs no overlap rewrite.** Its secondary layer is one flat path (never a group of several shapes) painted before the
  primary path, so there is no pair of secondary children that can paint twice and the generator rewrites 0 groups for the pack. Measured, not assumed:
  `tools/test/android.test.mjs` reconstructs every generated VectorDrawable and Compose file (1512 icons x 6 styles) and compares it to the upstream SVG at 64 px:
  0 differing pixels beyond the 8/255 tolerance, in every style.
- **Overlap detection threshold.** Overlaps are found on a 256 x 256 raster of the 24 x 24 viewBox (a pixel is about 0.09
  units), so a genuine overlap narrower than about 0.05 units is not detected and Android paints that strip twice:
  two filled rects overlapping by 0.02-0.05 units were not rewritten, 0.06 and more were (measured in the second
  review). 0.05 units is 0.2 px at 96 px and 1 px at 480 px. Four groups of Solar sit below the threshold
  (`face-scan-square`, `figma`, `soundwave-circle`, `plug-circle`); on Android they render up to 16/255 darker on a few
  hundred pixels at 256 px, which is the anti-aliasing seam of touching shapes rather than a real overlap. If very large
  hero sizes matter, raise `RASTER` in `tools/emit/android/overlap.mjs` for groups with many children.
- **`qr-code`** (3 stroke styles): the upstream mask is an "inside stroke". The IR proves that the clipped double-width
  stroke equals the filled shape and emits plain fill shapes (`0 clipped` in `node tools/cli.mjs check`), so the three
  icons contain fill-only shapes next to strokes. `clip` stays a supported IR feature (VectorDrawable `<clip-path>`,
  Compose `addGroup(clipPathData)`; covered by a synthetic test) for packs that need it.
- Generated Kotlin has no imports and spells every Compose type fully qualified, so an icon called `color`,
  `image-vector` or `unit` cannot shadow a type used inside another icon's function body.
- One tint only; no runtime stroke width or independent duotone colours.
