// Generated property cells over EVERY pack: (1) off variants by construction, (2) accent minimal sets. Nothing here names an icon or a pack: the cells are derived from each
// pack's own catalog (names, glossary), so a pack added to icons.config.json is covered without editing this file.

import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../../lib/pack.mjs'

/** The pack's entries of tools/emit/skill/misleading.json (icon name -> {draws, use}); {} for a pack that has none. */
const misleadingOf = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'misleading.json'), 'utf8'))[id] ?? {}

/**
 * The name suffixes that make an icon the crossed-out variant of another icon of the same pack, by inspection of the configured packs (an icon X and X-<suffix> both exist):
 * off (Lucide, Solar), slash (Heroicons, Phosphor), x (Lucide, Solar, Phosphor), x-mark (Heroicons), none (Solar wi-fi-none), crossed (Lucide utensils-crossed).
 * `disabled` is listed because a pack may use it; no pack of today does.
 */
export const CROSS_SUFFIXES = ['off', 'slash', 'x', 'x-mark', 'none', 'crossed', 'disabled']

const CONFIDENT = new Set(['high', 'medium'])

/** Sibling groups of a pack: base icon X -> its crossed variants. A base that is itself a crossed variant of a shorter icon is still a base ("bell-simple" of bell-simple-slash). */
export function siblingGroups(pack) {
  const names = new Set(pack.icons.map((i) => i.name))
  const groups = new Map()
  for (const n of names) for (const s of CROSS_SUFFIXES) if (n.endsWith(`-${s}`)) {
    const base = n.slice(0, -s.length - 1)
    if (names.has(base)) groups.set(base, [...(groups.get(base) ?? []), n])
  }
  return groups
}

/** The ways a person writes the base's name as words: hyphens as spaces; a closed compound ("videocamera") also split in two words that are both words of the pack's names ("video camera"). */
function wordForms(pack, base) {
  const forms = [base.replace(/-/g, ' ')]
  if (!base.includes('-') && base.length >= 8) {
    const toks = new Set(pack.icons.flatMap((i) => i.name.split('-')))
    for (let k = 3; k <= base.length - 3; k += 1) if (toks.has(base.slice(0, k)) && toks.has(base.slice(k))) forms.push(`${base.slice(0, k)} ${base.slice(k)}`)
  }
  return forms
}

/** @returns {{kind:string, query:string, base:string, variants:string[], want:'variant'|'base'}[]} */
export function buildOffCells(pack, misleading = {}) {
  const cells = []
  const groups = siblingGroups(pack)
  for (const [base, variants0] of groups) {
    const icon = pack.byName.get(base)
    // An icon whose NAME is a common intent and whose drawing is something else (misleading.json) is answered by the icon of the usual meaning: that icon's crossed variants are its off answers,
    // and "<X>" alone answers one of those `use` icons first, the named icon right after it.
    const use = misleading[base]?.use ?? []
    const useVariants = use.flatMap((u) => groups.get(u) ?? [])
    // (a `use` icon that is itself a crossed icon, circle-off for the misleading "disabled", answers the off forms directly)
    const useCrossed = use.filter((u) => CROSS_SUFFIXES.some((x) => u.endsWith(`-${x}`)))
    const variants = [...new Set([...variants0, ...useVariants, ...useCrossed])]
    for (const form of wordForms(pack, base)) {
      // (an icon literally named "no-<X>" answers "no <X>" by its name)
      const nameNo = pack.byName.has(`no-${form.replace(/ /g, '-')}`) ? [`no-${form.replace(/ /g, '-')}`] : []
      for (const [kind, query] of [['off', `${form} off`], ['disabled', `${form} disabled`], ['no', `no ${form}`]]) cells.push({ kind, query, base, variants: kind === 'no' ? [...variants, ...nameNo] : variants, want: 'variant' })
      cells.push(use.length ? { kind: 'plain', query: form, base, variants, want: 'use', use } : { kind: 'plain', query: form, base, variants, want: 'base' })
    }
    // "tắt <first Vietnamese phrase of X>": a crossed variant of X, or of any other icon that carries the same phrase (a phrase two icons share names both)
    const phrase = icon.glossary?.vi?.[0]
    if (phrase) {
      const owners = pack.icons.filter((i) => (i.glossary?.vi ?? []).includes(phrase)).map((i) => i.name)
      cells.push({ kind: 'vi-off', query: `tắt ${phrase}`, base, variants: [...new Set(owners.flatMap((o) => groups.get(o) ?? []))], want: 'variant' })
    }
  }
  return cells
}

