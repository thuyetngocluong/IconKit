// Emitter for the "skill" target (DESIGN.md section 8, "The AI skill"): generates skills/<skillName>/
//
//   SKILL.md, scripts/icons.mjs, catalog/<pack>.json, references/*.md
//
// Static text lives in tools/emit/skill/*.tpl; everything that depends on
// icons.config.json or on a pack (names, scope/group, styles, counts,
// licence) is filled in here, so the skill cannot drift from the library.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { attributionLine, attributionRequired, catalogLicense, licenseInfo, licenseNames, noticeText } from '../lib/notice.mjs'
import { loadGlossary } from './skill/glossary.mjs'
import { loadAmbiguous, loadSeeAlso } from './skill/ambiguous.mjs'
import { allBrandKeys, brandGlyphs, wellKnownBrands } from './skill/brand.mjs'
import { loadMisleading } from './skill/misleading.mjs'
import { loadDiffers } from './skill/differs.mjs'
import { loadPreferred } from './skill/preferred.mjs'
import { FOLD_LETTERS, foldTone, loadSpellings } from './skill/spellings.mjs'
import { installPlan, repoInfo } from './skill/install.mjs'
import { shadowNames } from './web/shadow-names.mjs'

export { repoInfo }

/** The skill is one folder for every configured pack (SKILL.md, the CLI, NOTICE and the catalogs name them all): `gen --pack <subset>` still builds it from all of them. */
export const packWide = true

/** Packs whose public names are spelled from pack.json "identifiers" and whose styles may draw on their own grid. */
export const supports = ['identifierStems', 'styleSizes', 'displaySize', 'fillOnly', 'partialCoverage', 'shapeOpacity', 'digitNames', 'viewBoxOrigin']

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const TPL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'skill')
const read = (...p) => fs.readFileSync(path.join(TPL_DIR, ...p), 'utf8')

/** Fill {{key}} placeholders; an unknown key is a bug in the template, so fail loudly. */
export function render(template, vars, label) {
  return template.replace(/\{\{([\w.]+)\}\}/g, (_, key) => {
    if (!(key in vars)) throw new Error(`[skill] ${label}: unknown placeholder {{${key}}}`)
    return vars[key]
  })
}

/**
 * Fill __TOKEN__ placeholders in the CLI template in one pass, with a replacer
 * function so "$&" or "$'" inside a value (config, synonyms) stays literal.
 */
export function fillTokens(template, values) {
  return template.replace(/__([A-Z][A-Z_]*)__/g, (match, key) => {
    if (!(key in values)) throw new Error(`[skill] icons.mjs.tpl: unknown token ${match}`)
    return values[key]
  })
}

/** A pack with no stroke style (Phosphor): its text never mentions a stroke width. */
const isFillOnly = (pack) => pack.styles.every((s) => s.kind === 'fill')
/** Opacity of the secondary layer as the text spells it: 0.5 -> "50%", 0.2 -> "20%". */
const percent = (opacity) => `${Math.round(opacity * 100)}%`
/** Icons of the pack's `brands` category (Phosphor: the logos of other companies). */
const brandLogoCount = (pack) => pack.icons.filter((i) => i.categories.includes('brands')).length
/** Single brand glyphs outside that category (Solar `figma`, tagged "figma logo"), by the icon's own metadata (brand.mjs). Lucide `apple` is a fruit: not one. */
const brandGlyphNames = (pack) => brandGlyphs(pack.icons, pack.id)
/** What the pack ships of brand marks, as a phrase for the tables: "78 logos", "1 brand glyph (figma)". */
const brandSummary = (pack) => [brandLogoCount(pack) ? `${brandLogoCount(pack)} logos` : '', brandGlyphNames(pack).length ? `${brandGlyphNames(pack).length} brand glyph${brandGlyphNames(pack).length > 1 ? 's' : ''} (${brandGlyphNames(pack).join(', ')})` : ''].filter(Boolean).join(' and ')

/** What a style of a pack with no stroke style looks like: the duotone style is an outline plus a filled layer, `fill` is solid shapes, the other weights are outlines of different line thickness. */
const fillOnlyLook = (style, opacity) => (style.duotone ? `outline plus a filled layer at ${percent(opacity)}` : style.id === 'fill' ? 'solid shapes' : `outline, ${style.id} line`)

const pascalOf = (id) => id.charAt(0).toUpperCase() + id.slice(1)

/** The icon the generated examples show: `heart`; Material Symbols has none, its heart is `favorite`. A name that starts with a digit is never an example (its identifier needs the underscore rule, which has its own example). */
export const exampleIcon = (pack) => (pack.names.includes('heart') ? 'heart' : pack.names.includes('favorite') ? 'favorite' : pack.names.find((n) => !/^\d/.test(n)))

const table = (head, rows) =>
  [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')

/**
 * Row: [name, category, tags, aliases, useCases, formerNames, glossary?, categories?, formerNotes?]
 * formerNotes = {<former name>: instruction} for the former names that need more than "use the new name" (Heroicons: the *-small icons).
 * categories = every category of an icon that has more than one (the first is `category`); absent otherwise.
 * glossary = {<lang>: [phrase, ...]} from tools/emit/skill/glossary/<pack>.<lang>.json, only when the icon has any.
 */
function catalogFor(pack, glossary = new Map(), { detect } = {}) {
  // Every category of the pack, not only the ones some icon has first: Lucide has categories that only occur as a secondary one.
  const categories = Object.fromEntries(pack.categories.map((c) => [c, []]))
  for (const icon of pack.icons) for (const c of icon.categories) if (categories[c].length === 0) categories[c] = icon.categoryTags
  const empty = (x) => (Array.isArray(x) ? x.length === 0 : x && typeof x === 'object' && Object.keys(x).length === 0)
  const rows = pack.icons.map((i) => {
    const row = [i.name, i.category, i.tags, i.aliases, i.useCases, i.formerNames, glossary.get(i.name) ?? {}, i.categories.length > 1 ? i.categories : [], i.formerNotes ?? {}]
    while (row.length > 2 && empty(row.at(-1))) row.pop() // drop trailing empties
    return JSON.stringify(row)
  })
  // The CLI spells identifiers from these. Absent = the defaults (Solar, Lucide: <Pack>Icons / <Pack>Icon / pack id, every style 24).
  const stems = pack.stems
  const defaults = { collection: `${pascalOf(pack.id)}Icons`, icon: `${pascalOf(pack.id)}Icon`, label: pack.id }
  // (a pack whose viewBox does not start at 0 0, Material Symbols: the origin of each style, `origin: {x, y}`, next to its grid and display size)
  const sizes = Object.fromEntries(pack.styles.map((s) => [s.id, { ...pack.sizeOf(s.id), ...(pack.hasViewBoxOrigin ? { origin: pack.originOf(s.id) } : {}) }]))
  const plainSizes = Object.values(sizes).every((z) => z.viewBox === 24 && z.display === 24)
  const head = {
    pack: pack.id,
    displayName: pack.displayName,
    count: pack.icons.length,
    styles: pack.styles,
    // A style that covers only some icons (Tabler `filled`): the icons it has, so `get`, `search --style` and `info` know which icon exists in which style. Absent for every other pack.
    ...(pack.partialStyles.length ? { partial: Object.fromEntries(pack.partialStyles.map((id) => [id, pack.namesIn(id)])) } : {}),
    ...(JSON.stringify(stems) === JSON.stringify(defaults) ? {} : { identifiers: stems }),
    ...(plainSizes ? {} : { sizes }),
    // A pack with no stroke style has no stroke width: the validator's placeholder is not advertised.
    ...(isFillOnly(pack) ? {} : { strokeWidth: pack.meta.defaultStrokeWidth }),
    // The secondary layer of a duotone style is drawn at the pack's opacity; the CLI's default is 0.5 (Solar), so only a different one is written.
    ...(pack.styles.some((s) => s.duotone) && pack.meta.secondaryOpacity !== 0.5 ? { secondaryOpacity: pack.meta.secondaryOpacity } : {}),
    // outline / fill twins ([outline, filled] pairs: the filled form of an icon is a separate icon of the pack): the CLI links each icon to its twin and back. Absent for a pack that has none.
    ...(pack.twinPairs.length ? { twins: pack.twinPairs } : {}),
    // the pack's own way of saying the filled look (pack.json "looks"): a style id or the twin relation. The CLI reads a look word ("filled", "solid", "tô đặc", "selected") per pack from this. Absent: no filled form (Lucide).
    ...(pack.meta.looks ? { looks: pack.meta.looks } : {}),
    ...(brandLogoCount(pack) ? { brandLogos: brandLogoCount(pack) } : {}),
    ...(brandGlyphNames(pack).length ? { brandGlyphs: brandGlyphNames(pack) } : {}),
    detect,
    license: { ...catalogLicense(pack), notice: attributionLine(pack) },
    licenseName: licenseInfo(pack.meta.license.artwork).name,
    // every licence the icons are under, for running text ("ISC/MIT"); only written when it differs from licenseName
    ...(licenseNames(pack) !== licenseInfo(pack.meta.license.artwork).name ? { licenseNames: licenseNames(pack) } : {}),
    categories,
  }
  const headJson = JSON.stringify(head).slice(0, -1) // reopen the object to append icons one per line
  return `${headJson},"icons":[\n${rows.join(',\n')}\n]}\n`
}

const withComma = (l) => l.replace(/^(.*?\))(\s*\/\/.*)?$/, (_, code, comment = '') => `${code},${comment}`)
const block = (dep) => (dep.note ? `${dep.note}\n\n` : '') + '```\n' + dep.lines.join('\n') + '\n```'

