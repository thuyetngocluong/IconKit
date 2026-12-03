---
name: {{skillName}}
description: Pick and add UI icons to iOS/macOS (SwiftUI, UIKit, AppKit), Android (Jetpack Compose, XML, Views) or web (React, plain JS, SVG sprite) projects from icon packs ({{countLine}}). It finds icons by meaning in English or Vietnamese, verifies names offline so none is invented, and prints compiling code plus the dependency. Use when the user asks to add, choose, find, change, replace or restyle an icon for a button, toolbar, tab bar, list row or menu, for example "add an icon", "which icon should I use for delete", "thêm icon", "đổi icon giỏ hàng". Tells the user when no icon fits instead of forcing one. Not for launcher icons, favicons, splash screens, icon fonts, or drawing or editing SVG artwork.
license: MIT (see LICENSE). Icon artwork is under each pack's own licence (see NOTICE).
---

# {{skillName}}

Static icon library for iOS/macOS, Android and Web. Packs: {{packIds}}. Within a pack an icon has identical geometry on all platforms.

{{packTable}}

**Never write an icon name that `search`, `list` or `verify` did not give you.** Names are canonical kebab-case (`map-pin`); each platform spells them differently and `get` produces the exact spelling. The same name can exist in several packs (`heart`) and look different in each.

## How to run it

The CLI is `scripts/icons.mjs` inside this skill's folder (the folder that contains this SKILL.md). It needs Node >= 18 and nothing else: no install, no network. Below, `icons` stands for:

```
node <this-skill-folder>/scripts/icons.mjs
```

Without Node, `catalog/<pack>.json` (one per pack) is plain JSON with one icon per line (`[name, category, tags, ...]`): grep it for the user's words, then spell the identifier by the rules in `references/ios.md`, `android.md` or `web.md`.

## Workflow (do every step, in order)

1. **Choose the pack** (`icons packs` lists them, with the strings that reveal a pack in a project):
   - the project already uses a pack: use it (grep the project for the signatures: {{detectSummary}}). Do not add a second pack for one icon;
   - otherwise, if the user named a pack (by name, e.g. {{packNamesQuoted}}), use that;
   - otherwise ask which pack, or state the one you chose and why ({{choiceHint}}).

   Never mix packs in one UI unless the user asks. Pass `--pack <id>` on every later command: a name such as `heart` exists in several packs, and `get` / `verify` / `info` refuse to guess (`ambiguous_pack` lists the candidates).
2. **Detect the platform** from the project, not from the question:

   | Found | `--platform` |
   |---|---|
   | `Package.swift` / `*.xcodeproj`, SwiftUI views | `swiftui` |
   | same, UIKit (`UIImageView`, view controllers) | `uikit` |
   | same, AppKit (macOS, `NSImageView`) | `appkit` |
   | `build.gradle(.kts)` + `@Composable` | `compose` |
   | `build.gradle(.kts)` + layout XML | `android-xml` (layouts) / `android-view` (Kotlin/Java code) |
   | `package.json` with React | `react` |
   | `package.json` without a framework, or a bundler + vanilla JS | `web` |
   | plain HTML, no bundler | `sprite` |

   A mixed project (for example Compose and XML) may need two platforms: write each file in its own idiom.