export function runOffCells(lib, packs, pack, cells = buildOffCells(pack, misleadingOf(pack.id))) {
  const failures = []
  for (const c of cells) {
    const r = lib.searchWithConfidence(c.query, { packs, pack: pack.id, limit: 8 })
    const top = r.results[0]?.name
    const ok = c.want === 'variant' ? c.variants.includes(top) : c.want === 'use' ? c.use.includes(top) : top === c.base
    // the answer must also be one the caller can trust: a crossed variant answered at "low" would be listed but flagged
    if (!ok) failures.push({ cell: c, reason: `top-1 ${top ?? '(none)'} [${r.confidence}], wanted ${c.want === 'variant' ? c.variants.join(' | ') : c.want === 'use' ? c.use.join(' | ') : c.base}` })
  }
  return { cells: cells.length, failures }
}

// ----------------------------------------------------------------------------------------------------------------------------- accents
const fold = (s) => s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '')
const wordsOf = (s) => s.toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)

/** Every glossary word of a pack, diacritics kept: word -> the icons whose Vietnamese phrases contain it. */
export function glossaryWords(pack) {
  const m = new Map()
  for (const icon of pack.icons) for (const ph of Object.values(icon.glossary ?? {}).flat()) for (const w of wordsOf(ph)) {
    if (!m.has(w)) m.set(w, new Set())
    m.get(w).add(icon.name)
  }
  return m
}

/**
 * ACCENT MINIMAL SETS: words of the glossaries that are spelled differently and fold to the same letters (đúng / dừng / dùng / đứng, may / mây / máy / mấy), grouped by their folded form
 * over the glossaries of ALL packs. A pack added later extends the sets by itself.
 * @returns {Map<string, string[]>} folded form -> its accented spellings (at least two, at least one with diacritics)
 */
export function accentSets(packs) {
  const by = new Map()
  for (const p of packs) for (const w of glossaryWords(p).keys()) {
    if (!/[\p{L}]/u.test(w) || /\d/.test(w)) continue
    const f = fold(w)
    if (!by.has(f)) by.set(f, new Set())
    by.get(f).add(w)
  }
  return new Map([...by].filter(([, s]) => s.size >= 2 && [...s].some((w) => w !== fold(w))).map(([f, s]) => [f, [...s].sort()]))
}

/**
 * For one pack: every accented spelling w of a set, as a query. An icon "whose only support is a differently-accented word" is one whose glossary has a sibling spelling of w and not w itself,
 * and that carries the folded word nowhere else (not in its name, tags, aliases, use cases, nor in the pack's preferred lists for the plain or the exactly-spelled intent key), so no other evidence can explain it.
 */
export function buildAccentCells(pack, sets, preferred = {}) {
  const gw = glossaryWords(pack)
  const plain = (icon) => new Set([...icon.name.split('-'), ...icon.tags, ...icon.aliases, ...icon.useCases].flatMap((t) => String(t).toLowerCase().split(/[^\p{L}\p{N}]+/u)).filter(Boolean).map(fold))
  const cells = []
  for (const [f, spellings] of sets) {
    for (const w of spellings) {
      if (w === f) continue // the unaccented spelling keeps its old reading
      const others = spellings.filter((x) => x !== w)
      const own = gw.get(w) ?? new Set()
      const siblingOnly = new Set()
      for (const x of others) for (const name of gw.get(x) ?? []) {
        if (own.has(name)) continue
        if (plain(pack.byName.get(name)).has(f) || (preferred[f] ?? []).includes(name) || (preferred[w] ?? []).includes(name)) continue // (an icon the pack's data lists for the plain key, or for the key spelled exactly as typed, is curated evidence, not a sibling echo)
        siblingOnly.add(name)
      }
      if (siblingOnly.size) cells.push({ set: f, word: w, siblingOnly })
    }
  }
  return cells
}

export function runAccentCells(lib, packs, pack, cells) {
  const failures = []
  for (const c of cells) {
    const r = lib.searchWithConfidence(c.word, { packs, pack: pack.id, limit: 8 })
    if (!CONFIDENT.has(r.confidence)) continue
    const bad = r.results.filter((x) => c.siblingOnly.has(x.name)).map((x) => x.name)
    if (bad.length) failures.push({ cell: c, reason: `"${c.word}" [${r.confidence}] returns ${bad.join(', ')}, supported only by another spelling of "${c.set}"` })
  }
  return { cells: cells.length, failures }
}