/** The strings that reveal a pack in a project (grep targets), derived from the same naming the emitters use. */
export function detectSignatures(pack, config, naming) {
  const Pascal = naming.pascal(pack.id)
  if (naming.isSingleStyle(pack)) {
    const n = naming.packNames(pack, config)
    return {
      swift: [`import ${n.swift.product}`, `Image(${n.swift.initLabel}:`, `Image(${n.swift.initDecorative}:`, `UIImage.${n.swift.uiKitFactory}(`],
      android: [n.android.drawablePrefix, `${n.android.composeObject}.`, n.android.drawableNamespace],
      web: [n.web.npmName, `.svg#${n.web.symbolPrefix}`],
    }
  }
  const { collection, icon, label } = pack.stems
  return {
    swift: [`import ${collection}`, `Image(${label}:`, `${icon}.`],
    android: [`${naming.snake(pack.id)}_`, `${collection}.`, `${config.mavenGroup}.${pack.id}`],
    web: [`${config.npmScope}/icons-${pack.id}`, `.svg#${pack.id}-`],
  }
}

const fmt = (n) => n.toLocaleString('en-US')

/**
 * Text for a pack with a style that covers only some of its icons (Tabler `filled`): what to check before planning a toggle, and what each platform does with a missing icon.
 * Every placeholder is empty for the other packs, so their text does not change.
 */
function partialVars(pack, naming, config) {
  const empty = { partialIos: '', partialAndroid: '', partialWeb: '', partialStyleGuide: '', partialCount: '', partialStyle: '', partialFull: '' }
  if (!pack.partialStyles.length) return empty
  const [style] = pack.partialStyles
  const full = pack.styles.find((x) => !pack.partialStyles.includes(x.id)).id
  const n = pack.countIn(style)
  const total = pack.names.length
  const Style = pascalOf(style)
  const { collection, icon } = pack.stems
  const label = pack.stems.label
  const FilledEnum = `${icon.replace(/Icon$/, '')}${Style}Icon`
  const ex = pack.has('heart', style) ? 'heart' : pack.namesIn(style)[0]
  const flag = naming.camel(style) // the Bool label of the Swift toggle forms
  const decorative = naming.decorativeLabel(label)
  const missing = pack.names.find((x) => !pack.has(x, style) && /^[a-z]+(-[a-z]+)?$/.test(x)) ?? 'a-b'
  return {
    partialStyle: style,
    partialFull: full,
    partialCount: `${fmt(n)} of ${fmt(total)}`,
    partialIos: `

### Partial coverage: \`${style}\`

\`${style}\` exists for ${fmt(n)} of the ${fmt(total)} icons. Its product (\`import ${collection}${Style}\`) has its own icon enum, \`${FilledEnum}\`, with exactly those ${fmt(n)} cases and a style type of its own: \`.${style}\` is a member of that type only, so the compiler chooses the overload from the second argument, and \`Image(${label}: .${naming.camel(missing)}, .${style})\` does not compile (the icon has no case there). \`.${full}\` keeps the ${fmt(total)}-case \`${icon}\`. Use the same call shape for both:

\`\`\`swift
Image(${label}: .${ex}, .${full})      // ${icon}
Image(${label}: .${ex}, .${style})       // ${FilledEnum}
\`\`\`

\`${FilledEnum}\` converts to and from \`${icon}\`: a failable \`init?(_:)\` from a \`${icon}\` (nil when that icon has no \`${style}\` form) and the \`.${full}\` property back. Check that an icon has \`${style}\` before planning a ${full}/${style} toggle: \`icons info <name> --pack ${pack.id}\` lists its styles.

### Toggle between ${full} and ${style} (selected / active state)

Selected and active states are what \`${style}\` is for. Use the Bool form: it takes the \`${FilledEnum}\` and draws \`${style}\` when the Bool is true and \`${full}\` when it is false.

\`\`\`swift
import ${collection}${Style}                                       // also brings ${collection}${pascalOf(full)}

Image(${label}: .${ex}, ${flag}: isSelected)                              // ${style} when true, ${full} when false
Image(${label}: .${ex}, ${flag}: isSelected, label: Text("Yêu thích"))    // your own, localized, accessibility label
Image(${decorative}: .${ex}, ${flag}: isSelected)                         // hidden from VoiceOver
Label("Yêu thích", ${label}: .${ex}, ${flag}: isSelected)                 // icon next to a visible title
UIImage.${label}(.${ex}, ${flag}: isSelected)                             // UIKit (NSImage.${label}(...) on AppKit)
\`\`\`

- The Bool label is the style id (\`${flag}:\`). The icon parameter is \`${FilledEnum}\`, so an icon without a \`${style}\` form does not compile here either: \`'init(${label}:${flag}:)' is unavailable: This icon is not in ${FilledEnum}, so it has no ${style} version\`. Pass a \`${icon}\` variable and you get the same error plus the way out: convert it with \`${FilledEnum}(icon)\`.
- An icon that may have no \`${style}\` form (a variable of type \`${icon}\`): \`if let filledIcon = ${FilledEnum}(icon) { Image(${label}: filledIcon, ${flag}: isSelected) } else { Image(${label}: icon, .${full}) }\`. When the icon has none, keep \`${full}\` and show the selected state with colour; do not swap in another icon.
- **A ternary on the style argument does not compile**: \`Image(${label}: .${ex}, isSelected ? .${style} : .${full})\` fails with "failed to produce diagnostic for expression". Reason: \`.${style}\` is a member of \`${FilledEnum}Style\` and \`.${full}\` of \`${icon}Style\`, each going with its own icon enum, so the expression has no single type. Write the Bool form above, or a ternary around the whole view: \`isSelected ? Image(${label}: .${ex}, .${style}) : Image(${label}: .${ex}, .${full})\`.
- \`${collection}${Style}\` depends on \`${collection}${pascalOf(full)}\` for this (only a module that sees both bundles can pick one at run time), so linking \`${style}\` also links the \`${full}\` images.`,
    partialAndroid: `

### Partial coverage: \`${style}\`

\`${style}\` exists for ${fmt(n)} of the ${fmt(total)} icons. A missing combination does not exist at all: there is no \`R.drawable.${pack.id}_${naming.snake(missing)}_${style}\` and no \`${collection}.${Style}.${naming.pascal(missing)}\`, so using one is an unresolved reference at build time, not a blank image at run time. Check that an icon has \`${style}\` before planning a ${full}/${style} toggle: \`icons info <name> --pack ${pack.id}\` lists its styles.

### Toggle between ${full} and ${style} (selected / active state)

A plain if/else between the two references (there is no Bool form here; both modules are dependencies):

\`\`\`kotlin
// Compose
import ${config.mavenGroup}.${pack.id}.compose.${collection}
import ${config.mavenGroup}.${pack.id}.compose.${naming.flat(style)}.${naming.pascal(ex)}
import ${config.mavenGroup}.${pack.id}.compose.${naming.flat(full)}.${naming.pascal(ex)}

Icon(
    imageVector = if (selected) ${collection}.${Style}.${naming.pascal(ex)} else ${collection}.${pascalOf(full)}.${naming.pascal(ex)},
    contentDescription = "Favorite",
)

// Views in code
import ${config.mavenGroup}.${pack.id}.${naming.flat(style)}.R as ${pascalOf(pack.id)}${Style}
import ${config.mavenGroup}.${pack.id}.${naming.flat(full)}.R as ${pascalOf(pack.id)}${pascalOf(full)}

imageView.setImageResource(
    if (selected) ${pascalOf(pack.id)}${Style}.drawable.${pack.id}_${naming.snake(ex)}_${style} else ${pascalOf(pack.id)}${pascalOf(full)}.drawable.${pack.id}_${naming.snake(ex)}_${full},
)
\`\`\`

XML alone: a \`<selector>\` drawable, \`res/drawable/${pack.id}_${naming.snake(ex)}_toggle.xml\`, with \`<item android:state_selected="true" android:drawable="@drawable/${pack.id}_${naming.snake(ex)}_${style}" />\` first and \`<item android:drawable="@drawable/${pack.id}_${naming.snake(ex)}_${full}" />\` last, then \`android:src="@drawable/${pack.id}_${naming.snake(ex)}_toggle"\` and \`view.isSelected = selected\`. When the icon has no \`${style}\` form (\`icons info <name> --pack ${pack.id}\`), keep \`${full}\` in both states and change the tint; never substitute another icon.`,
    partialWeb: `

### Partial coverage: \`${style}\`

\`${style}\` exists for ${fmt(n)} of the ${fmt(total)} icons: \`${config.npmScope}/icons-${pack.id}/${style}\` and \`.../react/${style}\` export exactly those, \`.../${style}/<name>\` has a file only for them (a missing deep import fails when the bundler resolves it), and a name missing from the barrel fails type-checking. \`strokeWidth\` applies to \`${full}\` only. \`catalog.json\` lists the styles of every icon. Check that an icon has \`${style}\` before planning a ${full}/${style} toggle.

### Toggle between ${full} and ${style} (selected / active state)

A plain if/else between the two exports, for an icon that has both:

\`\`\`tsx
import { ${naming.pascal(ex)}${Style} } from '${config.npmScope}/icons-${pack.id}/react/${style}'
import { ${naming.pascal(ex)}${pascalOf(full)} } from '${config.npmScope}/icons-${pack.id}/react/${full}'

{selected ? <${naming.pascal(ex)}${Style} /> : <${naming.pascal(ex)}${pascalOf(full)} />}   // React
\`\`\`

\`\`\`ts
import ${naming.camel(ex)}${Style} from '${config.npmScope}/icons-${pack.id}/${style}/${ex}'
import ${naming.camel(ex)}${pascalOf(full)} from '${config.npmScope}/icons-${pack.id}/${full}/${ex}'

toElement(selected ? ${naming.camel(ex)}${Style} : ${naming.camel(ex)}${pascalOf(full)}, { size: 24 })   // web data
\`\`\`

Sprite: \`use.setAttribute('href', selected ? '/sprite/${style}.svg#${pack.id}-${ex}-${style}' : '/sprite/${full}.svg#${pack.id}-${ex}-${full}')\` (serve both sprite files). When the icon has no \`${style}\` form (\`icons info <name> --pack ${pack.id}\`), keep \`${full}\` in both states and change the colour or \`strokeWidth\`; never substitute another icon.`,
    partialStyleGuide: '',
  }
}

