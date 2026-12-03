// Source adapter for the Phosphor pack (@phosphor-icons/core).
// Everything that is specific to how upstream lays out and marks up its files
// lives here; the rest of the generator only sees IconMeta and IR.
//
// Upstream layout (@phosphor-icons/core@2.1.1):
//   assets/<weight>/<name>-<weight>.svg   six weights, 1,512 icons each; the regular weight has no suffix: assets/regular/<name>.svg
//   dist/index.mjs                        the catalog: `icons`, one entry per icon (name, categories[], tags[], optional alias, ...)
// Every file is `<svg xmlns viewBox="0 0 256 256" fill="currentColor">` with only <path> children, all weights are filled outlines
// (no strokes). The pack shows its icons at 24 (pack.json "size") while drawing on 256.
//
// Catalog:
//   categories   18 upstream categories, the first is the icon's `category`; the others make the icon findable under them (kept in
//                `categories` and added to the tags as words, as Lucide's secondary categories are).
//   tags         search words; the markers "*new*" and "*updated*" (what changed in a release) are not words and are dropped. Any other
//                "*...*" marker fails, so a new kind of marker is looked at before it reaches search.
//   alias        { name }: another name for the icon that upstream keeps (README of the package: "deprecated names for the icon for
//                backwards-compatibility purposes"). The icon is the entry's `name`; no file exists for an alias. Two kinds, told apart by the
//                release notes: an alias the notes document as a rename or a deprecated family ("Renamed `activity` to `pulse`",
//                "Deprecated `folder-notch-*` icons ...") is a FORMER name (formerNames, `verify` says "renamed"); an alias no release note
//                documents (`lemniscate` of `infinity`, `caduceus` of `asclepius`: 1.4.1 has no such file, the catalog just carries them as
//                alias entries, so they are synonyms upstream added) is an ALIAS (aliases: searchable, never reported as a renamed name).
// packs/phosphor/metadata.json vendors what the release notes document (tools/packs/refresh-phosphor-metadata.mjs): the renames
// (`pedestrian` -> `person` (v1.3.1) exists only there; the others agree with the catalog) and the deprecated families (`folder-notch-*`).
//
// Catalog read: dist/index.mjs of the integrity-verified tarball is a plain data module (three enums and one array literal). It is
// evaluated once in an empty vm context (no require, no process, no globals, code generation from strings disabled, timeout) after its
// single `export { ... }` statement is cut off, and every entry is validated before use. The module is never imported into this process.
//
// Duotone: the secondary layer is a <path> carrying opacity="0.2" (see isSecondaryOpacity). Two icons have no secondary layer at all
// (NO_SECONDARY_DUOTONE): upstream draws them in one layer only, so the duotone style shows them fully opaque like any other weight (the
// IR has no secondary shape for them, emitters emit none, and `check` reports them). readIcons fails when the set of duotone files
// without a secondary layer differs from this list in either direction, so a new upstream icon or a changed file is looked at first.

import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

/** Style id -> file suffix; the regular weight has none. */
export const STYLES = ['thin', 'light', 'regular', 'bold', 'fill', 'duotone']

/** The one opacity value upstream puts on the secondary layer of the duotone weight, spelled exactly as in the files. */
export const SECONDARY_OPACITY = '0.2'

/** Upstream category -> category id of this project (kebab-case). Unknown upstream categories fail, they are not guessed. */
export const CATEGORY_IDS = {
  arrows: 'arrows',
  brands: 'brands',
  commerce: 'commerce',
  communications: 'communications',
  design: 'design',
  'technology & development': 'technology-and-development',
  editor: 'editor',
  finances: 'finances',
  games: 'games',
  'health & wellness': 'health-and-wellness',
  'maps & travel': 'maps-and-travel',
  media: 'media',
  nature: 'nature',
  objects: 'objects',
  office: 'office',
  people: 'people',
  system: 'system',
  weather: 'weather',
}

/** Duotone icons upstream draws without a secondary layer (verified against the 2.1.1 files). */
/** Catalog aliases no release note documents (see the Catalog notes above): synonyms upstream added, kept as aliases, never as former names. */
export const ALIAS_ONLY = ['caduceus', 'lemniscate']

export const NO_SECONDARY_DUOTONE = ['cell-signal-none', 'wifi-none']

/** Tag markers that say what changed in a release; they are not search words. */
export const TAG_MARKERS = ['*new*', '*updated*']

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const fail = (msg) => {
  throw new Error(`[phosphor] ${msg}`)
}

/**
 * The exact rule for the `opacity` attribute: it marks the secondary layer when its value is the string "0.2" and the style is duotone.
 * Any other value ("0.20", ".2", "0.5", "1"), the same attribute in another style, or an opacity anywhere else is not accepted by the IR.
 * @param {string} value   the attribute value
 * @param {string} style   style id of the file being parsed
 */
export function isSecondaryOpacity(value, style) {
  return style === 'duotone' && value === SECONDARY_OPACITY
}

