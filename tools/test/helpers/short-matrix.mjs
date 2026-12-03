// Builds the cells of the short-intent property matrix for ONE pack: generated queries plus a judge for each, derived from the pack's own data
// (tools/emit/skill/preferred/<pack>.json, the generated catalog) and the pack-neutral fixture tools/test/fixtures/short-matrix.mjs.
// Used by tools/test/search-short.test.mjs; also runnable on its own through summarize() for a before/after count.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../../lib/pack.mjs'
import { VOCAB_PARTNERS } from '../fixtures/short-matrix.mjs'
import { AMBIGUOUS, OBJECTS, OFF_OBJECTS, OFF_TOKENS, STATUSES, STATUS_FORMS, STATUS_OBJECTS, STATUS_WORDS, STATUS_WORD_OBJECTS, VERBS } from '../fixtures/short-matrix.mjs'

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const SKILL = path.join(ROOT, 'tools', 'emit', 'skill')
export const preferredOf = (id) => readJson(path.join(SKILL, 'preferred', `${id}.json`))
export const misleadingOf = (id) => readJson(path.join(SKILL, 'misleading.json'))[id] ?? {}
const CONFIDENT = new Set(['high', 'medium'])
// (No category is excluded: a status icon is judged by its drawing, not by the upstream category. Solar files cloud-upload, cloud-download, cloud-x and cloud-check under "weather",
// and they are genuine cloud-operation glyphs. Only a name listed in misleading.json, which needs the drawing looked at, is not an answer to a status.)

const toks = (name) => name.split('-')
const hasTok = (name, list) => toks(name).some((t) => list.includes(t))
// (a mark with a number after it is the same mark: `check2`, `check-all` is not, `-2` alone is no token of its own)
const hasMark = (name, list) => toks(name).some((t) => list.includes(t.replace(/\d+$/, '')))

