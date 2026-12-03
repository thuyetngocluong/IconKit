// Source adapter for the Heroicons pack (heroicons npm package).
// Everything that is specific to how upstream lays out and marks up its files
// lives here; the rest of the generator only sees IconMeta and IR.
//
// Upstream layout (heroicons@2.2.0), one directory per style:
//   24/outline  24/solid  20/solid  16/solid     <name>.svg, kebab-case
// Upstream ships no tags and no categories, and no list of icons. The canonical
// icons are the names present in all four styles (316). The 8 names that exist
// only in 24/outline, 24/solid and 20/solid are the ones upstream has deprecated
// (scripts/deprecated.js); each becomes a `formerNames` entry of its replacement.
//
// packs/heroicons/metadata.json keeps two blocks apart:
//   upstream  vendored from the upstream repository (tools/packs/refresh-heroicons-metadata.mjs), each part with its source:
//               deprecated      scripts/deprecated.js at the pinned tag
//               deprecations    GitHub release notes v2.1.0 "Deprecations": two renames, and "all *-small icons ... use the mini /
//                               micro set instead" (outline and solid -> mini, mini -> micro)
//               v1Renames       GitHub release notes v2.0.0: the 120-row v1 -> v2 rename table
//   authored  written by this project: category and tags per icon
// How a deprecated icon is resolved (anything else fails generation):
//   renamed          upstream names the replacement; the two files must draw identical geometry in every style they exist in
//   smaller-style    a *-small icon: upstream says to use the smaller style (mini / micro) instead. The icon it maps to is the
//                    same-named current icon (arrow-small-down -> arrow-down, minus-small -> minus; this project's rule: strip
//                    "-small"), which has to be a canonical icon. The instruction is kept with the former name (`formerNotes`).
// The v1 names of the rename table become former names as well (search finds the icon by its old name, verify reports the
// rename); a v1 name is never an identifier. A v1 name that is a current or deprecated v2 name of another icon is skipped.

import fs from 'node:fs'
import path from 'node:path'

/** Style id -> directory in the npm package. */
export const STYLE_DIRS = { outline: '24/outline', solid: '24/solid', mini: '20/solid', micro: '16/solid' }

/**
 * Every <svg> of the package carries these two attributes (an accessibility hint and a styling hook).
 * They are accepted with exactly this value and nothing else: any other value or any other
 * unknown root attribute is still rejected by the IR.
 */
export const rootAttributes = { 'aria-hidden': 'true', 'data-slot': 'icon' }

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const fail = (msg) => {
  throw new Error(`[heroicons] ${msg}`)
}

/** Drawing markup of an SVG file: everything after the root tag, whitespace removed. Two files with the same body draw the same thing at the same viewBox. */
export function geometryBody(svgText) {
  const m = /<svg\b[^>]*>([\s\S]*)<\/svg>\s*$/.exec(svgText)
  if (!m) fail('not an <svg> document')
  return m[1].replace(/\s+/g, '')
}

const SMALL = /-small(?=-|$)/

/**
 * Resolves the files of the four style directories into canonical icons and deprecated icons.
 * Throws when a file or a metadata entry cannot be explained.
 * @param {Record<string, string[]>} filesByStyle   style id -> svg file stems
 * @param {{ deprecated: string[], deprecations: { tag: string, renamed: Record<string, string>, smallStyles: Record<string, string> } }} upstream   vendored upstream block
 * @param {(style: string, name: string) => string} read   svg text
 * @returns {{ canonical: string[], formerBy: Map<string, string[]>, resolution: Map<string, {to: string, kind: 'renamed'|'smaller-style'}> }}
 */
