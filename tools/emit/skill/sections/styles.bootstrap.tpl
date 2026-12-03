## {{name}} (`{{id}}`, {{count}} icons, single style, {{twinCount}} outline / fill twins)

{{name}} has **one style**: solid shapes (filled paths, no strokes) on a {{grid}} x {{grid}} grid, shown at {{size}}. There is nothing to choose, so no `--style` option (`--style filled` is an error that says where the filled look is) and no style in any identifier. Colour is one tint (`currentColor`); there is no stroke width and no duotone.

### Outline and filled: twins

The pack draws most icons twice. The plain icon is the **outline** form (`heart`); its **filled** form is a separate icon named `heart-fill` (the same drawing, solid; the name carries `fill` after the base, and for the `person-`, `building-`, `database-` and `shield-` families inside it: `person-add` and `person-fill-add`). {{twinCount}} pairs exist. `icons info <name> --pack {{id}}` names the twin of any icon (`--json`: `filledTwin` / `outlineTwin`, or `twin: null`), `icons get` says it in one line, and a search lists the plain icon with `(filled twin: ...)` and no `-fill` row of its own.

1. **Use the outline icon by default** (toolbars, list rows, buttons, form fields).
2. **Use the `-fill` twin for the selected / active state of the same control** (a tab bar: `home` outline unselected, `home-fill` selected; a like button: `heart` then `heart-fill`). Keep one pair across the UI.
3. **The two are one icon in two states, never two different icons.** Do not put an outline and a filled icon side by side as if they meant different things, do not pick a `-fill` icon for something that never toggles, and do not mix a filled icon of one family with outline icons of the rest of a toolbar.
4. **A request for the filled look finds the twin.** `search "heart filled"`, `"star solid"`, `"tô đặc trái tim"` (also `fill`, `dạng đặc`, `kiểu đặc`) read the word as the look, not as a search word, and answer the filled twins with a `twin_read` note; `"heart outline"` / `"viền"` answers the plain one. `--style filled` is not valid for this pack.
5. **When an icon has no twin** (`123`, `hearts`: `info` says `twin: none`), keep it in both states and show the selected state with colour or a tinted background; never swap in another icon, and do not draw one. Four icons have `fill` in the name and are no twin of anything (`person-check-fill`, `person-dash-fill`, `person-x-fill`: older drawings next to the current `person-fill-check` / `person-fill-dash` / `person-fill-x`; and `person-lines-fill`): `info` says so.
6. The switch is a plain ternary or if/else between the two references; see `references/ios.md`, `android.md` and `web.md` for the exact form on each platform.

### Names that start with a digit

{{digitCount}} icons start with a digit (`{{dName}}`, `1-square-fill`, `123`). The canonical name keeps it everywhere a name is not an identifier (deep import paths, `.svg` file names, sprite ids, the catalog); an **identifier** gets one underscore in front and nothing else changes: Swift `.{{dSwift}}`, Compose `{{Pascal}}Icons.{{dCompose}}`, web `{{dData}}`. The Android drawable `{{dDrawable}}` already leads with the pack prefix. `icons get {{dName}} --pack {{id}} --platform <p>` prints the exact spelling; never type it from memory.

### Brand logos

{{name}} ships {{brandCount}} logos of other companies and products (category `brands`: `icons list --pack {{id}} --category brands`, for example `github`, `google`, `slack`, `facebook`). A brand request finds them (`icons search "github logo" --pack {{id}}`); they are trademarks of their owners: the MIT licence covers the drawing, not the trademark, so using a logo is subject to the owner's brand guidelines (say so to the user). A brand the pack does not have is not replaced by a generic icon.

### Misleading names

A few names say something other than what they draw (`back` is a layer order, not a back arrow; `save` is a tray with a down arrow, the floppy is `floppy`; `signal` is the Signal messenger logo, not signal strength; `vr` is a vertical rule; `align-center` aligns shapes, not text; `server` draws a database). `icons search` puts the icon of the usual meaning first and notes it; `get` and `info` print the same note.

- Size and colour follow the text: `currentColor`, any size (the grid scales). Native size is {{size}} pt / dp unless you size it.
- Upstream renamed some icons between releases; the old names are searchable and `icons verify <old-name> --pack {{id}}` says which current icon replaces them.
