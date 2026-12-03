// Source adapter for the Bootstrap Icons pack (bootstrap-icons).
// Everything that is specific to how upstream lays out and marks up its files lives here; the rest of the generator only sees IconMeta and IR.
//
// Upstream layout (bootstrap-icons@1.13.2):
//   icons/<name>.svg   2,078 files in one flat set, one style. 670 names end in -fill: the filled twin of the same-named outline icon when it exists.
//   (no icons.json, no tags, no categories: those are vendored from the twbs/icons repository, packs/bootstrap/metadata.json,
//    tools/packs/refresh-bootstrap-metadata.mjs, tools/packs/bootstrap-metadata.mjs)
//
// Markup (every file): <svg xmlns width="16" height="16" fill="currentColor" class="bi bi-<name>" viewBox="0 0 16 16">, children <path>
// (3,053), <rect> (2), <circle> (2); no strokes. Everything is a fill, so the style is kind "fill".
//   - class="bi bi-<name>" is the Bootstrap CSS hook. The IR ignores `class` (it is not drawing information), which would let any value
//     through; this adapter checks it exactly instead (assertRootClass): the class of icons/<name>.svg must be "bi bi-<name>".
//
//   - Two files are not plain fills and are spelled in a form the IR does not read; each has one exact rule (normalizeShape), and readIcons fails
//     when any other file has such an attribute or one of these two stops having it:
//       align-top    <rect width="4" height="12" rx="1" transform="matrix(1 0 0 -1 6 15)"/>: the rect flipped vertically about y = 7.5 and moved
//                    right by 6, that is x=6 y=3 (y' = 15 - y covers 3..15); the flip changes nothing else of a rect.
//       opencollective  <path fill-opacity=".4" d="..."/>: a constant opacity 0.4 of that one shape (the path has no stroke, so fill-opacity is
//                    the shape's opacity). It is carried like Tabler's brand-parsinta: IR shape.opacity, shapeOpacity below.
//
// Names: 41 start with a digit (0-circle ... 9-square-fill, 123). They stay as they are; naming.mjs spells the identifiers (_0Circle).
//
// Categories: one per icon at v1.13.2 ("Brand" = category id `brands`, 85 third-party logos, trademarks; see isBrand).
//
// Outline/fill twins: see twinBase / twinPairs.

import fs from 'node:fs'
import path from 'node:path'
import { parseXml } from '../lib/xml.mjs'
import { isKebab, resolveFormerNames } from './bootstrap-metadata.mjs'

export const STYLE = 'regular'
/** The category whose icons are third-party brand logos (trademarks). */
export const BRAND_CATEGORY = 'brands'

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const fail = (msg) => {
  throw new Error(`[bootstrap] ${msg}`)
}

/** The two files with markup beyond a plain fill (verified against the 1.13.2 files), by attribute. */
export const TRANSFORM_ICONS = ['align-top']
export const OPACITY_ICONS = ['opencollective']
export const SHAPE_OPACITY = { value: '.4', opacity: 0.4, style: STYLE }

/**
 * The exact rule for `fill-opacity` and a flipped rect (see the header). Returns the equivalent attributes, or undefined for any other element
 * (which then goes through the IR's normal checks and fails on `transform` / `fill-opacity`).
 * @param {{ tag: string, attrs: Record<string, string> }} shape
 * @param {string} name   icon being parsed
 */
export function normalizeShape({ tag, attrs }, name) {
  const keys = Object.keys(attrs).sort().join()
  if (name === 'align-top' && tag === 'rect' && keys === 'height,rx,transform,width' && attrs.width === '4' && attrs.height === '12' && attrs.rx === '1' && attrs.transform === 'matrix(1 0 0 -1 6 15)') {
    return { width: '4', height: '12', rx: '1', x: '6', y: '3' }
  }
  if (name === 'opencollective' && tag === 'path' && keys === 'd,fill-opacity' && attrs['fill-opacity'] === SHAPE_OPACITY.value) {
    return { d: attrs.d, opacity: SHAPE_OPACITY.value }
  }
  return undefined
}

/**
 * The exact rule for the constant opacity the rewrite above produces: ".4" (this spelling) in the one style. Returns the number, or undefined
 * for anything else ("0.4", ".40", "40%").
 */
export function shapeOpacity(value, style) {
  return style === SHAPE_OPACITY.style && value === SHAPE_OPACITY.value ? SHAPE_OPACITY.opacity : undefined
}