/**
 * The selected / active state of a pack with styles: the same icon in two styles (unselected, selected), and how each platform switches between them.
 * A pack whose styles all cover every icon shares one Swift icon enum, so a ternary on the style argument compiles; a pack with a partial style
 * (Tabler `filled`) has two icon enums, so the Swift form is a Bool and the ternary does not compile (see partialVars for the long text).
 */
function toggleVars(pack, naming, { label, exA, exB, ids }) {
  const P = naming.pascal
  const camel = naming.camel
  const unselected = exA
  const selected = pack.meta.looks?.filled?.style ?? pack.meta.looks?.filled?.default ?? pack.styles.find((s) => s.kind === 'fill' && !s.duotone)?.id ?? ids[0]
  const { collection } = pack.stems
  const partial = pack.partialStyles.includes(selected)
  const pair = `\`${unselected}\` unselected, \`${selected}\` selected`
  const common = `Keep one pair across the UI.`
  const icon = exampleIcon(pack)
  const R = (st) => `${P(pack.id)}${P(st)}`
  return {
    iosToggleRule: partial
      ? `**Selected / active state** (${pair}): use the Bool form \`Image(${label}: .${icon}, ${camel(selected)}: isSelected)\`. A ternary on the style argument (\`isSelected ? .${camel(selected)} : .${camel(unselected)}\`) does not compile: the two styles belong to two icon enums, so the expression has no single type. Details under "Toggle between ${unselected} and ${selected}" below. ${common}`
      : `**Selected / active state** (${pair}): both styles share one icon enum, so a ternary on the style argument compiles: \`Image(${label}: .${icon}, isSelected ? .${camel(selected)} : .${camel(unselected)})\` (link and \`import\` both style products). ${common}`,
    androidToggleRule: partial
      ? `**Selected / active state** (${pair}): a plain if/else between the two references (examples under "Toggle between ${unselected} and ${selected}" below), and only for an icon that has \`${selected}\`. ${common}`
      : `**Selected / active state** (${pair}): a plain if/else between the two references. Compose: \`imageVector = if (selected) ${collection}.${P(selected)}.${P(icon)} else ${collection}.${P(unselected)}.${P(icon)}\` (import both \`...compose.${naming.flat(selected)}.${P(icon)}\` and \`...compose.${naming.flat(unselected)}.${P(icon)}\`). Views: \`imageView.setImageResource(if (selected) ${R(selected)}.drawable.${pack.id}_${icon}_${naming.snake(selected)} else ${R(unselected)}.drawable.${pack.id}_${icon}_${naming.snake(unselected)})\` with both \`R\` classes aliased. XML: a \`<selector>\` drawable with \`android:state_selected="true"\`. Depend on both style modules. ${common}`,
    webToggleRule: partial
      ? `**Selected / active state** (${pair}): a plain if/else between the two components or data exports (examples under "Toggle between ${unselected} and ${selected}" below), and only for an icon that has \`${selected}\`. ${common}`
      : `**Selected / active state** (${pair}): a plain if/else. React: \`{selected ? <${P(icon)}${P(selected)} /> : <${P(icon)}${P(unselected)} />}\`; data: \`toElement(selected ? ${icon}${P(selected)} : ${icon}${P(unselected)}, { size })\`; sprite: switch the \`<use href>\` between \`/sprite/${selected}.svg#${pack.id}-${icon}-${selected}\` and \`/sprite/${unselected}.svg#${pack.id}-${icon}-${unselected}\`. Import both styles. ${common}`,
    iosMissingStyleHint: partial
      ? `\`reference to member '${camel(selected)}' cannot be resolved without a contextual type\``
      : `\`Type '${pack.stems.icon}Style' has no member '${camel(ids.includes('bold') ? 'bold' : selected)}'\``,
  }
}

/**
 * What a single-style pack's own sections (sections/<kind>.<pack id>.tpl) may name beyond the shared placeholders: its grid and shown size, the outline / fill twins and the names that start with a digit
 * (one example of each, spelled by naming.identifiers so the text cannot drift from the emitters). Every placeholder exists for every single-style pack; it is only used by a template that wants it.
 */
function singleExtras(pack, naming) {
  const size = pack.sizeOf(pack.styles[0].id)
  const digit = pack.names.find((n) => naming.startsWithDigit(n)) ?? ''
  const d = digit ? naming.identifiers(pack, digit) : null
  return {
    size: String(size.display),
    grid: String(size.viewBox),
    twinCount: String(pack.twinPairs.length),
    brandCount: String(brandLogoCount(pack)),
    digitCount: String(pack.names.filter((n) => naming.startsWithDigit(n)).length),
    dName: digit,
    dSwift: d?.swift.icon ?? '',
    dCompose: d?.android.composeName ?? '',
    dDrawable: d?.android.drawable ?? '',
    dData: d?.web.data ?? '',
    dSprite: d?.web.symbol ?? '',
  }
}

/**
 * Names that start with a digit in a pack with styles (Material Symbols: `3d-rotation`, `123`): one example of each public spelling, from naming.identifiers so the text cannot drift from the emitters.
 * Every placeholder exists for every pack with styles (empty where the pack has no such name); only a template that wants it uses it.
 */
function digitVars(pack, naming, styleA, styleB) {
  const digit = pack.names.find((n) => naming.startsWithDigit(n)) ?? ''
  const a = digit ? naming.identifiers(pack, digit, styleA) : null
  const b = digit ? naming.identifiers(pack, digit, styleB) : null
  return {
    digitCount: String(pack.names.filter((n) => naming.startsWithDigit(n)).length),
    dName: digit,
    dSwift: a?.swift.icon ?? '',
    dCompose: a?.android.composeName ?? '',
    dDrawableA: a?.android.drawable ?? '',
    dDrawableB: b?.android.drawable ?? '',
    dDataA: a?.web.data ?? '',
    dDataB: b?.web.data ?? '',
    dComponentB: b?.web.component ?? '',
    dSpriteB: b?.web.symbol ?? '',
  }
}

