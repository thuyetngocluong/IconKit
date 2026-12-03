// Round 2 properties, for EVERY configured pack (expectations come from each pack's own catalog and data, nothing names a pack except in the explicit, reasoned allowlists):
//   1. the filled look is data on the pack (pack.json "looks", the catalog head) and a look word is read per pack, with and without --pack;
//   2. an unaccented word that is two words ("tim" the heart / "tìm" search) shows the best icon of each reading and is never "high";
//   3. the trademark line follows the icon, not the wording of the request;
//   4. brand logos named like ordinary words are handled, and an empty preferred key never hides an icon the pack has (lint-search);
//   5. legacy fills, former names, `asks` of a misleading entry.
// Run with: node --test tools/test/looks.test.mjs

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { ROOT, loadConfig, loadPack, validatePackMeta } from '../lib/pack.mjs'
import { lintSearch, formatLintSearch } from '../emit/skill/lint-search.mjs'
import { loadMisleading } from '../emit/skill/misleading.mjs'
import { accentSets } from './helpers/variants.mjs'
import { tempDirForProcess } from './helpers/tmp.mjs'

const config = loadConfig()
// (the engine under test: the generated skill, or the copy named by ICONKIT_SKILL_DIR, which the mutation runs change)
const SKILL = process.env.ICONKIT_SKILL_DIR ?? path.join(ROOT, 'skills', config.skillName)
const CLI = path.join(SKILL, 'scripts', 'icons.mjs')
const lib = await import(pathToFileURL(CLI).href)
const packs = lib.loadPacks()
const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, ...p), 'utf8'))
const meta = (id) => readJson('packs', id, 'pack.json')
const search = (q, pack, extra = {}) => lib.searchWithConfidence(q, { packs, pack, limit: 8, ...extra })
const cliJson = (...args) => JSON.parse(spawnSync(process.execPath, [CLI, ...args, '--json'], { encoding: 'utf8', maxBuffer: 1 << 26 }).stdout)
const cliText = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', maxBuffer: 1 << 26 }).stdout
const tmp = tempDirForProcess('iconkit-looks-')
const corePacks = []
for (const id of config.packs) corePacks.push(await loadPack(id)) // (the foundation packs: the review aids read their names)

// ------------------------------------------------------------------------------------------------------------------------------ 1. looks

const withFilled = packs.filter((p) => p.looks?.filled)
const withoutFilled = packs.filter((p) => !p.looks?.filled)

test('looks: the filled look is data on the pack: pack.json, the catalog head and the loaded pack say the same, every style is a fill style and a twin look needs twins', () => {
  assert.ok(withFilled.length >= 5 && withoutFilled.length >= 1)
  for (const p of packs) {
    const raw = readJson('skills', config.skillName, 'catalog', `${p.id}.json`)
    assert.deepEqual(raw.looks ?? null, meta(p.id).looks ?? null, `${p.id}: catalog head`)
    assert.deepEqual(p.looks, meta(p.id).looks ?? null, `${p.id}: loaded pack`)
    const f = p.looks?.filled
    if (!f) continue
    if (f.twin) assert.ok(p.twins, `${p.id}: a twin look needs twin pairs`)
    else if (f.family) {
      // the filled style depends on the family the request named: every base and every filled style is a style of the pack, the filled ones are fill styles, the default is one of them
      for (const [base, filled] of Object.entries(f.family)) {
        assert.ok(p.styles.some((s) => s.id === base), `${p.id}: ${base} is a style`)
        assert.ok(p.styles.find((s) => s.id === filled)?.kind === 'fill', `${p.id}: ${filled} is a fill style`)
      }
      assert.ok(Object.values(f.family).includes(f.default), `${p.id}: the default is one of the filled styles`)
    } else assert.ok(p.styles.find((s) => s.id === f.style)?.kind === 'fill', `${p.id}: ${f.style} is a fill style`)
  }
  // the packs that have a filled form, by their own words (a pack added later declares its own look in pack.json)
  assert.deepEqual(Object.fromEntries(withFilled.map((p) => [p.id, p.looks.filled.style ?? (p.looks.filled.family ? 'family' : 'twin')])), { solar: 'bold', heroicons: 'solid', phosphor: 'fill', tabler: 'filled', bootstrap: 'twin', material: 'family' })
  assert.deepEqual(withoutFilled.map((p) => p.id), ['lucide'])
  // validation
  const ok = meta('tabler')
  assert.doesNotThrow(() => validatePackMeta(ok, 'tabler'))
  for (const [looks, re] of [
    [{ filled: { style: 'nope' } }, /is not a style/],
    [{ filled: { style: 'outline' } }, /kind "fill"/],
    [{ filled: { style: 'filled', twin: true } }, /exactly one key/],
    [{ filled: { twin: false } }, /must be true/],
    [{ outlined: { style: 'outline' } }, /"filled" and \/ or "outline" only/],
  ]) assert.throws(() => validatePackMeta({ ...ok, looks }, 'tabler'), re, JSON.stringify(looks))
})

