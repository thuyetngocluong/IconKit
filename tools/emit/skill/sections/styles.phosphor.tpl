## {{name}} (`{{id}}`, {{count}} icons x {{styleCount}} styles)

Every icon exists in six weights: `thin`, `light`, `regular`, `bold`, `fill` and `duotone`. All of them are drawn on one {{gridSize}} x {{gridSize}} grid and shown at {{sizeA}} by default. `thin`, `light`, `regular` and `bold` are the same outline drawn with a different line thickness; `fill` is the icon as solid shapes; `duotone` is the outline plus a filled layer at {{secondaryPercent}} opacity. Weights are separate packages (native cannot tree-shake resources): a project links only the weights it uses.

{{stylesTable}}

### Decision rules

1. **Match what the project already uses.** Grep for existing imports/resources first (`{{Collection}}<Style>`, `{{id}}_*_<style>`, `.../react/<style>`, `.svg#{{id}}-`). Mixed weights are the most visible icon mistake: **one weight per UI**.
2. **Default for general UI:** `regular` (navigation bars, toolbars, list rows, form fields, buttons).
3. **Large display sizes** (heroes, empty states, onboarding art, 48 px and up): `thin` or `light`; the strokes of `regular` look heavy there.
4. **Small sizes (16 px and below), low-contrast backgrounds, or emphasis:** `bold`; `thin` and `light` break up when small.
5. **Selected / active / toggled state:** `fill`, paired with the outline weight the UI already uses for the unselected state (a tab bar: `regular` unselected, `fill` selected; a like button: `regular` heart, `fill` heart). Do not pair `fill` with a different outline weight on every screen. Switch with `references/ios.md`, `android.md` and `web.md` ("Selected / active state"): SwiftUI a ternary on the style argument, elsewhere a plain if/else between the two references.
6. **Illustration-like emphasis** (marketing surfaces, feature lists, empty states): `duotone`, a soft second layer behind the icon at {{secondaryPercent}} opacity.

### Platform consequences

- **Native (iOS/macOS/Android):** icons are single-tint. `duotone` draws its secondary layer at a fixed {{secondaryPercent}} opacity in the same colour; there is no second colour. There is no stroke width in this pack at all (every weight is made of filled shapes), so nothing to set.
- **Web:** no `strokeWidth` (it does not exist for this pack); `secondaryColor` and `secondaryOpacity` (default {{secondaryOpacity}}) work on `duotone` only. Components render at {{sizeA}} unless you pass `size`.
- **Size cost:** each native weight adds its own asset catalog or library (`duotone` is the largest). Do not link a weight for one icon if another linked weight has the same icon.
- **Brand logos:** Phosphor ships the logos of other companies (the `brands` category, names ending in `-logo`, such as `github-logo`). They are trademarks of their owners: the MIT licence covers the drawing, not the trademark, so using a logo is subject to the owner's brand guidelines.
- Upstream renamed some icons between releases; the old names are searchable and `icons verify <old-name> --pack {{id}}` says which current icon replaces them.

Check what a name looks like in each weight with `icons info <name>` and `icons get <name> --style <s> --platform <p>`.