/** @param pack the loaded pack (lib.loadPacks() entry) */
export function buildCells(pack) {
  const pref = preferredOf(pack.id)
  const misleading = misleadingOf(pack.id)
  const cat = new Map(pack.icons.map((i) => [i.name, i.category]))
  const list = (key) => pref[key] ?? []
  const weatherLike = (name) => Boolean(misleading[name])
  /** an icon that carries both the object (a noun token) and the mark (verb / status token), and is not a weather glyph or a misleading name */
  const carries = (name, nouns, marks) => {
    if (weatherLike(name)) return false
    const t = toks(name)
    return t.length > 1 && t.some((x) => nouns.includes(x)) && t.some((x) => marks.includes(x) && !nouns.includes(x))
  }
  const cells = []

  // ---- verb + object
  for (const v of VERBS) {
    const verbList = list(v.key)
    for (const o of OBJECTS) {
      for (const lang of ['en', 'vi']) {
        const query = `${v[lang]} ${o[lang]}`
        cells.push({
          pack: pack.id, kind: 'verb-object', lang, query, note: `${v.id}+${o.id}`,
          judge(r) {
            const top = r.results[0]?.name
            if (!verbList.length) return CONFIDENT.has(r.confidence) ? `the pack has no icon for "${v.id}" (empty list) but answers ${r.confidence}: ${top}` : null
            if (top && (verbList.includes(top) || verbList.some((n) => top.startsWith(`${n}-`)) || carries(top, o.nouns, v.marks))) return null
            return `top-1 ${top ?? '(none)'} [${r.confidence}] is neither an icon for "${v.id}" (${verbList.join(',')}) nor one with both "${o.id}" and the verb's mark`
          },
        })
      }
    }
  }

  // ---- object + status
  for (const o of STATUS_OBJECTS) {
    const objList = list(o.key)
    for (const st of o.statuses) {
      const status = STATUSES[st]
      const statusList = list(status.key)
      for (const lang of ['en', 'vi']) {
        for (const form of STATUS_FORMS[st][lang]) {
          const query = form.replace('{o}', o[lang])
          cells.push({
            pack: pack.id, kind: 'status', lang, query, note: `${o.id}+${st}`,
            judge(r) {
              const top = r.results[0]?.name
              if (!top) return r.confidence === 'none' ? null : 'no result but confident'
              if (weatherLike(top)) return `top-1 ${top} is a misleading name (misleading.json), not a status`
              // an empty state shows what is empty (an empty cart is the cart, an empty notification list the bell): the object's own icon or its emptied variant, not the generic box (blind sets: "empty notifications" -> box is wrong)
              if (st === 'empty') return objList.includes(top) || carries(top, o.nouns, status.marks) || objList.some((n) => top.startsWith(`${n}-`) && hasTok(top, status.marks)) ? null : `top-1 ${top} [${r.confidence}] is not the ${o.id} icon or its emptied variant (${objList.join(',')})`
              if (statusList.includes(top) || carries(top, o.nouns, status.marks)) return null
              return `top-1 ${top} [${r.confidence}] is neither a ${st} icon (${statusList.join(',')}) nor one with both "${o.id}" and the ${st} mark${objList.includes(top) ? ' (it is the bare object)' : ''}`
            },
          })
        }
      }
    }
  }

  // ---- off state
  for (const o of OFF_OBJECTS) {
    const plain = list(o.plain)
    const heads = new Set([...plain.slice(0, 3).map((n) => toks(n)[0]), ...(o.heads ?? [])])
    const variants = pack.icons.map((i) => i.name).filter((n) => !plain.includes(n) && heads.has(toks(n)[0]) && toks(n).slice(1).some((t) => OFF_TOKENS.includes(t)) && !weatherLike(n))
    // the pack's own off intents (a name like Solar's `muted` has no off token): the lists the table keeps for the off words of this object
    const good = new Set([...variants, ...(o.offKeys ?? []).flatMap(list)])
    for (const lang of ['en', 'vi']) {
      for (const query of o[lang]) {
        cells.push({
          pack: pack.id, kind: 'off-state', lang, query, note: `${o.id} (${variants.length} variants)`,
          judge(r) {
            const top = r.results[0]?.name
            if (good.size) return top && good.has(top) ? null : `top-1 ${top ?? '(none)'} [${r.confidence}] is not a crossed-out ${o.id} (${[...good].slice(0, 6).join(',')})`
            return top && plain.includes(top) && CONFIDENT.has(r.confidence) ? `the pack has no off variant; the plain icon ${top} is answered at ${r.confidence}` : null
          },
        })
      }
    }
  }

  // ---- ambiguous short words: both senses stay visible, and the two-word forms are right
  for (const a of AMBIGUOUS) {
    const senseLists = a.senses.map((s) => list(s.key))
    for (const word of [a.word, ...(a.alt ?? [])]) {
      cells.push({
        pack: pack.id, kind: 'ambiguous', lang: word === a.word ? 'en' : 'vi', query: word, note: 'bare word',
        judge(r) {
          const names = r.results.slice(0, 5).map((x) => x.name)
          const missing = a.senses.filter((s, i) => senseLists[i].length && !senseLists[i].some((n) => names.includes(n)))
          if (missing.length) return `top-5 [${names.join(',')}] drops the sense "${missing.map((s) => s.say).join('", "')}"`
          if (r.confidence === 'high') return 'two meanings answered at high confidence'
          // (a pack that has no icon for any sense of the word has nothing to open: no row, no note)
          if (senseLists.every((l) => !l.length) && !r.results.length) return null
          if (!r.notes?.some((n) => n.code === 'ambiguous')) return 'no ambiguous note'
          return null
        },
      })
    }
    a.senses.forEach((s, i) => {
      for (const phrase of s.phrases) {
        cells.push({
          pack: pack.id, kind: 'ambiguous', lang: /[^\x00-\x7f]/.test(phrase) ? 'vi' : 'en', query: phrase, note: `sense "${s.say}"`,
          judge(r) {
            const top = r.results[0]?.name
            if (senseLists[i].length === 0) return CONFIDENT.has(r.confidence) ? `the pack has no icon for "${s.say}" (empty list) but answers ${r.confidence}: ${top}` : null
            return top && senseLists[i].includes(top) ? null : `top-1 ${top ?? '(none)'} [${r.confidence}] is not an icon of "${s.say}" (${senseLists[i].join(',')})`
          },
        })
      }
    })
  }

  // ---- status word next to an object: never silently absorbed (the top row shows the status, or the answer is not high; the opposite mark is never first)
  for (const o of STATUS_WORD_OBJECTS) {
    const objList = list(o.key)
    if (!objList.length) continue
    for (const st of STATUS_WORDS) {
      const statusList = list(st.key)
      if (!statusList.length) continue
      for (const lang of ['en', 'vi']) {
        for (const form of st[lang]) {
          cells.push({
            pack: pack.id, kind: 'status-word', lang, query: form.replace('{o}', o[lang]), note: `${o.id}+${st.id}`,
            judge(r) {
              const top = r.results[0]?.name
              if (!top || weatherLike(top)) return null
              const shows = statusList.includes(top) || hasMark(top, st.marks)
              // (a mark the object's own icon carries is not a mark of the status: `receipt-x`... is judged by the opposite list only when the object does not name it)
              const contrary = hasMark(top, st.opposite) && !objList.includes(top)
              if (contrary) return `top-1 ${top} [${r.confidence}] carries the opposite mark of "${st.id}"`
              if (!shows && r.confidence === 'high') return `top-1 ${top} [high] draws neither the status "${st.id}" (${statusList.join(',')}) nor a mark of it${objList.includes(top) ? ' (it is the bare object)' : ''}`
              return null
            },
          })
        }
      }
    }
  }
  return cells
}

