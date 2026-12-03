## {{name}} (`{{id}}`, {{count}} icons x {{styleCount}} styles)

Every icon exists in every style. Styles are separate packages (native cannot tree-shake resources), so a project links only the styles it uses: **pick one primary style and stay with it**.

{{stylesTable}}

### Decision rules

1. **Match what the project already uses.** Inconsistent weights are the most visible icon mistake. Grep for existing imports/resources first (`{{Pascal}}Icons<Style>`, `{{id}}_*_<style>`, `.../react/<style>`).
2. **Default for general UI:** `linear` (outlined, light, works for navigation bars, toolbars, list rows, form fields).
3. **Selected / active / emphasis state:** pair the primary style with `bold` of the same icon (for example a tab bar: `linear` unselected, `bold` selected). Switch with `references/ios.md`, `android.md` and `web.md` ("Selected / active state"): SwiftUI a ternary on the style argument, elsewhere a plain if/else between the two references.
4. **Small sizes (16 px and below) or low-contrast backgrounds:** `bold` or `outline` stay legible; `broken` and `line-duotone` get thin.
5. **Playful or marketing surfaces:** the duotone styles (`bold-duotone`, `line-duotone`) add a soft second layer.
6. **Decorative `broken`:** a stylised outline with gaps; use for hero or empty-state art, not for dense toolbars.

### Platform consequences

- **Native (iOS/macOS/Android):** duotone icons are tinted with one colour and the secondary layer is a fixed 50% opacity; stroke width is fixed at {{strokeWidth}}. Choose the style that already looks right at that setting.
- **Web:** `strokeWidth` works for stroke styles (`broken`, `line-duotone`, `linear`); `secondaryColor` and `secondaryOpacity` work for duotone styles. Defaults: stroke {{strokeWidth}}, secondary opacity 0.5.
- **Size cost:** each native style adds its own asset catalog or library (duotone styles are the largest). Do not link a style for one icon if another linked style has the same icon.
- Mixing two styles is fine when it carries meaning (state change); mixing three or more is not.

Check what a name looks like in each style with `icons info <name>` and `icons get <name> --style <s> --platform <p>`.
