// Source adapter for the Lucide pack (lucide-static).
// Everything that is specific to how upstream lays out and marks up its files
// lives here; the rest of the generator only sees IconMeta and IR.
//
// Upstream layout (lucide-static):
//   icons/<name>.svg   2465 files: the canonical icons AND old names kept as copies
//   tags.json          { <canonical name>: [tags] }, exactly the canonical icons
// The npm package ships no categories and no alias list; those come from the
// vendored packs/lucide/metadata.json (see tools/packs/refresh-lucide-metadata.mjs).
//
// An alias file is never exposed as an icon. It becomes a `formerNames` entry
// of the icon it points at, after proving that its geometry is identical, so
// searching or verifying an old name finds the current icon.

import fs from 'node:fs'
import path from 'node:path'

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

/**
 * Markup of an SVG without what legitimately differs between an icon and its
 * alias: the XML comment, the class attribute (`lucide-<file name>`) and layout
 * whitespace. Everything that draws (elements, attributes, numbers) must match.
 */
export function geometryFingerprint(svgText) {
  return svgText
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\sclass="[^"]*"/, '')
    .replace(/\s+/g, ' ')
    .replace(/ ?\/> ?/g, '/>')
    .replace(/> </g, '><')
    .trim()
}

/**
 * Resolves every icon file of a package into canonical icons and aliases.
 * Throws when a file or a metadata entry cannot be explained.
 * @param {string[]} files          svg file stems found in icons/
 * @param {string[]} canonical      names from tags.json
 * @param {Record<string, {aliases: string[]}>} metadata  vendored icon metadata
 * @param {(name: string) => string} read  svg text of a file stem
 * @returns {Map<string, string>}   alias -> canonical name
 */
export function resolveAliases(files, canonical, metadata, read) {
  const canon = new Set(canonical)
  const fileSet = new Set(files)
  const fail = (msg) => {
    throw new Error(`[lucide] ${msg}`)
  }
  for (const name of canon) if (!fileSet.has(name)) fail(`canonical icon "${name}" (tags.json) has no icons/${name}.svg`)
  for (const name of Object.keys(metadata)) if (!canon.has(name)) fail(`metadata.json lists "${name}", which is not a canonical icon of the pinned package; run tools/packs/refresh-lucide-metadata.mjs`)
  for (const name of canon) if (!metadata[name]) fail(`metadata.json has no entry for canonical icon "${name}"; run tools/packs/refresh-lucide-metadata.mjs`)

  /** @type {Map<string, string>} */
  const aliasTo = new Map()
  for (const [name, entry] of Object.entries(metadata)) {
    for (const alias of entry.aliases) {
      if (canon.has(alias)) fail(`alias "${alias}" of "${name}" is itself a canonical icon`)
      if (aliasTo.has(alias)) fail(`alias "${alias}" is claimed by both "${aliasTo.get(alias)}" and "${name}"`)
      aliasTo.set(alias, name)
    }
  }
  for (const file of files) {
    if (canon.has(file)) continue
    if (!aliasTo.has(file)) fail(`icons/${file}.svg is neither a canonical icon nor a known alias: it resolves to nothing`)
  }
  for (const [alias, name] of aliasTo) {
    if (!fileSet.has(alias)) fail(`alias "${alias}" of "${name}" has no file in the package; the metadata does not match the pinned source`)
    if (geometryFingerprint(read(alias)) !== geometryFingerprint(read(name))) {
      fail(`alias "${alias}" is declared an alias of "${name}" but draws different geometry`)
    }
  }
  return aliasTo
}

/** @returns {import('../lib/pack.mjs').IconMeta[]} */
export function readIcons(sourceDir, { packDir, meta }) {
  const tags = readJson(path.join(sourceDir, 'tags.json'))
  const vendored = readJson(path.join(packDir, 'metadata.json'))
  if (vendored.ref !== meta.source.version || vendored.ref !== meta.metadataSource?.ref) {
    throw new Error(
      `[lucide] packs/lucide/metadata.json is for upstream ref ${vendored.ref}, but the pack is pinned to ` +
        `${meta.source.package}@${meta.source.version} (metadataSource ${meta.metadataSource?.ref}); run tools/packs/refresh-lucide-metadata.mjs`,
    )
  }
  const files = fs
    .readdirSync(path.join(sourceDir, 'icons'))
    .filter((f) => f.endsWith('.svg'))
    .map((f) => f.slice(0, -4))
  const read = (stem) => fs.readFileSync(path.join(sourceDir, 'icons', `${stem}.svg`), 'utf8')
  const canonical = Object.keys(tags)
  const aliasTo = resolveAliases(files, canonical, vendored.icons, read)

  const formerBy = new Map()
  for (const [alias, name] of aliasTo) formerBy.set(name, [...(formerBy.get(name) ?? []), alias])

  return canonical.map((name) => {
    const entry = vendored.icons[name]
    const [category, ...secondary] = entry.categories
    // The first upstream category is the icon's category. The others make the icon
    // findable under them: they are kept in `categories` and added to the tags as words.
    const words = (id) => id.replace(/-/g, ' ')
    const iconTags = [...new Set([...tags[name].map((t) => String(t).trim()).filter(Boolean), ...secondary.map(words)])]
    return {
      name,
      category,
      categories: entry.categories,
      tags: iconTags,
      categoryTags: [],
      aliases: [],
      useCases: entry.useCases ?? [],
      formerNames: (formerBy.get(name) ?? []).sort(),
    }
  })
}

export function svgPath(sourceDir, name /* , style: Lucide has a single style */) {
  return path.join(sourceDir, 'icons', `${name}.svg`)
}
