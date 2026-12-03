// Source adapter for the Tabler pack (@tabler/icons).
// Everything that is specific to how upstream lays out and marks up its files
// lives here; the rest of the generator only sees IconMeta and IR.
//
// Upstream layout (@tabler/icons@3.54.0):
//   icons/outline/<name>.svg   5,525 files, stroked outlines (stroke-width 2, round caps and joins)
//   icons/filled/<name>.svg    1,056 files, a strict subset of the outline names, solid shapes
//   icons.json                 { <name>: { name, category, tags[], styles: { outline, filled? } } }, exactly the 5,525 outline names
// The canonical icons are the keys of icons.json. `styles` says which styles an icon has: every icon has `outline`, 1,056 also have
// `filled`. That is the per-icon availability the pack reports (IconMeta.styles); `filled` is a style with "coverage": "partial".
// readIcons checks it against the files of both directories in both directions.
//
// Markup (every file): <svg xmlns width height viewBox="0 0 24 24" ... class>, only <path> children. Outline: fill="none"
// stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" on the root; filled: fill="currentColor".
//   - The first child of every file is the invisible bounding box <path stroke="none" d="M0 0h24v24H0z" fill="none"/>. isInvisibleBox is the
//     exact rule that lets the IR drop it; any other unpainted shape still fails.
//   - 81 outline paths carry fill="currentColor": 68 sit on the inherited stroke (filled AND stroked), 13 say stroke="none" (plain fills).
//     In the filled style 16 paths say fill="currentColor" explicitly (the root already does). The IR resolves all of it.
//   - One file (outline/brand-parsinta) has a path with opacity=".5". It is neither a duotone layer nor a style: the pack has no duotone.
//     shapeOpacity is the exact rule that carries it as a constant opacity of that one shape; readIcons fails when any other file has an
//     opacity attribute, or that one does not.
//
// Names upstream has renamed (packs/tabler/metadata.json, tools/packs/refresh-tabler-metadata.mjs) become `formerNames` of the icon, never
// aliases: they are old names of files that no longer exist (no synonym that lives next to the icon), and upstream keeps them working
// for backwards compatibility (aliases.json, v3.0.0 release notes). See resolveFormerNames for how the two sources are merged.

import fs from 'node:fs'
import path from 'node:path'

export const STYLES = ['outline', 'filled']

/** Upstream category -> category id of this project (kebab-case). Unknown upstream categories fail, they are not guessed. */
export const CATEGORY_IDS = {
  Animals: 'animals',
  Arrows: 'arrows',
  Badges: 'badges',
  Brand: 'brands',
  Buildings: 'buildings',
  Charts: 'charts',
  Communication: 'communication',
  Computers: 'computers',
  Currencies: 'currencies',
  Database: 'database',
  Design: 'design',
  Development: 'development',
  Devices: 'devices',
  Document: 'document',
  'E-commerce': 'e-commerce',
  Electrical: 'electrical',
  Extensions: 'extensions',
  Food: 'food',
  Games: 'games',
  Gender: 'gender',
  Gestures: 'gestures',
  Health: 'health',
  Laundry: 'laundry',
  Letters: 'letters',
  Logic: 'logic',
  Map: 'map',
  Math: 'math',
  Media: 'media',
  Mood: 'mood',
  Nature: 'nature',
  Numbers: 'numbers',
  Photography: 'photography',
  Shapes: 'shapes',
  Sport: 'sport',
  Symbols: 'symbols',
  System: 'system',
  Text: 'text',
  Vehicles: 'vehicles',
  'Version control': 'version-control',
  Weather: 'weather',
  Zodiac: 'zodiac',
}

/** The category whose icons are third-party brand logos (trademarks): 378 icons, all named `brand-*`. */
export const BRAND_CATEGORY = 'brands'

/** The two icons whose tag list holds a YAML null where upstream means the word "null" (the digit zero's synonym). Any other null tag fails. */
export const NULL_TAG_ICONS = ['number-0', 'number-0-small']

/** The one file with an opacity attribute (verified against the 3.54.0 files) and the one value the adapter accepts. */
export const OPACITY_ICONS = { outline: ['brand-parsinta'] }
export const SHAPE_OPACITY = { value: '.5', opacity: 0.5, style: 'outline' }

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const fail = (msg) => {
  throw new Error(`[tabler] ${msg}`)
}

/**
 * The exact rule for the invisible bounding box every file starts with: <path stroke="none" d="M0 0h24v24H0z" fill="none"/>, the first child
 * of the root, with exactly these three attributes and values. Anything else (another path, another spelling of the data, fill="currentColor",
 * a missing stroke="none", an extra attribute, another element, the same path deeper in the tree or not first) is not dropped and fails the
 * IR's "neither filled nor stroked" check.
 * @param {{ tag: string, attrs: Record<string, string>, first: boolean }} shape   `first`: first child of the root element
 */
