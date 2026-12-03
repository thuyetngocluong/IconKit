// Per-pack, per-language icon vocabulary: tools/emit/skill/glossary/<pack>.<lang>.json
//   { "cart": ["giỏ hàng", "xe đẩy hàng"], ... }
// The emitter folds these phrases into catalog/<pack>.json (see glossary/README.md).

import fs from 'node:fs'
import path from 'node:path'

const FILE = /^([a-z][a-z0-9]*)\.([a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)\.json$/
const MAX_WORDS = 6

/** lowercase, strip Latin diacritics, keep letters and digits of any script; the same rule the CLI applies to queries. */
export const normalize = (s) =>
  String(s).toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()

function lev(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i]
    for (let j = 1; j <= b.length; j += 1) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

export const nearest = (key, names) =>
  names
    .map((n) => [n, lev(key, n)])
    .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, 3)
    .filter(([, d]) => d <= Math.max(3, key.length / 2))
    .map(([n]) => n)

/**
 * Read every glossary file for the given packs. Missing directory or missing files are fine.
 * @param {{id:string, names:string[]}[]} packs
 * @param {string} dir
 * @param {string[]} [configured] ids of every configured pack: a file of a configured pack that is not among `packs` is skipped (a subset run), any other unknown pack fails
 * @returns {Map<string, Map<string, Record<string, string[]>>>} pack id -> icon name -> {lang: phrases}
 */
export function loadGlossary(packs, dir, configured = []) {
  const out = new Map(packs.map((p) => [p.id, new Map()]))
  if (!dir || !fs.existsSync(dir)) return out
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
  for (const file of files) {
    const where = `glossary/${file}`
    const m = FILE.exec(file)
    if (!m) throw new Error(`[skill] ${where}: file name must be <pack>.<lang>.json, for example solar.vi.json`)
    const [, packId, lang] = m
    const pack = packs.find((p) => p.id === packId)
    if (!pack && configured.includes(packId)) continue
    if (!pack) throw new Error(`[skill] ${where}: "${packId}" is not a configured pack (${packs.map((p) => p.id).join(', ')})`)
    let data
    try {
      data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))
    } catch (e) {
      throw new Error(`[skill] ${where}: not valid JSON (${e.message})`)
    }
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error(`[skill] ${where}: must be an object mapping an icon name to an array of phrases`)
    }
    const names = new Set(pack.names)
    for (const [key, phrases] of Object.entries(data)) {
      if (!names.has(key)) {
        const near = nearest(key, pack.names)
        throw new Error(`[skill] ${where}: "${key}" is not an icon name in pack "${pack.id}"${near.length ? ` (did you mean: ${near.join(', ')})` : ''}`)
      }
      if (!Array.isArray(phrases) || phrases.some((x) => typeof x !== 'string')) {
        throw new Error(`[skill] ${where}: "${key}" must be an array of strings`)
      }
      const clean = []
      for (const raw of phrases) {
        const phrase = raw.trim().replace(/\s+/g, ' ')
        const norm = normalize(phrase)
        if (!norm) throw new Error(`[skill] ${where}: "${key}" has an empty phrase (${JSON.stringify(raw)})`)
        if (norm.split(' ').length > MAX_WORDS) throw new Error(`[skill] ${where}: "${key}": phrase "${phrase}" has more than ${MAX_WORDS} words; glossary phrases are short`)
        if (!clean.includes(phrase)) clean.push(phrase)
      }
      if (!clean.length) continue
      const perIcon = out.get(pack.id)
      const langs = perIcon.get(key) ?? {}
      langs[lang] = [...new Set([...(langs[lang] ?? []), ...clean])]
      perIcon.set(key, langs)
    }
  }
  return out
}
