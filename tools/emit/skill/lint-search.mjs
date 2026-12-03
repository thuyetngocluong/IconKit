// Review aid, not a check: `node tools/cli.mjs lint-search [--pack id]`.
// Lists every preferred key (tools/emit/skill/preferred/<pack>.json) whose accent-stripped text equals an
// accent-stripped glossary phrase (glossary/<pack>.<lang>.json) of an icon that is NOT in that key's preferred list.
// Whether the accented phrase is the same word as the key means ("sua" milk vs "sửa" edit) cannot be decided by
// a program, so every pair is printed, grouped by key; a person reads the list.
// A second list names every key that equals an icon name of the pack (one hyphenated or one closed word) and does not list that icon first:
// the engine answers such a key with the icon of that name, so the data has to say the same (the first-pick guard test enforces it). The one exception is an icon listed in misleading.json
// (its name is a common intent, its drawing is not): its key must then list one of the `use` icons first, and the pack's list of such icons is printed.
// A third list names every EMPTY key (an explicit "this pack has no icon for it", which tells an agent to give up) whose text equals the name of an icon of the pack, or has a word that is a
// name token of one, or is a whole-word part of a glossary phrase of one (any language), or equals a tag or alias of one, or whose TWIN is answered: a key that the other packs answer with
// exactly the same list as another key (the same intent in the other language, or a synonym) while this pack answers the other key and leaves this one empty. Each such key is an error until a person has looked at it: either it gets the icon, or it is recorded with its reason in
// empty-reviewed.json ({ pack: { key: reason } }; an entry for a key that is no longer empty or no longer listed is an error too). Always exits 0; the last line counts the errors.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadGlossary, normalize } from './glossary.mjs'
import { loadMisleading } from './misleading.mjs'
import { lintSpellings } from './spellings.mjs'

const DIR = path.dirname(fileURLToPath(import.meta.url))

/**
 * @param {{id:string, names:string[]}[]} packs
 * @returns {{pack:string, keys:number, rows:{key:string, preferred:string[], hits:{icon:string, phrase:string, lang:string}[]}[], named:{key:string, icon:string, preferred:string[]}[]}[]}
 */
// words of an empty key that say a state or glue words, never the thing: they match too many names ("bluetooth off" is not every "-off" icon)
const EMPTY_STOP = new Set(['off', 'the', 'and', 'for', 'with', 'disabled', 'disconnected', 'muted', 'mute', 'de', 'va', 'cua'])

/** Keys of this pack's list that are answered here and that every other pack (at least two) answers with exactly the same non-empty list as `key`: the same intent said another way. */
function twinsOf(key, preferred, allPreferred) {
  const others = Object.entries(allPreferred).filter(([, other]) => other !== preferred)
  const out = []
  for (const [twin, list] of Object.entries(preferred)) {
    if (twin === key || twin.startsWith('_') || !list.length) continue
    let same = 0
    let differ = 0
    for (const [, other] of others) {
      const a = other[key]
      const b = other[twin]
      if (!a?.length || !b?.length) continue
      if (a.length === b.length && a.every((x, i) => x === b[i])) same += 1
      else differ += 1
    }
    if (same >= 2 && !differ) out.push(twin)
  }
  return out
}