/** Evaluates the catalog module text (see the header) and returns its `icons` array, unvalidated. */
export function evaluateCatalog(source) {
  const exportAt = source.lastIndexOf('\nexport {')
  if (exportAt === -1 || !/^\nexport \{[^}]*\};?\s*$/.test(source.slice(exportAt))) fail('dist/index.mjs does not end with the expected single export statement')
  const exported = /\bn as icons\b/.test(source.slice(exportAt)) ? 'n' : null
  if (!exported) fail('dist/index.mjs does not export the icon array as `n as icons`')
  if (/\b(import|require|process|globalThis|eval|Function)\b/.test(source.slice(0, exportAt).replace(/"(?:[^"\\]|\\.)*"/g, '""'))) {
    fail('dist/index.mjs is not the plain data module this adapter reads (it mentions import/require/process/globalThis/eval/Function outside strings)')
  }
  const context = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } })
  const icons = vm.runInContext(`${source.slice(0, exportAt)}\n;${exported}`, context, { timeout: 5000 })
  if (!Array.isArray(icons)) fail('dist/index.mjs: `icons` is not an array')
  // Back to plain data of this realm (arrays created in the vm context have another Array prototype); anything that is not JSON is dropped here.
  return JSON.parse(JSON.stringify(icons))
}

/**
 * Validates the catalog entries and turns them into plain data.
 * @returns {{ name: string, categories: string[], tags: string[], alias: string|null }[]}
 */
export function parseCatalog(rawIcons) {
  const seen = new Set()
  return rawIcons.map((entry, i) => {
    const where = `catalog entry ${i} (${JSON.stringify(entry?.name)})`
    if (!entry || typeof entry.name !== 'string' || !KEBAB.test(entry.name)) fail(`${where}: "name" must be a kebab-case string`)
    if (seen.has(entry.name)) fail(`${where}: listed twice`)
    seen.add(entry.name)
    if (!Array.isArray(entry.categories) || entry.categories.length === 0) fail(`${where}: "categories" must be a non-empty array`)
    const categories = entry.categories.map((c) => {
      if (!Object.hasOwn(CATEGORY_IDS, c)) fail(`${where}: unknown upstream category ${JSON.stringify(c)}; add it to CATEGORY_IDS after looking at it`)
      return CATEGORY_IDS[c]
    })
    if (new Set(categories).size !== categories.length) fail(`${where}: a category is listed twice`)
    if (!Array.isArray(entry.tags)) fail(`${where}: "tags" must be an array`)
    const tags = []
    for (const raw of entry.tags) {
      if (typeof raw !== 'string') fail(`${where}: a tag is not a string`)
      const tag = raw.trim()
      if (TAG_MARKERS.includes(tag)) continue
      if (!tag) fail(`${where}: empty tag`)
      if (/^\*.*\*$/.test(tag)) fail(`${where}: unknown tag marker ${tag}; decide whether it is a search word before adding it to TAG_MARKERS`)
      if (!tags.includes(tag)) tags.push(tag)
    }
    let alias = null
    if (entry.alias !== undefined) {
      if (typeof entry.alias?.name !== 'string' || !KEBAB.test(entry.alias.name)) fail(`${where}: "alias.name" must be a kebab-case string`)
      alias = entry.alias.name
    }
    return { name: entry.name, categories, tags, alias }
  })
}

/** Is the catalog alias `old` of `to` documented by the release notes: a vendored rename row, or a member of a deprecated family? */
function isDocumented(old, to, renames, families) {
  if (renames.some((r) => r.from === old)) return true
  return families.some((f) => (old === f.from || old.startsWith(`${f.from}-`)) && to === f.to + old.slice(f.from.length))
}

/**
 * Resolves the catalog aliases and the vendored release-note renames into former names (documented) and aliases (not documented).
 * Anything that does not fit fails: a former name or alias must never be a current icon, must point at one icon only, and a documented
 * rename must agree with the catalog when both name the same old name.
 * @param {string[]} names           current icon names
 * @param {{ name: string, alias: string|null }[]} catalog
 * @param {{ from: string, to: string, tag: string }[]} renames   vendored release-note rows
 * @param {{ from: string, to: string, tag: string }[]} [families]   vendored deprecated families (`from-*` is an alias of `to-*`)
 * @returns {Map<string, string[]>}  icon -> former names, sorted
 */
export function resolveFormerNames(names, catalog, renames, families = []) {
  return resolveNames(names, catalog, renames, families).former
}