export function resolveDeprecated(filesByStyle, upstream, read) {
  const styles = Object.keys(filesByStyle)
  const sets = Object.fromEntries(styles.map((s) => [s, new Set(filesByStyle[s])]))
  const everywhere = [...sets[styles[0]]].filter((n) => styles.every((s) => sets[s].has(n))).sort()
  const canon = new Set(everywhere)
  const deprecated = new Set(upstream.deprecated)
  if (deprecated.size !== upstream.deprecated.length) fail('upstream.deprecated lists a name twice')
  const renamed = upstream.deprecations?.renamed ?? {}
  const smallStyles = upstream.deprecations?.smallStyles ?? {}

  const partial = new Set(styles.flatMap((s) => filesByStyle[s]).filter((n) => !canon.has(n)))
  for (const name of partial) {
    if (!deprecated.has(name)) fail(`${name}.svg is missing from some styles and is not in upstream.deprecated; it resolves to nothing`)
  }
  for (const name of deprecated) {
    if (canon.has(name)) fail(`"${name}" is deprecated upstream but exists in every style`)
    if (!partial.has(name)) fail(`upstream.deprecated lists "${name}", which has no file in the pinned package; the metadata does not match the pinned source`)
  }
  for (const name of Object.keys(renamed)) {
    if (!deprecated.has(name)) fail(`upstream.deprecations.renamed has "${name}", which is not deprecated upstream`)
  }

  const resolution = new Map()
  const formerBy = new Map()
  for (const name of [...deprecated].sort()) {
    let to
    let kind
    if (renamed[name] !== undefined) {
      to = renamed[name]
      kind = 'renamed'
    } else if (SMALL.test(name) && Object.keys(smallStyles).length > 0) {
      to = name.replace(SMALL, '')
      kind = 'smaller-style'
    } else {
      fail(`deprecated icon "${name}" has no replacement in the upstream release notes (upstream.deprecations: a "Renamed" line, or a *-small icon); refresh the metadata or add the rule`)
    }
    if (!canon.has(to)) fail(`replacement "${to}" of deprecated icon "${name}" is not a canonical icon`)
    if (kind === 'renamed') {
      const where = styles.filter((s) => sets[s].has(name))
      if (where.length === 0) fail(`"${name}" exists in no style`)
      for (const s of where) {
        if (geometryBody(read(s, name)) !== geometryBody(read(s, to))) {
          fail(`"${name}" is declared renamed to "${to}" but ${s} draws different geometry`)
        }
      }
    }
    resolution.set(name, { to, kind })
    formerBy.set(to, [...(formerBy.get(to) ?? []), name])
  }
  return { canonical: everywhere, formerBy, resolution }
}

/** "use arrow-down in the mini (20) style instead of outline and solid, and in the micro (16) style instead of mini" */
export function smallStyleNote(to, upstream, sizeOf) {
  const byTarget = new Map()
  for (const [from, target] of Object.entries(upstream.deprecations.smallStyles)) byTarget.set(target, [...(byTarget.get(target) ?? []), from])
  const parts = [...byTarget].map(([target, froms]) => `in the ${target} (${sizeOf(target)}) style instead of ${froms.join(' and ')}`)
  return `upstream (Heroicons ${upstream.deprecations.tag}) replaced the *-small icons by smaller styles: use ${to} ${parts.join(', and ')}`
}

/**
 * The v1 -> v2 rename table as former names. Every row is resolved to a current icon (through a deprecated v2 name when the
 * table's target has since been deprecated) or skipped with a reason; nothing is guessed.
 * @returns {{ former: Map<string, {name: string, via: string|null}[]>, skipped: {name: string, reason: string}[] }}
 */
export function resolveV1Renames(canonical, resolution, rows) {
  const canon = new Set(canonical)
  const former = new Map()
  const skipped = []
  const seen = new Set()
  for (const [old, target] of Object.entries(rows).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (seen.has(old)) {
      skipped.push({ name: old, reason: 'listed twice' })
      continue
    }
    seen.add(old)
    if (canon.has(old)) {
      skipped.push({ name: old, reason: `"${old}" is a current v2 icon; it keeps meaning that icon` })
      continue
    }
    const viaDeprecated = resolution.get(target) ?? null
    const to = canon.has(target) ? target : viaDeprecated?.to
    if (!to) {
      skipped.push({ name: old, reason: `target "${target}" is neither a current icon nor a deprecated one with a replacement` })
      continue
    }
    if (resolution.has(old) && resolution.get(old).to !== to) {
      skipped.push({ name: old, reason: `"${old}" is a deprecated v2 name of "${resolution.get(old).to}", not of "${to}"` })
      continue
    }
    if (resolution.has(old)) {
      skipped.push({ name: old, reason: `"${old}" is already a former name of "${to}" through upstream.deprecations` })
      continue
    }
    former.set(to, [...(former.get(to) ?? []), { name: old, target, via: viaDeprecated }])
  }
  return { former, skipped }
}

