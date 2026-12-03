// Property tests for the honesty of the search engine, for EVERY configured pack (nothing names a pack; expectations come from each pack's own catalog and data):
//   1. off variants by construction: every icon X that has a crossed-out sibling, "<X> off" / "<X> disabled" / "no <X>" / "tắt <phrase of X>" answer the sibling first, "<X>" alone answers X;
//   2. accents are information: no accent minimal set (words of the glossaries that fold to the same letters) lets a query with diacritics return an icon that only a sibling spelling supports;
//   3. a word read as another word is reported (`corrected`) and never "high"; brand glyphs follow the icon's own metadata; the long-request threshold counts content words.
// Run with: node --test tools/test/search-honesty.test.mjs

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { ROOT, loadConfig } from '../lib/pack.mjs'
import { brandGlyphs } from '../emit/skill/brand.mjs'
import { CROSS_SUFFIXES, accentSets, buildAccentCells, buildOffCells, runAccentCells, runOffCells, siblingGroups } from './helpers/variants.mjs'

const config = loadConfig()
// (the engine under test: the generated skill, or the copy named by ICONKIT_SKILL_DIR, which the mutation runs change)
const CLI = path.join(process.env.ICONKIT_SKILL_DIR ?? path.join(ROOT, 'skills', config.skillName), 'scripts', 'icons.mjs')
const lib = await import(pathToFileURL(CLI).href)
const packs = lib.loadPacks()
const PREF = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'preferred', `${id}.json`), 'utf8'))
const search = (q, pack, extra = {}) => lib.searchWithConfidence(q, { packs, pack, limit: 8, ...extra })
const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' }).stdout
const show = (failures, n = 20) => failures.slice(0, n).map((f) => `  ${JSON.stringify(f.cell.query ?? f.cell.word)}: ${f.reason}`).join('\n') + (failures.length > n ? `\n  ... and ${failures.length - n} more` : '')

test('off variants: every pack has crossed-out sibling pairs, and the suffix list covers every suffix the packs use', () => {
  for (const pack of packs) {
    const groups = siblingGroups(pack)
    assert.ok(groups.size >= 5, `${pack.id}: ${groups.size} sibling pairs`)
    // every name that is "<icon>-<negation word>" is found by the suffix list: a new pack suffix (-disabled, -cross) must be added to CROSS_SUFFIXES, not skipped
    const names = new Set(pack.icons.map((i) => i.name))
    const NEGATION = ['off', 'slash', 'x', 'x-mark', 'none', 'crossed', 'disabled']
    for (const n of names) for (const w of NEGATION) if (n.endsWith(`-${w}`) && names.has(n.slice(0, -w.length - 1))) assert.ok(CROSS_SUFFIXES.includes(w), `${pack.id}: ${n} uses the suffix "${w}", which CROSS_SUFFIXES does not list`)
  }
})

test('off variants (generated): "<X> off", "<X> disabled", "no <X>" and Vietnamese "tắt <phrase>" answer the crossed variant first; "<X>" alone answers X', () => {
  const lines = []
  for (const pack of packs) {
    const { cells, failures } = runOffCells(lib, packs, pack)
    assert.ok(cells >= siblingGroups(pack).size * 4, `${pack.id}: ${cells} cells`)
    if (failures.length) lines.push(`${pack.id}: ${failures.length} of ${cells} cells fail (${siblingGroups(pack).size} pairs)\n${show(failures)}`)
  }
  assert.deepEqual(lines, [])
})

test('off variants: where a pack says the on/off meaning with another base icon, its preferred data answers it (the notification of Phosphor is not the bell)', () => {
  for (const pack of packs) {
    const pref = PREF(pack.id)
    for (const key of ['notification off', 'notifications off', 'notification disabled', 'no notifications']) {
      assert.ok(Object.hasOwn(pref, key), `${pack.id}: no answer for "${key}"`)
      const top = search(key, pack.id).results[0]?.name
      assert.ok(pref[key].length === 0 ? true : pref[key].includes(top), `${pack.id}: "${key}" -> ${top}, the pack's list is ${pref[key].join(',')}`)
      assert.ok(/(off|slash|x)$/.test(top ?? ''), `${pack.id}: "${key}" -> ${top} is not a crossed-out icon`)
    }
  }
})