/** Placeholders that depend on one pack: the per-pack reference sections and the per-pack lines of SKILL.md. */
function packVars(ctx, pack) {
  const { config, naming } = ctx
  const Pascal = naming.pascal(pack.id)
  const single = naming.isSingleStyle(pack)
  const lic = licenseInfo(pack.meta.license.artwork)
  const keywordNames = pack.names.filter((n) => naming.SWIFT_KEYWORDS.has(naming.camel(n))).map((n) => `\`${n}\``).join(', ') || 'none'
  const names = single ? naming.packNames(pack, config) : null
  const swiftProduct = single ? names.swift.product : `${Pascal}Icons`
  const base = {
    ...partialVars(pack, naming, config),
    id: pack.id,
    Pascal,
    name: pack.displayName,
    package: single ? names.web.npmName : `${config.npmScope}/icons-${pack.id}`,
    count: String(pack.icons.length),
    styleCount: String(pack.styles.length),
    swiftProduct,
    keywordNames,
    strokeWidth: String(pack.meta.defaultStrokeWidth),
    licenseName: lic.name,
    shadowNames: shadowNames(pack.names),
    attribution: `- ${attributionLine(pack)}\n  Licence: ${lic.longName}${lic.url ? ` (${lic.url})` : ''}. Source: ${pack.meta.license.artworkUrl}`,
  }
  if (single) {
    const plan = installPlan(config, pack.id, null, names)
    return {
      ...base,
      ...singleExtras(pack, naming),
      drawableModule: names.android.drawableModule,
      composeModule: names.android.composeModule,
      iosDependency: block({ ...plan.swift, lines: [`// Package.swift`, ...plan.swift.lines.slice(0, -1).map(withComma), '// target dependencies', plan.swift.lines.at(-1)] }),
      androidDependency: block({ ...plan.gradleCompose, lines: [...plan.gradleCompose.lines, `${plan.gradleDrawable.lines.at(-1)}   // only if you also use XML/Views`] }),
      androidArtifacts: table(
        ['View / XML', 'Compose', 'R class (View)', 'Compose package'],
        [[`\`${config.mavenGroup}:${names.android.drawableModule}:${config.version}\``, `\`${config.mavenGroup}:${names.android.composeModule}:${config.version}\``, `\`${names.android.drawableNamespace}.R\``, `\`${names.android.composePackage}\``]],
      ),
      webInstall: block(plan.npm),
    }
  }
  // Example styles. Solar: "linear" (A: the stroked default) and "bold" (B: the filled one); another pack takes its first stroked / filled
  // non-duotone style, and the first style when it has none of that kind.
  const ids = pack.styles.map((s) => s.id)
  const first = (kind) => pack.styles.find((s) => s.kind === kind && !s.duotone)?.id ?? ids[0]
  const fillOnly = isFillOnly(pack)
  // A pack with no stroke style (Phosphor) has its default weight as A ('regular') and the next weight up as B ('bold').
  const exA = ids.includes('linear') ? 'linear' : fillOnly ? (ids.includes('regular') ? 'regular' : first('fill')) : first('stroke')
  // (a pack whose filled look is per family, Material Symbols: B is the filled style of A's family)
  const exB = pack.meta.looks?.filled?.family ? pack.meta.looks.filled.default : ids.includes('bold') ? 'bold' : first('fill')
  const hyphenated = ids.find((id) => id.includes('-'))
  const exOther = hyphenated ?? (fillOnly && exB !== exA ? exB : ids.find((id) => id !== exA)) ?? exA
  const { collection: Collection, icon: IconEnum, label } = pack.stems
  const IconStyleType = `${IconEnum}Style`
  const decorative = naming.decorativeLabel(label)
  const exName = pack.meta.docExample && !/^\d/.test(pack.meta.docExample) ? pack.meta.docExample : exampleIcon(pack)
  const heart = exampleIcon(pack)
  const sizeOf = (id) => pack.sizeOf(id).display
  const perStyleSize = new Set(ids.map(sizeOf)).size > 1
  const hasDuotone = pack.styles.some((s) => s.duotone)
  const strokeIds = pack.styles.filter((s) => s.kind === 'stroke').map((s) => s.id).sort((a, b) => (b === 'linear') - (a === 'linear'))
  const plan = installPlan(config, pack.id, exA, null, pack.stems)
  const planB = installPlan(config, pack.id, exB, null, pack.stems)
  const styleSeg = naming.flat
  const pkg = base.package
  const P = naming.pascal
  const biggest = Math.max(...ids.map(sizeOf))
  const smaller = ids.filter((id) => sizeOf(id) < biggest).map((id) => `\`${id}\``).join(' or ')
  const sizeSentence = perStyleSize ? ids.map((id) => `\`${id}\` ${sizeOf(id)}`).join(', ') : ''
  const opacity = pack.meta.secondaryOpacity
  const grid = pack.sizeOf(exA).viewBox
  const duo = pack.styles.find((s) => s.duotone)?.id
  const strokeFixed = strokeIds.length ? `${strokeIds.map((id) => `\`${id}\``).join(', ')} stroke width is fixed at ${pack.meta.defaultStrokeWidth}` : ''
  return {
    ...base,
    swiftProduct: Collection,
    Collection,
    IconEnum,
    IconStyleType,
    label,
    decorativeLabel: decorative,
    exA, exAPascal: P(exA), exACamel: naming.camel(exA),
    exB, exBPascal: P(exB), exBCamel: naming.camel(exB), exBSnake: naming.snake(exB), exBFlat: styleSeg(exB),
    ...digitVars(pack, naming, exA, exB),
    exName,
    exNameCamel: naming.camel(exName),
    exNamePascal: P(exName),
    exNameSnake: naming.snake(exName),
    exNameSpaced: exName.replaceAll('-', ' '),
    sizeA: String(sizeOf(exA)),
    sizeB: String(sizeOf(exB)),
    iosSizeRule: perStyleSize
      ? `Each style has its own design size and its image is exactly that many points wide: ${sizeSentence}. Pick the style by the size you will render it at; do not scale ${smaller} up. Size an icon with \`.resizable().frame(width:height:)\` in SwiftUI, or with the image view's constraints in UIKit/AppKit.`
      : grid !== sizeOf(exA)
        ? `The artwork is drawn on a ${grid} x ${grid} grid and the image is ${sizeOf(exA)} pt wide (its intrinsic size): size it with \`.resizable().frame(width:height:)\` in SwiftUI, or with the image view's constraints in UIKit/AppKit.`
        : `The artwork is a ${sizeOf(exA)} x ${sizeOf(exA)} grid: size it with \`.resizable().frame(width:height:)\` in SwiftUI, or with the image view's constraints in UIKit/AppKit.`,
    iosTintRule: fillOnly
      ? `**Single tint only.** ${hasDuotone ? `The \`${duo}\` style draws its secondary layer at a fixed ${percent(opacity)} opacity` : 'Colour is one tint'}, with no second colour. There is no stroke width in this pack (every style is made of filled shapes). Do not try to set a secondary colour.`
      : hasDuotone
      ? '**Single tint only.** Duotone styles draw the secondary layer at a fixed 50% opacity. Stroke width cannot be changed. Do not try to set either.'
      : `**Single tint only.** ${strokeFixed ? `The ${strokeFixed} and cannot be changed.` : ''} Do not try to set it.`,
    androidTintRule: fillOnly
      ? `**Single tint only.** ${hasDuotone ? `The \`${duo}\` style keeps its secondary layer at a fixed ${percent(opacity)} opacity` : 'One colour'}; there is no stroke width in this pack. Tint with \`app:tint\` / \`Icon(tint = ...)\`.`
      : hasDuotone
      ? '**Single tint only.** Duotone styles keep the secondary layer at a fixed 50% opacity; stroke width is fixed. Tint with `app:tint` / `Icon(tint = ...)`.'
      : `**Single tint only.** ${strokeFixed ? `The ${strokeFixed}.` : ''} Tint with \`app:tint\` / \`Icon(tint = ...)\`.`,
    androidSizeRule: perStyleSize
      ? `- **Sizes.** Each drawable and each \`ImageVector\` carries its style's design size in dp: ${sizeSentence}. Match \`layout_width\`/\`layout_height\` (or \`Modifier.size\`) to it, and pick the style by the size you will show it at; do not scale ${smaller} up.\n`
      : '',
    ...toggleVars(pack, naming, { label, exA, exB, ids }),
    iosStyleRule: hyphenated ? `; the style accessor is \`.${naming.camel(hyphenated)}\` for \`${hyphenated}\`` : '',
    styleConsts: `${IconStyleType}.${naming.camel(exA)}, .${naming.camel(exOther)}`,
    androidResourceRule: `\`${exName}\` + \`${exOther}\` is \`${pack.id}_${naming.snake(exName)}_${naming.snake(exOther)}\``,
    androidAccessorRule: `\`${exName}\` is \`${Collection}.${P(exB)}.${P(exName)}\`${hyphenated ? `, \`${hyphenated}\` is \`${Collection}.${P(hyphenated)}\`` : ''}`,
    webIdentifierRule: `Identifiers: React component \`PascalName + PascalStyle\` (\`${P(exName)}${P(exOther)}\`); data export \`camelName + PascalStyle\` (\`${naming.camel(exName)}${P(exOther)}\`); sprite id \`${pack.id}-${exName}-${exOther}\`.`,
    webStrokeProp: `only ${strokeIds.join(', ')}; default ${pack.meta.defaultStrokeWidth}`,
    webSizeProp: perStyleSize ? `the style's design size (${ids.map((id) => `${id} ${sizeOf(id)}`).join(', ')})` : String(sizeOf(exA)),
    webSizeComment: perStyleSize ? `design size of the style (${ids.map((id) => `${id} ${sizeOf(id)}`).join(', ')})` : `${sizeOf(exB)}px`,
    webReactExample: [
      `import { ${P(heart)}${P(exB)}, ${P(exName)}${P(exB)} } from '${pkg}/react/${exB}'`,
      `import { ${P(heart)}${P(exA)} } from '${pkg}/react/${exA}'`,
      ...(hasDuotone ? [`import { ${P(heart)}${P(pack.styles.find((s) => s.duotone).id)} } from '${pkg}/react/${pack.styles.find((s) => s.duotone).id}'`] : []),
      '',
      `${`<${P(heart)}${P(exB)} />`.padEnd(48)}// ${perStyleSize ? `${sizeOf(exB)}px here (the design size of ${exB}), currentColor` : `${sizeOf(exB)}px, currentColor`}`,
      `<${P(heart)}${P(exA)} size={20} color="#e11d48"${fillOnly ? '' : ' strokeWidth={2}'} />`,
      ...(hasDuotone ? [`<${P(heart)}${P(pack.styles.find((s) => s.duotone).id)} secondaryColor="#93c5fd" secondaryOpacity={1} />`] : []),
      `<${P(heart)}${P(exB)} title="Favorite" className="text-rose-500" />`,
    ].join('\n'),
    webPropsInterface: [
      `interface IconProps extends Omit<SVGProps<SVGSVGElement>, ${fillOnly ? "'color' | 'strokeWidth'" : "'color'"}> {`,
      `  size?: number | string          // default ${perStyleSize ? "the style's design size" : sizeOf(exA)}`,
      '  color?: string                  // default currentColor',
      ...(fillOnly ? [] : [`  strokeWidth?: number | string   // only ${strokeIds.join(', ')}; default ${pack.meta.defaultStrokeWidth}`]),
      ...(hasDuotone ? [`  secondaryColor?: string         // only ${fillOnly ? `the \`${duo}\` style` : 'the two duotone styles'}`, `  secondaryOpacity?: number       // default ${opacity}`] : []),
      '  title?: string                  // with title: role="img"; without: aria-hidden',
      '}',
    ].join('\n'),
    webDeepExample: `${pkg}/react/${exB}/${heart}`,
    webSpriteSize: String(sizeOf(exA)),
    webSpriteStyle: exA,
    webSpriteStyleAttr: fillOnly ? 'color: crimson' : 'color: crimson; --icon-stroke-width: 2',
    webCssVars: fillOnly
      ? `CSS variables of this pack (no stroke width exists here): ${hasDuotone ? `\`--icon-secondary-color\`, \`--icon-secondary-opacity\` (the \`${duo}\` style only, default ${opacity}); ` : ''}colour comes from CSS \`color\`.`
      : 'CSS variables shared by all packs: `--icon-stroke-width`, `--icon-secondary-color`, `--icon-secondary-opacity`.',
    webOnlyProps: fillOnly
      ? `\`secondaryColor\` / \`secondaryOpacity\` are web-only and only affect \`${duo}\`; \`strokeWidth\` does not exist for this pack.`
      : '`strokeWidth` and `secondary*` props are web-only; they have no effect on filled styles.',
    gridSize: String(grid),
    secondaryPercent: percent(opacity),
    secondaryOpacity: String(opacity),
    duotoneStyle: duo ?? '',
    bundleNote: `One icon is tiny either way when the bundler honours \`sideEffects: false\` (the package README lists the measured sizes).`,
    iosDependency: block({ ...plan.swift, lines: [`// Package.swift`, ...plan.swift.lines.slice(0, -1).map(withComma), '// target dependencies', plan.swift.lines.at(-1)] }),
    androidDependency: block({ ...planB.gradleCompose, lines: [...planB.gradleCompose.lines, `${planB.gradleDrawable.lines.at(-1)}   // only if you also use XML/Views`] }),
    webInstall: block(planB.npm),
    styles: pack.styles.map((s) => `\`${s.id}\``).join(', '),
    styleIds: pack.styles.map((s) => s.id).join(' | '),
    stylesTable: fillOnly
      ? table(
          ['style', 'look', 'colour layers', grid !== sizeOf(exA) ? `design size (drawn on a ${grid} grid, shown at ${sizeOf(exA)})` : 'design size (px / dp / pt)'],
          pack.styles.map((s) => [
            `\`${s.id}\``,
            fillOnlyLook(s, opacity),
            s.duotone ? `two (secondary layer at ${percent(opacity)} opacity)` : 'one',
            String(sizeOf(s.id)),
          ]),
        )
      : table(
          ['style', 'look', 'colour layers', 'native stroke width', 'web strokeWidth prop', perStyleSize ? 'design size (px / dp / pt)' : 'size (relative)'],
          pack.styles.map((s) => [
            `\`${s.id}\``,
            s.kind === 'fill' ? 'filled shapes' : 'outlined strokes',
            s.duotone ? 'two (secondary layer at 50% opacity)' : 'one',
            s.kind === 'stroke' ? `fixed ${pack.meta.defaultStrokeWidth}` : 'n/a (filled)',
            s.kind === 'stroke' ? 'yes' : 'no',
            perStyleSize ? String(sizeOf(s.id)) : s.duotone ? 'largest' : 'smaller',
          ]),
        ),
    iosProducts: table(
      ['style', 'SwiftPM product', 'accessor'],
      pack.styles.map((s) => [`\`${s.id}\``, `\`${Collection}${P(s.id)}\``, `\`.${naming.camel(s.id)}\``]),
    ),
    androidArtifacts: table(
      ['style', 'View / XML', 'Compose', 'R alias (View)', 'Compose package'],
      pack.styles.map((s) => [
        `\`${s.id}\``,
        `\`${config.mavenGroup}:${pack.id}-drawable-${s.id}:${config.version}\``,
        `\`${config.mavenGroup}:${pack.id}-compose-${s.id}:${config.version}\``,
        `\`import ${config.mavenGroup}.${pack.id}.${styleSeg(s.id)}.R as ${Pascal}${P(s.id)}\``,
        `\`${config.mavenGroup}.${pack.id}.compose.${styleSeg(s.id)}\``,
      ]),
    ),
    webImports: table(
      ['style', 'React barrel', 'data barrel', 'sprite'],
      pack.styles.map((s) => [`\`${s.id}\``, `\`${pkg}/react/${s.id}\``, `\`${pkg}/${s.id}\``, `\`${pkg}/sprite/${s.id}.svg\``]),
    ),
  }
}