/** @returns {{ former: Map<string, string[]>, alias: Map<string, string[]> }} icon -> names, sorted */
export function resolveNames(names, catalog, renames, families = []) {
  const current = new Set(names)
  const target = new Map() // old name -> current icon
  const add = (old, to, origin) => {
    if (current.has(old)) fail(`former name "${old}" (${origin}) is a current icon`)
    if (!current.has(to)) fail(`former name "${old}" (${origin}) points at "${to}", which is not an icon of the pinned package`)
    const had = target.get(old)
    if (had !== undefined && had !== to) fail(`former name "${old}" is claimed by both "${had}" and "${to}" (${origin})`)
    target.set(old, to)
  }
  for (const entry of catalog) if (entry.alias) add(entry.alias, entry.name, 'catalog alias')
  for (const row of renames) add(row.from, row.to, `release notes ${row.tag}`)
  const former = new Map()
  const alias = new Map()
  for (const [old, to] of target) {
    const side = isDocumented(old, to, renames, families) ? former : alias
    side.set(to, [...(side.get(to) ?? []), old])
  }
  for (const m of [former, alias]) for (const list of m.values()) list.sort()
  return { former, alias }
}

/** @returns {import('../lib/pack.mjs').IconMeta[]} */
export function readIcons(sourceDir, { packDir, meta }) {
  const styleIds = meta.styles.map((s) => s.id)
  if (styleIds.join() !== STYLES.join()) fail(`pack.json styles must be ${STYLES.join(', ')} (got ${styleIds.join(', ')})`)
  if (meta.secondaryOpacity !== Number(SECONDARY_OPACITY)) fail(`pack.json secondaryOpacity ${meta.secondaryOpacity} differs from the opacity the adapter accepts (${SECONDARY_OPACITY})`)

  const vendored = readJson(path.join(packDir, 'metadata.json'))
  if (vendored.upstream?.catalogVersion !== meta.source.version) {
    fail(
      `packs/phosphor/metadata.json is for catalog ${vendored.upstream?.catalogVersion}, but the pack is pinned to ` +
        `${meta.source.package}@${meta.source.version}; run tools/packs/refresh-phosphor-metadata.mjs`,
    )
  }
  const catalog = parseCatalog(evaluateCatalog(fs.readFileSync(path.join(sourceDir, 'dist', 'index.mjs'), 'utf8')))
  const names = catalog.map((c) => c.name)

  // Every weight must hold exactly the catalog's icons.
  const want = new Set(names)
  for (const style of STYLES) {
    const files = fs.readdirSync(path.join(sourceDir, 'assets', style)).filter((f) => f.endsWith('.svg'))
    const suffix = style === 'regular' ? '' : `-${style}`
    const have = new Set()
    for (const f of files) {
      const stem = f.slice(0, -4)
      if (!stem.endsWith(suffix)) fail(`assets/${style}/${f} does not follow the <name>${suffix}.svg naming`)
      have.add(suffix ? stem.slice(0, -suffix.length) : stem)
    }
    for (const n of want) if (!have.has(n)) fail(`assets/${style} has no file for the catalog icon "${n}"`)
    for (const n of have) if (!want.has(n)) fail(`assets/${style}/${n} is not in the catalog`)
  }

  // Duotone files without a secondary layer: exactly the declared ones.
  const without = names.filter((n) => !/\sopacity="/.test(fs.readFileSync(svgPath(sourceDir, n, 'duotone'), 'utf8')))
  if (without.join() !== NO_SECONDARY_DUOTONE.join()) {
    fail(`the duotone icons without a secondary layer are [${without.join(', ')}], this adapter declares [${NO_SECONDARY_DUOTONE.join(', ')}]; look at the drawings, then update NO_SECONDARY_DUOTONE`)
  }

  const renames = vendored.upstream?.renames?.rows
  if (!Array.isArray(renames) || renames.length === 0) fail('metadata.json "upstream.renames.rows" is missing; run tools/packs/refresh-phosphor-metadata.mjs')
  const families = vendored.upstream?.renames?.deprecatedFamilies
  if (!Array.isArray(families)) fail('metadata.json "upstream.renames.deprecatedFamilies" is missing; run tools/packs/refresh-phosphor-metadata.mjs')
  const { former: formerBy, alias: aliasBy } = resolveNames(names, catalog, renames, families)
  // The catalog aliases no release note documents: exactly the declared ones, so a new one is looked at before it is called a synonym.
  const undocumented = [...aliasBy.values()].flat().sort()
  if (undocumented.join() !== ALIAS_ONLY.join()) fail(`catalog aliases without a release-note source are [${undocumented.join(', ')}], this adapter declares [${ALIAS_ONLY.join(', ')}]; check the release notes, then update ALIAS_ONLY`)

  return catalog.map((entry) => {
    const [category, ...secondary] = entry.categories
    const words = (id) => id.replace(/-/g, ' ')
    return {
      name: entry.name,
      category,
      categories: entry.categories,
      tags: [...new Set([...entry.tags, ...secondary.map(words)])],
      categoryTags: [],
      aliases: aliasBy.get(entry.name) ?? [],
      useCases: [],
      formerNames: formerBy.get(entry.name) ?? [],
    }
  })
}

export function svgPath(sourceDir, name, style) {
  if (!STYLES.includes(style)) fail(`unknown style "${style}"`)
  return path.join(sourceDir, 'assets', style, style === 'regular' ? `${name}.svg` : `${name}-${style}.svg`)
}
