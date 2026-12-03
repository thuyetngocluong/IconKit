## {{name}} (`{{id}}`, {{count}} icons x {{styleCount}} styles)

Every icon exists in every style. Upstream describes the styles by where they are meant to be used, and each one is drawn on its own grid, so **the rendered size picks the style**. Styles are separate packages (native cannot tree-shake resources): a project links only the styles it uses.

{{stylesTable}}

### Decision rules

1. **Match what the project already uses.** Grep for existing imports/resources first (`{{Collection}}<Style>`, `{{id}}_*_<style>`, `.../react/<style>`, `.svg#{{id}}-`). Mixed weights are the most visible icon mistake.
2. **Pick by the size the icon will be shown at**, not by taste:
   - `outline` (24): primary navigation (tab bar, toolbar, list rows, menus) and marketing sections. Stroked, {{strokeWidth}} px wide.
   - `solid` (24): the filled version of the same 24 grid: selected / active states, emphasis, buttons that need more weight. Pair it with `outline` for a selected tab (`outline` unselected, `solid` selected). Switch with `references/ios.md`, `android.md` and `web.md` ("Selected / active state"): SwiftUI a ternary on the style argument, elsewhere a plain if/else between the two references.
   - `mini` (20): smaller elements: buttons, form elements, supporting text, inline in a line of text. Filled.
   - `micro` (16): tighter, higher-density UIs: dense tables, chips, badges, compact toolbars. Filled.
3. **Do not scale `mini` or `micro` up** to fill a bigger box: use `outline` or `solid` there. The other way round, a 24-grid style shrunk to 16 px loses its detail: use `micro`.
4. **Each style renders at its design size by default on every platform** (SwiftUI/UIKit/AppKit intrinsic size, Android drawable and `ImageVector` dp, web `size` default, sprite symbol). Pass a size only when the layout needs a different one.
5. Mixing two styles is fine when it carries meaning (a state change: `outline` -> `solid`); mixing three or more is not.

### Platform consequences

- **Native (iOS/macOS/Android):** the stroke width of `outline` is fixed at {{strokeWidth}}; `solid`, `mini` and `micro` have no stroke. Icons are single-tint.
- **Web:** `strokeWidth` works for `outline` only (default {{strokeWidth}}); the filled styles ignore it. There is no secondary colour: Heroicons has no duotone style.
- **Size cost:** each native style adds its own asset catalog or library. Do not link a style for one icon if another linked style has the same icon at a size that fits.
- Upstream (release notes v2.1.0) deprecated eight icons; they are not shipped, and their old names resolve to a current icon (`icons verify arrow-small-down --pack {{id}}` says `renamed ... -> arrow-down`). Two were renamed, same drawing (`arrow-left-on-rectangle` -> `arrow-left-end-on-rectangle`, `arrow-right-on-rectangle` -> `arrow-right-start-on-rectangle`). The six `*-small` icons (`arrow-small-*`, `minus-small`, `plus-small`) were replaced by the smaller styles: upstream says to use the `mini` (20) set instead of `outline` / `solid`, and the `micro` (16) set instead of `mini`. So `arrow-small-down` means `arrow-down` in `mini` or `micro`; the `verify` / `get` / `info` output for such a name repeats this.
- The v1 names of Heroicons (v2.0.0 renamed 120 icons: `x` -> `x-mark`, `cog`-style names, `reply` -> `arrow-uturn-left`, `status-online` -> `signal`, ...) are searchable and `verify` reports the rename. They are never identifiers.

Check what a name looks like in each style with `icons info <name>` and `icons get <name> --style <s> --platform <p>`.