export function lintSearch(packs, { preferredDir = path.join(DIR, 'preferred'), glossaryDir = path.join(DIR, 'glossary'), misleadingFile = path.join(DIR, 'misleading.json'), emptyReviewedFile = path.join(DIR, 'empty-reviewed.json'), configured = packs.map((p) => p.id) } = {}) {
  const reviewedAll = fs.existsSync(emptyReviewedFile) ? JSON.parse(fs.readFileSync(emptyReviewedFile, 'utf8')) : {}
  const glossary = loadGlossary(packs, glossaryDir, configured)
  // (every pack's preferred keys, also of the packs not linted: the twin of a key is known from what the other packs answer)
  const allPreferred = {}
  for (const f of fs.existsSync(preferredDir) ? fs.readdirSync(preferredDir).filter((x) => x.endsWith('.json')).sort() : []) allPreferred[f.replace(/\.json$/, '')] = JSON.parse(fs.readFileSync(path.join(preferredDir, f), 'utf8'))
  // (a review aid reads the exceptions of the packs it lints and leaves the others alone)
  const misleadingIds = fs.existsSync(misleadingFile) ? Object.keys(JSON.parse(fs.readFileSync(misleadingFile, 'utf8'))) : []
  const misleading = loadMisleading(packs, misleadingFile, { configured: [...configured, ...misleadingIds] })
  return packs.map((pack) => {
    const file = path.join(preferredDir, `${pack.id}.json`)
    const preferred = allPreferred[pack.id] ?? (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {})
    /** @type {Map<string, {icon:string, phrase:string, lang:string}[]>} stripped phrase -> glossary entries */
    const byPhrase = new Map()
    for (const [icon, langs] of glossary.get(pack.id)) {
      for (const [lang, phrases] of Object.entries(langs)) {
        for (const phrase of phrases) {
          const n = normalize(phrase)
          if (!byPhrase.has(n)) byPhrase.set(n, [])
          byPhrase.get(n).push({ icon, phrase, lang })
        }
      }
    }
    const rows = []
    for (const [key, list] of Object.entries(preferred)) {
      if (key.startsWith('_')) continue
      const hits = (byPhrase.get(normalize(key)) ?? []).filter((h) => !list.includes(h.icon))
      if (hits.length) rows.push({ key, preferred: list, hits })
    }
    rows.sort((a, b) => (a.key < b.key ? -1 : 1))
    // a key that is an icon name of the pack: that icon must come first in its list
    const names = new Set(pack.names)
    const closed = new Map(pack.names.map((n) => [n.replace(/-/g, ''), n]))
    const named = []
    for (const [key, list] of Object.entries(preferred)) {
      if (key.startsWith('_')) continue
      const kebab = key.replace(/ /g, '-')
      const icon = names.has(kebab) ? kebab : closed.get(key.replace(/ /g, ''))
      const exception = misleading[pack.id]?.[icon]
      // (a misleading icon is the opposite: its key must start with one of the `use` icons, and listing the icon itself first is the error;
      // when the pack has no icon of the usual meaning (`use` empty, Heroicons `paper-airplane`), the icon itself is the only answer the key can give: it must come first)
      if (icon && (exception?.use.length ? !exception.use.includes(list[0]) : list[0] !== icon)) named.push({ key, icon, preferred: list, ...(exception ? { use: exception.use } : {}) })
    }
    named.sort((a, b) => (a.key < b.key ? -1 : 1))
    // an empty key that names something the pack has
    const tokensOf = new Map()
    for (const n of pack.names) for (const t of n.split('-')) if (t.length > 2) tokensOf.set(t, [...(tokensOf.get(t) ?? []), n])
    const empty = []
    const phrasesOf = [...byPhrase].map(([n, hs]) => [` ${n} `, hs])
    // (a key typed with diacritics is matched against the phrases with theirs: "tắm" is not "tạm" or "tâm"; an unaccented key is matched as the engine reads it, accent-stripped)
    const exactOf = new Map()
    for (const hs of byPhrase.values()) for (const h of hs) { const e = ` ${h.phrase.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `; if (!exactOf.has(e)) exactOf.set(e, []); exactOf.get(e).push(h) }
    const tagsOf = new Map()
    for (const icon of pack.icons ?? []) for (const t of [...(icon.tags ?? []), ...(icon.aliases ?? [])]) { const n = normalize(t); if (n) { if (!tagsOf.has(n)) tagsOf.set(n, new Set()); tagsOf.get(n).add(icon.name) } }
    for (const [key, list] of Object.entries(preferred)) {
      if (key.startsWith('_') || list.length) continue
      const k = normalize(key)
      const hits = new Map()
      const add = (icon, why) => hits.set(icon, [...new Set([...(hits.get(icon) ?? []), why])])
      if (names.has(k.replace(/ /g, '-'))) add(k.replace(/ /g, '-'), 'name')
      if (closed.has(k.replace(/ /g, ''))) add(closed.get(k.replace(/ /g, '')), 'name')
      for (const w of k.split(' ')) if (w.length > 2 && !EMPTY_STOP.has(w)) for (const icon of tokensOf.get(w) ?? []) add(icon, `name token "${w}"`)
      for (const h of byPhrase.get(k) ?? []) add(h.icon, `glossary ${h.lang} "${h.phrase}"`)
      // (a whole-word part of a longer phrase: "chim" is part of "chim cú")
      if (k.length >= 3) {
        const accented = k !== key.toLowerCase().trim().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
        const own = ` ${key.toLowerCase().trim().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')} `
        for (const [np, hs] of accented ? exactOf : phrasesOf) if (np !== (accented ? own : ` ${k} `) && np.includes(accented ? own : ` ${k} `)) for (const h of hs) add(h.icon, `glossary ${h.lang} "${h.phrase}"`)
      }
      if (k.length >= 3) for (const icon of tagsOf.get(k) ?? []) add(icon, `tag or alias "${k}"`)
      // (the twin of the key is answered: the other packs give both keys the same list, and this pack answers the other key)
      for (const twin of twinsOf(key, preferred, allPreferred)) for (const icon of preferred[twin]) add(icon, `twin key "${twin}" is answered`)
      if (hits.size) empty.push({ key, hits: [...hits].map(([icon, why]) => ({ icon, why })) })
    }
    empty.sort((a, b) => (a.key < b.key ? -1 : 1))
    const reviewed = reviewedAll[pack.id] ?? {}
    const emptyUnreviewed = empty.filter((e) => !(e.key in reviewed))
    const emptyStale = Object.keys(reviewed).filter((k) => !empty.some((e) => e.key === k))
    return { pack: pack.id, keys: Object.keys(preferred).length, rows, named, empty, emptyUnreviewed, emptyStale, emptyReviewed: reviewed, errors: named.length + emptyUnreviewed.length + emptyStale.length, misleading: Object.entries(misleading[pack.id] ?? {}).map(([icon, info]) => ({ icon, ...info })) }
  })
}