test('accents: the accent minimal sets are built from the glossaries (at least 40), and every pack has collisions', () => {
  const sets = accentSets(packs)
  assert.ok(sets.size >= 40, `${sets.size} sets`)
  for (const [f, words] of [['dung', ['dừng']], ['may', ['mây', 'máy']], ['thu', ['thư']]]) {
    assert.ok(sets.has(f), f)
    for (const w of words) assert.ok(sets.get(f).includes(w), `${f}: ${w}`)
  }
  for (const pack of packs) assert.ok(buildAccentCells(pack, sets, PREF(pack.id)).length >= 40, pack.id)
})

test('accents are information: a query with diacritics never returns, at medium or high, an icon whose only support is a differently-accented word (every pack, every collision)', () => {
  const sets = accentSets(packs)
  const lines = []
  for (const pack of packs) {
    const cells = buildAccentCells(pack, sets, PREF(pack.id))
    const { failures } = runAccentCells(lib, packs, pack, cells)
    if (failures.length) lines.push(`${pack.id}: ${failures.length} of ${cells.length} collisions fail\n${show(failures)}`)
  }
  assert.deepEqual(lines, [])
})

test('accents: "đúng" is not "dừng", "máy may" is not "mây"; an unaccented query keeps its reading; a word with no match of its own is reported as typed', () => {
  for (const pack of packs) {
    const ok = search('đúng', pack.id)
    const list = PREF(pack.id).correct
    assert.ok(list.includes(ok.results[0].name), `${pack.id}: "đúng" -> ${ok.results[0].name}`)
    assert.ok(ok.confidence === 'high', pack.id)
    const wrong = search('sai', pack.id)
    assert.ok(PREF(pack.id)['wrong answer'].includes(wrong.results[0].name), `${pack.id}: "sai" -> ${wrong.results[0].name}`)
    const stop = new Set(PREF(pack.id)['dừng'] ?? [])
    assert.ok(!stop.has(ok.results[0].name), pack.id)
    const sew = search('máy may', pack.id)
    assert.ok(!sew.results.some((r) => r.name === 'cloud' && r.score > 1), `${pack.id}: "máy may" returns the cloud (a pack has no sewing machine)`)
    assert.ok(sew.confidence === 'low' || sew.confidence === 'none', `${pack.id}: "máy may" is ${sew.confidence}`)
    // unaccented: today's reading
    assert.equal(search('dung', pack.id).results[0]?.name, (PREF(pack.id).dung ?? PREF(pack.id)['dừng'])[0], pack.id)
  }
})

test('corrected: a typed word read as another known word is reported (field and printed line), never high, and never wins over a word the packs know', () => {
  for (const pack of packs) {
    const r = search('notificaton', pack.id)
    assert.deepEqual(r.corrected, [{ typed: 'notificaton', readAs: 'notification' }], pack.id)
    assert.notEqual(r.confidence, 'high', pack.id)
    assert.ok(r.notes.some((n) => n.code === 'corrected' && /"notificaton" was read as "notification"/.test(n.text)), pack.id)
    // a correct word is not touched, and neither is a word the packs have as the start of another ("notif")
    assert.deepEqual(search('notification', pack.id).corrected, [], pack.id)
    // "repost" is a word of the vocabulary: it finds the repeat glyph and is not read as "report"
    const rp = search('repost', pack.id)
    assert.deepEqual(rp.corrected, [], pack.id)
    assert.ok(PREF(pack.id).repost.includes(rp.results[0].name), `${pack.id}: repost -> ${rp.results[0].name}`)
    assert.equal(rp.confidence, 'high', pack.id)
  }
  const text = cli('search', 'notificaton', '--pack', 'lucide')
  assert.match(text, /note: "notificaton" was read as "notification"/)
  const json = JSON.parse(cli('search', 'notificaton', '--pack', 'lucide', '--json'))
  assert.deepEqual(json.corrected, [{ typed: 'notificaton', readAs: 'notification' }])
  assert.equal(JSON.parse(cli('search', 'notification', '--pack', 'lucide', '--json')).corrected, undefined)
})