export function isInvisibleBox({ tag, attrs, first }) {
  if (tag !== 'path' || first !== true) return false
  const keys = Object.keys(attrs)
  return keys.length === 3 && attrs.stroke === 'none' && attrs.fill === 'none' && attrs.d === 'M0 0h24v24H0z'
}

/**
 * The exact rule for the `opacity` attribute that is not a duotone layer: ".5" (this spelling) in the outline style is a constant opacity of
 * the shape, 0.5. Returns the number, or undefined for anything else ("0.5", "0.50", ".50", "50%", the same value in the filled style).
 * @param {string} value   the attribute value
 * @param {string} style   style id of the file being parsed
 */
export function shapeOpacity(value, style) {
  return style === SHAPE_OPACITY.style && value === SHAPE_OPACITY.value ? SHAPE_OPACITY.opacity : undefined
}

/**
 * Validates icons.json and turns it into plain data.
 * @returns {{ name: string, category: string, tags: string[], styles: string[] }[]}   sorted by name
 */
export function parseIconsJson(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('icons.json must be an object keyed by icon name')
  const out = []
  for (const [key, entry] of Object.entries(raw)) {
    const where = `icons.json "${key}"`
    if (!KEBAB.test(key)) fail(`${where}: the name must be kebab-case`)
    if (entry?.name !== key) fail(`${where}: "name" is ${JSON.stringify(entry?.name)}`)
    if (typeof entry.category !== 'string' || !Object.hasOwn(CATEGORY_IDS, entry.category)) {
      fail(`${where}: unknown upstream category ${JSON.stringify(entry.category)}; add it to CATEGORY_IDS after looking at it`)
    }
    if (!Array.isArray(entry.tags)) fail(`${where}: "tags" must be an array`)
    const tags = []
    for (const raw of entry.tags) {
      let tag
      if (typeof raw === 'string') tag = raw.trim()
      else if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) tag = String(raw)
      else if (raw === null && NULL_TAG_ICONS.includes(key)) tag = 'null'
      else fail(`${where}: tag ${JSON.stringify(raw)} is not a string, a whole number, or the declared null of ${NULL_TAG_ICONS.join(' / ')}`)
      if (!tag) fail(`${where}: empty tag`)
      if (!tags.includes(tag)) tags.push(tag)
    }
    if (!entry.styles || typeof entry.styles !== 'object') fail(`${where}: "styles" must be an object`)
    const styles = Object.keys(entry.styles)
    for (const style of styles) if (!STYLES.includes(style)) fail(`${where}: unknown style ${JSON.stringify(style)}`)
    if (!styles.includes('outline')) fail(`${where}: has no outline style; the canonical icons are the outline icons`)
    out.push({ name: key, category: CATEGORY_IDS[entry.category], tags, styles: STYLES.filter((s) => styles.includes(s)) })
  }
  return out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
}

/**
 * Resolves the vendored upstream data into former names.
 *   aliases   aliases.json: { outline: {old: current}, filled: {old: current} }; the old names upstream keeps working. Authoritative: an
 *             alias must not be a current icon and must point at one (outline or filled map alike), and the two maps must agree.
 *   rows      release-note renames { tag, style, from, to } (style null before v3.0.0-beta.2). Resolved against the current icons; a row that
 *             cannot be is SKIPPED with a reason, never guessed: the old name is a current icon (a name reused or reverted), it ends in
 *             "-filled" (before v3 a filled icon was a separate icon; the old name does not say which current icon and style it became), the
 *             target is not a current icon even after following later renames, or aliases.json maps the same old name to another icon.
 *             Chains (a -> b in one release, b -> c in a later one) are followed to the current icon.
 * @param {string[]} names   current icon names
 * @param {{ outline: Record<string,string>, filled: Record<string,string> }} aliases
 * @param {{ tag: string, style: string|null, from: string, to: string }[]} rows
 * @returns {{ former: Map<string, string[]>, source: Map<string, 'aliases'|'release notes'>, skipped: { from: string, to: string, tag: string, reason: string }[] }}
 */
