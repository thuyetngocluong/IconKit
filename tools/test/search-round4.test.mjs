// Round 4 properties of the search engine, for EVERY configured pack (expectations come from each pack's own data; nothing names a pack except in the explicit, reasoned lists):
//   1. a brand name typed apart finds its logo, says the pack has none, or (when the pack answers the ordinary word) is not read as a brand at all.
// The other rules of Round 4 and Round 5 (inflected forms, one-letter syllables, active / enabled, generic brand words, status words, saved state, fill as paint, the documented note codes)
// have their generated tests in search-round5.test.mjs.
// Run with: node --test tools/test/search-round4.test.mjs

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { ROOT, loadConfig } from '../lib/pack.mjs'
import { brandKeys } from '../emit/skill/brand.mjs'

const config = loadConfig()
const SKILL_DIR = process.env.ICONKIT_SKILL_DIR ?? path.join(ROOT, 'skills', config.skillName)
const lib = await import(pathToFileURL(path.join(SKILL_DIR, 'scripts', 'icons.mjs')).href)
const packs = lib.loadPacks()
const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, ...p), 'utf8'))
const SK = ['tools', 'emit', 'skill']
const synonyms = readJson(...SK, 'synonyms.json')
const pref = (id) => readJson(...SK, 'preferred', `${id}.json`)
const search = (q, pack, extra = {}) => lib.searchWithConfidence(q, { packs, pack, limit: 8, ...extra })
const top = (q, pack) => search(q, pack).results[0]?.name
const hasNote = (r, code) => r.notes.some((n) => n.code === code)
const CONFIDENT = new Set(['high', 'medium'])

/** glued brand key -> the pack's logo icon (the rule of the engine's brandMap: a `logo` token, the `brands` category, a marked brand glyph; the shortest name wins) */
function logoMap(p) {
  const m = new Map()
  for (const icon of p.icons) {
    const ts = icon.name.split('-')
    const glyph = p.brandGlyphs.includes(icon.name)
    if (!(ts.includes('logo') || icon.categories.includes('brands') || glyph)) continue
    const key = glyph && !ts.includes('logo') && !icon.categories.includes('brands') ? icon.name : ts.filter((t, i) => t !== 'logo' && !(i === 0 && t === 'brand' && ts.length > 1 && icon.categories.includes('brands'))).join('-')
    const g = key.replace(/-/g, '')
    if (g && (!m.has(g) || icon.name.length < m.get(g).length)) m.set(g, icon.name)
  }
  return m
}

// ------------------------------------------------------------------------------------------------------------------------------ 1. brand names typed apart