test('repost family: repost / retweet / reshare / đăng lại / chia sẻ lại answer the pack\'s two-arrow loop glyph, and `info` shows the Vietnamese phrase', () => {
  for (const pack of packs) {
    const list = PREF(pack.id).repost
    for (const q of ['repost', 'retweet', 'reshare', 'đăng lại', 'chia sẻ lại']) assert.equal(search(q, pack.id).results[0]?.name, list[0], `${pack.id}: ${q}`)
    const info = cli('info', list[0], '--pack', pack.id, ...(pack.styles.length > 1 ? ['--style', pack.styles[0].id] : []))
    assert.match(info, /đăng lại/, `${pack.id}: info ${list[0]}`)
    assert.match(info, /chia sẻ lại/, pack.id)
  }
})

test('brand glyphs: a pack that has an icon named like a brand AND tagged as that brand\'s logo answers the brand; a fruit named like a brand is not the logo', () => {
  for (const pack of packs) {
    const glyphs = brandGlyphs(pack.icons, pack.id)
    assert.deepEqual(pack.brandGlyphs ?? [], glyphs, `${pack.id}: the catalog's brandGlyphs are the rule's`)
    for (const g of glyphs) {
      const r = search(`${g} logo`, pack.id)
      assert.equal(r.results[0].name, g, pack.id)
      assert.equal(r.confidence, 'high', pack.id)
      assert.ok(r.notes.some((n) => n.code === 'brand' && /trademark/.test(n.text)), `${pack.id}: no trademark note`)
      assert.ok(!/no brand logos at all/.test(r.message), pack.id)
    }
    // a brand the pack lacks is still "no such logo", and the wording only says "no brand logos at all" for a pack that has none
    const zalo = search('Zalo logo', pack.id)
    assert.equal(zalo.confident, false, pack.id)
    const has = (pack.brandLogos ?? 0) > 0 || glyphs.length > 0
    assert.equal(/no brand logos at all/.test(zalo.message), !has, `${pack.id}: ${zalo.message}`)
    // an icon that merely shares a brand's word is not the brand's mark: it must have its own metadata say so
    for (const icon of pack.icons) {
      if (icon.name.includes('-') || icon.categories.includes('brands') || glyphs.includes(icon.name)) continue
      if (!['apple', 'amazon', 'windows', 'android'].includes(icon.name)) continue
      const r = search(`${icon.name} logo`, pack.id)
      // a pack that files that brand's logo in its brands category (Tabler `brand-apple`) answers the request with it, high and with the trademark note; the plain icon stays what it is
      const logo = pack.icons.find((i) => i.categories.includes('brands') && i.name.split('-').filter((t) => t !== 'brand' && t !== 'logo').join('-') === icon.name)
      if (logo) {
        assert.equal(r.results[0].name, logo.name, `${pack.id}: ${icon.name} logo`)
        assert.equal(r.confidence, 'high', `${pack.id}: ${icon.name} logo`)
        assert.ok(r.notes.some((n) => n.code === 'brand' && /trademark/.test(n.text)), `${pack.id}: no trademark note`)
        assert.equal(search(icon.name, pack.id).results[0].name, icon.name, pack.id)
        continue
      }
      assert.equal(r.confident, false, `${pack.id}: ${icon.name} logo`)
      assert.equal(search(icon.name, pack.id).results[0].name, icon.name, pack.id)
    }
  }
  // `packs` and the catalog agree
  const rows = JSON.parse(cli('packs', '--json'))
  for (const row of rows) assert.deepEqual(row.brandGlyphs ?? [], brandGlyphs(packs.find((p) => p.id === row.id).icons, row.id), row.id)
  const skill = fs.readFileSync(path.join(ROOT, 'skills', config.skillName, 'SKILL.md'), 'utf8')
  for (const p of packs) for (const g of p.brandGlyphs ?? []) assert.match(skill, new RegExp(`\`${g}\``), `SKILL.md names the ${p.id} brand glyph ${g}`)
  assert.doesNotMatch(skill, /generic glyphs \(an apple, a figma mark\)/)
})

test('long request: the threshold counts the words of the request, not the words of the frame around "icon"', () => {
  for (const pack of packs) {
    for (const q of ['give me an icon for the cart', 'I need an icon for the cart please', 'tôi cần icon cho giỏ hàng']) assert.equal(search(q, pack.id).longRequest, undefined, `${pack.id}: ${q}`)
    const long = search('toast saying the cloud backup completed successfully', pack.id)
    assert.ok(long.longRequest && long.longRequest.words >= 6, pack.id)
  }
})
