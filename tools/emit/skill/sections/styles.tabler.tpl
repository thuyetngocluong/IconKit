## {{name}} (`{{id}}`, {{count}} icons x {{styleCount}} styles)

Two styles, drawn on one {{gridSize}} x {{gridSize}} grid and shown at {{sizeA}}: `outline` (stroked, every icon) and `filled` (solid shapes, **only {{partialCount}} icons**). The styles are separate packages (native cannot tree-shake resources): a project links only the styles it uses.

{{stylesTable}}

### Decision rules

1. **Match what the project already uses.** Grep for existing imports/resources first (`{{Collection}}Outline`, `{{id}}_*_outline`, `.../react/outline`, `.svg#{{id}}-`).
2. **`outline` is the default set** and the only one with every icon: navigation bars, toolbars, list rows, form fields, buttons. Plan every screen with `outline`.
3. **`filled` is for selected / active states and emphasis** (a tab bar: `outline` unselected, `filled` selected; a like button: `outline` heart, `filled` heart), paired with the `outline` icon of the same name. Switch with the toggle form of each platform (`references/ios.md`, `android.md`, `web.md`): SwiftUI `Image(tabler: .heart, filled: isSelected)` (a ternary on the style argument does not compile, see ios.md); everywhere else a plain if/else between the two references.
4. **Check availability before planning a filled/outline toggle.** Most icons have no `filled` form. `icons info <name> --pack {{id}}` lists the styles of an icon; `icons search "<intent>" --pack {{id}} --style filled` and `icons list --pack {{id}} --style filled` return only icons that have it; `icons get <name> --pack {{id}} --style filled --platform <p>` for an icon without it fails and names the styles it does have. A search hit without `--style` says which styles it has when it is not both.
5. **When the icon you need has no `filled` form**, keep `outline` for both states and mark the selected one with colour, a tinted background or (web) `strokeWidth`; never substitute another icon (not a loosely related filled one, not a different outline icon), and do not draw one.
6. **One style per state across the UI.** Do not mix `outline` and `filled` randomly on one screen.

### Platform consequences

- **Native (iOS/macOS/Android):** icons are single-tint. `outline` has a fixed stroke width of {{strokeWidth}} that cannot change at runtime; `filled` has no stroke. An icon that a style does not have cannot be referenced in that style: it is a compile error (Swift: no such case; Android: unresolved reference), never a blank image.
- **Web:** `strokeWidth` (default {{strokeWidth}}) works on `outline` only. `{{package}}/filled` and `{{package}}/react/filled` export only the icons that have it, and `{{package}}/filled/<name>` fails at bundle time for the others.
- **Size cost:** each native style adds its own asset catalog or library; `outline` holds all {{count}} icons, so link only the styles you use.
- **Brand logos:** Tabler ships the logos of other companies (the `brands` category, 378 icons whose names start with `brand-`, such as `brand-github`). Brand requests find them: `icons search "github logo" --pack {{id}}`. They are trademarks of their owners: the MIT licence covers the drawing, not the trademark, so using a logo is subject to the owner's brand guidelines (say so to the user). Only a few brand logos have a `filled` form: check with `info`.
- Upstream renamed some icons between releases; the old names are searchable and `icons verify <old-name> --pack {{id}}` says which current icon replaces them.

Check what a name looks like in each style with `icons info <name>` and `icons get <name> --style <s> --platform <p>`.
