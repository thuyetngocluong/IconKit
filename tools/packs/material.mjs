// Source adapter for the Material Symbols pack (@material-symbols/svg-400).
// Everything that is specific to how upstream lays out and marks up its files lives here; the rest of the generator only sees IconMeta and IR.
//
// Upstream layout (@material-symbols/svg-400@0.49.0, marella's repackaging of Google's Material Symbols at weight 400):
//   outlined/<name>.svg  outlined/<name>-fill.svg
//   rounded/<name>.svg   rounded/<name>-fill.svg
//   sharp/<name>.svg     sharp/<name>-fill.svg        7,890 files per directory = 3,945 icons x { plain, -fill }; every icon is in all six combinations.
// The six styles are those six combinations: outlined, outlined-fill, rounded, rounded-fill, sharp, sharp-fill (all full coverage, kind "fill").
//
// Names: upstream names are lowercase with underscores (3d_rotation, 10k, 123; 67 start with a digit). The canonical name is the kebab-case form
// (3d-rotation): underscores become hyphens and nothing else changes. The adapter keeps the explicit canonical -> upstream map (sourceNameOf) that the
// file lookup uses and fails when two upstream names would collapse to one canonical name. No upstream name contains a hyphen, so the `-fill` suffix
// of a file name is unambiguous (`format_color_fill` is an icon, `format_color_fill-fill.svg` is its filled style).
//
// Markup (every file, checked exactly by assertSourceMarkup): <svg xmlns width="48" height="48" viewBox="0 -960 960 960"><path d="..."/></svg>.
//   - ONE <path>, and NO fill attribute anywhere: the SVG default (black) fill. implicitFill below is the exact rule that says "filled with the tint colour".
//   - The viewBox does not start at 0 0: its origin is 0 -960 (the font grid's baseline). The IR carries the origin; coordinates are not rewritten.
//
// Categories and tags: Google's public metadata endpoint, vendored in packs/material/metadata.json by tools/packs/refresh-material-metadata.mjs (see
// tools/packs/material-metadata.mjs for the exact selection and the tag filters). `backup` is in the package and not in the endpoint: it gets the category
// `other` and no tags (recorded in the vendored file).
//
// Former names: none. The npm package has no rename history, and Google's metadata endpoint has no renamed/removed field: its rows carry only name,
// version, popularity, codepoint, families, categories, tags and sizes. The upstream repository records renames only in commit messages and release prose,
// which cannot be verified against published versions of this package. The pack therefore reports no former names (formerNames is empty for every icon).

import fs from 'node:fs'
import path from 'node:path'
import { UNCATEGORIZED, kebabOf, tagOverrideProblems, tagsOf, upstreamNames } from './material-metadata.mjs'

/** The six styles in pack.json order, with the source directory and file suffix of each. */
export const STYLES = {
  outlined: { dir: 'outlined', suffix: '' },
  'outlined-fill': { dir: 'outlined', suffix: '-fill' },
  rounded: { dir: 'rounded', suffix: '' },
  'rounded-fill': { dir: 'rounded', suffix: '-fill' },
  sharp: { dir: 'sharp', suffix: '' },
  'sharp-fill': { dir: 'sharp', suffix: '-fill' },
}
export const DIRS = ['outlined', 'rounded', 'sharp']

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const fail = (msg) => {
  throw new Error(`[material] ${msg}`)
}

/** The root attributes of every source file: exactly these, with exactly these values. */
export const ROOT_ATTRIBUTES = { xmlns: 'http://www.w3.org/2000/svg', width: '48', height: '48', viewBox: '0 -960 960 960' }

/**
 * The exact implicit-fill rule of this pack. The source files carry no fill attribute (SVG's default fill is black), which the IR is told to read as
 * "filled with the tint colour". The rule accepts only the markup the source really has: a <path> that has nothing but its `d`, inside a root that has
 * exactly the attributes of ROOT_ATTRIBUTES (no fill, no stroke, no style, no class). A file that adds a presentation attribute somewhere else is not accepted
 * here: the shape then goes through the IR's normal checks and fails as unpainted. (The IR calls this only for a shape whose context has neither a fill
 * nor a stroke, so a shape with its own fill or stroke never reaches it.)
 * @param {{ tag: string, attrs: Record<string, string> }} shape
 * @param {{ attrs: Record<string, string> }} root
 */
