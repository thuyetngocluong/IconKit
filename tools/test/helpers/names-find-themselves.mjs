// One pack of the test "the whole query typed as an icon name ... is that icon first with high confidence (every icon of every pack)" in skill.test.mjs.
// The packs are checked in parallel processes: the lookups are CPU bound, so one process per pack takes the time of the largest pack instead of the sum.
// usage: node names-find-themselves.mjs <pack id>      prints {"lookups": n, "bad": [...]}
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { ROOT, loadConfig } from '../../lib/pack.mjs'
import { wellKnownBrands } from '../../emit/skill/brand.mjs'

const config = loadConfig()
const lib = await import(pathToFileURL(path.join(ROOT, 'skills', config.skillName, 'scripts', 'icons.mjs')).href)
const all = lib.loadPacks()
const pack = all.find((p) => p.id === process.argv[2])
// the explicit exceptions (misleading.json): the icon of the common meaning is first and the named icon directly after it, with its note
const misleading = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'misleading.json'), 'utf8'))
const ambiguousWords = new Set(Object.values(JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'ambiguous.json'), 'utf8'))).flatMap((e) => (Array.isArray(e?.words) ? e.words : [])))
// a brand name that is also a word (brand-words.json, from the packs' own brand lists): typed as the name of an icon that is NOT the brand's logo ("apple" the fruit of a pack with no Apple logo) it finds the icon, and says so: "medium" and the note, never "high"
const brandWords = new Set(wellKnownBrands(all.map((p) => ({ icons: p.icons })), JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'brand-words.json'), 'utf8')).generic))
const isLogo = (i) => i.categories.includes('brands') || i.name.split('-').includes('logo') || pack.brandGlyphs.includes(i.name)
let lookups = 0
const bad = []
for (const icon of pack.icons) {
  const exception = misleading[pack.id]?.[icon.name]
  for (const q of new Set([icon.name, icon.name.replace(/-/g, ' '), icon.name.toUpperCase().replace(/-/g, '_')])) {
    const r = lib.searchWithConfidence(q, { packs: all, pack: pack.id, limit: 3 })
    // (an exception with no icon of the common meaning in the pack: the named icon itself is first, with its note)
    const noUse = Boolean(exception) && exception.use.length === 0
    const want = exception && !noUse ? exception.use[0] : icon.name
    const lookalike = brandWords.has(q.toLowerCase()) && !isLogo(icon) && !pack.icons.some((i) => isLogo(i) && i.name.replace(/^brand-/, '').replace(/-logo$/, '') === q.toLowerCase())
    // a word with several meanings (ambiguous.json: pin, record, note, block) is an icon's name too: that icon stays first, but the answer is "medium" and says so (never "high" for one of several)
    const several = ambiguousWords.has(lib.normalize(q).replace(/s$/, ''))
    if (r.results[0]?.name !== want || r.confidence !== (several || lookalike ? 'medium' : 'high') || r.unmatched.length || (several && !r.notes.some((x) => x.code === 'ambiguous')) || (lookalike && !r.notes.some((x) => x.code === 'brand_lookalike'))) bad.push(`${q} -> ${r.results[0]?.name} (${r.confidence})`)
    if (exception && !noUse && (r.results[1]?.name !== icon.name || !r.results[1]?.note)) bad.push(`${q}: the named icon does not follow with its note (${r.results[1]?.name})`)
    if (noUse && !r.results[0]?.note) bad.push(`${q}: the named icon has no note`)
    lookups += 1
  }
}
console.log(JSON.stringify({ lookups, bad }))