export function resolveFormerNames(names, aliases, rows) {
  const current = new Set(names)
  const skipped = []
  const skip = (row, reason) => skipped.push({ from: row.from, to: row.to, tag: row.tag, reason })

  const aliasTarget = new Map()
  for (const style of ['outline', 'filled']) {
    for (const [old, to] of Object.entries(aliases[style] ?? {})) {
      if (current.has(old)) fail(`aliases.json (${style}): "${old}" is a current icon`)
      if (!current.has(to)) fail(`aliases.json (${style}): "${old}" points at "${to}", which is not an icon of the pinned package`)
      if (aliasTarget.has(old) && aliasTarget.get(old) !== to) fail(`aliases.json: "${old}" is "${aliasTarget.get(old)}" in one style and "${to}" in another`)
      aliasTarget.set(old, to)
    }
  }

  // old name -> its last release-note row (rows are in release order); an alias entry decides for its own old name.
  const step = new Map()
  for (const row of rows) {
    if (current.has(row.from)) skip(row, `"${row.from}" is a current icon (the name was reused or the rename reverted)`)
    else if (row.from.endsWith('-filled')) skip(row, `"${row.from}" is a pre-3.0 filled icon: it does not say which current icon and style it became`)
    else {
      const earlier = step.get(row.from)
      if (earlier && earlier.to !== row.to) skip(earlier, `a later release (${row.tag}) renamed "${row.from}" again, to "${row.to}"`)
      step.set(row.from, row)
    }
  }
  const nextOf = (old) => (aliasTarget.has(old) ? aliasTarget.get(old) : step.get(old)?.to)
  const resolve = (old) => {
    const seen = new Set([old])
    let at = nextOf(old)
    while (at !== undefined && !current.has(at)) {
      if (seen.has(at)) return null
      seen.add(at)
      at = nextOf(at)
    }
    return at ?? null
  }

  const former = new Map()
  const source = new Map()
  const add = (old, to, origin) => {
    former.set(to, [...(former.get(to) ?? []), old])
    source.set(old, origin)
  }
  for (const old of aliasTarget.keys()) add(old, aliasTarget.get(old), 'aliases')
  for (const [old, row] of step) {
    if (aliasTarget.has(old)) {
      const viaRow = resolve(row.to) ?? (current.has(row.to) ? row.to : null)
      if (viaRow !== aliasTarget.get(old)) skip(row, `aliases.json maps "${old}" to "${aliasTarget.get(old)}"`)
      continue
    }
    const to = resolve(old)
    if (to === null) skip(row, `"${row.to}" is not a current icon and no later release renamed it`)
    else add(old, to, 'release notes')
  }
  for (const list of former.values()) list.sort()
  return { former, source, skipped }
}

/** @returns {import('../lib/pack.mjs').IconMeta[]} */
export function readIcons(sourceDir, { packDir, meta }) {
  const styleIds = meta.styles.map((s) => s.id)
  if (styleIds.join() !== STYLES.join()) fail(`pack.json styles must be ${STYLES.join(', ')} (got ${styleIds.join(', ')})`)
  if (meta.viewBox !== 24) fail(`pack.json viewBox must be 24 (got ${meta.viewBox})`)
  const vendored = readJson(path.join(packDir, 'metadata.json'))
  const upstream = vendored.upstream
  if (upstream?.ref !== meta.metadataSource?.ref || upstream?.ref !== `v${meta.source.version}`) {
    fail(
      `packs/tabler/metadata.json is for upstream ref ${upstream?.ref}, but the pack is pinned to ` +
        `${meta.source.package}@${meta.source.version} (metadataSource ${meta.metadataSource?.ref}); run tools/packs/refresh-tabler-metadata.mjs`,
    )
  }
  if (!upstream.aliases || !Array.isArray(upstream.renames?.rows)) fail('metadata.json "upstream" needs "aliases" and "renames.rows"; run tools/packs/refresh-tabler-metadata.mjs')

  const icons = parseIconsJson(readJson(path.join(sourceDir, 'icons.json')))
  const names = icons.map((i) => i.name)

  // Every style directory must hold exactly the icons icons.json says have that style (both directions).
  for (const style of STYLES) {
    const want = new Set(icons.filter((i) => i.styles.includes(style)).map((i) => i.name))
    const have = new Set(fs.readdirSync(path.join(sourceDir, 'icons', style)).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)))
    for (const name of want) if (!have.has(name)) fail(`icons/${style} has no file for "${name}", which icons.json says has the ${style} style`)
    for (const name of have) if (!want.has(name)) fail(`icons/${style}/${name}.svg exists but icons.json does not list the ${style} style for it`)
  }

  const { former } = resolveFormerNames(names, upstream.aliases, upstream.renames.rows)

  // The opacity attribute appears in exactly the declared files.
  for (const style of STYLES) {
    const withOpacity = names.filter((n) => icons.find((i) => i.name === n).styles.includes(style) && /\sopacity="/.test(fs.readFileSync(svgPath(sourceDir, n, style), 'utf8')))
    const declared = OPACITY_ICONS[style] ?? []
    if (withOpacity.join() !== declared.join()) {
      fail(`the ${style} files with an opacity attribute are [${withOpacity.join(', ')}], this adapter declares [${declared.join(', ')}]; look at the drawings, then update OPACITY_ICONS and shapeOpacity`)
    }
  }

  return icons.map((entry) => ({
    name: entry.name,
    category: entry.category,
    categories: [entry.category],
    tags: entry.tags,
    categoryTags: [],
    aliases: [],
    useCases: [],
    formerNames: former.get(entry.name) ?? [],
    styles: entry.styles,
  }))
}

/** True for the third-party brand logos (trademarks): the pack's skill and docs warn about them. */
export const isBrand = (icon) => icon.category === BRAND_CATEGORY

export function svgPath(sourceDir, name, style) {
  if (!STYLES.includes(style)) fail(`unknown style "${style}"`)
  return path.join(sourceDir, 'icons', style, `${name}.svg`)
}
