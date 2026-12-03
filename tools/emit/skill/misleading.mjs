// Per-pack list of icons whose NAME is a common UI intent but whose DRAWING means something else: tools/emit/skill/misleading.json
//   { "<pack>": { "<icon name>": { "draws": "what it really draws", "use": ["icon of the common meaning", ...] } } }
//
// The engine ranks an exact icon name first ("an exact icon name ranks first"); for a name listed here it ranks the `use` icon first and the named icon
// right after it with a one-line note, `get` / `info` print the note, and `lint-search` and the first-pick guard test accept the pack's preferred list for that key
// starting with a `use` icon (an icon named like its key but listed anywhere else is an error: an exception has to be listed here, never silently tolerated).
//
// Generation fails on: a pack that is not configured, an icon that is not in the pack (with the nearest names), a missing or empty `draws`, an empty `use`,
// a `use` name that is not an icon of the pack, is the icon itself or is listed twice. (`use` may be empty only with a `missing` line: the pack has no icon of the common meaning.)

import fs from 'node:fs'
import { nearest } from './glossary.mjs'

/**
 * @param {{id:string, names:string[]}[]} packs     the packs being generated
 * @param {string} file                              tools/emit/skill/misleading.json (absent = no exceptions)
 * @param {{configured?: string[]}} [opts]           ids of every configured pack: an entry of one that is not in `packs` is skipped
 * @returns {Record<string, Record<string, {draws: string, use: string[]}>>}
 */
export function loadMisleading(packs, file, { configured = [] } = {}) {
  if (!file || !fs.existsSync(file)) return {}
  let data
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (e) {
    throw new Error(`[skill] misleading.json: not valid JSON (${e.message})`)
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('[skill] misleading.json: must be an object mapping a pack id to {icon name: {draws, use}}')
  const out = {}
  for (const [id, table] of Object.entries(data)) {
    if (id.startsWith('_')) continue
    const pack = packs.find((p) => p.id === id)
    if (!pack) {
      if (configured.includes(id)) continue
      throw new Error(`[skill] misleading.json: "${id}" is not a configured pack (${packs.map((p) => p.id).join(', ')})`)
    }
    if (table === null || typeof table !== 'object' || Array.isArray(table)) throw new Error(`[skill] misleading.json: "${id}" must be an object mapping an icon name to {draws, use}`)
    const names = new Set(pack.names)
    out[id] = {}
    for (const [name, info] of Object.entries(table)) {
      const where = `misleading.json: ${id}/${name}`
      if (!names.has(name)) {
        const near = nearest(name, pack.names)
        throw new Error(`[skill] ${where}: "${name}" is not an icon name in pack "${id}"${near.length ? ` (did you mean: ${near.join(', ')})` : ''}`)
      }
      if (info === null || typeof info !== 'object' || Array.isArray(info)) throw new Error(`[skill] ${where}: must be {"draws": "...", "use": ["icon", ...]}`)
      if (typeof info.draws !== 'string' || !info.draws.trim() || /\n/.test(info.draws)) throw new Error(`[skill] ${where}: "draws" must be one line saying what the icon really draws`)
      // `missing` (optional, with an empty `use`): the pack has NO icon of the common meaning (Heroicons `paper-airplane` is the send glyph, the pack has no aeroplane); the reason is said in the note
      const noUse = Array.isArray(info.use) && info.use.length === 0 && typeof info.missing === 'string' && info.missing.trim() && !/\n/.test(info.missing)
      if (!Array.isArray(info.use) || (!info.use.length && !noUse) || info.use.some((x) => typeof x !== 'string')) throw new Error(`[skill] ${where}: "use" must list the icon(s) of the common meaning (or be empty with a one-line "missing" saying the pack has none)`)
      const seen = new Set()
      for (const u of info.use) {
        if (!names.has(u)) throw new Error(`[skill] ${where}: use "${u}" is not an icon name in pack "${id}"`)
        if (u === name) throw new Error(`[skill] ${where}: use lists the icon itself`)
        if (seen.has(u)) throw new Error(`[skill] ${where}: use lists "${u}" twice`)
        seen.add(u)
      }
      // `asks` (optional): phrases that ask for what the icon really draws ("sparkles" for `stars`); such a query is answered by the icon, without the note
      if (info.asks !== undefined && (!Array.isArray(info.asks) || !info.asks.length || info.asks.some((x) => typeof x !== 'string' || !x.trim() || x !== x.toLowerCase()))) throw new Error(`[skill] ${where}: "asks" must list lower-case phrases that ask for what the icon draws`)
      out[id][name] = { draws: info.draws.trim(), use: [...info.use], ...(noUse ? { missing: info.missing.trim() } : {}), ...(info.asks ? { asks: [...info.asks] } : {}) }
    }
  }
  return out
}