export function implicitFill(shape, root) {
  if (shape.tag !== 'path' || Object.keys(shape.attrs).join() !== 'd') return false
  const keys = Object.keys(root.attrs)
  if (keys.length !== Object.keys(ROOT_ATTRIBUTES).length) return false
  return Object.entries(ROOT_ATTRIBUTES).every(([key, value]) => root.attrs[key] === value)
}

/** The source file name stem (without .svg) of a style: <upstream name> + the style's suffix. */
export const fileStem = (upstream, style) => `${upstream}${STYLES[style]?.suffix ?? fail(`unknown style "${style}"`)}`

// canonical name -> upstream name, filled by readIcons (the explicit mapping back to the upstream file name)
let sourceNames = new Map()

/**
 * The upstream (underscore) name of a canonical name. Uses the map readIcons built from the real files; for a name it does not know (a test before
 * readIcons, a name the pack does not have) it applies the exact inverse of kebabOf, valid because no upstream name contains a hyphen.
 */
export const sourceNameOf = (name) => sourceNames.get(name) ?? name.replace(/-/g, '_')

/**
 * Checks the markup of one source file against the one form every file has. Throws with the file name otherwise.
 * (The IR would also refuse anything it does not know; this makes "one path, no paint attributes" a stated fact instead of a side effect.)
 */
export function assertSourceMarkup(text, where) {
  const m = /^<svg xmlns="([^"]*)" width="([^"]*)" height="([^"]*)" viewBox="([^"]*)"><path d="([^"]*)"\/><\/svg>\s*$/.exec(text)
  if (!m) fail(`${where}: the file is not <svg xmlns width height viewBox><path d/></svg>`)
  const [, xmlns, width, height, viewBox] = m
  if (xmlns !== ROOT_ATTRIBUTES.xmlns || width !== ROOT_ATTRIBUTES.width || height !== ROOT_ATTRIBUTES.height || viewBox !== ROOT_ATTRIBUTES.viewBox) {
    fail(`${where}: root attributes are ${JSON.stringify({ xmlns, width, height, viewBox })}, expected ${JSON.stringify(ROOT_ATTRIBUTES)}`)
  }
}

/** The files of one source directory, as { plain: upstream names, fill: upstream names } (without suffix); fails on a file that is neither <name>.svg nor <name>-fill.svg. */
function listDir(sourceDir, dir) {
  const plain = []
  const fill = []
  for (const file of fs.readdirSync(path.join(sourceDir, dir)).sort()) {
    if (!file.endsWith('.svg')) fail(`${dir}/${file}: not an .svg file`)
    const stem = file.slice(0, -4)
    if (stem.endsWith('-fill')) fill.push(stem.slice(0, -5))
    else plain.push(stem)
  }
  return { plain, fill }
}