/** The accented-spelling review of the shared table (spellings.mjs), for the packs given. */
export const lintViSpellings = (packs) => lintSpellings(packs, { file: path.join(DIR, 'vi-spellings.json'), synonymsFile: path.join(DIR, 'synonyms.json'), glossaryDir: path.join(DIR, 'glossary') })

export function formatLintSearch(results, { spellings = null } = {}) {
  const out = []
  for (const { pack, keys, rows, named } of results) {
    out.push(`== ${pack}: ${rows.length} of ${keys} preferred keys equal (accent-stripped) a glossary phrase of an icon outside their list ==`)
    for (const r of rows) {
      out.push(`${JSON.stringify(r.key)} -> [${r.preferred.join(', ')}]`)
      for (const h of r.hits) out.push(`    glossary ${h.lang} "${h.phrase}" -> ${h.icon}`)
    }
  }
  for (const { pack, named, misleading = [] } of results) {
    out.push(`== ${pack}: ${named.length} preferred keys equal an icon name of the pack without listing that icon first ==`)
    for (const n of named) out.push(`${JSON.stringify(n.key)} -> [${n.preferred.join(', ')}]   (${n.use ? `"${n.icon}" is listed in misleading.json: the list must start with ${n.use.join(' or ')}` : `the icon "${n.icon}" must come first`})`)
    if (misleading.length) {
      out.push(`== ${pack}: ${misleading.length} icon${misleading.length === 1 ? '' : 's'} listed in misleading.json (the name is a common intent, the drawing is not; the key lists the icon of the common meaning first) ==`)
      for (const m of misleading) out.push(`${m.icon}: draws ${m.draws}; ${m.use.length ? `use ${m.use.join(' or ')}` : 'the pack has no icon of the usual meaning'}`)
    }
  }
  for (const { pack, empty = [], emptyUnreviewed = [], emptyStale = [], emptyReviewed = {} } of results) {
    out.push(`== ${pack}: ${empty.length} empty keys name something the pack has (${empty.length - emptyUnreviewed.length} reviewed in empty-reviewed.json, ${emptyUnreviewed.length} to review) ==`)
    for (const e of emptyUnreviewed) out.push(`${JSON.stringify(e.key)} -> [] but ${e.hits.slice(0, 6).map((h) => `${h.icon} (${h.why.join(', ')})`).join('; ')}${e.hits.length > 6 ? `; +${e.hits.length - 6} more` : ''}`)
    for (const k of emptyStale) out.push(`${JSON.stringify(k)} is in empty-reviewed.json (${JSON.stringify(emptyReviewed[k])}) but is not an empty key that names something: remove it`)
  }
  if (spellings) {
    out.push(`== vi-spellings.json: ${spellings.spelled} of ${spellings.keys} plain keys have an accented spelling, ${spellings.problems.length} problem${spellings.problems.length === 1 ? '' : 's'} ==`)
    for (const p of spellings.problems) out.push(p)
  }
  out.push('Review aid only: a pair is a bug when the accented phrase is the same word the key means.')
  const errors = results.reduce((n, r) => n + (r.errors ?? 0), 0) + (spellings?.problems.length ?? 0)
  out.push(`lint-search: ${errors} error${errors === 1 ? '' : 's'} (${results.map((r) => `${r.pack} ${r.errors ?? 0}`).join(', ')}${spellings ? `, vi-spellings ${spellings.problems.length}` : ''})`)
  return out.join('\n')
}