test('looks: the per-family filled look (Material: outlined -> outlined-fill, rounded -> rounded-fill, sharp -> sharp-fill, default outlined-fill) is validated as data', () => {
  const m = meta('material')
  assert.doesNotThrow(() => validatePackMeta(m, 'material'))
  assert.deepEqual(m.looks.filled, { family: { outlined: 'outlined-fill', rounded: 'rounded-fill', sharp: 'sharp-fill' }, default: 'outlined-fill' })
  assert.deepEqual(Object.keys(m.looks).sort(), ['filled', 'outline'])
  const fam = m.looks.filled
  const withLooks = (filled, extra = {}) => validatePackMeta({ ...m, ...extra, looks: { filled, outline: m.looks.outline } }, 'material')
  assert.doesNotThrow(() => withLooks({ family: { outlined: 'outlined-fill' }, default: 'outlined-fill' }), 'one family is enough')
  for (const [filled, re] of [
    [{ family: fam.family }, /exactly one key, "style" or "twin", or exactly the two keys "family" and "default"/],
    [{ default: 'outlined-fill' }, /exactly one key/],
    [{ family: fam.family, default: 'outlined-fill', style: 'outlined-fill' }, /exactly one key/],
    [{ family: {}, default: 'outlined-fill' }, /non-empty object/],
    [{ family: ['outlined-fill'], default: 'outlined-fill' }, /non-empty object/],
    [{ family: 'outlined', default: 'outlined-fill' }, /non-empty object/],
    [{ family: { nope: 'outlined-fill' }, default: 'outlined-fill' }, /key "nope" is not a style of the pack/],
    [{ family: { outlined: 'nope' }, default: 'nope' }, /"looks.filled.family.outlined" "nope" is not a style of the pack/],
    [{ family: { outlined: 'outlined' }, default: 'outlined' }, /maps the style to itself/],
    [{ family: { outlined: 'rounded-fill', rounded: 'rounded-fill' }, default: 'rounded-fill' }, /two base styles to the same filled style/],
    [{ family: { outlined: 'outlined-fill', 'outlined-fill': 'sharp-fill' }, default: 'sharp-fill' }, /"outlined-fill" is a base style and also a filled style/],
    [{ family: fam.family, default: 'outlined' }, /"looks.filled.default" "outlined" must be one of the filled styles/],
    [{ family: fam.family, default: 'nope' }, /must be one of the filled styles/],
    [{ family: fam.family }, /exactly/],
  ]) assert.throws(() => withLooks(filled), re, JSON.stringify(filled))
  // a filled style must be a fill style: the same shape on a pack whose filled style is a stroke style is refused
  const asStroke = { styles: m.styles.map((s) => (s.id === 'outlined-fill' ? { ...s, kind: 'stroke' } : s)) }
  assert.throws(() => withLooks(fam, asStroke), /"looks.filled.family.outlined" "outlined-fill" must be a style of kind "fill"/)
  // the older forms still validate exactly as before, and the new keys are not accepted next to them
  assert.throws(() => withLooks({ style: 'outlined-fill', default: 'outlined-fill' }), /exactly one key/)
  assert.throws(() => withLooks({ twin: true, family: fam.family }), /exactly one key/)
  assert.doesNotThrow(() => withLooks({ style: 'outlined-fill' }))
})

test('looks: a look word without --pack is read for every pack that has a filled form, in that pack\'s own way; only a pack with no filled form is left out (en and vi)', () => {
  const nouns = ['heart', 'trái tim']
  for (const word of ['filled', 'fill', 'solid', 'tô đặc', 'dạng đặc']) {
    for (const noun of nouns) {
      const q = /^[a-z]+$/.test(word) ? `${noun} ${word}` : `${noun} ${word}`
      const r = search(q)
      assert.ok(r.lookRead, `${q}: read as a look`)
      assert.deepEqual(Object.keys(r.lookRead.byPack).sort(), withFilled.map((p) => p.id).sort(), `${q}: every pack with a filled form`)
      assert.deepEqual(r.lookRead.leftOut, withoutFilled.map((p) => p.id), `${q}: left out`)
      assert.ok(r.notes.some((n) => n.code === 'look_read' && n.text.includes('each pack says it its own way') && withoutFilled.every((p) => n.text.includes(p.id))), q)
      assert.equal(r.notes.some((n) => n.code === 'style_read'), false, q)
      // each pack with a filled form answers: the style it says it with (a twin pack: the -fill icon)
      const seen = new Set(r.results.map((x) => x.pack))
      for (const p of withFilled) assert.ok(seen.has(p.id), `${q}: a row of ${p.id}`)
      assert.ok(!r.results.some((x) => withoutFilled.some((p) => p.id === x.pack)), `${q}: no row of a pack with no filled form`)
      assert.ok(r.results.some((x) => x.name === 'heart-fill'), `${q}: the twin`)
    }
  }
  // the usage line of each row uses the style that pack says the filled look with
  const rows = cliJson('search', 'heart filled', '--platform', 'swiftui').results
  const usage = Object.fromEntries(rows.filter((x) => x.usage).map((x) => [x.pack, x.usage]).reverse())
  assert.match(usage.tabler, /Image\(tabler: \.heart, \.filled\)/)
  assert.match(usage.heroicons, /Image\(heroicon: \.heart, \.solid\)/)
  assert.match(usage.phosphor, /Image\(phosphor: \.heart, \.fill\)/)
  assert.match(usage.solar, /Image\(solar: \.heart, \.bold\)|Image\(solar: \.[a-zA-Z0-9]+, \.bold\)/)
  assert.match(usage.bootstrap, /Image\(bootstrap: \.heartFill\)/)
})

