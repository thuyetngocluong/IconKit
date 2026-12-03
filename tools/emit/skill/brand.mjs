// Brand glyphs: icons of a pack that are the mark of ONE brand although the pack has no `logo` name token or `brands` category for them (Solar `figma`).
//
// The rule is by the icon's OWN metadata, never by its name alone: an icon whose name is the brand word and whose tags / aliases / use cases say it is that brand's logo
// ("figma logo"). Lucide `apple` is a fruit (tags: fruit, food, grocery ...), so it is not the Apple logo, and Lucide `frame` (a tag "logo" without the name) is not a brand.
// Logos the pack names with a `logo` token or files under a `brands` category are found by the engine from the names (brandMap); this file only adds the unmarked ones.

import fs from 'node:fs'

// Brand glyphs a pack's own metadata cannot say (brand-words.json "glyphs": { pack: { icon: why } }): an icon whose drawing IS a brand's mark although no tag says "<name> logo" (Material Symbols `android`: the robot).
// A name that is not an icon of the pack fails generation (skill.mjs).
export const declaredGlyphs = (file = new URL('./brand-words.json', import.meta.url)) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).glyphs ?? {} : {})
const DECLARED = declaredGlyphs()

const words = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const MARKS = ['logo', 'logos', 'brand', 'brand logo', 'brand mark', 'logomark', 'logotype']

/**
 * @param {{name:string, categories:string[], tags:string[], aliases:string[], useCases:string[]}[]} icons
 * @param {string} [packId]  the pack: its declared glyphs (brand-words.json) count too
 * @returns {string[]} the names of the brand glyphs
 */
export function brandGlyphs(icons, packId) {
  const out = []
  for (const icon of icons) {
    const toks = icon.name.split('-')
    if (toks.includes('logo') || icon.categories.includes('brands')) continue // the engine reads those from the names
    if (packId && DECLARED[packId]?.[icon.name]) { out.push(icon.name); continue }
    const own = toks.join(' ')
    const said = new Set([...icon.tags, ...icon.aliases, ...icon.useCases].map(words))
    if (MARKS.some((m) => said.has(`${own} ${m}`) || said.has(`${m} ${own}`) || said.has(`${m} of ${own}`))) out.push(icon.name)
  }
  return out
}

/**
 * The brand keys of a pack, the way the engine reads them (icons.mjs.tpl brandMap): an icon with a `logo` name token or of the `brands` category, its name without the marker ("stack-overflow" of
 * `stack-overflow-logo`, "google" of Tabler `brand-google`), plus the pack's brand glyphs.
 * @returns {Set<string>}
 */
export function brandKeys(pack) {
  const keys = new Set(brandGlyphs(pack.icons, pack.id))
  for (const icon of pack.icons) {
    const ts = icon.name.split('-')
    if (!ts.includes('logo') && !icon.categories.includes('brands')) continue
    const key = ts.filter((t, i) => t !== 'logo' && !(i === 0 && t === 'brand' && ts.length > 1 && icon.categories.includes('brands'))).join('-')
    if (key) keys.add(key)
  }
  return keys
}

/**
 * The well-known brand words: the single-word brand keys (three letters or more) that two or more packs ship a logo for, less the `generic` ones of brand-words.json (a brand whose ordinary
 * meaning is the one people want: "line", "signal"). The engine reads this list; it names no pack.
 * @param {{icons:object[]}[]} packs
 * @param {Record<string,string>} generic  word -> why it is left out
 * @returns {string[]} sorted
 */
export function wellKnownBrands(packs, generic = {}) {
  const count = new Map()
  for (const pack of packs) for (const key of brandKeys(pack)) if (!key.includes('-') && key.length >= 3) count.set(key, (count.get(key) ?? 0) + 1)
  return [...count].filter(([key, n]) => n >= 2 && !(key in generic)).map(([key]) => key).sort()
}

/**
 * Every brand a pack ships a logo for, as the glued key ("linkedin", "stackoverflow") of four letters or more, over ALL packs: the names a request can spell apart ("linked in", "stack over flow")
 * and that the searched pack may not ship. The engine reads this list so a search with --pack (which loads only that pack's catalog) still knows the brand; it names no pack.
 * @param {{icons:object[]}[]} packs
 * @returns {string[]} sorted
 */
export function allBrandKeys(packs) {
  const out = new Set()
  for (const pack of packs) for (const key of brandKeys(pack)) { const glued = key.replace(/-/g, ''); if (glued.length >= 4) out.add(glued) }
  return [...out].sort()
}