/** The SKILL.md bullet for packs whose filled look is a separate icon, `heart` and `heart-fill` ('' when no pack has twins). */
function twinNote(packs) {
  if (!packs.length) return ''
  const names = packs.map((p) => `${p.displayName} (${fmt(p.twinPairs.length)} pairs)`).join(', ')
  return `- **Outline / fill twins** (${names}): the pack has one style (no \`--style\`), but the filled look of an icon is a separate icon, \`X-fill\` (\`person-fill-add\` for \`person-add\`), linked to the plain one. **Use the plain icon by default and its -fill twin for the selected / active state of the same control** (\`heart\` then \`heart-fill\`); never use the two as if they were different icons, and do not pick a \`-fill\` icon for something that never toggles. \`info <name>\` names the twin (\`--json\`: \`filledTwin\` / \`outlineTwin\`, or \`twin:null\`), \`get\` says it in one line (\`twin\` in \`--json\`), and a search lists the plain icon with its twin and no \`-fill\` row of its own. A look word in the query (\`"heart filled"\`, \`"star solid"\`, \`"tô đặc"\`, a selected state such as \`"ngôi sao đã chọn"\`; \`"outline"\`, \`"viền"\`) is read as the look, not as a search word (searched with \`--pack\`: note \`twin_read\`, \`--json\`: \`twinRead\`; searched across packs: note \`look_read\`, \`--json\`: \`lookRead\`, where this pack answers with the twins and the other packs with the style they say the filled look with) and the rows are the filled twins; a row marked \`no filled twin\` (note \`twin_missing\`) has none: keep it and show the selected state with colour. \`--style filled\` is an error for such a pack (\`no_styles\`); the message says where the filled look is. An icon with no twin (\`twin: none\`) keeps its one form. \`person-check-fill\`, \`person-dash-fill\` and \`person-x-fill\` are older filled drawings, not twins: the filled twin of \`person-check\` is \`person-fill-check\` (\`info\` and \`get\` say so).
`
}

/** The sentence of step 4 about the filled look ('' when no pack of the skill has one): every pack says it its own way, from its pack.json "looks". */
function lookNote(packs) {
  const have = packs.filter((p) => p.meta.looks?.filled)
  if (!have.length) return ''
  const way = (p) => {
    const f = p.meta.looks.filled
    if (f.twin) return `${p.displayName} the \`-fill\` twin icon`
    if (f.family) return `${p.displayName} the filled style of the family (${Object.entries(f.family).map(([base, filled]) => `\`--style ${base}\` gives \`${filled}\``).join(', ')}; \`${f.default}\` when no family is named)`
    return `${p.displayName} \`--style ${f.style}\``
  }
  const left = packs.filter((p) => !p.meta.looks?.filled)
  return ` **The filled look is the exception, because every pack says it its own way**: a look word in the query (\`filled\`, \`fill\`, \`solid\`, \`tô đặc\`, \`dạng đặc\`, \`kiểu đặc\`) or a selected-state word next to an icon noun (\`selected\`, \`đã chọn\`, \`đang chọn\`: \`"ngôi sao đã chọn"\` is the filled star; **\`active\` is not one of them**: in either order, \`"active bookmark"\` or \`"bookmark active"\`, it is set aside, listed in \`ignored\`, and the note \`state_not_drawn\` says the icon does not draw the state and how the pack shows a selected state) is read for each searched pack from that pack's own data (\`looks\` in its catalog): ${have.map(way).join(', ')}. With or without \`--pack\`, the rows of every such pack are the filled form, and the note \`look_read\` (\`--json\`: \`lookRead\`) names how each pack was read${left.length ? ` and which pack was left out because it has no filled form (${left.map((p) => p.displayName).join(', ')})` : ''}. To choose a style yourself pass \`--pack\` and \`--style\`${have.some((p) => p.meta.looks.filled.family) ? '; when the product uses one family, pass \`--style <family>\` together with the look word (a look word alone reads the default family)' : ''}. **The outline look is read the same way**: \`outline\`, \`outlined\`, \`viền\` (\`"home outline"\`, \`"trái tim viền"\`) asks for the unfilled form, which a pack with styles says as its base style (\`--style outlined\`, or the family named with \`--style\`), a pack with outline / fill twins as the plain icon, and a single-style pack as its only style; the note is \`look_read\` (or \`style_read\` / \`twin_read\` for one pack). A request that is an icon's own name (\`"done outline"\`) is that icon.`
}

/** The SKILL.md bullet for packs with a style that covers only some icons ('' when no pack has one). */
function partialNote(packs) {
  const list = packs.filter((p) => p.partialStyles.length)
  if (!list.length) return ''
  const one = (p) => p.partialStyles.map((style) => `${p.displayName} \`${style}\` (${fmt(p.countIn(style))} of ${fmt(p.names.length)} icons)`).join(', ')
  return `- A style that covers only some icons (${list.map(one).join('; ')}): an icon it lacks cannot be used in that style on any platform (a compile or bundle error, never a blank image). \`get <name> --style <s>\` for such an icon fails and names the styles it has; \`list --style <s>\` returns only icons that have the style; \`search --style <s>\` is ranked without the style first, so when the best icon lacks it the first row is that icon marked not available (\`hasStyle:false\`, confidence low) followed by other icons that have the style (never a silent substitute: ship the first row in a style it has); \`info <name>\` lists an icon's styles; a search hit that lacks some style says which it has. **Check availability before planning a toggle between two styles.** The packs' own default style is complete: plan with it, and use the partial style for selected / active states only after \`info\` shows the icon has it.\n`
}

