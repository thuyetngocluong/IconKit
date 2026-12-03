// Per-pack preferred icons: tools/emit/skill/preferred/<pack>.json
//   { "close": ["x", "circle-x"], "dang xuat": ["log-out"], "tram xang": [] }
// intent key (a key of synonyms.json) -> the icon names of that pack a designer would pick for it, most conventional first.
// An empty list says explicitly that the pack has no icon for the intent. The shared intent -> terms table stays pack-neutral.
//
// Generation fails on: a name that is not an icon of the pack (with the nearest names), a key that is not in the shared table
// (or is only a context phrase), a name twice in one list, and an intent that one pack has and another pack's file lacks:
// completeness is what keeps the next pack honest.

import fs from 'node:fs'
import path from 'node:path'
import { nearest } from './glossary.mjs'

const FILE = /^([a-z][a-z0-9]*)\.json$/

/**
 * @param {{id:string, names:string[]}[]} packs   the packs being generated
 * @param {string} dir                            tools/emit/skill/preferred
 * @param {Record<string, string[]>} synonyms     the shared intent table (without `_` keys)
 * @param {{configured?: string[]}} [opts]        ids of every configured pack: a file of one that is not in `packs` is skipped
 * @returns {{preferred: Record<string, Record<string, string[]>>, context: string[]}} context = keys that never pick an icon
 */
export function loadPreferred(packs, dir, synonyms, { configured = [] } = {}) {
  const preferred = {}
  const files = dir && fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : []
  for (const file of files) {
    const where = `preferred/${file}`
    const m = FILE.exec(file)
    if (!m) throw new Error(`[skill] ${where}: file name must be <pack>.json, for example solar.json`)
    const pack = packs.find((p) => p.id === m[1])
    if (!pack) {
      if (configured.includes(m[1])) continue
      throw new Error(`[skill] ${where}: "${m[1]}" is not a configured pack (${packs.map((p) => p.id).join(', ')})`)
    }
    let data
    try {
      data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))
    } catch (e) {
      throw new Error(`[skill] ${where}: not valid JSON (${e.message})`)
    }
    if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error(`[skill] ${where}: must be an object mapping an intent key to an array of icon names`)
    const names = new Set(pack.names)
    const out = {}
    for (const [key, list] of Object.entries(data)) {
      if (key.startsWith('_')) continue
      if (!Object.hasOwn(synonyms, key)) throw new Error(`[skill] ${where}: "${key}" is not a key of synonyms.json (add it there first; the shared table owns the intent keys)`)
      if (!Array.isArray(list) || list.some((x) => typeof x !== 'string')) throw new Error(`[skill] ${where}: "${key}" must be an array of icon names (an empty array says the pack has no icon for it)`)
      const seen = new Set()
      for (const name of list) {
        if (!names.has(name)) {
          const near = nearest(name, pack.names)
          throw new Error(`[skill] ${where}: "${key}": "${name}" is not an icon name in pack "${pack.id}"${near.length ? ` (did you mean: ${near.join(', ')})` : ''}`)
        }
        if (seen.has(name)) throw new Error(`[skill] ${where}: "${key}" lists "${name}" twice`)
        seen.add(name)
      }
      out[key] = list
    }
    preferred[pack.id] = out
  }
  if (Object.keys(preferred).length) {
    const missingFile = packs.filter((p) => !preferred[p.id]).map((p) => p.id)
    if (missingFile.length) throw new Error(`[skill] preferred/: no file for pack${missingFile.length > 1 ? 's' : ''} ${missingFile.join(', ')} while ${Object.keys(preferred).join(', ')} ${Object.keys(preferred).length > 1 ? 'have' : 'has'} one; add preferred/<pack>.json (an empty list per intent says "no icon")`)
    const all = new Set(Object.values(preferred).flatMap((o) => Object.keys(o)))
    for (const p of packs) {
      const lacking = [...all].filter((k) => !Object.hasOwn(preferred[p.id], k))
      if (lacking.length) {
        const have = Object.keys(preferred).filter((id) => id !== p.id && lacking.some((k) => Object.hasOwn(preferred[id], k)))
        throw new Error(`[skill] preferred/${p.id}.json: ${lacking.length} intent key(s) that ${have.join(', ')} has are missing (list the best icon(s) of the pack, or [] for "no icon"): ${lacking.slice(0, 8).map((k) => JSON.stringify(k)).join(', ')}${lacking.length > 8 ? ', ...' : ''}`)
      }
    }
  }
  const named = new Set(Object.values(preferred).flatMap((o) => Object.keys(o)))
  const context = Object.entries(synonyms).filter(([k, v]) => v.length === 0 && !named.has(k)).map(([k]) => k)
  return { preferred, context }
}
