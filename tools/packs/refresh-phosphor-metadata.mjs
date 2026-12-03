#!/usr/bin/env node
// Vendors what the Phosphor release notes document about names into packs/phosphor/metadata.json: the renames (a former name, which the
// catalog's `alias` field mostly repeats) and the deprecated name families. A catalog alias that no release note documents
// (`lemniscate`, `caduceus`) is not a former name: the adapter keeps it as an alias, a synonym that upstream added.
//
//   node tools/packs/refresh-phosphor-metadata.mjs
//
// Source: the GitHub release notes of github.com/phosphor-icons/homepage (the releases of the Phosphor family; the repository
// phosphor-icons/core mirrors v2.0.0 only). Three releases state a rename:
//   v1.3.1  "Notable changes": "Name change: `pedestrian` -> `person`"
//   v2.0.0  "Renames":         "Renamed `activity` to `pulse`" ... (10 lines)
//   v2.1.0  "Renames and deprecations": "Renamed `archive-box` to `box-arrow-down`", "Renamed `archive-tray` to `tray-arrow-down`",
//                              "Deprecated `folder-notch-*` icons, which now alias to their `folder-*` counterparts" (recorded as a deprecated family)
// Every line that matches one of the two rename shapes is recorded verbatim with its release; a release whose text no longer has the
// expected rows fails. Normal generation never runs this and never reaches GitHub; the adapter cross-checks the rows against the catalog.

import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../lib/pack.mjs'

const packDir = path.join(ROOT, 'packs', 'phosphor')
const pack = JSON.parse(fs.readFileSync(path.join(packDir, 'pack.json'), 'utf8'))
const REPO = 'phosphor-icons/homepage'
const RELEASES = [
  { tag: 'v1.3.1', expect: 1 },
  { tag: 'v2.0.0', expect: 10 },
  { tag: 'v2.1.0', expect: 2, deprecated: 1 },
]
const kebab = '[a-z0-9]+(?:-[a-z0-9]+)*'
const DEPRECATED = new RegExp(`^Deprecated \`(${kebab})-\\*\` icons, which now alias to their \`(${kebab})-\\*\` counterparts$`)
const SHAPES = [new RegExp(`^Renamed \`(${kebab})\` to \`(${kebab})\`$`), new RegExp(`^Name change: \`(${kebab})\` \\u2192 \`(${kebab})\`$`)]

const releases = []
const rows = []
const families = []
for (const { tag, expect, deprecated = 0 } of RELEASES) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/tags/${tag}`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'icon-kit-refresh' } })
  if (!res.ok) throw new Error(`[phosphor-metadata] release ${tag} not found (${res.status})`)
  const json = await res.json()
  if (json.tag_name !== tag) throw new Error(`[phosphor-metadata] release ${tag}: unexpected tag ${json.tag_name}`)
  const lines = String(json.body ?? '').replace(/\r\n/g, '\n').split('\n').map((l) => l.replace(/^\s*[-*]\s*/, '').trim()).filter(Boolean)
  const found = []
  for (const line of lines) {
    for (const shape of SHAPES) {
      const m = shape.exec(line)
      if (m) found.push({ from: m[1], to: m[2], tag, line })
    }
  }
  if (found.length !== expect) throw new Error(`[phosphor-metadata] release ${tag}: expected ${expect} rename lines, found ${found.length}; read the notes and update this script`)
  const families2 = []
  for (const line of lines) {
    const m = DEPRECATED.exec(line)
    if (m) families2.push({ from: m[1], to: m[2], tag, line })
  }
  if (families2.length !== deprecated) throw new Error(`[phosphor-metadata] release ${tag}: expected ${deprecated} deprecation lines, found ${families2.length}; read the notes and update this script`)
  families.push(...families2)
  releases.push({ tag, url: json.html_url, published: json.published_at, lines: found.map((r) => r.line), ...(families2.length ? { deprecatedLines: families2.map((r) => r.line) } : {}) })
  rows.push(...found)
}
const seen = new Set()
for (const row of rows) {
  if (seen.has(row.from)) throw new Error(`[phosphor-metadata] "${row.from}" is renamed twice`)
  seen.add(row.from)
}

const out = {
  generatedBy: 'node tools/packs/refresh-phosphor-metadata.mjs',
  upstream: {
    catalogVersion: pack.source.version,
    renames: {
      source: `GitHub release notes of https://github.com/${REPO}: rename lines of ${RELEASES.map((r) => r.tag).join(', ')}, recorded verbatim`,
      releases,
      rows: rows.map(({ from, to, tag }) => ({ from, to, tag })),
      // families: `<from>-*` icons are deprecated aliases of `<to>-*` ("folder-notch-open" -> "folder-open"; "folder-notch" -> "folder")
      deprecatedFamilies: families.map(({ from, to, tag }) => ({ from, to, tag })),
    },
  },
}
fs.writeFileSync(path.join(packDir, 'metadata.json'), JSON.stringify(out, null, 1) + '\n')
console.log(`phosphor metadata: ${rows.length} documented renames from ${releases.length} releases (catalog ${pack.source.version})`)