test('looks: with --pack, the look word is the pack\'s own filled look (three or more packs), the old readings of a style id are unchanged, a pack with no filled form searches the words as typed', () => {
  for (const [pack, word, first, how] of [['heroicons', 'filled', 'heart', 'solid'], ['phosphor', 'solid', 'heart', 'fill'], ['solar', 'fill', 'heart', 'bold'], ['tabler', 'fill', 'heart', 'filled'], ['bootstrap', 'solid', 'heart-fill', 'twin']]) {
    const r = search(`heart ${word}`, pack)
    assert.equal(r.results[0].name, first, `${pack} "heart ${word}"`)
    assert.equal(r.confidence, 'high', `${pack}`)
    assert.ok(r.notes.some((n) => /^read "/.test(n.text) && (how === 'twin' ? /-fill twin/.test(n.text) : n.text.includes(`--style ${how}`))), `${pack}: ${r.notes.map((n) => n.text).join(' | ')}`)
    assert.equal(r.results.every((x) => x.pack === pack), true)
  }
  // a style id the pack has keeps its old reading (Tabler "filled", Heroicons "solid": note style_read)
  assert.ok(search('heart filled', 'tabler').notes.some((n) => n.code === 'style_read'))
  assert.ok(search('heart solid', 'heroicons').notes.some((n) => n.code === 'style_read'))
  // Lucide has no filled form: the words stay words
  const l = search('heart filled', 'lucide')
  assert.equal(l.lookRead, undefined)
  assert.equal(l.notes.some((n) => ['look_read', 'style_read', 'twin_read'].includes(n.code)), false)
  // an icon with no filled form in a style pack still says so (Tabler abacus), and the whole request that is an icon's name is that icon (Bootstrap "heart fill")
  assert.ok(search('abacus filled', 'tabler').styleGap, 'abacus has no filled form')
  assert.equal(search('heart fill', 'bootstrap').results[0].name, 'heart-fill')
  const all = search('heart fill')
  assert.equal(all.results.find((x) => x.pack === 'bootstrap').name, 'heart-fill')
  // the platform usage of the single-pack reading
  assert.match(cliText('search', 'heart fill', '--pack', 'heroicons', '--platform', 'swiftui'), /Image\(heroicon: \.heart, \.solid\)/)
})

// ------------------------------------------------------------------------------------------------------------------------------ 1b. the outline look

const withOutline = packs.filter((p) => p.looks?.outline)
/** The style a pack says its outline look with for a family (null for a twin pack and a single-style pack: the plain icon is the outline look there). */
const outlineStyle = (p, family = null) => {
  const o = p.looks.outline
  if (o.twin || p.styles.length === 1) return null
  return o.style ?? (family && o.family[family] ? o.family[family] : o.default)
}
const OUTLINE_NOTES = ['look_read', 'style_read', 'twin_read']
const OUTLINE_NOUNS = ['home', 'heart', 'settings', 'star', 'user', 'folder', 'search', 'bell', 'lock', 'calendar', 'trash', 'cloud']
const OUTLINE_VI = [['trang chủ', 'home'], ['trái tim', 'heart'], ['cài đặt', 'settings'], ['ngôi sao', 'star']]

test('looks: the outline look is data on every pack (pack.json = catalog head = loaded pack), every style it names exists, and validatePackMeta rejects a malformed one', () => {
  assert.deepEqual(withOutline.map((p) => p.id).sort(), packs.map((p) => p.id).sort(), 'every pack says where its outline look is')
  for (const p of packs) {
    assert.deepEqual(readJson('skills', config.skillName, 'catalog', `${p.id}.json`).looks?.outline, meta(p.id).looks.outline, `${p.id}: catalog head`)
    const o = p.looks.outline
    const ids = p.styles.map((s) => s.id)
    if (o.twin) assert.ok(p.twins, `${p.id}: a twin outline look needs twin pairs`)
    else if (o.family) {
      for (const [from, to] of Object.entries(o.family)) { assert.ok(ids.includes(from) && ids.includes(to), `${p.id}: ${from} -> ${to}`); assert.equal(o.family[to], to, `${p.id}: ${to} maps to itself`) }
      assert.equal(o.family[o.default], o.default, `${p.id}: the default is an unfilled style`)
      // (every style the pack has is covered: a request in any family finds its unfilled style)
      assert.deepEqual(Object.keys(o.family).sort(), ids.slice().sort(), `${p.id}: every style has an unfilled style`)
    } else assert.ok(ids.includes(o.style), `${p.id}: ${o.style} is a style`)
    // (the outline look is never the filled look)
    const f = p.looks.filled
    if (f?.style && o.style) assert.notEqual(f.style, o.style, p.id)
  }
  const withLooks = (id, looks) => ({ ...meta(id), looks })
  const m = meta('material')
  assert.throws(() => validatePackMeta(withLooks('material', { ...m.looks, outline: { style: 'nope' } }), 'material'), /not a style of the pack/)
  assert.throws(() => validatePackMeta(withLooks('material', { ...m.looks, outline: { style: 'outlined', twin: true } }), 'material'), /exactly one key/)
  assert.throws(() => validatePackMeta(withLooks('material', { ...m.looks, outline: { family: { outlined: 'rounded' }, default: 'rounded' } }), 'material'), /must map to itself/)
  assert.throws(() => validatePackMeta(withLooks('material', { ...m.looks, outline: { family: m.looks.outline.family, default: 'outlined-fill' } }), 'material'), /unfilled style/)
  assert.throws(() => validatePackMeta(withLooks('material', { ...m.looks, extra: {} }), 'material'), /"filled" and \/ or "outline" only/)
})

test('looks: "<noun> outline", "<noun> outlined" and "<noun> viền" answer the same icon as "<noun>" in the pack\'s outline look, with one note, with --pack (every pack, 12 nouns and 4 Vietnamese nouns)', () => {
  let cells = 0
  const asTyped = []
  for (const p of packs) {
    const style = outlineStyle(p)
    for (const noun of OUTLINE_NOUNS) {
      const base = search(noun, p.id, style ? { style } : {})
      if (base.confidence !== 'high') continue
      const want = base.results[0].name
      for (const word of ['outline', 'outlined', 'viền']) {
        const q = `${noun} ${word}`
        const r = search(q, p.id)
        cells += 1
        assert.equal(r.results[0].name, want, `${p.id}: "${q}" -> ${r.results[0].name}, "${noun}" in the outline look is ${want}`)
        assert.equal(r.confidence, 'high', `${p.id}: "${q}"`)
        assert.equal(r.notes.filter((n) => OUTLINE_NOTES.includes(n.code)).length, 1, `${p.id}: "${q}": one note ${r.notes.map((n) => n.code)}`)
        assert.ok(!r.results.some((x) => x.name !== want && /outline/.test(x.name) && x.score >= r.results[0].score), `${p.id}: "${q}": the word is not searched`)
      }
    }
    for (const [vi, en] of OUTLINE_VI) {
      const base = search(en, p.id, style ? { style } : {})
      if (base.confidence !== 'high') continue
      const r = search(`${vi} viền`, p.id)
      cells += 1
      assert.equal(r.results[0].name, base.results[0].name, `${p.id}: "${vi} viền"`)
      // (one note; a pack whose own glossary knows a word pair of the request ("chủ viền" in Tabler) answers it as typed, without one and without a lookRead: the answer is checked above)
      const notes = r.notes.filter((n) => OUTLINE_NOTES.includes(n.code)).length
      assert.ok(notes === 1 || (notes === 0 && !r.lookRead), `${p.id}: "${vi} viền": ${notes} notes`)
      if (notes === 0) asTyped.push(`${p.id}: ${vi} viền`)
    }
  }
  assert.deepEqual(asTyped, ['tabler: trang chủ viền'], 'the packs that answer a Vietnamese outline request as typed are listed')
  assert.ok(cells >= 7 * 10, `${cells} cells`)
})

test('looks: an outline word without --pack is read for every pack that has an outline look, each in its own way, with one look_read note; --style names the family (Material: rounded-fill -> rounded)', () => {
  for (const noun of OUTLINE_NOUNS) {
    for (const word of ['outline', 'outlined', 'viền']) {
      const q = `${noun} ${word}`
      const r = search(q)
      assert.ok(r.lookRead, `${q}: read as a look`)
      assert.equal(r.lookRead.kind, 'outline', q)
      assert.equal(r.notes.filter((n) => OUTLINE_NOTES.includes(n.code)).length, 1, `${q}: one note`)
      assert.equal(r.notes.find((n) => OUTLINE_NOTES.includes(n.code)).code, 'look_read', q)
      assert.deepEqual(r.lookRead.leftOut, [], q)
      // every pack whose own answer to the noun is high is listed first among its rows, in the outline look
      const seen = new Map()
      for (const x of r.results) if (!seen.has(x.pack)) seen.set(x.pack, x.name)
      for (const p of withOutline) {
        const style = outlineStyle(p)
        const own = search(noun, p.id, style ? { style } : {})
        if (own.confidence !== 'high' || own.results[0].score < 5) continue
        assert.ok(r.lookRead.byPack[p.id] || r.lookRead.asTyped?.includes(p.id), `${q}: ${p.id} read`)
        assert.equal(seen.get(p.id), own.results[0].name, `${q}: the row of ${p.id}`)
      }
    }
  }
  // --style names the family: Material gives the unfilled style of that family; the outline of a filled style is the base of its family
  const material = packs.find((p) => p.looks?.outline?.family)
  assert.ok(material, 'a pack with a per-family outline look')
  const fam = material.looks.outline.family
  for (const [from, to] of Object.entries(fam)) {
    const r = search('home outline', material.id, { style: from })
    assert.deepEqual(r.lookRead?.byPack?.[material.id], { style: to }, `--style ${from}`)
    assert.equal(r.results[0].name, 'home', `--style ${from}`)
  }
  assert.deepEqual(search('home outline', material.id).lookRead.byPack[material.id], { style: material.looks.outline.default })
  // an icon's own name is that icon (a word of the name is not a look word), alone the word is a word, and a pack that knows the phrase answers it as typed
  assert.equal(search('done outline', material.id).results[0].name, 'done-outline')
  assert.equal(search('done outline', material.id).lookRead, undefined)
  for (const p of packs) assert.equal(search('outline', p.id).lookRead, undefined, `${p.id}: the lone word`)
})

test('looks: a selected-state word next to an icon noun is the filled look (star selected, ngôi sao đã chọn), with the note; alone or inside a phrase the tables know it is not', () => {
  for (const [q, packId] of [['ngôi sao đã chọn', null], ['star selected', null], ['ngôi sao đang chọn', null], ['star selected', 'tabler'], ['star selected', 'heroicons'], ['ngôi sao đã chọn', 'bootstrap'], ['ngôi sao đã chọn', 'phosphor']]) {
    const r = search(q, packId)
    assert.ok(r.lookRead, `${q} ${packId}`)
    assert.equal(r.lookRead.state, true)
    assert.ok(r.notes.some((n) => n.code === 'look_read' && /selected state is drawn filled/.test(n.text)), q)
    if (packId === 'bootstrap') assert.equal(r.results[0].name, 'star-fill')
    if (packId === 'tabler') assert.equal(r.lookRead.byPack.tabler.style, 'filled')
    if (!packId) assert.ok(r.results.some((x) => x.pack === 'bootstrap' && x.name === 'star-fill'), q)
  }
  for (const q of ['selected', 'đã chọn', 'active', 'checkbox đã chọn']) assert.equal(search(q, 'bootstrap').lookRead, undefined, q)
  // ("active" is a modifier word, not a look word: "star active" is the plain star; the generated cells over all packs are in search-round5.test.mjs)
  for (const q of ['star active', 'star enabled', 'active users']) assert.equal(search(q, 'bootstrap').lookRead, undefined, q)
  // the usage line of the filled star on Tabler
  assert.match(cliText('search', 'star selected', '--pack', 'tabler', '--platform', 'swiftui'), /Image\(tabler: \.star, \.filled\)/)
})

test('looks: the legacy filled drawings say they are older drawings and name the real filled twin (info, get, --json)', () => {
  const cat = readJson('skills', config.skillName, 'catalog', 'bootstrap.json')
  const twinOf = new Map(cat.twins)
  for (const legacy of ['person-check-fill', 'person-dash-fill', 'person-x-fill']) {
    const base = legacy.replace(/-fill$/, '')
    const twin = twinOf.get(base)
    assert.ok(twin && twin !== legacy, `${base} has its own filled twin`)
    const info = cliJson('info', legacy, '--pack', 'bootstrap')
    assert.equal(info.twin, null)
    assert.deepEqual(info.legacyFill, { outline: base, filledTwin: twin })
    const text = cliText('info', legacy, '--pack', 'bootstrap')
    assert.match(text, new RegExp(`older filled drawing of ${base}`))
    assert.match(text, new RegExp(`the filled twin of ${base} is ${twin}`))
    assert.doesNotMatch(text, /no outline counterpart/)
    const get = cliText('get', legacy, '--pack', 'bootstrap', '--platform', 'swiftui')
    assert.match(get, new RegExp(`legacy fill: ${legacy} is an older filled drawing of ${base}.*${twin}`))
    assert.doesNotMatch(get, /no outline counterpart/)
  }
  // an icon with no base at all keeps the plain statement
  assert.match(cliText('info', 'person-lines-fill', '--pack', 'bootstrap'), /twin: none \(person-lines-fill has no outline counterpart/)
})

// ---------------------------------------------------------------------------------------------------------------------------- 2. accents

test('accents: an unaccented word that is two words shows the best icon of each reading, never "high" (every pack); longer phrases and unambiguous words are untouched', () => {
  const sets = accentSets(packs)
  const folds = [...sets.keys()].filter((f) => /^[a-z]+$/.test(f))
  assert.ok(folds.length >= 40)
  const counts = {}
  for (const pack of packs) {
    let affected = 0
    for (const f of folds) {
      const r = search(f, pack.id)
      if (!r.accentReadings) continue
      affected += 1
      assert.ok(r.accentReadings.length >= 2, `${pack.id}/${f}`)
      assert.notEqual(r.confidence, 'high', `${pack.id}/${f}: one reading alone is never high`)
      const note = r.notes.find((n) => n.code === 'accent_ambiguous')
      assert.ok(note && note.text.includes('type the diacritics'), `${pack.id}/${f}`)
      // the best icon of every reading is in the top rows, and the readings are different icons
      const names = r.results.slice(0, 4).map((x) => `${x.pack}/${x.name}`)
      for (const rd of r.accentReadings) assert.ok(names.includes(`${rd.pack}/${rd.name}`), `${pack.id}/${f}: ${rd.spelling} -> ${rd.name} in the top rows (${names.join(', ')})`)
      assert.equal(new Set(r.accentReadings.map((rd) => rd.name.replace(/-fill$/, ''))).size, r.accentReadings.length, `${pack.id}/${f}: distinct readings`)
    }
    counts[pack.id] = affected
    assert.ok(affected >= 3, `${pack.id}: ${affected} unaccented words affected`)
    // "tim" is the heart and the "tìm" of search, in every pack
    const tim = search('tim', pack.id)
    assert.ok(tim.accentReadings, `${pack.id}: tim`)
    assert.notEqual(tim.confidence, 'high')
    // (the heart is an icon named for it, or the pack's FIRST answer to the intent "love": Material Symbols draws it as `favorite` and has no icon called heart)
    const heartIcon = (name) => /heart/.test(name) || (readJson('tools', 'emit', 'skill', 'preferred', `${pack.id}.json`).love ?? [])[0] === name
    assert.ok(tim.accentReadings.some((rd) => /search|magnif|zoom/.test(rd.name)) && tim.accentReadings.some((rd) => heartIcon(rd.name)), `${pack.id}: ${JSON.stringify(tim.accentReadings)}`)
    // what developers type every day is not affected
    for (const q of ['tim kiem', 'cai dat', 'xoa', 'luu']) {
      const r = search(q, pack.id)
      assert.equal(r.accentReadings, undefined, `${pack.id}: "${q}"`)
      assert.equal(r.confidence, 'high', `${pack.id}: "${q}"`)
    }
    // typed with diacritics, "tìm" and "tim" are each their own word
    assert.equal(search('tìm', pack.id).accentReadings, undefined)
  }
  // an icon's own name is never a word with two readings
  assert.equal(search('heart', 'bootstrap').accentReadings, undefined)
  assert.ok(Object.values(counts).every((n) => n > 0), JSON.stringify(counts))
})

// ------------------------------------------------------------------------------------------------------------------------------ 3. brand

const isBrand = (p, i) => i.categories.includes('brands') || i.name.split('-').includes('logo') || p.brandGlyphs.includes(i.name)

test('brand: whenever the best result is a brand logo of the pack the trademark line is printed, whatever the wording ("youtube", "biểu tượng youtube", "logo youtube")', () => {
  let checked = 0
  for (const p of packs.filter((x) => x.brandLogos > 0 || x.brandGlyphs.length)) {
    for (const name of ['youtube', 'figma', 'github', 'chrome', 'telegram', 'slack']) {
      const logo = p.icons.find((i) => isBrand(p, i) && i.name.replace(/^brand-/, '').replace(/-logo$/, '').replace(/^browser-/, '') === name)
      if (!logo) continue
      for (const q of [name, `biểu tượng ${name}`, `${name} logo`, `logo ${name}`, `${name} icon`]) {
        const r = search(q, p.id)
        const top = r.results[0]
        if (!top || !isBrand(p, p.byName.get(top.name))) continue
        assert.ok(r.notes.some((n) => n.code === 'brand' && /trademark/.test(n.text) && /brand guidelines/.test(n.text)), `${p.id}: "${q}" -> ${top.name}: no trademark line`)
        checked += 1
      }
    }
  }
  assert.ok(checked >= 30, `${checked} brand answers checked`)
  // an answer that is not a logo carries no trademark line
  for (const p of packs) assert.equal(search('settings', p.id).notes.some((n) => n.code === 'brand'), false, p.id)
})

test('brand: a logo named like an ordinary word is handled: its bare name never answers a UI word first, unless the word is the brand (reasoned list) or the pack lists the icon as misleading', () => {
  const syn = readJson('tools', 'emit', 'skill', 'synonyms.json')
  const ui = readJson('tools', 'test', 'fixtures', 'ui-vocabulary.json')
  const tokens = new Set([...Object.keys(syn).flatMap((k) => k.split(' ')), ...ui.flatMap((r) => [r[0], r[2]].filter(Boolean).flatMap((x) => x.split(' ')))])
  const misleading = readJson('tools', 'emit', 'skill', 'misleading.json')
  // a bare name that IS the thing the word names: the logo is what is asked for
  const THE_BRAND_IS_THE_WORD = { material: { 'home-app-logo': '"home app" is the name of Google\'s Home app, whose logo it draws; a pack whose misleading entry sends it to `home` would hide the logo from "home app logo"' }, bootstrap: { bluetooth: 'the Bluetooth sign is the logo of the technology itself' }, phosphor: { 'app-store-logo': '"app store" is the name of the store', 'open-ai-logo': '"open ai" typed with a space is the company\'s name: a brand name typed with a space finds its logo first (round 3, search-round3.test.mjs)' }, tabler: { 'brand-wish': '"wish" alone is no intent of the table ("wishlist" is): the answer is medium confidence and carries the trademark line' } }
  const unhandled = []
  let flagged = 0
  for (const p of packs) {
    for (const i of p.icons) {
      if (!isBrand(p, i)) continue
      const bare = i.name.replace(/^brand-/, '').replace(/-logo$/, '')
      if (!bare.split('-').every((t) => tokens.has(t))) continue
      flagged += 1
      const top = search(bare.replace(/-/g, ' '), p.id).results[0]?.name
      if (top === i.name && !misleading[p.id]?.[i.name] && !THE_BRAND_IS_THE_WORD[p.id]?.[i.name]) unhandled.push(`${p.id}/${i.name}`)
    }
  }
  assert.ok(flagged >= 5, `${flagged} brand logos named like UI words`)
  assert.deepEqual(unhandled, [])
  // the entries added for the class, each with the icon of the usual meaning first
  for (const [pack, name, first] of [['bootstrap', 'line', 'hr'], ['bootstrap', 'threads', 'chat-left-text'], ['bootstrap', 'windows', 'window-stack'], ['bootstrap', 'steam', 'cup-hot'], ['bootstrap', 'signal', 'reception-4']]) {
    assert.equal(search(name, pack).results[0].name, first, `${pack}: ${name}`)
    assert.match(search(name, pack).results.find((r) => r.name === name).note, /draws/, `${pack}: ${name} carries its note`)
    // a request for the logo is the logo
    assert.equal(search(`${name} logo`, pack).results[0].name, name, `${pack}: ${name} logo`)
  }
})

test('misleading: `asks` lists the phrases that ask for what the icon really draws; such a query gets the icon without the note, anything else keeps the note', () => {
  assert.equal(search('sparkles', 'bootstrap').results[0].name, 'stars')
  assert.equal(search('sparkles', 'bootstrap').results[0].note, undefined)
  assert.equal(search('stars', 'bootstrap').results[0].name, 'star')
  assert.match(search('stars', 'bootstrap').results.find((r) => r.name === 'stars').note, /three sparkles/)
  const bad = path.join(tmp, 'misleading-bad.json')
  const names = corePacks.find((p) => p.id === 'bootstrap').names
  const fake = [{ id: 'bootstrap', names }]
  for (const [asks, re] of [[[], /lower-case phrases/], [['Sparkles'], /lower-case phrases/], ['sparkles', /lower-case phrases/], [[1], /lower-case phrases/]]) {
    fs.writeFileSync(bad, JSON.stringify({ bootstrap: { stars: { draws: 'x', use: ['star'], asks } } }))
    assert.throws(() => loadMisleading(fake, bad), re, JSON.stringify(asks))
  }
  fs.writeFileSync(bad, JSON.stringify({ bootstrap: { stars: { draws: 'x', use: ['star'], asks: ['sparkles'] } } }))
  assert.deepEqual(loadMisleading(fake, bad).bootstrap.stars.asks, ['sparkles'])
  fs.rmSync(bad)
})

// -------------------------------------------------------------------------------------------------------------------- 4. empty keys

test('lint-search: an empty preferred key that names something the pack has is an error until it is looked at (every pack: 0 errors); the audited keys of Bootstrap are answered', () => {
  const real = lintSearch(corePacks, { configured: config.packs })
  assert.deepEqual(real.map((r) => [r.pack, r.errors]), config.packs.map((id) => [id, 0]), formatLintSearch(real))
  assert.match(formatLintSearch(real), /lint-search: 0 errors/)
  // every reviewed entry is still an empty key that names something, and has a reason
  const reviewed = readJson('tools', 'emit', 'skill', 'empty-reviewed.json')
  for (const [id, table] of Object.entries(reviewed)) {
    if (id.startsWith('_')) continue
    for (const [key, why] of Object.entries(table)) assert.ok(typeof why === 'string' && why.length > 20, `${id}/${key}: a reason`)
  }
  // the keys the review found wrongly empty now name the icon Bootstrap has
  const pref = readJson('tools', 'emit', 'skill', 'preferred', 'bootstrap.json')
  for (const [key, first] of [['virtual reality', 'headset-vr'], ['augmented reality', 'badge-ar'], ['parking', 'p-square'], ['bai do xe', 'p-square'], ['parking spot', 'p-square'], ['medal', 'award'], ['huy chuong', 'award'], ['gif', 'filetype-gif'], ['bathroom', 'badge-wc'], ['phong tam', 'badge-wc']]) {
    assert.equal(pref[key][0], first, key)
    assert.equal(search(key, 'bootstrap').results[0].name, first, key)
    assert.equal(search(key, 'bootstrap').confidence, 'high', key)
  }
  // "parking" must not answer the opposite first
  assert.notEqual(search('parking', 'bootstrap').results[0].name, 'sign-no-parking')
  // the lint itself, on a pack made for it: an unreviewed key is an error, a reviewed one is not, a stale review is an error
  const dir = path.join(tmp, 'lint-empty')
  fs.mkdirSync(path.join(dir, 'preferred'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'glossary'))
  const fake = { id: 'fake', names: ['pencil', 'sign-no-parking', 'p-square', 'award'] }
  fs.writeFileSync(path.join(dir, 'preferred', 'fake.json'), JSON.stringify({ parking: [], 'huy chuong': [], yoga: [], pencil: ['pencil'] }))
  fs.writeFileSync(path.join(dir, 'glossary', 'fake.vi.json'), JSON.stringify({ award: ['huy chương'], pencil: ['bút chì'] }))
  const opts = { preferredDir: path.join(dir, 'preferred'), glossaryDir: path.join(dir, 'glossary'), emptyReviewedFile: path.join(dir, 'empty-reviewed.json') }
  let [res] = lintSearch([fake], opts)
  assert.deepEqual(res.empty.map((e) => e.key), ['huy chuong', 'parking'], 'yoga names nothing, pencil is not empty')
  assert.equal(res.errors, 2)
  fs.writeFileSync(opts.emptyReviewedFile, JSON.stringify({ fake: { parking: 'sign-no-parking draws the opposite', 'huy chuong': 'the medal is not in this fake pack', yoga: 'stale: names nothing' } }))
  ;[res] = lintSearch([fake], opts)
  assert.equal(res.errors, 1)
  assert.deepEqual(res.emptyStale, ['yoga'])
  assert.match(formatLintSearch([res]), /"yoga" is in empty-reviewed.json .* remove it/)
  // the lint also reads a key as a whole-word part of a glossary phrase (any language), as a tag or alias, and by its twin (the other packs give two keys the same list, this pack answers one of them)
  const dir2 = path.join(tmp, 'lint-empty-2')
  fs.mkdirSync(path.join(dir2, 'preferred'), { recursive: true })
  fs.mkdirSync(path.join(dir2, 'glossary'))
  const fake2 = { id: 'fake', names: ['owl', 'biotech', 'keep-off', 'jar', 'tắm-icon'], icons: [{ name: 'owl', tags: ['bird', 'night'] }, { name: 'biotech', tags: [] }, { name: 'keep-off', tags: [] }, { name: 'jar', tags: ['pickle'], aliases: ['bottle'] }, { name: 'tắm-icon', tags: [] }] }
  const wr = (f, o) => fs.writeFileSync(path.join(dir2, f), JSON.stringify(o))
  wr('preferred/fake.json', { chim: [], bird: [], microscope: [], 'kinh hien vi': ['biotech'], unpin: [], 'bo ghim': ['keep-off'], bottle: [], tam: [], 'tắm': [], nothing: [] })
  wr('preferred/other1.json', { microscope: ['m'], 'kinh hien vi': ['m'], unpin: ['p'], 'bo ghim': ['p'] })
  wr('preferred/other2.json', { microscope: ['m2'], 'kinh hien vi': ['m2'], unpin: ['p2'], 'bo ghim': ['p2'] })
  wr('glossary/fake.vi.json', { owl: ['chim cú', 'cú mèo'], jar: ['hũ muối'] })
  const o2 = { preferredDir: path.join(dir2, 'preferred'), glossaryDir: path.join(dir2, 'glossary'), emptyReviewedFile: path.join(dir2, 'none.json'), configured: ['fake', 'other1', 'other2'] }
  const [r2] = lintSearch([fake2], o2)
  const hit = (key) => r2.empty.find((e) => e.key === key)?.hits.map((h) => `${h.icon}: ${h.why.join(', ')}`)
  assert.deepEqual(hit('chim'), ['owl: glossary vi "chim cú"'], 'a whole-word part of a glossary phrase')
  assert.deepEqual(hit('bird'), ['owl: tag or alias "bird"'], 'a tag')
  assert.deepEqual(hit('bottle'), ['jar: tag or alias "bottle"'], 'an alias')
  assert.deepEqual(hit('microscope'), ['biotech: twin key "kinh hien vi" is answered'], 'the twin key is answered')
  assert.deepEqual(hit('unpin'), ['keep-off: twin key "bo ghim" is answered'])
  assert.equal(hit('nothing'), undefined, 'names nothing')
  assert.equal(hit('tam'), undefined, 'an unaccented key is not matched against a name token it merely resembles')
  assert.equal(hit('tắm'), undefined, 'a key with diacritics is matched with them (tắm is not tạm or tâm)')
  fs.rmSync(dir2, { recursive: true, force: true })
  fs.rmSync(dir, { recursive: true, force: true })
})

// ------------------------------------------------------------------------------------------------------------------ 5. former names

test('bootstrap former names: the renames upstream documents through its pull requests are former names when upstream shipped the old name in an npm version, and recorded under skipped otherwise', () => {
  const up = readJson('packs', 'bootstrap', 'metadata.json').upstream
  const skipped = Object.fromEntries(up.renames.skipped.map((r) => [r.from, r.reason]))
  assert.match(skipped.microphone, /no published npm version/)
  assert.match(skipped.diamond, /current icon/)
  for (const row of up.renames.rows) if (row.pr) assert.ok(Number.isInteger(row.pr) && row.quote.includes(`#${row.pr}`), `${row.from}: the quote names the pull request`)
  for (const [old, now] of [['wrench-adjustable-cricle', 'wrench-adjustable-circle'], ['arrow-up-down', 'arrow-down-up'], ['document', 'file'], ['documents', 'files'], ['document-text', 'file-text'], ['document-code', 'file-code'], ['document-diff', 'file-diff'], ['document-richtext', 'file-richtext'], ['document-spreadsheet', 'file-spreadsheet'], ['documents-alt', 'files-alt'], ['columns-gutters', 'columns-gap']]) {
    const v = cliJson('verify', old, '--pack', 'bootstrap')
    assert.deepEqual([v.results[0].status, v.results[0].name], ['renamed', now], old)
    const row = up.renames.rows.find((r) => r.from === old)
    assert.ok(row && (typeof row.shippedIn === 'string') && row.quote, `${old}: a source and the npm version that shipped it`)
  }
  // the refresh script verifies shippedIn against the npm registry, and the offline pure functions skip a name no version shipped
  assert.match(fs.readFileSync(path.join(ROOT, 'tools', 'packs', 'refresh-bootstrap-metadata.mjs'), 'utf8'), /registry\.npmjs\.org\/bootstrap-icons/)
})
