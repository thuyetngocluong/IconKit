// Source adapter for the Solar pack (@solar-icons/static).
// Everything that is specific to how upstream lays out and marks up its files
// lives here; the rest of the generator only sees IconMeta and IR.

import fs from 'node:fs'
import path from 'node:path'

/** @returns {import('../lib/pack.mjs').IconMeta[]} */
export function readIcons(sourceDir) {
  const raw = JSON.parse(fs.readFileSync(path.join(sourceDir, 'dist', 'metadata-descriptions.json'), 'utf8'))
  return raw.map((entry) => ({
    name: entry.name,
    category: entry.category,
    tags: entry.tags ?? [],
    categoryTags: entry.categoryTags ?? [],
    aliases: entry.aliases ?? [],
    useCases: entry.useCases ?? [],
    // Upstream still ships these as duplicate files; we do not, but search
    // must still be able to map an old name to the current one.
    formerNames: (entry.deprecatedAliases ?? []).map((a) => a.name),
  }))
}

export function svgPath(sourceDir, name, style) {
  return path.join(sourceDir, 'dist', 'icons', style, `${name}.svg`)
}

const SECONDARY_STYLE = 'color:var(--solar-secondary-color,currentColor);opacity:var(--solar-secondary-opacity,0.5)'

/**
 * Upstream marks a duotone secondary layer only through this inline style:
 *   style="color: var(--solar-secondary-color, currentColor); opacity: var(--solar-secondary-opacity, 0.5)"
 * Whitespace is ignored, everything else must match exactly: any other style
 * attribute returns false and is then rejected by the IR as unsupported, so a
 * changed fallback opacity or an extra declaration cannot slip through.
 */
export function isSecondary(styleAttr) {
  return typeof styleAttr === 'string' && styleAttr.replace(/\s+/g, '').replace(/;$/, '') === SECONDARY_STYLE
}
