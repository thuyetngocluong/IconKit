// The property of search-round8 "glossary phrases": every phrase of every pack, typed exactly as the glossary writes it (with its diacritics), finds its icon (or the plain icon whose -fill twin it is) in the first
// rows of the answer and reports no syllable of it as unmatched. Exempt: an icon of misleading.json (its phrases name the usual meaning of the NAME, the icon draws something else, and the answer leads with the
// icon of the usual meaning on purpose) and a phrase that more than TOP_ROWS icons of the pack carry (the answer cannot list them all).
// Also used to (re)write the frozen exceptions: node tools/test/helpers/phrase-property.mjs  (prints the fixture; redirect it to tools/test/fixtures/phrase-exceptions.json)

import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { ROOT, loadConfig } from '../../lib/pack.mjs'

export const TOP_ROWS = 8
const norm = (s) => s.toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' ')

/** @returns {{failures: {pack:string, icon:string, phrase:string, why:string}[], checked: number}} */
export function phraseFailures({ packs, search, misleading = {} }) {
  const failures = []
  let checked = 0
  for (const p of packs) {
    const owners = new Map()
    for (const icon of p.icons) for (const ph of Object.values(icon.glossary ?? {}).flat()) { const k = norm(ph); if (!owners.has(k)) owners.set(k, new Set()); owners.get(k).add(icon.name) }
    const seen = new Set()
    for (const icon of p.icons) {
      if (misleading[p.id]?.[icon.name]) continue
      for (const ph of Object.values(icon.glossary ?? {}).flat()) {
        const k = `${icon.name}|${ph}`
        if (seen.has(k)) continue
        seen.add(k)
        if (owners.get(norm(ph)).size > TOP_ROWS) continue
        checked += 1
        const r = search(ph, p.id)
        const why = []
        if (!r.results.slice(0, TOP_ROWS).some((x) => x.name === icon.name || x.filledTwin === icon.name)) why.push('not in the top rows')
        if (r.unmatched.length) why.push(`unmatched ${r.unmatched.join(' + ')}`)
        if (why.length) failures.push({ pack: p.id, icon: icon.name, phrase: ph, why: why.join(', ') })
      }
    }
  }
  return { failures, checked }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig()
  const lib = await import(pathToFileURL(path.join(process.env.ICONKIT_SKILL_DIR ?? path.join(ROOT, 'skills', config.skillName), 'scripts', 'icons.mjs')).href)
  const packs = lib.loadPacks()
  const misleading = JSON.parse((await import('node:fs')).readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'misleading.json'), 'utf8'))
  const { failures, checked } = phraseFailures({ packs, search: (q, pack) => lib.searchWithConfidence(q, { packs, pack, limit: 8 }), misleading })
  const out = { _comment: `Glossary phrases that do not find their icon in the top ${TOP_ROWS} rows or report a syllable as unmatched when typed as they are (${checked} checked, ${failures.length} frozen). The property test of search-round8 fails on a phrase that is not listed here and on a listed phrase that now passes. Regenerate with: node tools/test/helpers/phrase-property.mjs > tools/test/fixtures/phrase-exceptions.json` }
  for (const p of packs) out[p.id] = failures.filter((f) => f.pack === p.id).map((f) => `${f.icon}|${f.phrase}`)
  process.stdout.write(`${JSON.stringify(out, null, 1)}\n`)
}