3. **Reuse the project's icons.** Use the same pack and, for a pack with styles, the same style so the UI stays consistent. If the project already uses another icon system (SF Symbols, Material Icons, Font Awesome) follow it, unless the user asked for this library. If nothing exists yet, choose with `references/styles.md` (it names the default style of each pack and says when to pick another; a single-style pack has nothing to choose) and tell the user which you chose.
4. **Search with the short intent (the head concept), never with the whole request.** `search` is a keyword matcher, not a language model: it answers a short intent reliably and a sentence only roughly. You are better at reducing the request than it is, so do that first: keep the action or status word, add the object only when the combined icon matters, and drop everything else. When the request names a device or an object together with a status or an action ("smartwatch sync failed", "đồng hồ lỗi"), try the combined short form once (`"watch error"`): the pack may have the combined icon (`device-watch-x`); if it has not, take the generic status icon. **One to three words, in the user's own language, one search per icon needed.** Keep Vietnamese accents when the user typed them (`"mất kết nối"`, not `"mat ket noi"`; `"ẩn"` is hide, `"an"` is not). Drop UI and position words (button, icon, screen, tab, top left corner, nút, màn hình) and what the icon is for; for a navigation target keep the object noun as the search word (`"calendar"`, not the purpose word `"schedule"`). Pass the pack and platform: `icons search "giỏ hàng" --pack <id> --platform <p>` (add `--style <s>` only for a pack that has styles). Without `--pack` it searches every pack and each hit carries its `pack`. **Pass a style with `--style <s>`, never as a search word**: a style id typed in the query (`"settings thin"`, `"heart duotone"`) or a Vietnamese style word where the pack has that style (`viền`, `đậm`, `mảnh`) is read as `--style` and the result says so with a note, but a style id that is also a word of icons (`bold`, `light`: `text bold`, `light mode`) stays a search word, so always use the flag. (The one exception is the family word of a pack whose styles are words, `rounded` / `sharp` of Material: `"home rounded"` reads it as `--style rounded`, with the `style_read` note, unless the other words of the request are in one icon's name, `"rounded corner"`, `"sharp turn"`.){{lookNote}} **`--style` is safe**: the search is ranked without the style first. If the best icon has the style you get it. If it lacks it (a pack whose style covers only some icons), the first row is that icon marked `NOT available in <s>` (`--json`: `hasStyle:false`; confidence `low`; note `style_unavailable`), and the rows below are other icons that do have the style: ship the first row in a style it has (change colour or weight, as the note says) and never one of the others in its place.

   | The user says | Search | What you get |
   |---|---|---|
   | "toast saying the cloud backup completed successfully" | `"backup success"` | a status and its object: the pack's check icon, or a variant that carries both (a cloud with a check) |
   | "nút ẩn bài viết này khỏi bảng tin" | `"ẩn bài viết"` | an action and its object: the hide icon (the crossed-out eye), not the newspaper |
   | "add a back button in the top left corner" | `"back arrow"` | one thing: the position words are dropped |
   | "nút xóa sản phẩm khỏi giỏ hàng, và icon giỏ hàng trên tab bar" | two searches: `"xóa"` and `"giỏ hàng"` | two icons, one search each |

   If you pass a sentence anyway, the matcher reads it with a few general rules (the frame around the word "icon" is dropped; a control's icon is ranked above the object it acts on; "no / without / không" picks the crossed-out variant; a Vietnamese verb split around its object is one verb), but a request of 6 words or more (the words of the frame around "icon", as in "give me an icon for", are not counted) is never trusted as a short intent would be: it comes back with a **Long request** note and `longRequest` (`--json`) naming the head words the matcher saw, and it is `high` only when the top icon is the pack's own pick. Search again with the short intent.

   Results are ranked; the plain icon comes before decorated variants (`-circle`, `-square`, `-2`, `-minimalistic`), so take the first fitting one unless the design asks for a variant. After a `high` / `medium` answer the list can be short (even one row): rows that only share a stray word are left out.
5. **Read the confidence line and the notes.** `search` always exits 0 when it ran; the answer is in `confidence` (`high|medium|low|none`; `--json`: `confident`, `unmatched`, `notes`).
   - **high**: every part of the request matched; take the top result, then verify the name (step 6). When two rows have nearly the same name (`return` / `returned`, `mute` / `off`) or a row carries a `differs from` note, read both notes (or `info` on both) before picking: the near-twin can be the one the request means. Exception: when the request names a specific variant or gesture (a thumbs-up "like" is not the heart), pick the result that matches that detail, even if it is not first.
   - **medium**: most of it matched, so do not take the first row blindly: read the list and choose the one that says what the user asked; compare the listed rows (names, notes, `info`) before you search again. When the top rows are variants of one base (`clock-plus`, `clock-x`, `clock-share`), or none of them names the head noun of the request ("tuyến giao hàng" is a route, the rows say truck), search once more with the head noun or a synonym (`"tuyến"`, `"route"`) before choosing. Tags and Vietnamese phrases (`icons info <name> --pack <id>`) say what an icon means, not what it draws; to see the drawing, open its SVG file in the web package (`svg/<style>/<name>.svg`, see `references/web.md`; `get` prints code, not the drawing). A result whose tags come from another domain (Phosphor `repeat` is tagged music) can still be the standard glyph for the need: judge by the drawing and the name. Several of them may be right (`check-circle` or `check`); pick by the design.
   - **low / none**, or anything in `unmatched` (the text says **NO CONFIDENT MATCH**): the pack may not have it; do not throw the list away, but read `unmatched` first, the query words the set has no concept for:
     - If it holds the thing the user asked for (a brand or product logo such as Zalo, Grab or Netflix, or a specific object such as a dinosaur or a dolphin), **stop: this set has no such icon.** Tell the user plainly and suggest a custom SVG or the brand's own asset. Do **not** search again with a generic word and present its result as the answer (a chat bubble is not the Zalo logo). Offer a generic stand-in only as a question, and use it only if the user agrees.
     - A Vietnamese word for an ordinary thing or action in `unmatched` (`khói` smoke, `nấm` mushroom: a pack that lacks the concept lists the word there): search **once** with the English word (`smoke`, `mushroom`) before you decide, counting it as one of the three searches below. The stop rule above still holds for a brand or a specific object.
     - Otherwise **try another word for the same thing**: a synonym, the other language, a related noun (`"expire"` is `none` but `"warning"` is `high`). Up to **three searches for one request**. Then, if a category obviously fits (`list --category <c>`), browse it **once**. Only then answer that the pack has no such icon, rather than substitute. Giving up early is worse than one more search; a fourth search for the same icon is a loop.
     - A Vietnamese phrase of two syllables that no icon covers together (`"cá heo"` is not "fish" and "pig") is listed whole in `unmatched`: it is a missing concept, not a pair of words to draw separately.
   - **`ignored`** lists the words of the shared modifier and UI-container lists that were set aside on purpose (`monthly`, `active` next to one icon noun, `popup`, `indicator`, `category`); they never hide the thing asked for. `active` after the noun (`account active`, `wifi active`) is a status the icon does not draw: the answer is never `high` (`medium`, note `state_not_drawn`); in front of it (`active users`) the noun keeps its confidence. An unknown word is never in `ignored`: it is in `unmatched`.
   - **The notes `search` prints (`note:` line; `notes` in `--json`)**, each with what to do:
     - *"has N meanings"* (`report`, `block`, `pin`, `record`, `note`, `blind`): the word was ambiguous, so the top rows are the best icon of each meaning. Search the meaning you need, as the note spells it (`"report abuse"` or `"report document"`). If none of the listed meanings is the one you need, search a synonym of the meaning you need instead.
     - *"typed without diacritics can be ..."* (`accent_ambiguous`; `--json`: `accentReadings: [{spelling, pack, name}]`): a single Vietnamese word typed without its diacritics that is two words (`tim` the heart or `tìm` search, `dung` stop or `đúng` correct). The answer is never `high`, and the top rows hold the best icon of each reading: take the one the user means, or type the word with its diacritics. The same holds when the only other words are a look or style word or a listed modifier that was read (`tim viền`, `tim tô đặc`, `nút tim`). A longer phrase (`tim kiem`, `cai dat`) and an unambiguous word (`xoa`, `luu`) are not affected.
     - *"was read as"* (`corrected`; `--json`: `corrected: [{typed, readAs}]`): a typed word was repaired into a different known word ("repost" read as "report"). The answer is never `high`: check that the corrected word is what you meant, and if not search again with the right spelling or a synonym.
     - *"see also"* (`see_also`): the word has a second common meaning (`save` is the disk, `save for later` the bookmark). The first row is the usual meaning and the other meaning's icon is in the top three (for "save for later", or a saved state such as `đã lưu`, the bookmark is the first row, filled in the selected state); if the request is the other meaning, take it or search the hint the note gives.
     - *"NO <STYLE> ICON ... NOT available"* / `style_unavailable`: see the `--style` rule in step 4.
     - *"says a state but not of what"*: a lone word such as `disconnected` or `off`; name the thing and search again.
     - *"draws ..."* under a result row (an icon whose name says one thing and whose drawing another: a `delete` that draws a backspace key): the note names the icon of the usual meaning, which is listed first. Use that one, or look at the named icon before using it. A note that names "the usual icon" is the tool's own advice: follow it even when the confidence label is `low`.
     - *"differs from ..."* under a row (`differs.json`; `--json`: the row's `note`): two icons with nearly the same name draw different things (`assignment-return` / `assignment-returned`, `volume-mute` / `volume-off`); each carries the line that says how it differs from the other, and it does not lower the confidence: read it and take the twin the request means.
     - *"is a state of the thing and was set aside"* (`state_not_drawn`): `active` next to one icon noun, in either order; the icon is the noun's and does not draw the state; use the pack's filled form for a control that toggles, colour otherwise (the note names which). After the noun (`account active`, `bookmark active`) the confidence is `medium` at most; before it (`active users`) it is the noun's.
     - *"is a status of the thing"* (`status_not_shown`), *"is read as not yet plus the status"* (`negated_status`: `chưa duyệt`, `not verified`, `unverified`: a negator before a status word; the icon is the pending state, never the status's check mark), *"joins two things"* (`compound_split`), *"is also the name of a well-known brand"* (`brand_lookalike`): the answer is not `high` on purpose; the note says which icon shows the status, which of two words each row draws, or that the pack has no logo of that brand.
     - *"Long request (N words)"*: search again with the short intent (step 4) and use that answer; do not use this one just because its confidence says medium.
     - *"the pack has no such logo"*: a brand request this pack cannot answer. A brand request is answerable only when the chosen pack has that logo. {{brandLogoNote}} A request with a brand marker (logo, brand, thương hiệu) says so in the message and names the packs that have logos. Brand logos are trademarks of their owners: the icon licence covers the drawing, not the trademark, and using a logo is subject to the owner's brand guidelines (say so to the user when you add one). Whenever the best result is a brand logo of the pack (`"youtube"`, `"biểu tượng youtube"`, not only a request with the word logo), the search prints this trademark line itself (note `brand`).
6. **Verify** every name before writing code: `icons verify heart map-pin --pack <id>`. Exit 0 required. A `renamed` line means use the new name (upstream packs rename icons between releases; the old names resolve); an `alias` line means the same (the pack gives that icon a second name, and only the one it prints is an identifier); `MISSING` lists nearest names, never guess.
7. **Get the snippet** and paste it: `icons get <name> --pack <id> --platform <p>` (plus `--style <s>` for a pack with styles; a single-style pack rejects `--style`). It prints imports plus usage, then the dependency. **Add the dependency if the project lacks it**: one SwiftPM product, Gradle artifact (the module's `dependencies { }`) or npm package; a pack with styles ships each style separately on purpose (see platform limits). The SwiftUI snippet assumes the file already has `import SwiftUI`.{{unpublishedNote}}
8. **Attribution**: run `icons attribution --pack <id>`. {{attributionRule}} Details: `references/attribution.md`.
9. **Build or typecheck** when the project allows it; fix compile errors from the snippet's exact spelling, not by renaming.

## Platform limits an agent gets wrong

- **Native (iOS/macOS/Android):** icons are single-tint. Duotone styles (where a pack has them) render the secondary layer at a fixed opacity ({{duotoneOpacity}}), with no independent second colour. Stroke width is fixed ({{strokeNote}}{{noStrokePacks}}) and cannot change at runtime. Do not write code that sets a stroke width or secondary colour on native.
- **iOS/macOS:** a pack with styles has one SwiftPM product per style (an unlinked style is a compile error); a single-style pack has one product and no style argument. Images are template images already: use `.foregroundStyle`/`tintColor`, not `.renderingMode`. Forms per pack:
{{iosForms}}
- **Android:** there is no lookup by name string (it would defeat R8). Always reference statically, never build a resource name at runtime. XML icons need `app:tint`; Compose needs `tint`. Forms per pack:
{{androidForms}}
- **Web:** `strokeWidth` works on stroked styles only (a filled style has no stroke to change); `secondaryColor` / `secondaryOpacity` only on duotone styles. Prefer deep imports or one barrel; never import a whole pack or style as a namespace. Sprite icons are coloured with CSS `color` and `--icon-stroke-width` (also `--icon-secondary-color`, `--icon-secondary-opacity` for duotone). Forms per pack:
{{webForms}}
{{sizeNote}}- Accessibility: next to visible text the icon is decorative (SwiftUI {{decorativeForms}} or `Label`, Compose `contentDescription = null`, web no `title`); an icon-only control gets a label (SwiftUI {{labelForms}}, UIKit/AppKit `<Pack>Icon.accessibilityLabel`, a string `contentDescription`, web `title` or `aria-label`).

## CLI reference

```
icons packs                                              the packs, their licence, and how to recognise one in a project
icons search "<intent>" [--pack ID] [--platform P] [--style S] [--category C] [--limit N] [--json]
icons get <name> [--pack ID] --platform P [--style S] [--json]   paste-ready imports + usage + dependency (ambiguous name: --pack)
icons verify <name...> [--pack ID] [--json]               exit 1 on unknown names; old names map to new ones
icons list [--pack ID] [--category C] | categories | styles | info <name> [--pack ID] [--style S] | attribution [--pack ID]
```

- Packs: {{packIds}}. Styles: {{styleSummary}}. Platforms: `swiftui uikit appkit android-xml android-view compose react web sprite`.
- `--style` applies only to a pack that has styles; for a single-style pack it is an error (`no_styles`), not ignored.
{{partialNote}}{{twinNote}}- Exit codes: 0 ok (`search` exits 0 even with no confident match: read `confidence`); 1 `verify`/`get`/`info` of an unknown, renamed or aliased name; 2 usage error (the message lists the valid values; `ambiguous_pack` lists the packs that have the name).
- `--json` never breaks: on any failure it prints `{ok:false,error:{code,message,suggestions[]}}` to stdout (nothing on stderr) with the same exit code (2 usage error; 1 for `get`/`info` of an unknown, renamed or aliased name, where `suggestions` lists the nearest or current names). Successful output: `search` gives `{query,count,confident,confidence,unmatched,ignored?,corrected?,notes?,longRequest?,message?,style?,leftOut?,note?,results:[{name,pack,category,score,styles?,filledTwin?,outlineTwin?,noTwin?,hasStyle?,usage?,note?}]}` (`confidence` is `high`, `medium`, `low` or `none`; `unmatched` lists query words this set has no concept for, as typed; `ignored` the modifier and container words that were set aside; `corrected` is `[{typed,readAs}]`, present only when a word was repaired; `notes` is `[{code,text}]`; a row's `styles` (only on a pack with a partial style, for an icon that lacks some style) lists the styles it has, `filledTwin` / `outlineTwin` / `noTwin` say whether the icon has the other look (the filled form of an outline icon and back), and with `--style` on several packs the top-level `style`, `leftOut` (`[{pack,reason}]`, the packs that were left out) and `note` say which packs were searched; the note codes are `ambiguous`, `accent_ambiguous`, `long_request`, `corrected`, `inflected_read`, `brand`, `brand_lookalike`, `brand_word`, `bare_state`, `see_also`, `status_not_shown`, `state_not_drawn`, `negated_status`, `compound_split`, `look_read`, `paint_read`, `no_filled_form`, `style_read`, `style_unavailable`, `twin_read`, `twin_missing`; a result may also carry `brandNote` (a brand request the pack cannot answer), `lookRead` `{typed,kind,state,byPack,leftOut,asTyped?}`, `styleRead`, `twinRead` and `accentReadings` `[{spelling,pack,name}]`; with `--style` on a pack whose style covers only some icons and a best icon that lacks it, `styleGap` is `{name,pack,style,has}` and each row carries `hasStyle` (`false` for that icon, `true` for the rest); `longRequest` is `{words,heads}`; a result with a `note` is an icon whose name says one thing and whose drawing another (a `delete` that draws a backspace key): the note names the icon of the usual meaning, which is listed first, and `get` / `info` print the same note); `get` gives `{name,pack,category,style,platform,ref,code[],dependency:{tool,lines[],published,note?},alternatives[],notes[]}` (`style` is `null` for a single-style pack; `published:false`: the library is on no registry yet, `lines` holds the local route and `note` says so); `verify` gives `{ok,results:[{input,status:"ok"|"renamed"|"alias"|"missing",name?,pack?,suggestions[]}]}`.

## Details (read only when needed)

- `references/ios.md`: SwiftPM products, SwiftUI/UIKit/AppKit API, dynamic lookup, troubleshooting
- `references/android.md`: Gradle artifacts, XML and Compose usage, R8, troubleshooting
- `references/web.md`: import paths, React props, vanilla, sprite and CSS variables, bundlers
- `references/styles.md`: how to choose among the styles of a pack
- `references/attribution.md`: licence notice and where to put it

## Installing this skill

```
{{installLine}}
```