/** The exact class the root of icons/<name>.svg must have. */
export const rootClassOf = (name) => `bi bi-${name}`

/**
 * The exact rule for the root `class` attribute: icons/<name>.svg says class="bi bi-<name>", the same name as its file, nothing before, between
 * or after (not "bi-heart" alone, not another icon's name, not a third class, not a missing attribute). Throws otherwise.
 * @param {string} name      file stem
 * @param {string} svgText
 */
export function assertRootClass(name, svgText) {
  const root = parseXml(svgText)
  if (root.tag !== 'svg') fail(`icons/${name}.svg: root element is <${root.tag}>`)
  const want = rootClassOf(name)
  if (root.attrs.class !== want) fail(`icons/${name}.svg: root class is ${JSON.stringify(root.attrs.class)}, expected ${JSON.stringify(want)}`)
}

/**
 * The outline icon a filled name could be the twin of, by name, or null when the name does not have a filled form or that outline icon does not exist.
 *
 * The rule, decided from the real names of v1.13.2:
 *   suffix  `X-fill`    is the filled twin of `X`            (heart-fill / heart; 669 of the 670 names ending in -fill)
 *   infix   `A-fill-B`  is the filled twin of `A-B`          (person-fill-add / person-add; 35 names, the families person-, building-,
 *                                                             database- and shield-: v1.10.0 spelled the filled form with `fill` after the object)
 * and only when that base is an icon of the pack: `person-lines-fill` has no `person-lines`, so it has no twin (the 1 name left). The name is
 * never changed in any other way: no stripping of other words, no guessing across a differently named base (`heart-half` is not a twin of
 * `heart`), and the base is looked up, never assumed. `fill` must be one whole segment and the only one.
 * @param {string} name
 * @param {Set<string>} names   every icon name of the pack
 * @returns {{ base: string, form: 'suffix'|'infix' }|null}
 */
export function twinBase(name, names) {
  const segments = name.split('-')
  const at = segments.indexOf('fill')
  if (at === -1 || segments.indexOf('fill', at + 1) !== -1) return null // no `fill` segment, or two of them: not a twin form
  if (at === 0) return null // `fill` or `fill-x`: nothing before it to be a twin of
  const form = at === segments.length - 1 ? 'suffix' : at === 1 ? 'infix' : null // infix only as <object>-fill-<qualifier>
  if (form === null) return null
  const base = segments.filter((_, i) => i !== at).join('-')
  return names.has(base) ? { base, form } : null
}

/**
 * Filled icons that have the suffix form `X-fill` for an existing `X` but are NOT the twin of X, because X has a second filled form with the
 * infix spelling and that one is the twin: person-check / person-fill-check (v1.10.0 redrew person-check, -dash and -x together with the new
 * person-fill-* family: the outline's badge is the infix icon's badge, not the old person-check-fill's). The old suffix icons stay icons of
 * their own with no twin. An exact list: a new double of this kind fails the adapter until somebody has looked at the drawings.
 */
export const LEGACY_FILLS = ['person-check-fill', 'person-dash-fill', 'person-x-fill']

/**
 * Every [outline, filled] pair. A base has at most one filled twin and a filled name belongs to one pair: when a base has both an infix and a
 * suffix filled form, the infix one is the twin and the suffix one must be listed in LEGACY_FILLS (the list is checked in both directions).
 * @param {string[]} names
 * @returns {[string, string][]}  sorted by the outline name
 */
export function twinPairs(names) {
  const set = new Set(names)
  const candidates = new Map() // base -> { suffix?: name, infix?: name }
  for (const name of names) {
    const hit = twinBase(name, set)
    if (hit === null) continue
    const forms = candidates.get(hit.base) ?? {}
    forms[hit.form] = name
    candidates.set(hit.base, forms)
  }
  const legacy = []
  const byBase = new Map()
  for (const [base, forms] of candidates) {
    if (forms.infix && forms.suffix) {
      legacy.push(forms.suffix)
      byBase.set(base, forms.infix)
    } else byBase.set(base, forms.infix ?? forms.suffix)
  }
  // Every double found must be declared, and every declared icon that is present must be a double (a name list that has none of them, a test, is fine).
  const undeclared = legacy.filter((n) => !LEGACY_FILLS.includes(n))
  const gone = LEGACY_FILLS.filter((n) => set.has(n) && !legacy.includes(n))
  if (undeclared.length || gone.length) {
    fail(`the icons that have both a suffix and an infix filled form are [${legacy.sort().join(', ')}], this adapter declares [${LEGACY_FILLS.join(', ')}]; look at the drawings, then update LEGACY_FILLS`)
  }
  for (const [base, fill] of byBase) if (byBase.has(fill)) fail(`"${fill}" is the filled twin of "${base}" and has a filled twin itself`)
  return [...byBase.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))
}

