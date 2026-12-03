// Generator of tools/test/fixtures/inflection-control.json: how the search answered the -ed and -ing forms of the icon-name words of every pack
// BEFORE the inflected-form rule changed (Round 5 control test in search-round5.test.mjs: the forms of a word that is not a listed false friend must still be answered the same).
//   usage: node tools/test/helpers/inflection-control.mjs <generated skill dir of the state to record> <out.json> [dictionary file, default /usr/share/dict/words]
// A stem is an icon-name token of ANY pack (three letters or more; every pack is asked every stem: the words of the other packs' icons are the vocabulary of the whole library) that has at least one regular -ed / -ing form that is an English word; a form that is itself a name token of any pack is left out.
// The file records, per searched pack, { stem: { form: [top icon, confidence] } }.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [skillDir, out, dictFile = '/usr/share/dict/words'] = process.argv.slice(2)
if (!skillDir || !out) throw new Error('usage: inflection-control.mjs <skill dir> <out.json> [dictionary]')
const words = new Set(fs.readFileSync(dictFile, 'utf8').split('\n').map((s) => s.trim().toLowerCase()))
const lib = await import(pathToFileURL(path.join(skillDir, 'scripts', 'icons.mjs')).href)
const packs = lib.loadPacks()
const allTokens = new Set(packs.flatMap((p) => p.icons.flatMap((i) => i.name.split('-'))))
const forms = (t) => {
  const base = t.endsWith('e') && !t.endsWith('ee') ? t.slice(0, -1) : t
  const cand = [`${base}ing`, t.endsWith('e') ? `${t}d` : `${t}ed`, `${t}${t.slice(-1)}ing`, `${t}${t.slice(-1)}ed`]
  return [...new Set(cand)].filter((f) => words.has(f) && !allTokens.has(f))
}
const result = {}
for (const p of packs) {
  result[p.id] = {}
  const stems = [...allTokens].filter((t) => /^[a-z]{3,}$/.test(t)).sort()
  for (const stem of stems) {
    const fs_ = forms(stem)
    if (!fs_.length) continue
    result[p.id][stem] = {}
    for (const f of fs_) {
      const r = lib.searchWithConfidence(f, { packs, pack: p.id, limit: 3 })
      result[p.id][stem][f] = [r.results[0]?.name ?? null, r.confidence]
    }
  }
}
fs.writeFileSync(out, `${JSON.stringify(result)}\n`)
console.log(Object.fromEntries(Object.entries(result).map(([id, m]) => [id, Object.keys(m).length])))