test('brand names typed apart: every brand key of every pack, split at every position that leaves two parts of two letters or more, finds its logo first in a pack that ships it; in a pack that does not it is never high, carries the note and no syllable of the brand is an unknown word; a pack that answers the ordinary word is not demoted and prints no note', () => {
  const all = new Set()
  for (const p of packs) for (const k of brandKeys(p)) all.add(k.replace(/-/g, ''))
  const logos = Object.fromEntries(packs.map((p) => [p.id, logoMap(p)]))
  // the words of the icon names that are no logos ("cake" of `cake-slice`): the ordinary words of the pack
  const isLogoName = (p, i) => p.brandGlyphs.includes(i.name) || i.name.split('-').includes('logo') || i.categories.includes('brands')
  // (an icon the pack lists as misleading draws something other than its name says, Material `youtube-searched-for` is a magnifier: its words are no ordinary words of the pack, "you tube" is the brand typed apart)
  const misleading = readJson(...SK, 'misleading.json')
  const words = Object.fromEntries(packs.map((p) => [p.id, new Set(p.icons.filter((i) => !isLogoName(p, i) && !misleading[p.id]?.[i.name]).flatMap((i) => i.name.split('-')))]))
  let withLogo = 0
  let without = 0
  let ordinary = 0
  let ordinaryNormal = 0
  const failures = []
  for (const p of packs) {
    for (const g of all) {
      // (a `-fill` twin of a logo is the look of the logo, not a brand)
      if (g.length < 4 || (g.endsWith('fill') && all.has(g.slice(0, -4)))) continue
      for (let i = 2; i <= g.length - 2; i += 1) {
        const parts = [g.slice(0, i), g.slice(i)]
        const q = parts.join(' ')
        const r = search(q, p.id)
        const want = logos[p.id].get(g)
        // the pack answers the ordinary word when it has an icon named g that is not the logo, or g is a word of a plain icon's name ("square", "apple", "cake", "snowflake")
        const answersOrdinary = (p.byName.has(g) && want !== g) || words[p.id].has(g) || p.icons.some((i) => !isLogoName(p, i) && i.name.replace(/-/g, '') === g)
        if (want && !answersOrdinary) {
          withLogo += 1
          if (r.results[0]?.name !== want || r.confidence !== 'high' || !hasNote(r, 'brand')) failures.push(`${p.id} "${q}": wanted ${want} at high with the brand note, got ${r.results[0]?.name} [${r.confidence}]`)
        } else if (answersOrdinary) {
          // the brand reading does not apply ("blue tooth" is `bluetooth`, "snow flake", "mark down", "cake", "square"): no demotion for it, no "not the brand's mark" note
          ordinary += 1
          if (hasNote(r, 'brand_lookalike')) failures.push(`${p.id} "${q}": the ordinary word ${g} carries the brand note`)
          // ... and the answer keeps its normal confidence: where the split finds what the glued word finds and reads every word, the confidence is the glued word's
          // (a split that finds something else, "ca ke", or is two fragments of one or two letters, "li ne", is not the glued word and answers lower on its own)
          if (parts.some((x) => x.length >= 3)) {
            const glued = search(g, p.id)
            if (r.results[0]?.name === glued.results[0]?.name && !r.unmatched.length) {
              ordinaryNormal += 1
              if (r.confidence !== glued.confidence) failures.push(`${p.id} "${q}": the ordinary word ${g} is ${glued.confidence}, the split is ${r.confidence}`)
            }
          }
        } else {
          without += 1
          if (r.confidence === 'high' || !hasNote(r, 'brand_lookalike') || r.unmatched.some((w) => parts.includes(w))) failures.push(`${p.id} "${q}": no logo here, got [${r.confidence}] notes=${r.notes.map((n) => n.code)} unmatched=${r.unmatched}`)
        }
      }
    }
  }
  assert.ok(withLogo > 1500 && without > 4000 && ordinary > 100 && ordinaryNormal >= 40, `too few cells: ${withLogo} with the logo, ${without} without, ${ordinary} ordinary, ${ordinaryNormal} ordinary at the glued word's confidence`)
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} failures of ${withLogo + without + ordinary} cells`)
})

test('brand names typed apart: the brand with a companion word ("you tube video") is the brand; the named neighbours of the ordinary words keep their normal answer', () => {
  for (const p of packs) {
    const lm = logoMap(p)
    for (const [q, g] of [['you tube video', 'youtube'], ['you tube videos', 'youtube'], ['you tube channel', 'youtube']]) {
      const r = search(q, p.id)
      if (lm.has(g)) {
        assert.equal(r.results[0]?.name, lm.get(g), `${p.id}: "${q}"`)
        assert.equal(r.confidence, 'high', `${p.id}: "${q}"`)
      } else {
        assert.notEqual(r.confidence, 'high', `${p.id}: "${q}"`)
        assert.ok(hasNote(r, 'brand_lookalike'), `${p.id}: "${q}"`)
        assert.ok(!r.unmatched.includes('tube'), `${p.id}: "${q}" unmatched ${r.unmatched}`)
      }
    }
    for (const q of ['blue tooth', 'snow flake', 'mark down', 'square', 'cake']) {
      const g = q.replace(' ', '')
      const r = search(q, p.id)
      if (p.byName.has(g)) assert.ok(!hasNote(r, 'brand_lookalike') && r.confidence === 'high', `${p.id}: "${q}" [${r.confidence}] ${r.notes.map((n) => n.code)}`)
    }
  }
})

test('brand names typed apart: the message of a pack without the logo does not tell the agent to stop on a word of the brand', () => {
  for (const p of packs) {
    for (const q of ['you tube', 'linked in', 'open ai', 'face book']) {
      const r = search(q, p.id)
      if (logoMap(p).has(q.replace(' ', ''))) continue
      assert.deepEqual(r.unmatched, [], `${p.id} "${q}": unmatched ${r.unmatched}`)
      assert.ok(!/has no concept for/.test(r.message), `${p.id} "${q}": ${r.message}`)
      assert.ok(r.confidence !== 'high' && hasNote(r, 'brand_lookalike'), `${p.id} "${q}": ${r.confidence}`)
    }
  }
})