/** One line per pack for the SKILL.md "platform limits" bullets. */
function formsLines(ctx, packs) {
  const { config, naming } = ctx
  const lines = { ios: [], android: [], web: [] }
  for (const p of packs) {
    const Pascal = naming.pascal(p.id)
    const ex = exampleIcon(p)
    const exC = naming.camel(ex)
    const exP = naming.pascal(ex)
    const exS = naming.snake(ex)
    if (naming.isSingleStyle(p)) {
      const n = naming.packNames(p, config)
      lines.ios.push(`  - ${p.displayName} (single style): \`import ${n.swift.product}\`, \`Image(${n.swift.initLabel}: .${exC})\`, \`Image(${n.swift.initDecorative}: .${exC})\`, \`${n.swift.enumName}.${exC}.accessibilityLabel\`; no style argument`)
      lines.android.push(`  - ${p.displayName}: \`@drawable/${n.android.drawablePrefix}${exS}\`, \`${Pascal}R.drawable.${n.android.drawablePrefix}${exS}\` (\`import ${n.android.drawableNamespace}.R as ${Pascal}R\`), \`${n.android.composeObject}.${exP}\``)
      lines.web.push(`  - ${p.displayName} (single style): \`${n.web.npmName}/react/icons\`, \`${n.web.npmName}/icons/${ex}\`, sprite \`/sprite.svg#${n.web.symbolPrefix}${ex}\`; components and data end in \`Icon\` (\`${exP}Icon\`, \`${exC}Icon\`)`)
    } else {
      const s = p.styles.find((x) => x.id === 'bold')?.id ?? p.styles[0].id
      const { collection, icon, label } = p.stems
      lines.ios.push(`  - ${p.displayName}: \`import ${collection}${naming.pascal(s)}\`, \`Image(${label}: .${exC}, .${naming.camel(s)})\`, \`Image(${naming.decorativeLabel(label)}: .${exC}, .${naming.camel(s)})\`, \`${icon}.${exC}.accessibilityLabel\``)
      lines.android.push(`  - ${p.displayName}: \`@drawable/${p.id}_${exS}_${naming.snake(s)}\`, \`${Pascal}${naming.pascal(s)}.drawable.${p.id}_${exS}_${naming.snake(s)}\`, \`${collection}.${naming.pascal(s)}.${exP}\``)
      lines.web.push(`  - ${p.displayName}: \`${config.npmScope}/icons-${p.id}/react/${s}\`, \`${config.npmScope}/icons-${p.id}/${s}/${ex}\`, sprite \`/sprite/${s}.svg#${p.id}-${ex}-${s}\``)
      // a style that has only some of the icons: the call shape stays, the missing icon does not exist
      for (const style of p.partialStyles) {
        const filled = `${p.stems.icon.replace(/Icon$/, '')}${naming.pascal(style)}Icon`
        lines.ios.push(`    (\`.${naming.camel(style)}\` has only ${fmt(p.countIn(style))} of the ${fmt(p.names.length)} icons: \`import ${collection}${naming.pascal(style)}\`, enum \`${filled}\`; an icon it lacks does not compile)`)
        lines.android.push(`    (\`${style}\` has only ${fmt(p.countIn(style))} icons: \`${p.id}_<name>_${naming.snake(style)}\` and \`${collection}.${naming.pascal(style)}.<Name>\` do not exist for the others, an unresolved reference)`)
        lines.web.push(`    (\`${style}\` has only ${fmt(p.countIn(style))} icons: the others have no \`/${style}/<name>\` file and no barrel export)`)
      }
    }
  }
  return Object.fromEntries(Object.entries(lines).map(([k, v]) => [k, v.join('\n')]))
}

function referenceVars(ctx) {
  const { config, packs, naming } = ctx
  const packsVars = new Map(packs.map((p) => [p.id, packVars(ctx, p)]))
  const single = (p) => naming.isSingleStyle(p)
  const countLine = packs.map((p) => `${p.displayName} (\`${p.id}\`): ${p.icons.length} icons, ${single(p) ? 'single style' : `${p.styles.length} styles`}`).join('; ')
  const required = packs.filter(attributionRequired)
  const optional = packs.filter((p) => !attributionRequired(p))
  // "A", "A and B", "A, B and C"
  const names = (list) => list.map((p) => p.displayName).reduce((acc, n, i, all) => (i === 0 ? n : i === all.length - 1 ? `${acc} and ${n}` : `${acc}, ${n}`), '')
  const optionalLicenses = [...new Set(optional.flatMap((p) => licenseNames(p).split('/')))].join('/') // the licences of the packs that need no credit, from their own pack.json
  const detect = (p) => {
    const d = detectSignatures(p, config, naming)
    return `${p.displayName}: ${[...d.swift.slice(0, 2), ...d.android.slice(0, 2), ...d.web.slice(0, 1)].map((x) => `\`${x}\``).join(', ')}`
  }
  const repo = repoInfo(config.project?.repository)
  // Per-channel install state ("published" in the config): the Git URL (SwiftPM, and the skill's own `npx skills add`) is live once the repository is pushed.
  const channelNames = { swift: 'SwiftPM (the Git URL)', npm: 'npm', maven: 'Maven / Gradle' }
  const notLive = Object.keys(channelNames).filter((c) => !config.published[c]).map((c) => channelNames[c])
  // The local route of each channel, named only while that channel is not live.
  const localRoutes = { swift: 'a local SwiftPM path', maven: '`android/build/localRepo`', npm: 'an `npm pack` tarball' }
  const notLiveRoutes = Object.keys(localRoutes).filter((c) => !config.published[c]).map((c) => localRoutes[c])
  // A pack with no stroke style has no stroke width to name (Phosphor's 16 is a validator placeholder).
  const stroked = packs.filter((p) => !isFillOnly(p))
  const unstroked = packs.filter(isFillOnly)
  const strokeWidths = [...new Set(stroked.map((p) => p.meta.defaultStrokeWidth))]
  const duotonePacks = packs.filter((p) => p.styles.some((s) => s.duotone))
  const opacities = [...new Set(duotonePacks.map((p) => percent(p.meta.secondaryOpacity)))]
  const logoPacks = packs.filter((p) => brandLogoCount(p) > 0)
  const brandPacks = packs.filter((p) => brandLogoCount(p) > 0 || brandGlyphNames(p).length > 0)
  const creditSummary = [
    required.length ? `- **Credit required** (visible in the product): ${names(required)}.` : '',
    optional.length ? `- **No visible credit required** (the licence does not ask to name the authors in the product): ${names(optional)}. ${optional.length > 1 ? 'Their' : 'Its'} licence notice still has to accompany copies of the icons: list it where the project keeps its open-source licence notices, as for any ${optionalLicenses} dependency.` : '',
  ].filter(Boolean).join('\n')
  const packTable = table(
    ['pack (`--pack`)', 'icons', 'styles (`--style`)', 'licence', 'visible credit in the product', 'brand logos'],
    packs.map((p) => [
      `\`${p.id}\` (${p.displayName})`,
      String(p.icons.length),
      single(p) ? `one (no \`--style\`${p.twinPairs.length ? `; ${fmt(p.twinPairs.length)} icons have a filled twin, \`X-fill\`` : ''})` : p.styles.map((s) => `\`${s.id}\`${p.partialStyles.includes(s.id) ? ` (only ${fmt(p.countIn(s.id))} icons)` : ''}`).join(', '),
      licenseInfo(p.meta.license.artwork).name,
      attributionRequired(p) ? 'required' : 'not required',
      brandLogoCount(p) ? `yes (${brandLogoCount(p)})` : brandGlyphNames(p).length ? `only ${brandGlyphNames(p).join(', ')}` : 'no',
    ]),
  )
  const forms = formsLines(ctx, packs)
  const first = packsVars.get(packs[0].id)
  const twinPacks = packs.filter((p) => p.twinPairs.length)
  return {
    skillName: config.skillName,
    version: config.version,
    installLine: repo && config.published.swift
      ? `npx skills add ${repo.shorthand} --skill ${config.skillName}`
      : `# not on a Git host yet: copy this folder into the project's .claude/skills/ (or ~/.claude/skills/)`,
    unpublishedNote: notLive.length
      ? `\n   **Not live yet: ${notLive.join(', ')}.** For such a channel \`get\` says so and prints the route that works from a clone of the repository (${repo ? `\`git clone ${repo.url}.git\`` : 'a `git clone`'}): ${notLiveRoutes.join(', ')}. Do not tell the user to run a bare \`npm install\` or a registry Gradle line for a channel that is not live, and do not invent a URL.`
      : '',
    npmScope: config.npmScope,
    mavenGroup: config.mavenGroup,
    swiftPackage: config.swiftPackage,
    iosMin: config.apple.iOS.replace(/\.0$/, ''),
    macosMin: config.apple.macOS.replace(/\.0$/, ''),
    minSdk: String(config.android.minSdk),
    packIds: packs.map((p) => `\`${p.id}\``).join(', '),
    packNamesQuoted: packs.map((p) => `"${p.displayName}"`).join(', '),
    countLine,
    packTable,
    detectSummary: packs.map(detect).join('; '),
    choiceHint: packs.map((p) => `${p.displayName}: ${single(p) ? 'one outline style' : `${p.styles.length} styles`}, ${attributionRequired(p) ? 'credit required' : 'no credit required'}`).join('; '),
    attributionRule: [
      required.length ? `${names(required)} needs a visible credit in the product: if the project has none yet, tell the user once and offer the text.` : '',
      optional.length ? `${names(optional)} ${optional.length > 1 ? 'need' : 'needs'} no visible credit, but ${optional.length > 1 ? 'their' : 'its'} licence text must accompany the icons: list it wherever the project keeps its open-source licence notices, as for any ${optionalLicenses} dependency (if the project has no such list, tell the user once).` : '',
    ].filter(Boolean).join(' '),
    // Only a pack whose styles have different design sizes needs this bullet (Heroicons: 24, 24, 20, 16).
    sizeNote: packs
      .filter((p) => new Set(p.styles.map((s) => p.sizeOf(s.id).display)).size > 1)
      .map((p) => `- **Sizes (${p.displayName}):** each style has its own design size, ${p.styles.map((s) => `\`${s.id}\` ${p.sizeOf(s.id).display}`).join(', ')}. Without an explicit size every platform renders a style at its design size (SwiftUI/UIKit/AppKit intrinsic size in points, Android drawable and \`ImageVector\` dp, web \`size\` default, sprite symbol). Pick the style by the size the icon will be shown at; do not scale ${p.styles.filter((s) => p.sizeOf(s.id).display < Math.max(...p.styles.map((x) => p.sizeOf(x.id).display))).map((s) => `\`${s.id}\``).join(' or ')} up to fill a bigger box.\n`)
      .join(''),
    strokeNote: strokeWidths.length === 1 ? String(strokeWidths[0]) : stroked.map((p) => `${p.displayName} ${p.meta.defaultStrokeWidth}`).join(', '),
    noStrokePacks: unstroked.length ? `; ${names(unstroked)} ${unstroked.length > 1 ? 'have' : 'has'} no stroke at all, every style is made of filled shapes` : '',
    duotoneOpacity: opacities.length === 1 ? opacities[0] : duotonePacks.map((p) => `${p.displayName} ${percent(p.meta.secondaryOpacity)}`).join(', '),
    brandLogoNote: brandPacks.length
      ? `Packs that ship brand marks: ${brandPacks.map((p) => `${p.displayName} (${brandSummary(p)}${brandLogoCount(p) ? `, in the \`brands\` category: \`icons list --pack ${p.id} --category brands\`` : ''})`).join('; ')}. A pack that ships one brand glyph (${brandPacks.filter((p) => !brandLogoCount(p)).map((p) => `${p.displayName}'s ${brandGlyphNames(p).map((g) => `\`${g}\``).join(' and ')}`).join(', ') || 'none here'}) answers that brand and no other; a generic icon that merely shares a brand's name (a fruit named \`apple\`) is not that brand's logo.`
      : 'No pack ships brand logos.',
    decorativeForms: packs.map((p) => `\`Image(${naming.decorativeLabel(p.stems.label)}:)\``).join(' / '),
    labelForms: packs.map((p) => (single(p) ? `\`Image(${p.stems.label}:label: Text("..."))\`` : `\`Image(${p.stems.label}:_:label: Text("..."))\``)).join(' / '),
    iosForms: forms.ios,
    androidForms: forms.android,
    webForms: forms.web,
    styleSummary: packs.map((p) => (single(p) ? `${p.id}: none` : `${p.id}: ${p.styles.map((s) => s.id).join(' | ')}`)).join('; '),
    creditSummary,
    partialNote: partialNote(packs),
    twinNote: twinNote(twinPacks),
    lookNote: lookNote(packs),
    coverageSentence: packs.some((p) => p.partialStyles.length) ? `A pack with several styles has every icon in every style, except where its section below says a style covers only some of them (${packs.filter((p) => p.partialStyles.length).map((p) => `${p.displayName}: ${p.partialStyles.map((x) => `\`${x}\` ${fmt(p.countIn(x))} of ${fmt(p.names.length)} icons`).join(', ')}`).join('; ')})` : 'A pack with several styles has every icon in every style',
    // placeholders of the per-pack sections that exist so the shared render() check stays strict
    sections: '',
    _packs: packsVars,
    // kept for templates that still say "the first pack"
    p0Id: first.id,
  }
}

