## {{name}} (`{{id}}`, {{count}} icons x {{styleCount}} styles)

Every icon exists in six styles: three **families**, `outlined`, `rounded` and `sharp`, each with a regular style and a `-fill` style (`outlined-fill`, `rounded-fill`, `sharp-fill`). All six are drawn on one {{gridSize}} x {{gridSize}} grid (a viewBox that starts at `0 -960`, not at 0 0) and shown at {{sizeA}} by default. **Weight 400 only**: the optical size and the grade of Google's variable font are fixed in this build, so there is no lighter or bolder variant to ask for. On native platforms each style is its own product / artifact (native cannot tree-shake resources): a project links only the styles it uses. On the web it is one package with a subpath per style, so only the imported icons are bundled.

| style | look | corners | for |
|---|---|---|---|
| `outlined` | outline, line weight 400 | Google's standard corners (between rounded and sharp) | the default for general UI |
| `outlined-fill` | the same icon with solid shapes | standard, as `outlined` | the selected / active state of an `outlined` UI |
| `rounded` | outline | rounded corners and line ends | a friendlier, softer UI (the same icons as `outlined`) |
| `rounded-fill` | the same icon, solid | rounded, as `rounded` | the selected state of a `rounded` UI |
| `sharp` | outline | sharp, square corners | a crisp, technical UI (the same icons as `outlined`) |
| `sharp-fill` | the same icon, solid | sharp, as `sharp` | the selected state of a `sharp` UI |

### Decision rules

1. **Match what the project already uses.** Grep for existing imports/resources first (`{{Collection}}<Style>`, `{{id}}_*_<style>`, `.../react/<style>`, `.svg#{{id}}-`). Mixing families is the most visible icon mistake: **one family per product** (`outlined`, `rounded` or `sharp`, and that family's `-fill` for selected states).
2. **Default for general UI:** `outlined` (navigation bars, toolbars, list rows, form fields, buttons).
3. **`rounded` and `sharp` are not different icons**: the same {{count}} names with other corner treatment. Choose by the product's tone, once; do not pick a family per icon.
4. **Selected / active / toggled state:** the `-fill` style **of the same family**, never of another: a tab bar shows `outlined` when idle and `outlined-fill` when selected; a `rounded` UI pairs `rounded` with `rounded-fill`. Use it only for a control that toggles; do not use a `-fill` style for something that never changes. Switch with `references/ios.md`, `android.md` and `web.md` ("Selected / active state"): SwiftUI a ternary on the style argument, elsewhere a plain if/else between the two references.
5. **A request for the filled look finds the filled style.** `search "home filled"`, `"yêu thích tô đặc"`, `"trang chủ đã chọn"` read the word as the look, not as a search word, and answer in `outlined-fill`; with `--style rounded` (or `--style sharp`) the answer is `rounded-fill` (`sharp-fill`). One `look_read` note says how it was read.
6. **A request for the outline look finds the unfilled style.** `search "home outline"`, `"trái tim viền"` read `outline`, `outlined` or `viền` as the look, not as a search word, and answer in `outlined`; with `--style rounded` (or `--style sharp`, or `rounded-fill` / `sharp-fill` read as their family) the answer is `rounded` (`sharp`). One `look_read` note says how it was read. A request that is an icon's own name stays that icon: `"done outline"` is `done-outline`.
7. **A family word is read as the family.** `search "home rounded"` / `"home sharp"` read the word as `--style rounded` / `--style sharp` (note `style_read`), not as a search word; it stays a search word when the other words of the request are in the name of one icon (`"rounded corner"` is `rounded-corner`, `"sharp turn"` the `turn-sharp-*` icons). Pass `--style` yourself when the product's family is known.
8. **Weight 400, optical size and grade are fixed**: do not try to thicken or thin an icon; give contrast with colour and size.
9. **The name `format-color-fill` ends in `-fill` but is an ordinary icon** (a paint bucket): the `-fill` style of an icon is a style, never a suffix of its name.

### Names that start with a digit

{{digitCount}} icons start with a digit (`{{dName}}`, `123`, `360`, `3d-rotation`). The canonical name keeps it everywhere a name is not an identifier (deep import paths, `.svg` file names, sprite ids, drawable names, the catalog); an **identifier** gets one underscore in front and nothing else changes: Swift `.{{dSwift}}`, Compose `{{Collection}}.{{exBPascal}}.{{dCompose}}`, web `{{dDataA}}`. `icons get {{dName}} --pack {{id}} --style outlined --platform <p>` prints the exact spelling; never type it from memory.

### Platform consequences

- **Native (iOS/macOS/Android):** icons are single-tint filled shapes. There is no stroke width in this pack (every style is made of filled shapes) and no second colour: tint with `foregroundStyle` / `app:tint` / `Icon(tint = ...)`.
- **Android:** this is the Material Symbols icon set drawn as **static vectors** (weight 400), not the variable font, and it is independent of `androidx.compose.material.icons` (a different package, `{{mavenGroup}}.{{id}}.compose`: both can be in one app, no name clash).
- **Web:** no `strokeWidth` (it does not exist for this pack). Components render at {{sizeA}} unless you pass `size`; the SVG keeps `viewBox="0 -960 960 960"`.
- **Size cost:** the pack is large ({{count}} icons x {{styleCount}} styles). Each native style adds its own asset catalog or library: do not link a style for one icon if another linked style has the same icon.
- **Brand logos:** Material Symbols has almost no brand logos. It has product glyphs of Google hardware (`android`, `google-home-devices`, `google-tv-remote`, `google-wifi`, the `nest-*` devices, `cast`) but **no `google`, `youtube`, `apple`, `facebook`, `github` ... logo**: say so to the user, do not hand over a lookalike (`youtube-searched-for` is a magnifier).
- **Misleading names:** Material's names are often jargon. `camera` draws a lens aperture (the camera button is `photo-camera`), `computer` a laptop, `domain` an office building (a web domain is `language`), `arrow-left` / `arrow-right` small filled triangles (arrows are `arrow-back` / `arrow-forward`), `dehaze` a hamburger menu (`menu`), `hide` two inward arrows (`visibility-off`), `tag` a hash sign (`sell` or `label`), `power` a plug (`power-settings-new`), `filter` a stack of photos (`filter-alt`, `filter-list`). `icons search` puts the icon of the usual meaning first and notes it; `get` and `info` print the same note.
- There is no rename history: the npm package has no former names, so an old Material Icons name (`delete_outline`, `arrow_back_ios`) may not exist here: search for the intent, then `icons verify <name> --pack {{id}}`.

Check what a name looks like in each style with `icons info <name>` and `icons get <name> --style <s> --platform <p>`.
