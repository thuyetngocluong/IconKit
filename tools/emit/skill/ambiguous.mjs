// Words with several meanings: tools/emit/skill/ambiguous.json
//   { "report": { "words": ["report", "bao cao"], "senses": [ { "say": "report abuse", "key": "report abuse" }, { "say": "report document", "key": "report document", "cues": ["document", ...] } ] } }
// A sense names the intent key (synonyms.json) whose per-pack preferred list answers it. The engine answers the bare word with every sense and a note,
// and reads the word next to other words as the sense those words name (the first sense when they name none).
//
// Generation fails on: a word that is not a string, fewer than two senses, a sense without `say` / `key`, a key that is not in the shared table,
// a cue that is not a string, and a pack that has a preferred file but no list for a sense key (a list, or [], answers it: completeness keeps the next pack honest).

import fs from 'node:fs'

/**
 * @param {{id:string}[]} packs                         the packs being generated
 * @param {string} file                                 tools/emit/skill/ambiguous.json (absent = no ambiguous words)
 * @param {Record<string, unknown>} synonyms            the shared intent table
 * @param {Record<string, Record<string, string[]>>} preferred  per-pack preferred lists (to check completeness)
 * @returns {Record<string, {words: string[], senses: {say: string, key: string, cues: string[]}[]}>}
 */
export function loadAmbiguous(packs, file, synonyms, preferred) {
  if (!file || !fs.existsSync(file)) return {}
  let data
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (e) {
    throw new Error(`[skill] ambiguous.json: not valid JSON (${e.message})`)
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('[skill] ambiguous.json: must be an object mapping a word to {words, senses}')
  const out = {}
  for (const [word, entry] of Object.entries(data)) {
    if (word.startsWith('_')) continue
    const where = `ambiguous.json: ${word}`
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(`[skill] ${where}: must be {"words": [...], "senses": [...]}`)
    if (!Array.isArray(entry.words) || !entry.words.length || entry.words.some((w) => typeof w !== 'string' || !w.trim())) throw new Error(`[skill] ${where}: "words" must list the spellings of the word (diacritic-stripped)`)
    if (!Array.isArray(entry.senses) || entry.senses.length < 2) throw new Error(`[skill] ${where}: a word with one meaning is not ambiguous: "senses" needs at least two`)
    const senses = entry.senses.map((s, i) => {
      if (s === null || typeof s !== 'object' || typeof s.say !== 'string' || !s.say.trim() || typeof s.key !== 'string') throw new Error(`[skill] ${where}: sense ${i + 1} needs "say" (what to search for it) and "key" (its intent key)`)
      if (!Object.hasOwn(synonyms, s.key)) throw new Error(`[skill] ${where}: sense "${s.say}": "${s.key}" is not a key of synonyms.json (add it there, with a list in every pack's preferred file)`)
      if (s.cues !== undefined && (!Array.isArray(s.cues) || s.cues.some((c) => typeof c !== 'string'))) throw new Error(`[skill] ${where}: sense "${s.say}": "cues" must be an array of words`)
      for (const p of packs) if (preferred[p.id] && !Object.hasOwn(preferred[p.id], s.key)) throw new Error(`[skill] ${where}: sense "${s.say}": preferred/${p.id}.json has no list for "${s.key}" (a list of icons, or [] when the pack has none)`)
      return { say: s.say.trim(), key: s.key, cues: s.cues ?? [] }
    })
    out[word] = { words: entry.words.map((w) => w.trim()), senses }
  }
  return out
}

/**
 * The OTHER meaning of a common word (tools/emit/skill/ambiguous.json, key "_seeAlso"): the search answers the word's usual meaning as always (the disk for "save"), and says in a short note,
 * with the other meaning's icon in the top three, what to search for the other one ("for 'save for later' use bookmark: search 'bookmark'").
 *   { "_seeAlso": { "save": { "words": ["save", "luu"], "also": [ { "meaning": "save for later", "say": "bookmark", "key": "luu dau trang", "cues": ["later", "sau"] } ] } } }
 * `key` is the intent key whose per-pack preferred list names the icons of the other meaning (a list, or [] where the pack has none: no row, no note). `cues`: words (diacritic-stripped)
 * that make the query MEAN the other sense ("save for later"): its icon is then the first answer. Generation fails on a missing field, a key that is not in synonyms.json and a pack without a list for it.
 * @returns {Record<string, {words: string[], also: {meaning: string, say: string, key: string, cues: string[]}[]}>}
 */
export function loadSeeAlso(packs, file, synonyms, preferred) {
  if (!file || !fs.existsSync(file)) return {}
  const data = JSON.parse(fs.readFileSync(file, 'utf8'))._seeAlso ?? {}
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('[skill] ambiguous.json: "_seeAlso" must be an object mapping a word to {words, also}')
  const out = {}
  for (const [word, entry] of Object.entries(data)) {
    const where = `ambiguous.json: _seeAlso.${word}`
    if (entry === null || typeof entry !== 'object' || !Array.isArray(entry.words) || !entry.words.length || entry.words.some((w) => typeof w !== 'string' || !w.trim())) throw new Error(`[skill] ${where}: "words" must list the spellings of the word (diacritic-stripped)`)
    if (!Array.isArray(entry.also) || !entry.also.length) throw new Error(`[skill] ${where}: "also" must list at least one other meaning`)
    const also = entry.also.map((s, i) => {
      if (s === null || typeof s !== 'object' || ['meaning', 'say', 'key'].some((f) => typeof s[f] !== 'string' || !s[f].trim())) throw new Error(`[skill] ${where}: meaning ${i + 1} needs "meaning" (what it is), "say" (what to search for it) and "key" (its intent key)`)
      if (!Object.hasOwn(synonyms, s.key)) throw new Error(`[skill] ${where}: "${s.key}" is not a key of synonyms.json`)
      if (s.cues !== undefined && (!Array.isArray(s.cues) || s.cues.some((c) => typeof c !== 'string'))) throw new Error(`[skill] ${where}: "cues" must be an array of words`)
      for (const p of packs) if (preferred[p.id] && !Object.hasOwn(preferred[p.id], s.key)) throw new Error(`[skill] ${where}: preferred/${p.id}.json has no list for "${s.key}" (a list of icons, or [] when the pack has none)`)
      return { meaning: s.meaning.trim(), say: s.say.trim(), key: s.key, cues: s.cues ?? [] }
    })
    // `savedState` (optional, true): a past or passive form of the word ("saved", "đã lưu") is the selected state of the other meaning and is read as the pack's filled look (the saved bookmark); any other word ("posted") is not
    out[word] = { words: entry.words.map((w) => w.trim()), ...(entry.savedState === true ? { savedState: true } : {}), also }
  }
  return out
}