/** The per-pack sections of one reference file, joined. Section templates live in skill/sections/<kind>.<multi|single>.tpl. */
function sectionsFor(kind, ctx, vars) {
  const parts = []
  for (const pack of ctx.packs) {
    const single = ctx.naming.isSingleStyle(pack)
    // A pack may have its own text for a kind (sections/<kind>.<pack id>.tpl): its style guidance is its own.
    const own = `sections/${kind}.${pack.id}.tpl`
    const file = fs.existsSync(path.join(TPL_DIR, own)) ? own : `sections/${kind}.${(kind === 'attribution' ? !attributionRequired(pack) : single) ? 'single' : 'multi'}.tpl`
    const v = { ...vars, ...vars._packs.get(pack.id) }
    if (kind === 'attribution') {
      const l = pack.meta.license
      const lic = licenseInfo(l.artwork)
      if (!attributionRequired(pack)) {
        const extra = (l.additional ?? []).map((a) => `${a.scope} are ${licenseInfo(a.spdx).name}`).join('; ')
        v.licenseSummary = l.artwork === 'Apache-2.0'
          ? `The icon artwork is licensed **${lic.name}**${l.artworkAuthor ? ` (the artwork is ${l.artworkAuthor}'s${l.packagedBy ? `; the files are repackaged by ${l.packagedBy.author}, also ${licenseInfo(l.packagedBy.license).name}` : ''})` : ''}. Three separate things:\n\n- **Visible credit: not required.** The licence does not ask for the authors to be named in the product's UI.\n- **Licence text: required.** The licence asks that a copy of it accompany every redistribution of the work. A product that ships the icons (an app bundle, a website bundle, a library) redistributes them, so treat ${pack.displayName} like any other ${lic.name} dependency.\n- **Changes: stated.** The licence asks that significant changes be stated: ${l.changes.join(' ')}`
          : `The icon artwork is licensed **${lic.name}**${extra ? ` (${extra})` : ''}. Two separate things:\n\n- **Visible credit: not required.** The licence does not ask for the authors to be named in the product's UI.\n- **Licence notice: required.** The licence asks for its copyright and permission notice to appear in all copies (and, for the MIT part, substantial portions) of the icons. A product that ships the icons (an app bundle, a website bundle, a library) contains such copies, so treat ${pack.displayName} like any other ${lic.name === 'MIT' ? 'MIT' : `${lic.name}/MIT`} dependency.`
        v.attributionSteps = [
          '1. Do not add a visible credit next to the icons; none is required.',
          `2. Add ${pack.displayName} to wherever the project already keeps its open-source licence notices (an in-app Licenses / Acknowledgements screen, a bundled third-party-notices file, a \`NOTICE\` / \`THIRD_PARTY\` file in the repo), with the licence text from \`NOTICE\` in this skill's folder (copy it, do not retype it). Look for that place first: grep for \`LICENSE\`, \`NOTICE\`, \`licenses\`, \`acknowledg\`.`,
          '3. If the project keeps no such list, tell the user once and offer to add one; do not invent a UI credit instead.',
          '4. If the project redistributes the icon files or publishes a library that contains them, ship `NOTICE` with them as well.',
          '5. If the user wants to credit the authors visibly anyway, the line above is fine (it is optional).',
          '6. Do not claim the icons are original work.',
        ].join('\n')
        if (l.artwork === 'Apache-2.0') v.attributionSteps += `\n7. Say what was changed when you redistribute the converted files: the \`NOTICE\` in this skill's folder lists the changes (mechanical conversion, weight 400 only, nothing redrawn); keep that text with them, and say so too for any edit of your own.`
      }
    }
    parts.push(render(read(file), v, file).trim())
  }
  return parts.join('\n\n')
}

/** @param {import('../cli.mjs').EmitContext} ctx */
export async function emit(ctx) {
  const { root, config, packs, fsx } = ctx
  const vars = referenceVars(ctx)
  const files = new Map()
  const header = `GENERATED by tools/emit/skill.mjs from the project configuration and packs/*. Do not edit; run: node tools/cli.mjs gen --only skill`

  const glossary = loadGlossary(packs, ctx.glossaryDir ?? path.join(TPL_DIR, 'glossary'), config.packs)
  for (const pack of packs) files.set(`catalog/${pack.id}.json`, catalogFor(pack, glossary.get(pack.id), { detect: detectSignatures(pack, config, ctx.naming) }))
  files.set('NOTICE', noticeText(packs))
  // The folder is installed on its own (plugin, npx skills, cp -R) and its NOTICE says "see LICENSE", so it carries a copy of the root LICENSE.
  // (Tests generate into a temp root that has none: they take the repository's.)
  const licenseRoot = fs.existsSync(path.join(root, 'LICENSE')) ? root : REPO_ROOT
  files.set('LICENSE', fs.readFileSync(path.join(licenseRoot, 'LICENSE'), 'utf8'))

  const synonyms = JSON.parse(read('synonyms.json'))
  const synKeys = Object.fromEntries(Object.entries(synonyms).filter(([k]) => !k.startsWith('_')).sort(([a], [b]) => (a < b ? -1 : 1)))
  const synJson = '{\n' + Object.entries(synKeys).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n') + '\n}'
  const { preferred, context } = loadPreferred(packs, ctx.preferredDir ?? path.join(TPL_DIR, 'preferred'), synKeys, { configured: config.packs })
  const prefJson = '{\n' + packs.filter((p) => preferred[p.id]).map((p) => `  ${JSON.stringify(p.id)}: {\n` + Object.entries(preferred[p.id]).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n  }').join(',\n') + '\n}'
  // the accented spelling(s) of each Vietnamese plain key (vi-spellings.json): a word typed with diacritics reaches a plain key only through one of them
  const spellings = loadSpellings(ctx.spellingsFile ?? path.join(TPL_DIR, 'vi-spellings.json'), synKeys)
  const ambiguous = loadAmbiguous(packs, ctx.ambiguousFile ?? path.join(TPL_DIR, 'ambiguous.json'), synKeys, preferred)
  const seeAlso = loadSeeAlso(packs, ctx.ambiguousFile ?? path.join(TPL_DIR, 'ambiguous.json'), synKeys, preferred)
  const misleading = loadMisleading(packs, ctx.misleadingFile ?? path.join(TPL_DIR, 'misleading.json'), { configured: config.packs })
  const differs = loadDiffers(packs, ctx.differsFile ?? path.join(TPL_DIR, 'differs.json'), { configured: config.packs })
  const brandWordsFile = ctx.brandWordsFile ?? path.join(TPL_DIR, 'brand-words.json')
  const brandFile = fs.existsSync(brandWordsFile) ? JSON.parse(fs.readFileSync(brandWordsFile, 'utf8')) : {}
  const brandGeneric = brandFile.generic ?? {}
  // the ordinary reading of a generic brand word that is no intent key: { word: { pack: [icon names] } }, each name an icon of the pack
  const brandOrdinary = {}
  for (const [word, byPack] of Object.entries(brandFile.ordinary ?? {})) {
    if (!(word in brandGeneric)) throw new Error(`[skill] brand-words.json: ordinary "${word}" is not in generic`)
    brandOrdinary[word] = {}
    for (const [id, names] of Object.entries(byPack)) {
      const pack = packs.find((x) => x.id === id)
      if (!pack) continue
      const bad = names.filter((n) => !pack.names.includes(n))
      if (bad.length) throw new Error(`[skill] brand-words.json: ordinary "${word}" lists ${bad.join(', ')}, not icons of ${id}`)
      brandOrdinary[word][id] = names
    }
  }
  // declared glyphs (brand-words.json "glyphs"): every name must be an icon of its pack
  for (const [id, map] of Object.entries(brandFile.glyphs ?? {})) {
    const pack = packs.find((x) => x.id === id)
    if (!pack) continue
    for (const [name, why] of Object.entries(map)) {
      if (!pack.names.includes(name)) throw new Error(`[skill] brand-words.json: glyph "${name}" is not an icon of ${id}`)
      if (typeof why !== 'string' || !why.trim()) throw new Error(`[skill] brand-words.json: glyph ${id}/${name} needs a reason`)
    }
  }
  // brand names developers ask for that few packs ship (brand-words.json "names": word -> who it is): read like the well-known brands, a bare name no searched pack has the logo of is a brand request (see icons.mjs.tpl bareBrand)
  const brandNames = brandFile.names ?? {}
  for (const [w, why] of Object.entries(brandNames)) if (!/^[a-z0-9]{3,}$/.test(w) || typeof why !== 'string' || !why.trim()) throw new Error(`[skill] brand-words.json: names "${w}" must be one lower-case word of three letters or more with a reason`)
  const brandWords = [...new Set([...wellKnownBrands(packs, brandGeneric), ...Object.keys(brandNames)])].sort()
  // stems whose -ing / -ed form means something else than the stem's noun icon (inflection.json: stem -> why); only the stems that are a word of some icon name of the packs being generated are kept
  const inflectionFile = ctx.inflectionFile ?? path.join(TPL_DIR, 'inflection.json')
  const inflection = {}
  if (fs.existsSync(inflectionFile)) {
    const tokens = new Set(packs.flatMap((p) => p.names.flatMap((n) => n.split('-'))))
    for (const [stem, why] of Object.entries(JSON.parse(fs.readFileSync(inflectionFile, 'utf8')))) {
      if (stem.startsWith('_')) continue
      if (typeof why !== 'string' || !why.trim()) throw new Error(`[skill] inflection.json: "${stem}" needs a one-line reason`)
      // (a pack set that has no icon named with the stem has nothing to confuse: the stem is left out of that skill; the test of the full set checks that every stem is a word of some icon name)
      if (tokens.has(stem)) inflection[stem] = why.trim()
    }
  }
  // ONE-WORD VIETNAMESE KEYS THAT ARE ALSO AN ENGLISH WORD: a key written with diacritics ("bật") whose accent-stripped form is a name token of an icon of the packs being generated ("bat", "cap", "cat", "phi", "the").
  // Typed without diacritics, such a word reaches only the accented key in a pack that has no icon or key of its own for the English word; the engine then answers the Vietnamese reading as a guess, never "high" (accent_ambiguous).
  const stripAccents = (w) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
  const nameTokens = new Set(packs.flatMap((p) => p.names.flatMap((n) => n.split('-'))))
  const accentEnglish = [...new Set(Object.keys(synKeys).filter((k) => !k.includes(' ') && stripAccents(k) !== k && nameTokens.has(stripAccents(k))).map(stripAccents))].sort()
  const configJson = JSON.stringify(
    { skillName: config.skillName, version: config.version, repository: repoInfo(config.project?.repository)?.url ?? null, published: config.published, npmScope: config.npmScope, mavenGroup: config.mavenGroup, apple: config.apple, android: config.android },
    null, 2,
  )
  // A single-style pack has one plan (no style key); a pack with styles has one per style.
  const install = Object.fromEntries(
    packs.map((p) => [
      p.id,
      ctx.naming.isSingleStyle(p)
        ? installPlan(config, p.id, null, ctx.naming.packNames(p, config))
        : Object.fromEntries(p.styles.map((s) => [s.id, installPlan(config, p.id, s.id, null, p.stems)])),
    ]),
  )
  const packNamesOf = Object.fromEntries(packs.filter((p) => ctx.naming.isSingleStyle(p)).map((p) => [p.id, ctx.naming.packNames(p, config)]))
  const cli = fillTokens(read('icons.mjs.tpl'), {
    HEADER: header,
    SKILL_NAME: config.skillName,
    CONFIG_JSON: configJson,
    INSTALL_JSON: JSON.stringify(install, null, 2),
    PACK_NAMES_JSON: JSON.stringify(packNamesOf, null, 2),
    PACKS: packs.map((p) => p.id).join(' | '),
    SYNONYMS_JSON: synJson,
    CONTEXT_JSON: JSON.stringify(context),
    PREFERRED_JSON: prefJson,
    SPELLINGS_JSON: JSON.stringify(spellings),
    FOLD_TONE_FN: foldTone.toString(),
    FOLD_LETTERS_RE: FOLD_LETTERS.toString(),
    MISLEADING_JSON: JSON.stringify(misleading, null, 2),
    DIFFERS_JSON: JSON.stringify(differs, null, 2),
    AMBIGUOUS_JSON: JSON.stringify(ambiguous, null, 2),
    SEE_ALSO_JSON: JSON.stringify(seeAlso, null, 2),
    BRAND_WORDS_JSON: JSON.stringify(brandWords),
    BRAND_ANY_JSON: JSON.stringify(allBrandKeys(packs)),
    BRAND_GENERIC_JSON: JSON.stringify(Object.fromEntries(Object.keys(brandGeneric).sort().map((w) => [w, brandOrdinary[w] ?? {}]))),
    BRAND_COMPANION_JSON: JSON.stringify([...(brandFile.companions ?? [])].sort()),
    INFLECTION_JSON: JSON.stringify(inflection),
    ACCENT_ENGLISH_JSON: JSON.stringify(accentEnglish),
    VERSION: config.version,
    STYLES: [...new Set(packs.filter((p) => !ctx.naming.isSingleStyle(p)).flatMap((p) => p.styles.map((s) => s.id)))].join(' | '),
  })
  files.set('scripts/icons.mjs', cli)

  const md = (tpl, label, extra = {}) => `<!-- ${header} -->\n` + render(read(tpl), { ...vars, ...extra }, label)
  // SKILL.md must start with the frontmatter, so the generated-by comment goes right after it.
  const skillTpl = render(read('SKILL.md.tpl'), vars, 'SKILL.md')
  const fm = skillTpl.match(/^---\n([\s\S]*?)\n---\n/)
  if (!fm) throw new Error('[skill] SKILL.md.tpl has no frontmatter')
  // The description and licence lines contain ": ", parentheses and quotes, which a plain YAML scalar cannot hold; a JSON string is a valid YAML double-quoted scalar.
  const front = fm[1].replace(/^(description|license): (.*)$/gm, (_, key, d) => `${key}: ${JSON.stringify(d)}`)
  files.set('SKILL.md', `---\n${front}\n---\n<!-- ${header} -->\n` + skillTpl.slice(fm[0].length))
  for (const f of fs.readdirSync(path.join(TPL_DIR, 'references')).filter((x) => x.endsWith('.tpl')).sort()) {
    const kind = f.replace(/\.md\.tpl$/, '')
    files.set(`references/${f.replace(/\.tpl$/, '')}`, md(`references/${f}`, f, { sections: sectionsFor(kind, ctx, vars) }))
  }

  const dir = path.join(root, 'skills', config.skillName)
  const res = fsx.syncDir(dir, files)
  ctx.log(`skills/${config.skillName}: ${files.size} files (${res.written} written, ${res.unchanged} unchanged, ${res.removed} removed)`)
}