/** @returns {import('../lib/pack.mjs').IconMeta[]} */
export function readIcons(sourceDir, { packDir, meta }) {
  if (meta.styles.length !== 1 || meta.styles[0].id !== STYLE || meta.styles[0].kind !== 'fill') fail(`pack.json must have the one style "${STYLE}" of kind "fill"`)
  if (meta.viewBox !== 16) fail(`pack.json viewBox must be 16 (got ${meta.viewBox})`)
  const vendored = readJson(path.join(packDir, 'metadata.json'))
  const upstream = vendored.upstream
  if (upstream?.ref !== meta.metadataSource?.ref || upstream?.ref !== `v${meta.source.version}`) {
    fail(
      `packs/bootstrap/metadata.json is for upstream ref ${upstream?.ref}, but the pack is pinned to ` +
        `${meta.source.package}@${meta.source.version} (metadataSource ${meta.metadataSource?.ref}); run tools/packs/refresh-bootstrap-metadata.mjs`,
    )
  }
  if (!upstream.icons || !upstream.categories?.ids || !upstream.aliases?.entries || !Array.isArray(upstream.renames?.rows)) {
    fail('metadata.json "upstream" needs "icons", "categories.ids", "aliases.entries" and "renames.rows"; run tools/packs/refresh-bootstrap-metadata.mjs')
  }

  const files = fs.readdirSync(path.join(sourceDir, 'icons')).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)).sort()
  const have = new Set(files)
  const listed = Object.keys(upstream.icons)
  for (const name of files) if (!upstream.icons[name]) fail(`icons/${name}.svg has no entry in metadata.json; run tools/packs/refresh-bootstrap-metadata.mjs`)
  for (const name of listed) if (!have.has(name)) fail(`metadata.json lists "${name}", which is not an icon of the pinned package; run tools/packs/refresh-bootstrap-metadata.mjs`)

  for (const name of files) {
    if (!isKebab(name)) fail(`icons/${name}.svg: the name must be kebab-case (lowercase letters, digits and hyphens; it may start with a digit)`)
    assertRootClass(name, fs.readFileSync(path.join(sourceDir, 'icons', `${name}.svg`), 'utf8'))
  }

  // transform and (fill-)opacity appear in exactly the declared files.
  for (const [attr, declared, pattern] of [['transform', TRANSFORM_ICONS, /\stransform="/], ['opacity', OPACITY_ICONS, /\s(?:fill-|stroke-)?opacity="/]]) {
    const found = files.filter((n) => pattern.test(fs.readFileSync(path.join(sourceDir, 'icons', `${n}.svg`), 'utf8')))
    if (found.join() !== declared.join()) {
      fail(`the files with a ${attr} attribute are [${found.join(', ')}], this adapter declares [${declared.join(', ')}]; look at the drawings, then update the rule in normalizeShape`)
    }
  }

  const { former } = resolveFormerNames(files, upstream.aliases.entries, upstream.renames.rows)

  return files.map((name) => {
    const entry = upstream.icons[name]
    if (!Array.isArray(entry.categories) || entry.categories.length === 0) fail(`metadata.json "${name}" has no category`)
    for (const id of entry.categories) if (!upstream.categories.ids[id]) fail(`metadata.json "${name}": unknown category id ${JSON.stringify(id)}`)
    if (!Array.isArray(entry.tags) || entry.tags.some((t) => typeof t !== 'string' || !t.trim())) fail(`metadata.json "${name}": "tags" must be an array of non-empty strings`)
    return {
      name,
      category: entry.categories[0],
      categories: entry.categories,
      tags: entry.tags,
      categoryTags: [],
      aliases: [],
      useCases: [],
      formerNames: former.get(name) ?? [],
    }
  })
}

/** True for the third-party brand logos (trademarks): the pack's skill and docs warn about them. */
export const isBrand = (icon) => icon.category === BRAND_CATEGORY

export function svgPath(sourceDir, name /* , style: Bootstrap Icons has a single style */) {
  return path.join(sourceDir, 'icons', `${name}.svg`)
}