/** @returns {import('../lib/pack.mjs').IconMeta[]} */
export function readIcons(sourceDir, { packDir, meta }) {
  const styleIds = meta.styles.map((s) => s.id)
  if (styleIds.join() !== Object.keys(STYLES).join()) fail(`pack.json must have the styles ${Object.keys(STYLES).join(', ')} in this order (got ${styleIds.join(', ')})`)
  if (meta.styles.some((s) => s.kind !== 'fill' || s.duotone || s.coverage)) fail('every style must be kind "fill", not duotone, full coverage')
  if (meta.viewBox !== 960 || meta.viewBoxOrigin?.x !== 0 || meta.viewBoxOrigin?.y !== -960) fail('pack.json viewBox must be 960 with the origin 0 -960')

  // The three directories hold the same icons, each in the plain and the -fill form.
  const listing = Object.fromEntries(DIRS.map((dir) => [dir, listDir(sourceDir, dir)]))
  const upstream = listing.outlined.plain
  for (const dir of DIRS) {
    for (const [form, list] of Object.entries(listing[dir])) {
      if (list.join() !== upstream.join()) {
        const have = new Set(list)
        const want = new Set(upstream)
        fail(`${dir}/ (${form}) does not hold the same icons as outlined/: missing [${upstream.filter((n) => !have.has(n)).slice(0, 5).join(', ')}], extra [${list.filter((n) => !want.has(n)).slice(0, 5).join(', ')}]`)
      }
    }
  }
  // Canonical names and the mapping back to the upstream file name (fails when two upstream names collapse to one).
  const map = upstreamNames(upstream)
  sourceNames = map

  // Every file has exactly the one markup form (the implicit-fill rule is exact because of it).
  for (const style of styleIds) {
    for (const u of upstream) {
      const { dir } = STYLES[style]
      assertSourceMarkup(fs.readFileSync(path.join(sourceDir, dir, `${fileStem(u, style)}.svg`), 'utf8'), `${dir}/${fileStem(u, style)}.svg`)
    }
  }

  // Categories and tags from the vendored metadata.
  const vendored = readJson(path.join(packDir, 'metadata.json'))
  const data = vendored.upstream
  if (!data?.icons || !data.categories?.ids || !data.source?.fetchedAt || !data.uncategorized) {
    fail('packs/material/metadata.json needs "upstream.source", "upstream.categories.ids", "upstream.uncategorized" and "upstream.icons"; run tools/packs/refresh-material-metadata.mjs')
  }
  const uncovered = new Set(data.uncategorized.names)
  if (data.uncategorized.id !== UNCATEGORIZED.id || data.uncategorized.title !== UNCATEGORIZED.title) fail('metadata.json "uncategorized" does not match the adapter decision')
  const have = new Set(upstream)
  for (const u of upstream) {
    if (!data.icons[u] && !uncovered.has(u)) fail(`${u} has no entry in metadata.json and is not listed as uncategorized; run tools/packs/refresh-material-metadata.mjs`)
    if (data.icons[u] && uncovered.has(u)) fail(`${u} is both vendored and listed as uncategorized`)
  }
  for (const u of Object.keys(data.icons)) if (!have.has(u)) fail(`metadata.json lists "${u}", which is not an icon of the pinned package; run tools/packs/refresh-material-metadata.mjs`)
  for (const u of uncovered) if (!have.has(u)) fail(`metadata.json lists "${u}" as uncategorized, but it is not an icon of the pinned package`)

  const categoryOf = { ...data.categories.ids, [UNCATEGORIZED.id]: { title: UNCATEGORIZED.title } }
  return upstream.map((u) => {
    const name = kebabOf(u)
    const entry = data.icons[u]
    const categoryIds = entry ? entry.categories.map(categoryIdOf(data.categories.ids)) : [UNCATEGORIZED.id]
    for (const id of categoryIds) if (!categoryOf[id]) fail(`metadata.json "${u}": unknown category ${JSON.stringify(id)}`)
    return {
      name,
      category: categoryIds[0],
      categories: categoryIds,
      tags: entry ? tagsOf(entry.tags, u).tags : [],
      categoryTags: [],
      aliases: [],
      useCases: [],
      formerNames: [],
    }
  })
}

/** title -> category id, through the vendored table (the ids are derived from the titles by material-metadata.mjs categoryId; a title that is not in the table fails). */
function categoryIdOf(ids) {
  const byTitle = new Map(Object.entries(ids).map(([id, { title }]) => [title, id]))
  return (title) => byTitle.get(title) ?? fail(`metadata.json: category title ${JSON.stringify(title)} is not in "categories.ids"`)
}

/** The path of the source file of an icon in a style (a canonical name; sourceNameOf maps it back to the upstream file name). */
export function svgPath(sourceDir, name, style) {
  const s = STYLES[style] ?? fail(`unknown style "${style}"`)
  return path.join(sourceDir, s.dir, `${sourceNameOf(name)}${s.suffix}.svg`)
}
