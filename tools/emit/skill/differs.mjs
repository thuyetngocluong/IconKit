// Near-twin icons: tools/emit/skill/differs.json
//   { "<pack>": { "<icon>": { "from": ["<twin icon>", ...], "note": "how this icon differs from its twin(s), in one line", "asks": ["queries that mean this icon and not its twin"] } } }
// Two icons whose names are nearly the same and whose drawings mean different things (assignment-return / assignment-returned, volume-mute / volume-off, bookmark-add / bookmark-added): whichever one a search puts first, its row carries
// the line that says how it differs from the other, so the reader looks at both before choosing. `get` and `info` print the same line. The relation is symmetric: an icon named in `from` has an entry that names this one in return.
//
// Generation fails on: a pack that is not configured, an icon that is not in the pack (with the nearest names), a missing or multi-line note, a `from` that is empty, lists the icon itself or is not an icon of the pack, a note
// that does not name every `from` icon, and a relation that is not symmetric.

import fs from 'node:fs'
import { nearest } from './glossary.mjs'

/**
 * @param {{id:string, names:string[]}[]} packs the packs being generated
 * @param {string} file tools/emit/skill/differs.json (absent = no near-twins)
 * @param {{configured?: string[]}} [opts] ids of every configured pack: an entry of one that is not in `packs` is skipped
 * @returns {Record<string, Record<string, {from: string[], note: string}>>}
 */
export function loadDiffers(packs, file, { configured = [] } = {}) {
  if (!file || !fs.existsSync(file)) return {}
  let data
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (e) {
    throw new Error(`[skill] differs.json: not valid JSON (${e.message})`)
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('[skill] differs.json: must be an object mapping a pack id to {icon name: {from, note}}')
  const out = {}
  for (const [id, table] of Object.entries(data)) {
    if (id.startsWith('_')) continue
    const pack = packs.find((p) => p.id === id)
    if (!pack) {
      if (configured.includes(id)) continue
      throw new Error(`[skill] differs.json: "${id}" is not a configured pack (${packs.map((p) => p.id).join(', ')})`)
    }
    if (table === null || typeof table !== 'object' || Array.isArray(table)) throw new Error(`[skill] differs.json: "${id}" must be an object mapping an icon name to {from, note}`)
    const names = new Set(pack.names)
    out[id] = {}
    for (const [name, info] of Object.entries(table)) {
      const where = `differs.json: ${id}/${name}`
      if (!names.has(name)) {
        const near = nearest(name, pack.names)
        throw new Error(`[skill] ${where}: "${name}" is not an icon name in pack "${id}"${near.length ? ` (did you mean: ${near.join(', ')})` : ''}`)
      }
      if (info === null || typeof info !== 'object' || Array.isArray(info)) throw new Error(`[skill] ${where}: must be {"from": ["icon", ...], "note": "..."}`)
      if (typeof info.note !== 'string' || !info.note.trim() || /\n/.test(info.note)) throw new Error(`[skill] ${where}: "note" must be one line saying how the icon differs from its twin`)
      if (!Array.isArray(info.from) || !info.from.length || info.from.some((x) => typeof x !== 'string')) throw new Error(`[skill] ${where}: "from" must list the twin icon(s)`)
      for (const f of info.from) {
        if (!names.has(f)) throw new Error(`[skill] ${where}: from "${f}" is not an icon name in pack "${id}"`)
        if (f === name) throw new Error(`[skill] ${where}: from lists the icon itself`)
        if (!info.note.includes(f)) throw new Error(`[skill] ${where}: the note must name the twin "${f}"`)
      }
      // `asks` (optional, for the tests: queries, English and Vietnamese, that mean THIS icon and not its twin) is checked here and not shipped in the skill
      if (info.asks !== undefined && (!Array.isArray(info.asks) || info.asks.some((x) => typeof x !== 'string' || !x.trim()))) throw new Error(`[skill] ${where}: "asks" must list queries (strings)`)
      out[id][name] = { from: [...new Set(info.from)], note: info.note.trim() }
    }
    for (const [name, info] of Object.entries(out[id])) for (const f of info.from) if (!out[id][f]?.from.includes(name)) throw new Error(`[skill] differs.json: ${id}/${name} differs from ${f}, but ${f} has no entry naming ${name} (the relation is symmetric: both twins carry a note)`)
  }
  return out
}