/** Run every cell of a pack with the given engine module. @returns {{cells:number, failures:{cell:object,reason:string,result:object}[]}} */
export function runCells(lib, packs, pack, cells = buildCells(pack)) {
  const failures = []
  for (const cell of cells) {
    const r = lib.searchWithConfidence(cell.query, { packs, pack: pack.id, limit: 8 })
    const reason = cell.judge(r)
    if (reason) failures.push({ cell, reason, result: r })
  }
  return { cells: cells.length, failures }
}

/**
 * The core UI vocabulary (tools/test/fixtures/ui-vocabulary.json: [english, vietnamese, intent key | null]): every word alone and in a two-word phrase, in both languages.
 * A word is never dropped silently: it finds the pack's icon for its intent, or the answer is not confident, or the word is reported in `unmatched` / `ignored`.
 */
export function buildVocabCells(pack) {
  const rows = readJson(path.join(ROOT, 'tools', 'test', 'fixtures', 'ui-vocabulary.json'))
  const pref = preferredOf(pack.id)
  const cells = []
  const silent = (r) => r.confidence === 'none' && r.unmatched.length === 0
  rows.forEach(([en, vi, key, type], idx) => {
    const list = key ? pref[key] ?? [] : null
    for (const [lang, word] of [['en', en], ['vi', vi]]) {
      cells.push({
        pack: pack.id, kind: 'vocab-alone', lang, query: word, note: key ?? '-',
        judge(r) {
          const top = r.results[0]?.name
          if (silent(r)) return 'dropped silently: no result, nothing in unmatched'
          if (list === null) return null
          if (list.length === 0) return CONFIDENT.has(r.confidence) ? `the pack has no icon for "${key}" but answers ${r.confidence}: ${top}` : null
          if (top && (list.includes(top) || list.some((n) => top.startsWith(`${n}-`) || n.startsWith(`${top}-`)))) return null
          return CONFIDENT.has(r.confidence) ? `answers ${top} [${r.confidence}], the pack's icon for "${key}" is ${list.join(',')}` : null
        },
      })
      const [partner, partnerKey] = VOCAB_PARTNERS[lang][idx % VOCAB_PARTNERS[lang].length]
      // a verb comes before its object ("delete file"), a state after the thing it is said of ("file failed"); an object next to another object is a noun phrase nobody can judge
      const query = type === 'state' ? `${partner} ${word}` : `${word} ${partner}`
      cells.push({
        pack: pack.id, kind: 'vocab-phrase', lang, query, note: key ?? '-',
        judge(r) {
          if (silent(r)) return 'dropped silently: no result, nothing in unmatched'
          if (type === 'object' || type === 'instruction' || !list || !list.length) return null
          const top = r.results[0]?.name
          const bare = pref[partnerKey] ?? []
          // The word is dropped when the answer is only the other word: the bare object at medium / high, nothing about the word in the top five, and the word not reported
          if (!CONFIDENT.has(r.confidence) || !top || !bare.includes(top)) return null
          const top5 = r.results.slice(0, 5).map((x) => x.name)
          if (top5.some((n) => list.includes(n) || list.some((l) => n.startsWith(`${l}-`) || l.startsWith(`${n}-`)))) return null
          if ([...r.unmatched, ...(r.ignored ?? [])].length) return null
          return `answers the bare ${partnerKey} icon ${top} [${r.confidence}]: "${word}" is dropped without a word about it`
        },
      })
    }
  })
  return cells
}