/** The authored icon entries must be exactly the canonical icons, each with a kebab-case category and non-empty tags. */
export function validateAuthoredIcons(canonical, icons) {
  const names = new Set(canonical)
  for (const name of Object.keys(icons)) if (!names.has(name)) fail(`authored.icons has "${name}", which is not a canonical icon of the pinned package`)
  for (const name of canonical) {
    const entry = icons[name]
    if (!entry) fail(`authored.icons has no entry for canonical icon "${name}"`)
    if (typeof entry.category !== 'string' || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(entry.category)) fail(`authored.icons.${name}: "category" must be a kebab-case id`)
    if (!Array.isArray(entry.tags) || entry.tags.some((t) => typeof t !== 'string' || !t.trim())) fail(`authored.icons.${name}: "tags" must be an array of non-empty strings`)
  }
}

/** @returns {import('../lib/pack.mjs').IconMeta[]} */
export function readIcons(sourceDir, { packDir, meta }) {
  const vendored = readJson(path.join(packDir, 'metadata.json'))
  const { upstream, authored } = vendored
  if (!upstream || !authored) fail('packs/heroicons/metadata.json needs an "upstream" and an "authored" block')
  if (upstream.ref !== meta.metadataSource?.ref || upstream.ref !== `v${meta.source.version}`) {
    fail(
      `packs/heroicons/metadata.json is for upstream ref ${upstream.ref}, but the pack is pinned to ` +
        `${meta.source.package}@${meta.source.version} (metadataSource ${meta.metadataSource?.ref}); run tools/packs/refresh-heroicons-metadata.mjs`,
    )
  }
  const styleIds = meta.styles.map((s) => s.id)
  if (styleIds.join() !== Object.keys(STYLE_DIRS).join()) fail(`pack.json styles must be ${Object.keys(STYLE_DIRS).join(', ')} (got ${styleIds.join(', ')})`)

  const filesByStyle = {}
  for (const [style, dir] of Object.entries(STYLE_DIRS)) {
    filesByStyle[style] = fs.readdirSync(path.join(sourceDir, dir)).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4))
  }
  const read = (style, name) => fs.readFileSync(path.join(sourceDir, STYLE_DIRS[style], `${name}.svg`), 'utf8')
  if (authored.replacements !== undefined) fail('authored.replacements is gone: replacements of deprecated icons come from upstream.deprecations (release notes)')
  if (!upstream.deprecations || !upstream.v1Renames) fail('metadata.json "upstream" needs "deprecations" and "v1Renames"; run tools/packs/refresh-heroicons-metadata.mjs')
  const { canonical, formerBy, resolution } = resolveDeprecated(filesByStyle, upstream, read)
  const sizeOf = (style) => meta.styles.find((s) => s.id === style)?.viewBox ?? meta.viewBox
  const v1 = resolveV1Renames(canonical, resolution, upstream.v1Renames.rows)
  const v1Tag = upstream.v1Renames.tag

  const icons = authored.icons ?? {}
  validateAuthoredIcons(canonical, icons)

  return canonical.map((name) => {
    const formerNotes = {}
    const former = new Set(formerBy.get(name) ?? [])
    for (const old of formerBy.get(name) ?? []) {
      if (resolution.get(old).kind === 'smaller-style') formerNotes[old] = smallStyleNote(name, upstream, sizeOf)
    }
    for (const { name: old, target, via } of v1.former.get(name) ?? []) {
      former.add(old)
      const parts = [`Heroicons v1 name (${v1Tag} renamed it ${target})`]
      if (via?.kind === 'renamed') parts.push(`${target} was renamed ${name} in ${upstream.deprecations.tag}`)
      if (via?.kind === 'smaller-style') parts.push(smallStyleNote(name, upstream, sizeOf))
      formerNotes[old] = parts.join('; ')
    }
    return {
      name,
      category: icons[name].category,
      categories: [icons[name].category],
      tags: [...new Set(icons[name].tags.map((t) => t.trim()))],
      categoryTags: [],
      aliases: [],
      useCases: [],
      formerNames: [...former].sort(),
      formerNotes,
    }
  })
}

export function svgPath(sourceDir, name, style) {
  const dir = STYLE_DIRS[style]
  if (!dir) fail(`unknown style "${style}"`)
  return path.join(sourceDir, dir, `${name}.svg`)
}
