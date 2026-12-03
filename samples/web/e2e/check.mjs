// Browser check for the sample, run against `vite preview` (or `vite` dev).
//
//   pnpm --filter icons-solar-sample-web build
//   pnpm --filter icons-solar-sample-web e2e              # starts its own `vite preview` on a free port and stops it
//   BASE=<url> pnpm --filter icons-solar-sample-web e2e   # or check a server that is already running
//
// Drives the system Google Chrome (no browser download). A <use> shadow tree cannot be
// inspected from script, so the sprite checks compare screenshot pixels: ink coverage for
// stroke width, colour counts for color and the duotone secondary colour.
// Screenshots go to $SHOTS (default: the OS temp dir).
// Packs covered: Solar (six styles), Lucide (one style), Heroicons (four styles on three grids: each style must render at its
// design size, 24 / 24 / 20 / 16, when nothing sets a size), Phosphor (six filled weights drawn on a 256 grid and shown at 24 when nothing
// sets a size; no stroke width; the duotone weight's secondary layer at opacity 0.2), Tabler (outline with every icon and a stroke width, filled with
// only the 1,056 icons that have it and a line that says so; brand logos; one shape at half opacity), Bootstrap Icons (one style of filled
// shapes drawn and shown at 16: no stroke, no secondary; outline / -fill twins; names that start with a digit exported with an underscore; brand logos), Material Symbols (six styles of filled shapes
// drawn on a 960 grid whose viewBox starts at 0 -960 and shown at 24: no stroke, no secondary; a -fill style per family; names that start with a digit exported with an underscore).
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import os from 'node:os'
import net from 'node:net'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const SHOTS = process.env.SHOTS ?? path.join(os.tmpdir(), 'icons-sample-web-shots')
fs.mkdirSync(SHOTS, { recursive: true })

// Without BASE: serve samples/web/dist on a port the OS says is free (4173 may be taken), and stop it on exit.
let preview = null
async function startPreview() {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
  if (!fs.existsSync(path.join(root, 'dist', 'index.html'))) throw new Error('samples/web/dist is missing: run the sample build first')
  const port = await new Promise((resolve, reject) => {
    const probe = net.createServer().once('error', reject).listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
  preview = spawn(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  preview.stdout.on('data', (d) => (log += d))
  preview.stderr.on('data', (d) => (log += d))
  const url = `http://127.0.0.1:${port}`
  for (let i = 0; i < 100; i++) {
    if (preview.exitCode !== null) throw new Error(`vite preview exited early:\n${log}`)
    try { if ((await fetch(url)).ok) return url } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`vite preview did not come up on ${url}:\n${log}`)
}
const stopPreview = () => { if (preview && preview.exitCode === null) preview.kill('SIGTERM') }
process.on('exit', stopPreview)
const BASE = process.env.BASE ?? (await startPreview())
console.log(`checking ${BASE}${process.env.BASE ? '' : ' (own preview)'}`)
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`) }

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext({ colorScheme: 'light', viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 })
const errors = []
const page = await ctx.newPage()
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`) })
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))

// decode a PNG buffer in the browser and count ink / specific colours
const decoder = await ctx.newPage()
await decoder.goto('about:blank')
async function analyse(buffer, targets = []) {
  const b64 = buffer.toString('base64')
  return decoder.evaluate(async ({ b64, targets }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode()
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
    const g = c.getContext('2d'); g.drawImage(img, 0, 0)
    const { data } = g.getImageData(0, 0, c.width, c.height)
    const bg = [data[0], data[1], data[2]]
    let ink = 0; const near = targets.map(() => 0)
    for (let i = 0; i < data.length; i += 4) {
      const d = Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2])
      ink += d / 765 // fractional coverage
      targets.forEach((t, k) => { if (Math.abs(data[i] - t[0]) < 40 && Math.abs(data[i + 1] - t[1]) < 40 && Math.abs(data[i + 2] - t[2]) < 40) near[k] += 1 })
    }
    return { ink, near, w: img.width, h: img.height }
  }, { b64, targets })
}

// ---------------- gallery: Solar, all six styles ----------------
const STYLES = ['bold', 'bold-duotone', 'broken', 'line-duotone', 'linear', 'outline']
for (const style of STYLES) {
  await page.goto(`${BASE}/?style=${style}&q=heart`)
  await page.waitForSelector('.cell svg')
  const n = await page.locator('.cell').count()
  const count = (await page.locator('.count').textContent())
  const first = page.locator('.cell').first()
  const box = await first.locator('svg').boundingBox()
  await page.screenshot({ path: `${SHOTS}/gallery-${style}.png` })
  const shot = await first.locator('svg').screenshot()
  const a = await analyse(shot)
  check(`gallery ${style}: renders icons (cells=${n}, ${count.trim()})`, n > 0 && a.ink > 20, `ink=${a.ink.toFixed(0)} box=${box.width}x${box.height}`)
}
// full counts without a query
for (const style of STYLES) {
  await page.goto(`${BASE}/?style=${style}`)
  await page.waitForFunction(() => document.querySelectorAll('.cell').length > 1000)
  const n = await page.locator('.cell').count()
  check(`gallery ${style}: all icons listed`, n === 1692, `cells=${n}`)
}

// ---------------- gallery controls ----------------
const grid = page.locator('.grid')
const MATERIAL_STYLES = ['outlined', 'outlined-fill', 'rounded', 'rounded-fill', 'sharp', 'sharp-fill']
const prop = (loc, expr) => loc.evaluate(new Function('el', `return ${expr}`))
await page.goto(`${BASE}/?style=linear&q=heart`)
await page.waitForSelector('.cell svg')
const firstPath = page.locator('.cell svg path').first()
const strokeBefore = await prop(firstPath, 'getComputedStyle(el).strokeWidth')
const shotBefore = await analyse(await page.locator('.cell svg').first().screenshot())
check('linear default stroke width is 1.5px', strokeBefore === '1.5px', strokeBefore)

await page.locator('input[type=range]').nth(1).fill('3') // stroke
const strokeAfter = await prop(firstPath, 'getComputedStyle(el).strokeWidth')
const shotThick = await analyse(await page.locator('.cell svg').first().screenshot())
check('stroke slider reaches the rendered path (3px)', strokeAfter === '3px', `${strokeAfter}; ink ${shotBefore.ink.toFixed(1)} -> ${shotThick.ink.toFixed(1)}`)
check('thicker stroke paints more ink', shotThick.ink > shotBefore.ink * 1.3)

await page.locator('input[type=color]').first().fill('#16a34a')
const stroke = await prop(firstPath, 'getComputedStyle(el).stroke')
check('color control changes stroke color', stroke === 'rgb(22, 163, 74)', stroke)

await page.locator('input[type=range]').nth(0).fill('64') // size
const w = await prop(page.locator('.cell svg').first(), 'el.getBoundingClientRect().width')
check('size control changes rendered size', w === 64, String(w))
await page.screenshot({ path: `${SHOTS}/gallery-controls-linear.png` })

// duotone secondary
for (const style of ['bold-duotone', 'line-duotone']) {
  await page.goto(`${BASE}/?style=${style}&q=heart`)
  await page.waitForSelector('.cell svg')
  await page.locator('input[type=color]').first().fill('#1d4ed8')
  await page.locator('input[type=color]').nth(1).fill('#f59e0b') // secondary colour
  const sec = page.locator('.cell svg [style*="icon-secondary"]').first()
  const col = await prop(sec, 'getComputedStyle(el).color')
  const opacity = await prop(sec, 'getComputedStyle(el).opacity')
  check(`${style}: secondary color reaches the secondary layer`, col === 'rgb(245, 158, 11)', `${col} opacity ${opacity}`)
  await page.locator('input[aria-label="Secondary opacity"]').fill('1')
  const op2 = await prop(sec, 'getComputedStyle(el).opacity')
  check(`${style}: secondary opacity control`, op2 === '1', op2)
  const shot = await analyse(await page.locator('.cell svg').first().screenshot(), [[245, 158, 11], [29, 78, 216]])
  check(`${style}: both colours visible in the pixels`, shot.near[0] > 30 && shot.near[1] > 30, `amber ${shot.near[0]} blue ${shot.near[1]}`)
  await page.screenshot({ path: `${SHOTS}/gallery-controls-${style}.png` })
}

// search + detail
await page.goto(`${BASE}/?style=linear`)
await page.waitForFunction(() => document.querySelectorAll('.cell').length > 1000)
await page.locator('.search').fill('shopping cart')
await page.waitForFunction(() => document.querySelectorAll('.cell').length < 60)
const names = await page.locator('.cell span').allTextContents()
check('search narrows the grid and ranks by relevance', names.length > 0 && names.some((x) => x.includes('cart')), names.slice(0, 5).join(','))
await page.locator('.cell').first().click()
await page.waitForSelector('.detail pre')
const react = await page.locator('.detail pre').textContent()
check('detail panel shows React snippet', /@iconkit\/icons-solar\/react\/linear/.test(react), react.split('\n')[0])
await page.getByRole('tab', { name: 'Vanilla' }).click()
const vanilla = await page.locator('.detail pre').textContent()
check('detail panel shows vanilla snippet', /toElement\(/.test(vanilla))
await page.getByRole('tab', { name: 'Sprite' }).click()
const spr = await page.locator('.detail pre').textContent()
check('detail panel shows sprite snippet', /<use href="\/sprite\/linear\.svg#solar-/.test(spr), spr.split('\n')[1])
await page.screenshot({ path: `${SHOTS}/gallery-detail.png` })


// ---------------- gallery: Lucide (single style) ----------------
await page.goto(`${BASE}/?pack=lucide&q=heart`)
await page.waitForSelector('.cell svg')
{
  const n = await page.locator('.cell').count()
  const shot = await analyse(await page.locator('.cell').first().locator('svg').screenshot())
  await page.screenshot({ path: `${SHOTS}/gallery-lucide.png` })
  check(`gallery lucide: renders icons (cells=${n})`, n > 0 && shot.ink > 20, `ink=${shot.ink.toFixed(0)}`)
}
await page.goto(`${BASE}/?pack=lucide`)
await page.waitForFunction(() => document.querySelectorAll('.cell').length > 2000)
{
  const n = await page.locator('.cell').count()
  check('gallery lucide: all icons listed', n === 2151, `cells=${n}`)
  check('gallery lucide: no style picker (a single-style pack has no style)', (await page.locator('[aria-label="Style"]').count()) === 0)
  check('gallery lucide: no secondary-color controls (no duotone style)', (await page.locator('[aria-label="Secondary color"], [aria-label="Secondary opacity"]').count()) === 0)
  check('gallery lucide: the URL carries the pack and no style', /\?pack=lucide(&|$)/.test(page.url()) && !/style=/.test(page.url()), page.url())
}
await page.goto(`${BASE}/?pack=lucide&q=heart`)
await page.waitForSelector('.cell svg')
{
  const lucidePath = page.locator('.cell svg path').first()
  const before = await prop(lucidePath, 'getComputedStyle(el).strokeWidth')
  const inkBefore = await analyse(await page.locator('.cell svg').first().screenshot())
  check('lucide default stroke width is 2px', before === '2px', before)
  await page.locator('input[aria-label="Stroke width"]').fill('3')
  const after = await prop(lucidePath, 'getComputedStyle(el).strokeWidth')
  const inkAfter = await analyse(await page.locator('.cell svg').first().screenshot())
  check('lucide stroke slider reaches the rendered path (3px)', after === '3px', `${after}; ink ${inkBefore.ink.toFixed(1)} -> ${inkAfter.ink.toFixed(1)}`)
  check('lucide thicker stroke paints more ink', inkAfter.ink > inkBefore.ink * 1.15)
  await page.locator('input[type=color]').first().fill('#16a34a')
  check('lucide color control changes stroke color', (await prop(lucidePath, 'getComputedStyle(el).stroke')) === 'rgb(22, 163, 74)')
  await page.locator('input[type=range]').nth(0).fill('64')
  check('lucide size control changes rendered size', (await prop(page.locator('.cell svg').first(), 'el.getBoundingClientRect().width')) === 64)
  await page.getByRole('button', { name: 'Reset' }).click()
  check('lucide reset returns to the pack default stroke (2)', (await prop(lucidePath, 'getComputedStyle(el).strokeWidth')) === '2px')
}
// filled-and-stroked shapes: Lucide's tag has a dot that is both
await page.goto(`${BASE}/?pack=lucide&q=tag&icon=tag`)
await page.waitForSelector('.detail pre')
{
  const dot = page.locator('.cell[title="tag"] svg circle').first()
  const [fill, stroke] = [await prop(dot, 'getComputedStyle(el).fill'), await prop(dot, 'getComputedStyle(el).stroke')]
  check('lucide: a filled-and-stroked shape paints both (tag dot)', fill !== 'none' && stroke !== 'none' && fill === stroke, `fill ${fill} stroke ${stroke}`)
  const react = await page.locator('.detail pre').textContent()
  check('lucide detail: React snippet has no style segment and an Icon suffix', /import \{ TagIcon \} from '@iconkit\/icons-lucide\/react\/icons'/.test(react) && !/regular/.test(react), react.split('\n')[0])
  await page.getByRole('tab', { name: 'Vanilla' }).click()
  const vanilla = await page.locator('.detail pre').textContent()
  check('lucide detail: vanilla snippet', /import tagIcon from '@iconkit\/icons-lucide\/icons\/tag'/.test(vanilla), vanilla.split('\n')[0])
  await page.getByRole('tab', { name: 'Sprite' }).click()
  const spr = await page.locator('.detail pre').textContent()
  check('lucide detail: sprite snippet', /<use href="\/sprite\.svg#lucide-tag" \/>/.test(spr), spr.split('\n')[1])
  const meta = await page.locator('.detail .meta').textContent()
  check('lucide detail: meta shows pack and category, no style', /^Lucide · /.test(meta) && meta.split('·').length === 2, meta)
  await page.screenshot({ path: `${SHOTS}/gallery-lucide-detail.png` })
}
// search by former name and by secondary category, through the catalog
await page.goto(`${BASE}/?pack=lucide`)
await page.waitForFunction(() => document.querySelectorAll('.cell').length > 2000)
await page.locator('.search').fill('alert-circle')
await page.waitForFunction(() => document.querySelectorAll('.cell').length < 40)
check('lucide search finds an icon by its former name', (await page.locator('.cell span').allTextContents()).includes('circle-exclamation-point'))

// search ranking: exact name, name prefix, whole word of the name, other name part, then tags / aliases / former names
{
  const resultsOf = async (pack, query) => {
    await page.goto(`${BASE}/?pack=${pack}`)
    await page.waitForFunction(() => document.querySelectorAll('.cell').length > 1000)
    await page.locator('.search').fill(query)
    await page.waitForFunction((q) => document.querySelector('.search').value === q, query)
    await page.waitForTimeout(400) // the grid follows the deferred query
    return page.locator('.cell span').allTextContents()
  }
  const sorted = (a) => a.every((x, i) => i === 0 || a[i - 1] < x)
  const lucideMap = await resultsOf('lucide', 'map')
  check('search ranking: lucide "map" lists map first, then map-*', lucideMap[0] === 'map' && lucideMap.slice(1, 4).every((n) => n.startsWith('map-')), lucideMap.slice(0, 5).join(','))
  const prefixEnd = lucideMap.findIndex((n) => !n.startsWith('map'))
  check('search ranking: lucide "map" puts names that start with it before everything else, alphabetically', prefixEnd > 3 && sorted(lucideMap.slice(0, prefixEnd)), `prefix names=${prefixEnd}`)
  check('search ranking: lucide "map" no longer lists basketball (a use case, not a tag, mentioned maps)', !lucideMap.includes('basketball'), `${lucideMap.length} results`)
  const firstTag = lucideMap.findIndex((n) => !n.includes('map'))
  check('search ranking: lucide "map" lists every name match (17) before the tag matches', firstTag === 17 && lucideMap.slice(firstTag).every((n) => !n.includes('map')), `names=${firstTag} total=${lucideMap.length}: ${lucideMap.slice(firstTag, firstTag + 3).join(',')}`)
  for (const pack of ['lucide', 'solar']) {
    const heart = await resultsOf(pack, 'heart')
    const firstOther = heart.findIndex((n) => !n.startsWith('heart'))
    check(`search ranking: ${pack} "heart" starts with heart, then heart-*, alphabetical`, heart[0] === 'heart' && firstOther > 1 && sorted(heart.slice(0, firstOther)), heart.slice(0, 5).join(','))
    const upToTag = heart.findIndex((n) => !n.includes('heart'))
    check(`search ranking: ${pack} "heart" lists every name match before tag matches`, upToTag === -1 || heart.slice(upToTag).every((n) => !n.includes('heart')), `names=${upToTag} total=${heart.length}`)
  }
  const former = await resultsOf('lucide', 'alert-circle')
  check('search ranking: old name "alert-circle" finds circle-exclamation-point', former.includes('circle-exclamation-point'), former.slice(0, 5).join(','))
  const none = await resultsOf('lucide', 'zzqxv')
  check('search ranking: a query with no results shows none and says so', none.length === 0 && (await page.locator('.status').textContent()).includes('zzqxv'))
}

// ---------------- gallery: Heroicons (four styles on three grids) ----------------
const HERO_STYLES = { outline: 24, solid: 24, mini: 20, micro: 16 }
for (const [style, size] of Object.entries(HERO_STYLES)) {
  await page.goto(`${BASE}/?pack=heroicons&style=${style}`)
  await page.waitForFunction(() => document.querySelectorAll('.cell').length > 300)
  const n = await page.locator('.cell').count()
  check(`gallery heroicons ${style}: all 316 icons listed`, n === 316, `cells=${n}`)
  // each style is shown at its design size when nothing sets a size: the attribute the package writes, and the rendered box
  const attr = await page.locator('.cell svg').evaluateAll((els) => [...new Set(els.map((e) => `${e.getAttribute('width')}x${e.getAttribute('height')} ${e.getAttribute('viewBox')}`))])
  check(`gallery heroicons ${style}: default size is the design size ${size} on every icon`, attr.length === 1 && attr[0] === `${size}x${size} 0 0 ${size} ${size}`, attr.join(' | '))
  const box = await page.locator('.cell svg').first().boundingBox()
  check(`gallery heroicons ${style}: rendered box is ${size} x ${size}`, box.width === size && box.height === size, `${box.width}x${box.height}`)
  check(`gallery heroicons ${style}: the size control says "design"`, /design/.test(await page.locator('.controls output').first().textContent()))
  await page.screenshot({ path: `${SHOTS}/gallery-heroicons-${style}.png` })
}
// look of each style: stroked outline, filled others (computed paint of the first path)
for (const [style, stroked] of [['outline', true], ['solid', false], ['mini', false], ['micro', false]]) {
  await page.goto(`${BASE}/?pack=heroicons&style=${style}&q=heart`)
  await page.waitForSelector('.cell svg path')
  const [fill, stroke] = [await prop(page.locator('.cell svg path').first(), 'getComputedStyle(el).fill'), await prop(page.locator('.cell svg path').first(), 'getComputedStyle(el).stroke')]
  const ink = await analyse(await page.locator('.cell svg').first().screenshot())
  check(`gallery heroicons ${style}: ${stroked ? 'stroked' : 'filled'}`, stroked ? fill === 'none' && stroke !== 'none' : fill !== 'none' && stroke === 'none', `fill ${fill} stroke ${stroke} ink ${ink.ink.toFixed(1)}`)
  check(`gallery heroicons ${style}: the stroke control is ${stroked ? 'enabled' : 'disabled'}`, (await page.locator('input[aria-label="Stroke width"]').isDisabled()) === !stroked)
}
// stroke width reaches outline only
{
  await page.goto(`${BASE}/?pack=heroicons&style=outline&q=heart`)
  await page.waitForSelector('.cell svg path')
  const path = page.locator('.cell svg path').first()
  const before = await analyse(await page.locator('.cell svg').first().screenshot())
  check('heroicons outline: default stroke width is 1.5px', (await prop(path, 'getComputedStyle(el).strokeWidth')) === '1.5px')
  await page.locator('input[aria-label="Stroke width"]').fill('3')
  const after = await analyse(await page.locator('.cell svg').first().screenshot())
  check('heroicons outline: the stroke slider reaches the path (3px) and paints more ink', (await prop(path, 'getComputedStyle(el).strokeWidth')) === '3px' && after.ink > before.ink * 1.2, `ink ${before.ink.toFixed(1)} -> ${after.ink.toFixed(1)}`)
  await page.locator('input[type=color]').first().fill('#16a34a')
  check('heroicons outline: the color control changes the stroke', (await prop(path, 'getComputedStyle(el).stroke')) === 'rgb(22, 163, 74)')
}
// design size on / off, and Reset
{
  await page.goto(`${BASE}/?pack=heroicons&style=mini&q=heart`)
  await page.waitForSelector('.cell svg')
  const width = () => prop(page.locator('.cell svg').first(), 'el.getBoundingClientRect().width')
  check('heroicons mini: design size is on by default (20)', (await page.locator('input[aria-label="Design size"]').isChecked()) && (await width()) === 20)
  await page.locator('input[aria-label="Size"]').fill('48')
  check('heroicons mini: moving the size slider leaves design size and renders 48', !(await page.locator('input[aria-label="Design size"]').isChecked()) && (await width()) === 48)
  await page.locator('input[aria-label="Design size"]').check()
  check('heroicons mini: design size back on renders 20 again', (await width()) === 20)
  await page.locator('input[aria-label="Size"]').fill('32')
  await page.getByRole('button', { name: 'Reset' }).click()
  check('heroicons mini: Reset returns to the design size', (await width()) === 20 && (await page.locator('input[aria-label="Design size"]').isChecked()))
  // Solar and Lucide have no such control and keep their 32 px start
  await page.goto(`${BASE}/?pack=solar&style=linear&q=heart`)
  await page.waitForSelector('.cell svg')
  check('solar: no design-size control, starts at 32', (await page.locator('input[aria-label="Design size"]').count()) === 0 && (await prop(page.locator('.cell svg').first(), 'el.getBoundingClientRect().width')) === 32)
}
// detail panel: snippets in the shape of the pack, at the style's size
for (const [style, size] of [['mini', 20], ['micro', 16], ['outline', 24]]) {
  await page.goto(`${BASE}/?pack=heroicons&style=${style}&q=cog-6-tooth&icon=cog-6-tooth`)
  await page.waitForSelector('.detail pre')
  const S = style[0].toUpperCase() + style.slice(1)
  const react = await page.locator('.detail pre').textContent()
  check(`heroicons detail (${style}): React snippet imports the style barrel and passes no size`, react.startsWith(`import { Cog6Tooth${S} } from '@iconkit/icons-heroicons/react/${style}'`) && !/size=/.test(react), react.replace(/\n/g, ' | '))
  await page.getByRole('tab', { name: 'Vanilla' }).click()
  const vanilla = await page.locator('.detail pre').textContent()
  check(`heroicons detail (${style}): vanilla snippet`, vanilla.includes(`import cog6Tooth${S} from '@iconkit/icons-heroicons/${style}/cog-6-tooth'`) && !/size:/.test(vanilla), vanilla.split('\n')[0])
  await page.getByRole('tab', { name: 'Sprite' }).click()
  const spr = await page.locator('.detail pre').textContent()
  check(`heroicons detail (${style}): sprite snippet at ${size}`, spr.includes(`<svg width="${size}" height="${size}"`) && spr.includes(`#heroicons-cog-6-tooth-${style}`), spr.split('\n')[0])
  const meta = await page.locator('.detail .meta').textContent()
  check(`heroicons detail (${style}): meta names the style and its design size`, meta.includes(`Heroicons`) && meta.includes(` · ${style}`) && meta.includes(`design size ${size}`), meta)
  const dsize = await prop(page.locator('.detail .sizes svg[data-design]'), 'el.getBoundingClientRect().width')
  check(`heroicons detail (${style}): the design-size specimen is ${size}`, dsize === size, String(dsize))
}
await page.goto(`${BASE}/?pack=heroicons&style=mini&q=heart&icon=heart`)
await page.waitForSelector('.detail pre')
await page.locator('input[aria-label="Size"]').fill('40')
check('heroicons detail: a size you set shows up in the React snippet', /size=\{40\}/.test(await page.locator('.detail pre').textContent()))
await page.screenshot({ path: `${SHOTS}/gallery-heroicons-detail.png` })
// former names are searchable, and the replaced icons exist
await page.goto(`${BASE}/?pack=heroicons`)
await page.waitForFunction(() => document.querySelectorAll('.cell').length > 300)
await page.locator('.search').fill('arrow-small-down')
await page.waitForFunction(() => document.querySelectorAll('.cell').length < 10)
check('heroicons search finds an icon by its former upstream name', (await page.locator('.cell span').allTextContents()).includes('arrow-down'), (await page.locator('.cell span').allTextContents()).join(','))
await page.locator('.search').fill('cog')
await page.waitForFunction(() => document.querySelectorAll('.cell').length < 20)
{
  const names = await page.locator('.cell span').allTextContents()
  check('heroicons search ranks cog first, then cog-*', names[0] === 'cog' && names.slice(1, 3).every((n) => n.startsWith('cog-')), names.slice(0, 4).join(','))
}

// ---------------- gallery: Phosphor (six weights drawn on 256, shown at 24; no stroke; duotone secondary at 0.2) ----------------
const PHOSPHOR_STYLES = ['thin', 'light', 'regular', 'bold', 'fill', 'duotone']
for (const style of PHOSPHOR_STYLES) {
  await page.goto(`${BASE}/?pack=phosphor&style=${style}`)
  await page.waitForFunction(() => document.querySelectorAll('.cell').length > 1000)
  const n = await page.locator('.cell').count()
  check(`gallery phosphor ${style}: all 1512 icons listed`, n === 1512, `cells=${n}`)
  const attr = await page.locator('.cell svg').evaluateAll((els) => [...new Set(els.map((e) => `${e.getAttribute('width')}x${e.getAttribute('height')} ${e.getAttribute('viewBox')}`))])
  check(`gallery phosphor ${style}: default size is 24 on the 256 grid on every icon`, attr.length === 1 && attr[0] === '24x24 0 0 256 256', attr.join(' | '))
  const box = await page.locator('.cell svg').first().boundingBox()
  check(`gallery phosphor ${style}: rendered box is 24 x 24`, box.width === 24 && box.height === 24, `${box.width}x${box.height}`)
  check(`gallery phosphor ${style}: the size control says "design"`, /design/.test(await page.locator('.controls output').first().textContent()))
  check(`gallery phosphor ${style}: there is no stroke control (no stroke width in this pack)`, (await page.locator('input[aria-label="Stroke width"]').count()) === 0)
  await page.screenshot({ path: `${SHOTS}/gallery-phosphor-${style}.png` })
}
{
  // the weights get thicker: ink of the same icon at the same size grows thin < light < regular < bold, and fill is the heaviest
  const ink = {}
  for (const style of ['thin', 'light', 'regular', 'bold', 'fill']) {
    await page.goto(`${BASE}/?pack=phosphor&style=${style}&q=heart`)
    await page.waitForSelector('.cell svg')
    await page.locator('input[aria-label="Size"]').fill('64')
    ink[style] = (await analyse(await page.locator('.cell svg').first().screenshot())).ink
  }
  check('phosphor weights: thin < light < regular < bold < fill in ink at 64', ink.thin < ink.light && ink.light < ink.regular && ink.regular < ink.bold && ink.bold < ink.fill, JSON.stringify(Object.fromEntries(Object.entries(ink).map(([k, v]) => [k, Math.round(v)]))))
}
{
  // a weight is filled outlines: fill paint on the path, no stroke, and the colour control reaches it
  await page.goto(`${BASE}/?pack=phosphor&style=regular&q=heart`)
  await page.waitForSelector('.cell svg')
  const path = page.locator('.cell svg path').first()
  check('phosphor regular: the path is filled, not stroked', (await prop(path, 'getComputedStyle(el).stroke')) === 'none' && (await prop(path, 'getComputedStyle(el).fill')) !== 'none')
  await page.locator('input[type=color]').first().fill('#16a34a')
  check('phosphor regular: the color control changes the fill', (await prop(path, 'getComputedStyle(el).fill')) === 'rgb(22, 163, 74)')
  check('phosphor regular: the secondary controls are greyed out (only duotone has a secondary layer)', await page.locator('input[aria-label="Secondary color"]').isDisabled())
  await page.locator('input[aria-label="Size"]').fill('48')
  await page.locator('input[aria-label="Design size"]').check()
  check('phosphor: design size back on renders 24 again', (await prop(page.locator('.cell svg').first(), 'el.getBoundingClientRect().width')) === 24)
}
{
  // duotone: secondary colour and opacity (default 0.2) reach the secondary layer; the two icons with no secondary layer have none
  await page.goto(`${BASE}/?pack=phosphor&style=duotone&q=heart`)
  await page.waitForSelector('.cell svg')
  await page.locator('input[type=color]').first().fill('#1d4ed8')
  const sec = page.locator('.cell svg [style*="icon-secondary"]').first()
  check('phosphor duotone: default secondary opacity is 0.2', (await prop(sec, 'getComputedStyle(el).opacity')) === '0.2', await prop(sec, 'getComputedStyle(el).opacity'))
  check('phosphor duotone: the secondary control shows 0.2', (await page.locator('input[aria-label="Secondary opacity"]').inputValue()) === '0.2')
  await page.locator('input[type=color]').nth(1).fill('#f59e0b')
  const col = await prop(sec, 'getComputedStyle(el).color')
  check('phosphor duotone: secondary color reaches the secondary layer', col === 'rgb(245, 158, 11)', col)
  await page.locator('input[aria-label="Secondary opacity"]').fill('1')
  check('phosphor duotone: secondary opacity control', (await prop(sec, 'getComputedStyle(el).opacity')) === '1')
  const first = page.locator('.cell svg path').nth(1)
  check('phosphor duotone: the primary layer keeps the color control', (await prop(first, 'getComputedStyle(el).fill')) === 'rgb(29, 78, 216)', await prop(first, 'getComputedStyle(el).fill'))
  const ink = await analyse(await page.locator('.cell svg').first().screenshot(), [[245, 158, 11], [29, 78, 216]])
  check('phosphor duotone: both colours paint', ink.near[0] > 3 && ink.near[1] > 3, `amber ${ink.near[0]} blue ${ink.near[1]}`)
  await page.screenshot({ path: `${SHOTS}/gallery-phosphor-duotone-controls.png` })
  await page.locator('button:has-text("Reset")').click()
  check('phosphor duotone: Reset returns the secondary opacity to 0.2', (await page.locator('input[aria-label="Secondary opacity"]').inputValue()) === '0.2')
  for (const name of ['cell-signal-none', 'wifi-none']) {
    await page.goto(`${BASE}/?pack=phosphor&style=duotone&q=${name}`)
    await page.waitForSelector('.cell svg')
    const cells = await page.locator('.cell').evaluateAll((els) => els.map((e) => [e.querySelector('span').textContent, e.querySelectorAll('[style*="icon-secondary"]').length]))
    const mine = cells.find(([label]) => label === name)
    check(`phosphor duotone: ${name} has no secondary layer`, mine !== undefined && mine[1] === 0, JSON.stringify(cells))
  }
}
{
  // detail panel: snippets in the shape of the pack, no size (24 is the default), no stroke, the secondary options
  await page.goto(`${BASE}/?pack=phosphor&style=duotone&q=shopping-cart&icon=shopping-cart`)
  await page.waitForSelector('.detail pre')
  const react = await page.locator('.detail pre').textContent()
  check('phosphor detail: React snippet imports the weight barrel and passes no size', react.startsWith("import { ShoppingCartDuotone } from '@iconkit/icons-phosphor/react/duotone'") && !/size=|strokeWidth/.test(react), react.replace(/\n/g, ' | '))
  await page.locator('input[aria-label="Secondary opacity"]').fill('0.6')
  check('phosphor detail: a secondary opacity you set shows up in the React snippet', /secondaryOpacity=\{0\.6\}/.test(await page.locator('.detail pre').textContent()))
  await page.locator('.tabs button', { hasText: 'Vanilla' }).click()
  const vanilla = await page.locator('.detail pre').textContent()
  check('phosphor detail: vanilla snippet', vanilla.includes("import shoppingCartDuotone from '@iconkit/icons-phosphor/duotone/shopping-cart'") && !/size:|strokeWidth/.test(vanilla) && /secondaryOpacity: 0\.6/.test(vanilla), vanilla.split('\n')[0])
  await page.locator('.tabs button', { hasText: 'Sprite' }).click()
  const spr = await page.locator('.detail pre').textContent()
  check('phosphor detail: sprite snippet at 24', spr.includes('<svg width="24" height="24"') && spr.includes('#phosphor-shopping-cart-duotone') && spr.includes('--icon-secondary-opacity: 0.6') && !spr.includes('stroke-width'), spr.split('\n')[0])
  const meta = await page.locator('.detail .meta').textContent()
  check('phosphor detail: meta names the weight and the default size 24', meta.includes('Phosphor') && meta.includes(' · duotone') && meta.includes('design size 24'), meta)
  const dsize = await page.locator('.detail [data-design]').evaluate((e) => e.getBoundingClientRect().width)
  check('phosphor detail: the default-size specimen is 24', dsize === 24, String(dsize))
  await page.screenshot({ path: `${SHOTS}/gallery-phosphor-detail.png` })
}
{
  // search: a former upstream name, a brand logo, a category word
  await page.goto(`${BASE}/?pack=phosphor`)
  await page.waitForFunction(() => document.querySelectorAll('.cell').length > 1000)
  await page.locator('.search').fill('pedestrian')
  await page.waitForFunction(() => document.querySelectorAll('.cell').length < 10)
  check('phosphor search finds an icon by its former upstream name', (await page.locator('.cell span').allTextContents()).includes('person'), (await page.locator('.cell span').allTextContents()).join(','))
  await page.locator('.search').fill('github')
  await page.waitForFunction(() => document.querySelectorAll('.cell').length < 10)
  check('phosphor search finds a brand logo first', (await page.locator('.cell span').first().textContent()) === 'github-logo')
  await page.locator('.search').fill('brands')
  await page.waitForFunction(() => document.querySelectorAll('.cell').length < 100)
  check('phosphor search by the category "brands" lists the 78 logos', (await page.locator('.cell').count()) === 78, String(await page.locator('.cell').count()))
}

// ---------------- gallery: Tabler (outline 5525 with stroke 2, filled 1056 of them) ----------------
{
  await page.goto(`${BASE}/?pack=tabler&style=outline`)
  await page.waitForFunction(() => document.querySelectorAll('.cell').length > 5000)
  check('gallery tabler outline: all 5525 icons listed', (await page.locator('.cell').count()) === 5525, String(await page.locator('.cell').count()))
  check('gallery tabler outline: no coverage line (every icon exists)', (await page.locator('[data-testid=coverage]').count()) === 0)
  check('gallery tabler outline: styles are outline and filled, outline first', JSON.stringify(await page.locator('[aria-label="Style"] button').allTextContents()) === JSON.stringify(['outline', 'filled']) && (await page.locator('[aria-label="Style"] button.on').textContent()) === 'outline')
  check('gallery tabler outline: the stroke control is on, default 2', (await page.locator('input[aria-label="Stroke width"]').isEnabled()) && (await page.locator('input[aria-label="Stroke width"]').inputValue()) === '2')
  check('gallery tabler outline: strokes render at 2px', (await prop(page.locator('.cell svg path').first(), 'getComputedStyle(el).strokeWidth')) === '2px', await prop(page.locator('.cell svg path').first(), 'getComputedStyle(el).strokeWidth'))
  await page.locator('input[aria-label="Stroke width"]').fill('3')
  check('gallery tabler outline: the stroke control changes the rendered stroke width', (await prop(page.locator('.cell svg path').first(), 'getComputedStyle(el).strokeWidth')) === '3px')
  await page.screenshot({ path: `${SHOTS}/gallery-tabler-outline.png` })
  await page.locator('[aria-label="Style"] button', { hasText: 'filled' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.cell').length === 1056)
  check('gallery tabler filled: shows only the 1056 icons that have it', (await page.locator('.cell').count()) === 1056, String(await page.locator('.cell').count()))
  const cov = await page.locator('[data-testid=coverage]').textContent()
  check('gallery tabler filled: says how many icons have the style', /1056 of the 5525 icons/.test(cov), cov)
  check('gallery tabler filled: the count line says 1056 of 5525', (await page.locator('.count').textContent()) === '1056 of 5525', await page.locator('.count').textContent())
  check('gallery tabler filled: the stroke control is greyed out (filled has no stroke)', await page.locator('input[aria-label="Stroke width"]').isDisabled())
  const fp = page.locator('.cell svg path').first()
  check('gallery tabler filled: the path is filled, not stroked', (await prop(fp, 'getComputedStyle(el).fill')) !== 'none' && (await prop(fp, 'getComputedStyle(el).stroke')) === 'none')
  await page.screenshot({ path: `${SHOTS}/gallery-tabler-filled.png` })
  await page.locator('.search').fill('abacus')
  await page.waitForFunction(() => document.querySelectorAll('.cell').length < 10)
  check('gallery tabler filled: an icon without a filled form is not listed (abacus)', !(await page.locator('.cell span').allTextContents()).includes('abacus'), (await page.locator('.cell span').allTextContents()).join(','))
  await page.goto(`${BASE}/?pack=tabler&style=outline&q=abacus`)
  await page.waitForFunction(() => document.querySelectorAll('.cell').length > 0 && document.querySelectorAll('.cell').length < 10)
  check('gallery tabler outline: the same icon is listed in outline', (await page.locator('.cell span').allTextContents()).includes('abacus'))
  // detail: filled React snippet, and the sprite snippet's symbol id
  await page.goto(`${BASE}/?pack=tabler&style=filled&q=heart&icon=heart`)
  await page.waitForSelector('.detail pre')
  const react = await page.locator('.detail pre').first().textContent()
  check('tabler detail: React snippet imports the filled barrel', react.startsWith("import { HeartFilled } from '@iconkit/icons-tabler/react/filled'"), react)
  await page.locator('.tabs button', { hasText: 'Sprite' }).click()
  const detail = await page.locator('.detail pre').textContent()
  check('tabler detail: the sprite snippet names the filled symbol and passes no stroke', detail.includes('#tabler-heart-filled') && detail.includes('/sprite/filled.svg') && !detail.includes('stroke-width'), detail.split('\n').join(' | '))
  // search: brand logos and a former name
  await page.goto(`${BASE}/?pack=tabler&style=outline`)
  await page.waitForFunction(() => document.querySelectorAll('.cell').length > 5000)
  await page.locator('.search').fill('github')
  await page.waitForFunction(() => document.querySelector('.cell span')?.textContent === 'brand-github')
  check('tabler search: "github" lists the brand logo first', (await page.locator('.cell span').first().textContent()) === 'brand-github')
  await page.locator('.search').fill('brands')
  await page.waitForFunction(() => document.querySelectorAll('.cell').length < 500)
  check('tabler search: the category "brands" lists the 378 logos', (await page.locator('.cell').count()) === 378, String(await page.locator('.cell').count()))
}

// ---------------- gallery: Bootstrap Icons (one style, 2078 icons, drawn and shown at 16) ----------------
{
  await page.goto(`${BASE}/?pack=bootstrap`)
  await page.waitForFunction(() => document.querySelectorAll('.cell').length > 2000)
  check('gallery bootstrap: all 2078 icons listed', (await page.locator('.cell').count()) === 2078, String(await page.locator('.cell').count()))
  check('gallery bootstrap: heading follows the pack', (await page.locator('h1').textContent()) === 'Bootstrap Icons', await page.locator('h1').textContent())
  check('gallery bootstrap: one style, so no style picker; no stroke control; no secondary controls', (await page.locator('[aria-label="Style"]').count()) === 0 && (await page.locator('input[aria-label="Stroke width"]').count()) === 0 && (await page.locator('[aria-label="Secondary color"]').count()) === 0)
  const w = await prop(page.locator('.cell svg').first(), 'el.getBoundingClientRect().width')
  check('gallery bootstrap: opens at the default size 16 (design size)', w === 16 && (await page.locator('.grid.design').count()) === 1, String(w))
  check('gallery bootstrap: the size control says design (16)', (await page.locator('.controls output').first().textContent()) === 'design (16)', await page.locator('.controls output').first().textContent())
  const fp = page.locator('.cell svg path').first()
  check('gallery bootstrap: shapes are filled, not stroked', (await prop(fp, 'getComputedStyle(el).fill')) !== 'none' && (await prop(fp, 'getComputedStyle(el).stroke')) === 'none')
  check('gallery bootstrap: the licence line names MIT, the trademarks and the twins', /MIT/.test(await page.locator('.license').textContent()) && /trademarks of their owners/.test(await page.locator('.license').textContent()) && /-fill twin/.test(await page.locator('.license').textContent()))
  await page.screenshot({ path: `${SHOTS}/gallery-bootstrap.png` })
  await page.locator('input[aria-label="Design size"]').uncheck()
  check('gallery bootstrap: unchecking Design size shows the icons at 32', (await prop(page.locator('.cell svg').first(), 'el.getBoundingClientRect().width')) === 32)
  await page.locator('input[aria-label="Design size"]').check()
  // a digit-leading name: found by search, and the snippets spell the export with an underscore while path and symbol id keep the name
  await page.goto(`${BASE}/?pack=bootstrap&q=0-circle&icon=0-circle`)
  await page.waitForSelector('.detail pre')
  const names = await page.locator('.cell span').allTextContents()
  check('bootstrap search: "0-circle" lists the icon (and its twin)', names.includes('0-circle') && names.includes('0-circle-fill'), names.join(','))
  const react = await page.locator('.detail pre').textContent()
  check('bootstrap detail: React snippet exports _0CircleIcon from the barrel and passes no size or stroke', react.startsWith("import { _0CircleIcon } from '@iconkit/icons-bootstrap/react/icons'") && react.includes('<_0CircleIcon color="#e11d48" />') && !/size=|strokeWidth/.test(react), react.replace(/\n/g, ' | '))
  await page.locator('.tabs button', { hasText: 'Vanilla' }).click()
  const vanilla = await page.locator('.detail pre').textContent()
  check('bootstrap detail: vanilla snippet imports the deep path with the plain name and an underscore identifier', vanilla.includes("import _0CircleIcon from '@iconkit/icons-bootstrap/icons/0-circle'") && vanilla.includes("toElement(_0CircleIcon, { color: '#e11d48' })") && !/size:|strokeWidth/.test(vanilla), vanilla.split('\n')[0])
  await page.locator('.tabs button', { hasText: 'Sprite' }).click()
  const spr = await page.locator('.detail pre').textContent()
  check('bootstrap detail: sprite snippet at 16 with the plain symbol id', spr.includes('<svg width="16" height="16"') && spr.includes('/sprite.svg#bootstrap-0-circle') && !spr.includes('stroke-width'), spr.split('\n')[0])
  const meta = await page.locator('.detail .meta').textContent()
  check('bootstrap detail: meta names the pack and the design size 16', meta.includes('Bootstrap Icons') && meta.includes('design size 16') && !meta.includes(' · regular'), meta)
  const dsize = await page.locator('.detail [data-design]').evaluate((e) => e.getBoundingClientRect().width)
  check('bootstrap detail: the default-size specimen is 16', dsize === 16, String(dsize))
  await page.screenshot({ path: `${SHOTS}/gallery-bootstrap-detail.png` })
  await page.goto(`${BASE}/?pack=bootstrap&q=heart-fill&icon=heart-fill`)
  await page.waitForSelector('.detail pre')
  const rf = await page.locator('.detail pre').textContent()
  check('bootstrap detail: heart-fill is HeartFillIcon (the twin is an icon of its own)', rf.startsWith("import { HeartFillIcon } from '@iconkit/icons-bootstrap/react/icons'"), rf.split('\n')[0])
  // tuning: the colour reaches the icons, a size you set shows up in the snippet
  await page.locator('input[aria-label="Size"]').fill('48')
  check('bootstrap detail: a size you set shows up in the React snippet', /<HeartFillIcon size=\{48\}/.test(await page.locator('.detail pre').textContent()), await page.locator('.detail pre').textContent())
  // search: brand logo, category word, former name
  await page.goto(`${BASE}/?pack=bootstrap`)
  await page.waitForFunction(() => document.querySelectorAll('.cell').length > 2000)
  await page.locator('.search').fill('github')
  await page.waitForFunction(() => document.querySelectorAll('.cell').length < 10)
  check('bootstrap search: "github" lists the brand logo first', (await page.locator('.cell span').first().textContent()) === 'github', (await page.locator('.cell span').allTextContents()).join(','))
  await page.locator('.search').fill('brands')
  await page.waitForFunction(() => document.querySelectorAll('.cell').length < 200)
  check('bootstrap search: the category "brands" lists the 85 logos', (await page.locator('.cell').count()) === 85, String(await page.locator('.cell').count()))
  await page.locator('.search').fill('mortorboard')
  await page.waitForFunction(() => document.querySelectorAll('.cell').length < 10)
  check('bootstrap search finds an icon by its former upstream name', (await page.locator('.cell span').allTextContents()).includes('mortarboard'), (await page.locator('.cell span').allTextContents()).join(','))
}

// ---------------- gallery: Material Symbols (six styles, 3945 icons each, drawn on a 960 grid with the viewBox 0 -960 and shown at 24) ----------------
{
  await page.goto(`${BASE}/?pack=material`)
  await page.waitForFunction(() => document.querySelectorAll('.cell').length > 3900)
  check('gallery material: all 3945 icons listed in the default style (outlined)', (await page.locator('.cell').count()) === 3945 && (await page.locator('[aria-label="Style"] button.on').textContent()) === 'outlined', String(await page.locator('.cell').count()))
  check('gallery material: the six styles, outlined first', JSON.stringify(await page.locator('[aria-label="Style"] button').allTextContents()) === JSON.stringify(MATERIAL_STYLES), JSON.stringify(await page.locator('[aria-label="Style"] button').allTextContents()))
  check('gallery material: heading follows the pack; no stroke control; no secondary controls', (await page.locator('h1').textContent()) === 'Material Symbols' && (await page.locator('input[aria-label="Stroke width"]').count()) === 0 && (await page.locator('[aria-label="Secondary color"]').count()) === 0, await page.locator('h1').textContent())
  const w = await prop(page.locator('.cell svg').first(), 'el.getBoundingClientRect().width')
  check('gallery material: opens at the default size 24 (design size)', w === 24 && (await page.locator('.grid.design').count()) === 1, String(w))
  const box = await page.locator('.cell svg').first().getAttribute('viewBox')
  check('gallery material: the viewBox starts at the origin 0 -960 (coordinates are the source\'s)', box === '0 -960 960 960', box)
  const fp = page.locator('.cell svg path').first()
  check('gallery material: shapes are filled, not stroked', (await prop(fp, 'getComputedStyle(el).fill')) !== 'none' && (await prop(fp, 'getComputedStyle(el).stroke')) === 'none')
  const ink = await page.locator('.cell').first().screenshot()
  check('gallery material: the first icon paints (the origin is applied, nothing is cut off)', (await analyse(ink)).ink > 20, String((await analyse(ink)).ink))
  check('gallery material: the licence line names Apache-2.0, Google, and the -fill style for selected states', /Apache-2\.0/.test(await page.locator('.license').textContent()) && /Google/.test(await page.locator('.license').textContent()) && /-fill style of a family is for selected states/.test(await page.locator('.license').textContent()))
  await page.screenshot({ path: `${SHOTS}/gallery-material.png` })
  // a -fill style: every icon is there too, and the same icon paints more
  await page.locator('[aria-label="Style"] button', { hasText: /^rounded-fill$/ }).click()
  await page.waitForFunction(() => document.querySelector('[aria-label="Style"] button.on')?.textContent === 'rounded-fill' && document.querySelectorAll('.cell').length > 3900)
  await page.waitForTimeout(300)
  check('gallery material: rounded-fill lists all 3945 icons at 24', (await page.locator('.cell').count()) === 3945 && (await prop(page.locator('.cell svg').first(), 'el.getBoundingClientRect().width')) === 24, String(await page.locator('.cell').count()))
  // a digit-leading name: found by search, and the snippets spell the export with an underscore while path and symbol id keep the name
  await page.goto(`${BASE}/?pack=material&style=outlined-fill&q=3d-rotation&icon=3d-rotation`)
  await page.waitForSelector('.detail pre')
  const names = await page.locator('.cell span').allTextContents()
  check('material search: "3d-rotation" lists the digit-leading icon', names.includes('3d-rotation'), names.join(','))
  const react = await page.locator('.detail pre').textContent()
  check('material detail: React snippet exports _3dRotationOutlinedFill from the -fill barrel and passes no size or stroke', react.startsWith("import { _3dRotationOutlinedFill } from '@iconkit/icons-material/react/outlined-fill'") && react.includes('<_3dRotationOutlinedFill color="#e11d48" />') && !/size=|strokeWidth/.test(react), react.replace(/\n/g, ' | '))
  await page.locator('.tabs button', { hasText: 'Vanilla' }).click()
  const vanilla = await page.locator('.detail pre').textContent()
  check('material detail: vanilla snippet imports the deep path with the plain name and an underscore identifier', vanilla.includes("import _3dRotationOutlinedFill from '@iconkit/icons-material/outlined-fill/3d-rotation'") && vanilla.includes("toElement(_3dRotationOutlinedFill, { color: '#e11d48' })") && !/size:|strokeWidth/.test(vanilla), vanilla.split('\n')[0])
  await page.locator('.tabs button', { hasText: 'Sprite' }).click()
  const spr = await page.locator('.detail pre').textContent()
  check('material detail: sprite snippet at 24 with the plain symbol id of the -fill style', spr.includes('<svg width="24" height="24"') && spr.includes('/sprite/outlined-fill.svg#material-3d-rotation-outlined-fill') && !spr.includes('stroke-width'), spr.split('\n')[0])
  const meta = await page.locator('.detail .meta').textContent()
  check('material detail: meta names the pack, the style and the design size 24', meta.includes('Material Symbols') && meta.includes('outlined-fill') && meta.includes('design size 24'), meta)
  const dsize = await page.locator('.detail [data-design]').evaluate((e) => e.getBoundingClientRect().width)
  check('material detail: the default-size specimen is 24', dsize === 24, String(dsize))
  await page.screenshot({ path: `${SHOTS}/gallery-material-detail.png` })
  await page.goto(`${BASE}/?pack=material&style=rounded&q=favorite&icon=favorite`)
  await page.waitForSelector('.detail pre')
  const rf = await page.locator('.detail pre').textContent()
  check('material detail: favorite in rounded is FavoriteRounded', rf.startsWith("import { FavoriteRounded } from '@iconkit/icons-material/react/rounded'"), rf.split('\n')[0])
  await page.locator('input[aria-label="Size"]').fill('48')
  check('material detail: a size you set shows up in the React snippet', /<FavoriteRounded size=\{48\}/.test(await page.locator('.detail pre').textContent()), await page.locator('.detail pre').textContent())
  // search by tag and by category word
  await page.goto(`${BASE}/?pack=material`)
  await page.waitForFunction(() => document.querySelectorAll('.cell').length > 3900)
  await page.locator('.search').fill('home')
  await page.waitForFunction(() => document.querySelectorAll('.cell').length < 3900)
  check('material search: "home" lists home first', (await page.locator('.cell span').first().textContent()) === 'home', (await page.locator('.cell span').allTextContents()).slice(0, 5).join(','))
}

// pack switcher in the UI: a menu, so it stays one control wide however many packs there are
const packMenu = page.locator('[data-testid=pack-menu]')
await page.goto(`${BASE}/`)
await page.waitForFunction(() => document.querySelectorAll('.cell').length > 1000)
check('pack switcher: Solar is selected by default', (await packMenu.inputValue()) === 'solar')
check('pack switcher: the menu lists every pack of the workspace', JSON.stringify(await packMenu.locator('option').evaluateAll((o) => o.map((x) => x.value))) === JSON.stringify(['solar', 'lucide', 'heroicons', 'phosphor', 'tabler', 'bootstrap', 'material']))
await packMenu.selectOption('lucide')
await page.waitForFunction(() => document.querySelector('.grid')?.getAttribute('data-pack') === 'lucide' && document.querySelectorAll('.cell').length > 2000)
check('pack switcher: Lucide shows 2151 icons, the style picker goes away', (await page.locator('.cell').count()) === 2151 && (await page.locator('[aria-label="Style"]').count()) === 0)
check('pack switcher: heading and stroke default follow the pack', (await page.locator('h1').textContent()) === 'Lucide icons' && (await prop(page.locator('.cell svg path').first(), 'getComputedStyle(el).strokeWidth')) === '2px')
await packMenu.selectOption('heroicons')
await page.waitForFunction(() => document.querySelector('.grid')?.getAttribute('data-pack') === 'heroicons' && document.querySelectorAll('.cell').length > 300)
check('pack switcher: Heroicons shows 316 icons with its four styles, outline first', (await page.locator('.cell').count()) === 316 && JSON.stringify(await page.locator('[aria-label="Style"] button').allTextContents()) === JSON.stringify(['outline', 'solid', 'mini', 'micro']) && (await page.locator('[aria-label="Style"] button.on').textContent()) === 'outline')
check('pack switcher: Heroicons has no secondary controls and a 1.5 stroke default', (await page.locator('[aria-label="Secondary color"]').count()) === 0 && (await prop(page.locator('.cell svg path').first(), 'getComputedStyle(el).strokeWidth')) === '1.5px')
await packMenu.selectOption('phosphor')
await page.waitForFunction(() => document.querySelector('.grid')?.getAttribute('data-pack') === 'phosphor' && document.querySelectorAll('.cell').length > 1000)
check('pack switcher: Phosphor shows 1512 icons with its six weights, regular first', (await page.locator('.cell').count()) === 1512 && JSON.stringify(await page.locator('[aria-label="Style"] button').allTextContents()) === JSON.stringify(PHOSPHOR_STYLES) && (await page.locator('[aria-label="Style"] button.on').textContent()) === 'regular')
check('pack switcher: Phosphor has no stroke control, has the secondary controls, and opens at the default size 24', (await page.locator('input[aria-label="Stroke width"]').count()) === 0 && (await page.locator('[aria-label="Secondary color"]').count()) === 1 && (await prop(page.locator('.cell svg').first(), 'el.getBoundingClientRect().width')) === 24)
check('pack switcher: heading follows the pack and the licence line names the brand-logo trademarks', (await page.locator('h1').textContent()) === 'Phosphor icons' && /trademarks of their owners/.test(await page.locator('.license').textContent()))
await packMenu.selectOption('tabler')
await page.waitForFunction(() => document.querySelector('.grid')?.getAttribute('data-pack') === 'tabler' && document.querySelectorAll('.cell').length > 5000)
check('pack switcher: Tabler shows 5525 icons with outline and filled, outline first, a stroke default of 2', (await page.locator('.cell').count()) === 5525 && JSON.stringify(await page.locator('[aria-label="Style"] button').allTextContents()) === JSON.stringify(['outline', 'filled']) && (await prop(page.locator('.cell svg path').first(), 'getComputedStyle(el).strokeWidth')) === '2px')
check('pack switcher: heading follows the pack and the licence line names the trademarks and the partial filled style', (await page.locator('h1').textContent()) === 'Tabler icons' && /trademarks of their owners/.test(await page.locator('.license').textContent()) && /filled style exists for only part/.test(await page.locator('.license').textContent()))
await packMenu.selectOption('bootstrap')
await page.waitForFunction(() => document.querySelector('.grid')?.getAttribute('data-pack') === 'bootstrap' && document.querySelectorAll('.cell').length > 2000)
check('pack switcher: Bootstrap Icons shows 2078 icons with no style picker, no stroke control, and opens at the default size 16', (await page.locator('.cell').count()) === 2078 && (await page.locator('[aria-label="Style"]').count()) === 0 && (await page.locator('input[aria-label="Stroke width"]').count()) === 0 && (await prop(page.locator('.cell svg').first(), 'el.getBoundingClientRect().width')) === 16)
check('pack switcher: heading follows the pack and the licence line names MIT and the trademarks', (await page.locator('h1').textContent()) === 'Bootstrap Icons' && /MIT/.test(await page.locator('.license').textContent()) && /trademarks of their owners/.test(await page.locator('.license').textContent()))
await packMenu.selectOption('material')
await page.waitForFunction(() => document.querySelector('.grid')?.getAttribute('data-pack') === 'material' && document.querySelectorAll('.cell').length > 3900)
check('pack switcher: Material Symbols shows 3945 icons with its six styles, outlined first, no stroke control, and opens at the default size 24', (await page.locator('.cell').count()) === 3945 && JSON.stringify(await page.locator('[aria-label="Style"] button').allTextContents()) === JSON.stringify(MATERIAL_STYLES) && (await page.locator('[aria-label="Style"] button.on').textContent()) === 'outlined' && (await page.locator('input[aria-label="Stroke width"]').count()) === 0 && (await prop(page.locator('.cell svg').first(), 'el.getBoundingClientRect().width')) === 24)
check('pack switcher: heading follows the pack and the licence line names Apache-2.0', (await page.locator('h1').textContent()) === 'Material Symbols' && /Apache-2\.0/.test(await page.locator('.license').textContent()))
await packMenu.selectOption('solar')
await page.waitForFunction(() => document.querySelector('.grid')?.getAttribute('data-pack') === 'solar' && document.querySelectorAll('.cell').length > 1000)
check('pack switcher: back to Solar, 1692 icons and the style picker returns', (await page.locator('.cell').count()) === 1692 && (await page.locator('[aria-label="Style"]').count()) === 1)
check('pack switcher: Solar opens on linear again', (await page.locator('[aria-label="Style"] button.on').textContent()) === 'linear')
await page.screenshot({ path: `${SHOTS}/gallery-pack-switch.png` })

// iPhone width: the menu and every control fit the viewport, the page never scrolls sideways, and a pack can still be chosen
{
  const phone = await browser.newContext({ colorScheme: 'light', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const p = await phone.newPage()
  await p.goto(`${BASE}/?pack=heroicons&style=mini`)
  await p.waitForSelector('.cell svg')
  const fit = await p.evaluate(() => {
    const bad = []
    for (const el of document.querySelectorAll('.controls > *, .topbar h1, [data-testid=pack-menu]')) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && (r.left < -0.5 || r.right > window.innerWidth + 0.5)) bad.push(`${el.tagName}.${el.className} ${Math.round(r.left)}..${Math.round(r.right)}`)
    }
    return { bad, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }
  })
  check('iPhone width: the controls fit the viewport and the page has no horizontal scroll', fit.bad.length === 0 && fit.scrollWidth <= fit.innerWidth, JSON.stringify(fit))
  await p.locator('[data-testid=pack-menu]').selectOption('lucide')
  await p.waitForFunction(() => document.querySelector('.grid')?.getAttribute('data-pack') === 'lucide' && document.querySelectorAll('.cell').length > 2000)
  await p.locator('[data-testid=pack-menu]').selectOption('heroicons')
  await p.waitForFunction(() => document.querySelector('.grid')?.getAttribute('data-pack') === 'heroicons' && document.querySelectorAll('.cell').length > 300)
  const sw = await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  check('iPhone width: switching packs through the menu works, still no horizontal scroll', sw && (await p.locator('.cell').count()) === 316)
  await p.locator('[data-testid=pack-menu]').selectOption('phosphor')
  await p.waitForFunction(() => document.querySelector('.grid')?.getAttribute('data-pack') === 'phosphor' && document.querySelectorAll('.cell').length > 1000)
  await p.locator('[aria-label="Style"] button', { hasText: 'duotone' }).click()
  const swP = await p.evaluate(() => {
    const bad = []
    for (const el of document.querySelectorAll('.controls > *, .topbar h1, [data-testid=pack-menu]')) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && (r.left < -0.5 || r.right > window.innerWidth + 0.5)) bad.push(`${el.tagName}.${el.className} ${Math.round(r.left)}..${Math.round(r.right)}`)
    }
    return { bad, fits: document.documentElement.scrollWidth <= window.innerWidth }
  })
  check('iPhone width: the Phosphor controls (six weights, secondary colour and opacity) fit too', swP.bad.length === 0 && swP.fits, JSON.stringify(swP))
  await p.screenshot({ path: `${SHOTS}/gallery-phosphor-iphone.png` })
  await p.screenshot({ path: `${SHOTS}/gallery-heroicons-iphone.png` })
  await phone.close()
}

// ---------------- vanilla page ----------------
await page.goto(`${BASE}/vanilla.html`)
await page.waitForSelector('figure svg')
const svgs = await page.locator('#elements svg').count()
const hasTitle = await page.locator('#elements svg title').count()
check('vanilla: toElement built svgs with titles', svgs === 7 && hasTitle === 7, `svgs=${svgs} titles=${hasTitle}`)
const markup = await page.locator('#markup').textContent()
check('vanilla: toSvg string shown', markup.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && markup.includes('--icon-secondary-color:'), markup.slice(0, 60))
const ns = await prop(page.locator('#elements svg').first(), 'el.namespaceURI')
check('vanilla: elements are real SVG elements', ns === 'http://www.w3.org/2000/svg', ns)
await page.locator('#color').fill('#0ea5e9')
const fill = await prop(page.locator('#elements svg path').first(), 'getComputedStyle(el).fill')
check('vanilla: color control re-renders', fill === 'rgb(14, 165, 233)', fill)
await page.screenshot({ path: `${SHOTS}/vanilla.png` })


{
  const lsvgs = await page.locator('#elements-lucide svg').count()
  const ltitles = await page.locator('#elements-lucide svg title').count()
  check('vanilla: lucide toElement built svgs with titles', lsvgs === 6 && ltitles === 6, `svgs=${lsvgs} titles=${ltitles}`)
  const lmarkup = await page.locator('#markup-lucide').textContent()
  check('vanilla: lucide toSvg string shown, default stroke 2, no secondary variables', lmarkup.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && lmarkup.includes('stroke-width:var(--icon-stroke-width') && !lmarkup.includes('secondary'), lmarkup.slice(0, 120))
  await page.locator('#color').fill('#0ea5e9')
  const lstroke = await prop(page.locator('#elements-lucide svg path').first(), 'getComputedStyle(el).stroke')
  check('vanilla: lucide icons follow the colour control', lstroke === 'rgb(14, 165, 233)', lstroke)
  const w2 = await prop(page.locator('#elements-lucide svg path').first(), 'getComputedStyle(el).strokeWidth')
  check('vanilla: lucide default stroke width is 2px', w2 === '2px', w2)
  await page.locator('#stroke-lucide').fill('3')
  check('vanilla: lucide stroke control', (await prop(page.locator('#elements-lucide svg path').first(), 'getComputedStyle(el).strokeWidth')) === '3px')
  check('vanilla: the solar stroke control does not move lucide', (await page.locator('#stroke-lucide-out').textContent()) === '3' && (await page.locator('#stroke-out').textContent()) === '1.5')
  await page.screenshot({ path: `${SHOTS}/vanilla-lucide.png`, fullPage: true })
}

// Heroicons: no size is passed, so each icon comes out at its style's design size
await page.goto(`${BASE}/vanilla.html`)
await page.waitForSelector('#elements-heroicons svg')
{
  const sizes = await page.locator('#elements-heroicons svg').evaluateAll((els) => els.map((e) => [e.getAttribute('width'), e.getBoundingClientRect().width, e.getAttribute('viewBox')]))
  const expected = [[24, 24, '0 0 24 24'], [24, 24, '0 0 24 24'], [20, 20, '0 0 20 20'], [16, 16, '0 0 16 16'], [24, 24, '0 0 24 24'], [20, 20, '0 0 20 20']]
  check('vanilla: heroicons toElement renders outline 24, solid 24, mini 20, micro 16 by default', JSON.stringify(sizes.map(([a, b, c]) => [Number(a), b, c])) === JSON.stringify(expected), JSON.stringify(sizes))
  check('vanilla: heroicons toElement built svgs with titles', (await page.locator('#elements-heroicons svg title').count()) === 6)
  const hm = await page.locator('#markup-heroicons').textContent()
  check('vanilla: heroicons toSvg string is mini at 20 with no secondary variables', hm.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"') && !hm.includes('secondary') && !hm.includes('stroke-width'), hm.slice(0, 110))
  const outlineStroke = await prop(page.locator('#elements-heroicons svg').nth(0).locator('path'), 'getComputedStyle(el).strokeWidth')
  check('vanilla: heroicons outline default stroke is 1.5px', outlineStroke === '1.5px', outlineStroke)
  await page.locator('#stroke-heroicons').fill('3')
  const thick = await prop(page.locator('#elements-heroicons svg').nth(0).locator('path'), 'getComputedStyle(el).strokeWidth')
  const solidFill = await prop(page.locator('#elements-heroicons svg').nth(1).locator('path'), 'getComputedStyle(el).stroke')
  check('vanilla: the heroicons stroke control moves outline only', thick === '3px' && solidFill === 'none', `${thick} / solid stroke ${solidFill}`)
  await page.locator('#design-heroicons').uncheck()
  await page.locator('#size').fill('64')
  const big = await page.locator('#elements-heroicons svg').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))
  check('vanilla: with design size off every heroicons icon takes the size control (64)', big.every((w) => w === 64), JSON.stringify(big))
  await page.locator('#design-heroicons').check()
  const back = await page.locator('#elements-heroicons svg').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))
  check('vanilla: design size back on', JSON.stringify(back) === JSON.stringify([24, 24, 20, 16, 24, 20]), JSON.stringify(back))
  await page.locator('#size').fill('48')
  await page.screenshot({ path: `${SHOTS}/vanilla-heroicons.png`, fullPage: true })
}

// Phosphor: no size is passed, so each icon comes out at 24 on its 256 grid; no stroke width; the secondary layer only on duotone
await page.goto(`${BASE}/vanilla.html`)
await page.waitForSelector('#elements-phosphor svg')
{
  const sizes = await page.locator('#elements-phosphor svg').evaluateAll((els) => els.map((e) => [e.getAttribute('width'), e.getBoundingClientRect().width, e.getAttribute('viewBox')]))
  check('vanilla: phosphor toElement renders every weight at 24 on the 256 grid by default', sizes.length === 6 && sizes.every(([a, b, c]) => a === '24' && b === 24 && c === '0 0 256 256'), JSON.stringify(sizes))
  check('vanilla: phosphor toElement built svgs with titles', (await page.locator('#elements-phosphor svg title').count()) === 6)
  const pm = await page.locator('#markup-phosphor').textContent()
  check('vanilla: phosphor toSvg string is 24 on viewBox 256, secondary opacity 0.2, no stroke', pm.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 256 256"') && pm.includes('--icon-secondary-opacity:0.2') && !pm.includes('stroke'), pm.slice(0, 200))
  const fill = await prop(page.locator('#elements-phosphor svg').nth(0).locator('path'), 'getComputedStyle(el).fill')
  const stroke = await prop(page.locator('#elements-phosphor svg').nth(0).locator('path'), 'getComputedStyle(el).stroke')
  check('vanilla: phosphor regular is a filled outline (fill paint, no stroke)', fill !== 'none' && stroke === 'none', `${fill} / ${stroke}`)
  const duo = page.locator('#elements-phosphor svg').nth(3).locator('[style*="icon-secondary"]')
  check('vanilla: phosphor duotone default secondary opacity is 0.2', (await prop(duo, 'getComputedStyle(el).opacity')) === '0.2', await prop(duo, 'getComputedStyle(el).opacity'))
  await page.locator('#secondary-phosphor').fill('#f59e0b')
  await page.locator('#opacity-phosphor').fill('1')
  check('vanilla: the phosphor secondary controls reach the duotone layer', (await prop(duo, 'getComputedStyle(el).color')) === 'rgb(245, 158, 11)' && (await prop(duo, 'getComputedStyle(el).opacity')) === '1')
  check('vanilla: the other weights have no secondary layer to tune', (await page.locator('#elements-phosphor svg').nth(0).locator('[style*="icon-secondary"]').count()) === 0)
  await page.locator('#design-phosphor').uncheck()
  await page.locator('#size').fill('64')
  const big = await page.locator('#elements-phosphor svg').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))
  check('vanilla: with the default size off every phosphor icon takes the size control (64)', big.every((w) => w === 64), JSON.stringify(big))
  await page.locator('#design-phosphor').check()
  const back = await page.locator('#elements-phosphor svg').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))
  check('vanilla: default size back on', back.every((w) => w === 24), JSON.stringify(back))
  await page.locator('#size').fill('48')
  await page.screenshot({ path: `${SHOTS}/vanilla-phosphor.png`, fullPage: true })
}

// ---------------- sprite page: CSS variables through <use> ----------------
// Two instances of one icon with the first hidden: the second must paint exactly like a lone one. This is what a
// duplicate clipPath id breaks; the Solar pack ships no ids at all, which is checked here too.
{
  const hasIds = await page.evaluate(() => document.querySelectorAll('#elements svg [id], #elements svg [clip-path]').length)
  check('qr-code: the rendered svg defines no ids and no clip-path', hasIds === 0, `${hasIds} elements`)
  // Same copy of the icon, in two boxes: alone, and as the second of two with the first hidden.
  await page.evaluate(() => {
    const src = document.querySelectorAll('#elements svg')[5]
    for (const [id, hideFirst] of [['alone', false], ['twin', true]]) {
      const box = document.createElement('div')
      box.id = id
      box.style.cssText = 'color:#0f172a;position:fixed;top:0;left:0;background:#fff'
      if (hideFirst) {
        const first = src.cloneNode(true)
        first.style.display = 'none'
        box.append(first)
      }
      box.append(src.cloneNode(true))
      document.body.append(box)
    }
    document.getElementById('twin').style.left = '200px'
  })
  const alone = await analyse(await page.locator('#alone').screenshot())
  const twin = await analyse(await page.locator('#twin').screenshot())
  check('qr-code: second instance paints like a lone one while the first is hidden', alone.ink > 100 && Math.abs(twin.ink - alone.ink) / alone.ink < 0.001, `lone ink ${alone.ink.toFixed(1)} twin ink ${twin.ink.toFixed(1)}`)
}
await page.goto(`${BASE}/sprite.html`)
await page.waitForSelector('#stroke-thin')
await page.waitForTimeout(500)
const shotOf = async (id, targets) => analyse(await page.locator('#' + id).screenshot(), targets)
const thin = await shotOf('stroke-thin'), def = await shotOf('stroke-default'), thick = await shotOf('stroke-thick')
check('sprite: --icon-stroke-width on the outer <svg> reaches the icon through <use>', thin.ink < def.ink && def.ink < thick.ink, `ink thin ${thin.ink.toFixed(1)} < default ${def.ink.toFixed(1)} < thick ${thick.ink.toFixed(1)}`)
const sd = await shotOf('secondary-default', [[245, 158, 11], [29, 78, 216]])
const sc = await shotOf('secondary-custom', [[245, 158, 11], [29, 78, 216]])
check('sprite: --icon-secondary-color reaches the duotone layer through <use>', sc.near[0] > 30 && sd.near[0] === 0 && sc.near[1] > 30, `amber default ${sd.near[0]} custom ${sc.near[0]}; blue ${sc.near[1]}`)
const sb = await shotOf('secondary-bold', [[245, 158, 11], [29, 78, 216]])
check('sprite: bold-duotone secondary color through <use>', sb.near[0] > 30 && sb.near[1] > 30, `amber ${sb.near[0]} blue ${sb.near[1]}`)
// colour of the primary layer through <use>
const red = await shotOf('stroke-default', [[225, 29, 72]])
check('sprite: color on the outer <svg> reaches the icon through <use>', red.near[0] > 30, `crimson px ${red.near[0]}`)
// qr-code through <use>, compared with the inline toElement render
const qrSprite = await shotOf('qr')
await page.goto(`${BASE}/vanilla.html`)
await page.waitForSelector('figure svg')
await page.locator('#size').fill('64')
await page.locator('#color').fill('#0f172a')
const qrInline = await analyse(await page.locator('#elements svg').nth(5).screenshot())
check('sprite: qr-code paints like the inline icon', qrSprite.ink > 100 && Math.abs(qrSprite.ink - qrInline.ink) / qrInline.ink < 0.03, `sprite ink ${qrSprite.ink.toFixed(1)} inline ink ${qrInline.ink.toFixed(1)}`)
await page.goto(`${BASE}/sprite.html`)
await page.waitForSelector('#stroke-thin')
await page.waitForTimeout(500)
await page.screenshot({ path: `${SHOTS}/sprite.png`, fullPage: true })
// grid controls on the sprite page
await page.locator('#style').selectOption('bold-duotone')
const n = await page.locator('#grid svg').count()
check('sprite: style switch renders the grid', n === 18, `svgs=${n}`)
await page.screenshot({ path: `${SHOTS}/sprite-grid-bold-duotone.png`, fullPage: true })


// Lucide through <use>: its own default stroke (2), the variable reaches it, filled shapes survive
await page.goto(`${BASE}/sprite.html`)
await page.waitForSelector('#lucide-stroke-thin')
await page.waitForTimeout(500)
{
  const lthin = await shotOf('lucide-stroke-thin'), ldef = await shotOf('lucide-stroke-default'), lthick = await shotOf('lucide-stroke-thick')
  check('sprite: lucide --icon-stroke-width through <use>', lthin.ink < ldef.ink && ldef.ink < lthick.ink, `ink thin ${lthin.ink.toFixed(1)} < default ${ldef.ink.toFixed(1)} < thick ${lthick.ink.toFixed(1)}`)
  const lred = await shotOf('lucide-stroke-default', [[225, 29, 72]])
  check('sprite: lucide colour through <use>', lred.near[0] > 30, `crimson px ${lred.near[0]}`)
  const pin = await shotOf('lucide-pin'), qr = await shotOf('lucide-qr')
  check('sprite: lucide map-pin and qr-code paint through <use>', pin.ink > 30 && qr.ink > 100, `pin ${pin.ink.toFixed(1)} qr ${qr.ink.toFixed(1)}`)
  const symbolOk = await page.evaluate(async () => {
    const href = document.querySelector('#demo-lucide use').getAttribute('href').split('#')[0]
    const text = await (await fetch(href)).text()
    return { symbols: (text.match(/<symbol /g) ?? []).length, heart: text.includes('<symbol id="lucide-heart"') }
  })
  check('sprite: the lucide sprite is one file with every icon', symbolOk.symbols === 2151 && symbolOk.heart, JSON.stringify(symbolOk))
  await page.screenshot({ path: `${SHOTS}/sprite-lucide.png`, fullPage: true })
  await page.locator('#pack').selectOption('lucide')
  const ln = await page.locator('#grid svg').count()
  check('sprite: pack switch renders the lucide grid and hides style and secondary controls', ln === 18 && (await page.locator('#style-label').isHidden()) && (await page.locator('#secondary-label').isHidden()), `svgs=${ln}`)
  const gridInk = await analyse(await page.locator('#grid').screenshot())
  check('sprite: the lucide grid paints', gridInk.ink > 300, `ink ${gridInk.ink.toFixed(0)}`)
  await page.screenshot({ path: `${SHOTS}/sprite-grid-lucide.png`, fullPage: true })
  await page.locator('#pack').selectOption('solar')
  check('sprite: switching back restores the style and secondary controls', (await page.locator('#style-label').isVisible()) && (await page.locator('#grid svg').count()) === 18)
}

// Heroicons through <use>: every style at its design size, the stroke variable reaches outline, the sprite is one file per style
await page.goto(`${BASE}/sprite.html`)
await page.waitForSelector('#hero-outline')
await page.waitForTimeout(500)
{
  const rendered = await page.evaluate(() => Object.fromEntries(['outline', 'solid', 'mini', 'micro'].map((s) => [s, (() => { const r = document.getElementById('hero-' + s).getBoundingClientRect(); return [r.width, r.height] })()])))
  check('sprite: heroicons <use> renders outline 24, solid 24, mini 20, micro 16', JSON.stringify(rendered) === JSON.stringify({ outline: [24, 24], solid: [24, 24], mini: [20, 20], micro: [16, 16] }), JSON.stringify(rendered))
  for (const style of ['outline', 'solid', 'mini', 'micro']) {
    const ink = await shotOf('hero-' + style, [[225, 29, 72]])
    check(`sprite: heroicons ${style} paints in the outer color through <use>`, ink.ink > 12 && ink.near[0] > 20, `ink ${ink.ink.toFixed(1)} crimson px ${ink.near[0]}`)
  }
  const hthin = await shotOf('hero-stroke-thin'), hdef = await shotOf('hero-stroke-default'), hthick = await shotOf('hero-stroke-thick')
  check('sprite: heroicons --icon-stroke-width through <use> (outline)', hthin.ink < hdef.ink && hdef.ink < hthick.ink, `ink thin ${hthin.ink.toFixed(1)} < default ${hdef.ink.toFixed(1)} < thick ${hthick.ink.toFixed(1)}`)
  const files = await page.evaluate(async () => {
    const out = {}
    for (const use of document.querySelectorAll('#demo-heroicons use')) {
      const [href, id] = use.getAttribute('href').split('#')
      if (out[id]) continue
      const text = await (await fetch(href)).text()
      const m = new RegExp(`<symbol id="${id}" viewBox="([^"]+)"`).exec(text)
      out[id] = { viewBox: m?.[1], symbols: (text.match(/<symbol /g) ?? []).length }
    }
    return out
  })
  check('sprite: each heroicons sprite file holds 316 symbols, with the style grid as viewBox', JSON.stringify(files) === JSON.stringify({ 'heroicons-heart-outline': { viewBox: '0 0 24 24', symbols: 316 }, 'heroicons-heart-solid': { viewBox: '0 0 24 24', symbols: 316 }, 'heroicons-heart-mini': { viewBox: '0 0 20 20', symbols: 316 }, 'heroicons-heart-micro': { viewBox: '0 0 16 16', symbols: 316 } }), JSON.stringify(files))
  await page.screenshot({ path: `${SHOTS}/sprite-heroicons.png`, fullPage: true })
  await page.locator('#pack').selectOption('heroicons')
  const styleIds = await page.locator('#style option').evaluateAll((o) => o.map((x) => x.value))
  check('sprite: choosing Heroicons lists its four styles and hides the secondary color', JSON.stringify(styleIds) === JSON.stringify(['outline', 'solid', 'mini', 'micro']) && (await page.locator('#style-label').isVisible()) && (await page.locator('#secondary-label').isHidden()), JSON.stringify(styleIds))
  check('sprite: the heroicons grid has 18 icons at the outline size (24)', (await page.locator('#grid svg').count()) === 18 && (await page.locator('#grid svg').first().evaluate((e) => e.getBoundingClientRect().width)) === 24)
  await page.locator('#style').selectOption('micro')
  const micro = await page.locator('#grid svg').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))
  const gridInk = await analyse(await page.locator('#grid').screenshot())
  check('sprite: the micro grid is drawn at 16 and paints', micro.length === 18 && micro.every((w) => w === 16) && gridInk.ink > 60, `ink ${gridInk.ink.toFixed(0)}`)
  await page.screenshot({ path: `${SHOTS}/sprite-grid-heroicons-micro.png`, fullPage: true })
  await page.locator('#pack').selectOption('solar')
  check('sprite: switching back to Solar restores its six styles', (await page.locator('#style option').count()) === 6 && (await page.locator('#secondary-label').isVisible()))
}

// Phosphor through <use>: every weight at 24 on its 256 grid, the secondary variables reach duotone, the sprite is one file per weight
await page.goto(`${BASE}/sprite.html`)
await page.waitForSelector('#phosphor-thin')
await page.waitForTimeout(500)
{
  const rendered = await page.evaluate(() => Object.fromEntries(['thin', 'regular', 'bold', 'fill'].map((s) => [s, (() => { const r = document.getElementById('phosphor-' + s).getBoundingClientRect(); return [r.width, r.height] })()])))
  check('sprite: phosphor <use> renders thin, regular, bold and fill at 24', JSON.stringify(rendered) === JSON.stringify({ thin: [24, 24], regular: [24, 24], bold: [24, 24], fill: [24, 24] }), JSON.stringify(rendered))
  for (const style of ['thin', 'regular', 'bold', 'fill']) {
    const ink = await shotOf('phosphor-' + style, [[225, 29, 72]])
    check(`sprite: phosphor ${style} paints in the outer color through <use>`, ink.ink > 8 && ink.near[0] > 1, `ink ${ink.ink.toFixed(1)} crimson px ${ink.near[0]}`)
  }
  const pd = await shotOf('phosphor-duo-default', [[245, 158, 11], [29, 78, 216]])
  const pc = await shotOf('phosphor-duo-custom', [[245, 158, 11], [29, 78, 216]])
  check('sprite: --icon-secondary-color and -opacity reach the phosphor duotone layer through <use>', pc.near[0] > 30 && pd.near[0] === 0 && pc.near[1] > 30, `amber default ${pd.near[0]} custom ${pc.near[0]}; blue ${pc.near[1]}`)
  const pn = await shotOf('phosphor-duo-none', [[245, 158, 11], [29, 78, 216]])
  check('sprite: cell-signal-none has no secondary layer, so the secondary colour finds nothing to paint', pn.near[0] === 0 && pn.near[1] > 30, `amber ${pn.near[0]} blue ${pn.near[1]}`)
  const files = await page.evaluate(async () => {
    const out = {}
    for (const use of document.querySelectorAll('#demo-phosphor use')) {
      const [href, id] = use.getAttribute('href').split('#')
      if (out[id]) continue
      const text = await (await fetch(href)).text()
      const m = new RegExp(`<symbol id="${id}" viewBox="([^"]+)"`).exec(text)
      out[id] = { viewBox: m?.[1], symbols: (text.match(/<symbol /g) ?? []).length }
    }
    return out
  })
  check('sprite: each phosphor sprite file holds 1512 symbols with viewBox 0 0 256 256', Object.keys(files).length === 6 && Object.values(files).every((f) => f.viewBox === '0 0 256 256' && f.symbols === 1512), JSON.stringify(files))
  await page.screenshot({ path: `${SHOTS}/sprite-phosphor.png`, fullPage: true })
  await page.locator('#pack').selectOption('phosphor')
  const styleIds = await page.locator('#style option').evaluateAll((o) => o.map((x) => x.value))
  check('sprite: choosing Phosphor lists its six weights, hides the stroke control and shows the secondary color', JSON.stringify(styleIds) === JSON.stringify(PHOSPHOR_STYLES) && (await page.locator('#style-label').isVisible()) && (await page.locator('#stroke-label').isHidden()) && (await page.locator('#secondary-label').isVisible()), JSON.stringify(styleIds))
  check('sprite: the phosphor grid has 18 icons and paints', (await page.locator('#grid svg').count()) === 18 && (await analyse(await page.locator('#grid').screenshot())).ink > 150)
  await page.locator('#style').selectOption('duotone')
  await page.locator('#secondary').fill('#f43f5e')
  // the secondary layer is drawn at opacity 0.2: rose #f43f5e over the white page is (253, 217, 223)
  const gridDuo = await analyse(await page.locator('#grid').screenshot(), [[253, 217, 223]])
  check('sprite: the secondary color control reaches the phosphor duotone grid (at opacity 0.2)', gridDuo.near[0] > 30, `pale rose px ${gridDuo.near[0]}`)
  await page.screenshot({ path: `${SHOTS}/sprite-grid-phosphor-duotone.png`, fullPage: true })
  await page.locator('#pack').selectOption('solar')
  check('sprite: switching back to Solar restores its stroke control and six styles', (await page.locator('#stroke-label').isVisible()) && (await page.locator('#style option').count()) === 6)
}

// Tabler: toElement per style, strokeWidth on outline only, one shape at half opacity
await page.goto(`${BASE}/vanilla.html`)
await page.waitForSelector('#elements-tabler svg')
{
  const sizes = await page.locator('#elements-tabler svg').evaluateAll((els) => els.map((e) => [e.getAttribute('width'), e.getAttribute('viewBox')]))
  check('vanilla: tabler toElement renders six icons at the size control on the 24 grid', sizes.length === 6 && sizes.every(([w, v]) => w === '48' && v === '0 0 24 24'), JSON.stringify(sizes))
  const outlineStroke = await prop(page.locator('#elements-tabler svg').nth(0).locator('path'), 'getComputedStyle(el).strokeWidth')
  check('vanilla: tabler outline strokes at 2 by default', outlineStroke === '2px', outlineStroke)
  await page.locator('#stroke-tabler').fill('3')
  check('vanilla: the tabler stroke control reaches the outline icons', (await prop(page.locator('#elements-tabler svg').nth(0).locator('path'), 'getComputedStyle(el).strokeWidth')) === '3px')
  const filledStroke = await prop(page.locator('#elements-tabler svg').nth(1).locator('path'), 'getComputedStyle(el).stroke')
  check('vanilla: a tabler filled icon has no stroke and is not given one', filledStroke === 'none' && (await page.locator('#elements-tabler svg').nth(1).locator('path').first().getAttribute('stroke')) === null)
  const halves = await page.locator('#elements-tabler svg').nth(5).locator('path').evaluateAll((ps) => ps.map((p) => p.getAttribute('opacity')))
  check('vanilla: brand-parsinta carries its half-opacity shape', JSON.stringify(halves) === JSON.stringify([null, '0.5', null]), JSON.stringify(halves))
  const tm = await page.locator('#markup-tabler').textContent()
  check('vanilla: tabler toSvg string for the filled heart has a fill and no stroke', tm.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && tm.includes('fill="currentColor"') && !tm.includes('stroke-width'), tm.slice(0, 200))
  await page.screenshot({ path: `${SHOTS}/vanilla-tabler.png`, fullPage: true })
}

// Tabler through <use>: one sprite per style; outline takes the stroke variable, filled has the 1,056 icons that exist
await page.goto(`${BASE}/sprite.html`)
await page.waitForSelector('#tabler-filled')
await page.waitForTimeout(500)
{
  const stroke = {}
  for (const id of ['tabler-stroke-thin', 'tabler-stroke-default', 'tabler-stroke-thick']) stroke[id] = (await shotOf(id, [[225, 29, 72]])).ink
  check('sprite: the stroke variable thickens the tabler outline icon through <use>', stroke['tabler-stroke-thin'] < stroke['tabler-stroke-default'] && stroke['tabler-stroke-default'] < stroke['tabler-stroke-thick'], JSON.stringify(stroke))
  const fi = await shotOf('tabler-filled', [[225, 29, 72]])
  check('sprite: the tabler filled heart paints in the outer color through <use>', fi.ink > 8 && fi.near[0] > 30, `ink ${fi.ink.toFixed(1)} crimson px ${fi.near[0]}`)
  const files = await page.evaluate(async () => {
    const out = {}
    for (const use of document.querySelectorAll('#demo-tabler use')) {
      const [href] = use.getAttribute('href').split('#')
      if (out[href]) continue
      const text = await (await fetch(href)).text()
      out[href] = (text.match(/<symbol /g) ?? []).length
    }
    return Object.values(out).sort((a, b) => a - b)
  })
  check('sprite: the tabler sprites hold 1056 (filled) and 5525 (outline) symbols', JSON.stringify(files) === JSON.stringify([1056, 5525]), JSON.stringify(files))
  await page.locator('#pack').selectOption('tabler')
  const styleIds = await page.locator('#style option').evaluateAll((o) => o.map((x) => x.value))
  check('sprite: choosing Tabler lists outline and filled and keeps the stroke control', JSON.stringify(styleIds) === JSON.stringify(['outline', 'filled']) && (await page.locator('#stroke-label').isVisible()) && (await page.locator('#secondary-label').isHidden()))
  check('sprite: the tabler grid has 18 icons and paints', (await page.locator('#grid svg').count()) === 18 && (await analyse(await page.locator('#grid').screenshot())).ink > 150)
  await page.locator('#style').selectOption('filled')
  check('sprite: the tabler filled grid paints too (every listed name has a filled form)', (await analyse(await page.locator('#grid').screenshot())).ink > 150)
  await page.screenshot({ path: `${SHOTS}/sprite-grid-tabler-filled.png`, fullPage: true })
  await page.locator('#pack').selectOption('solar')
}

// Bootstrap Icons: toElement at the default size 16, no stroke or secondary, digit-leading names
await page.goto(`${BASE}/vanilla.html`)
await page.waitForSelector('#elements-bootstrap svg')
{
  const info = await page.locator('#elements-bootstrap svg').evaluateAll((els) => els.map((e) => [e.getAttribute('width'), e.getAttribute('viewBox')]))
  check('vanilla: bootstrap toElement renders five icons at 16 on the 16 grid while Default size is checked', info.length === 5 && info.every(([w, v]) => w === '16' && v === '0 0 16 16'), JSON.stringify(info))
  const captions = await page.locator('#elements-bootstrap figcaption').allTextContents()
  check('vanilla: bootstrap shows heart, heart-fill, 0-circle, 123 and github (digit-leading names imported by deep path)', JSON.stringify(captions) === JSON.stringify(['heart', 'heart-fill', '0-circle', '123', 'github']), JSON.stringify(captions))
  const fills = await page.locator('#elements-bootstrap svg').evaluateAll((els) => els.map((e) => [getComputedStyle(e.querySelector('path')).stroke, e.querySelector('path').getAttribute('stroke')]))
  check('vanilla: bootstrap icons have no stroke and are given none', fills.every(([s, a]) => s === 'none' && a === null), JSON.stringify(fills))
  await page.locator('#design-bootstrap').uncheck()
  const sized = await page.locator('#elements-bootstrap svg').evaluateAll((els) => els.map((e) => e.getAttribute('width')))
  check('vanilla: unchecking Default size gives the size control (48)', sized.every((w) => w === '48'), JSON.stringify(sized))
  await page.locator('#design-bootstrap').check()
  const bm = await page.locator('#markup-bootstrap').textContent()
  check('vanilla: bootstrap toSvg string for heart-fill is 16 wide with a fill and no stroke', bm.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && bm.includes('width="16"') && bm.includes('fill="currentColor"') && !bm.includes('stroke-width'), bm.slice(0, 200))
  await page.screenshot({ path: `${SHOTS}/vanilla-bootstrap.png`, fullPage: true })
}

// Material Symbols: toElement at the default size 24 on the 960 grid whose viewBox starts at 0 -960, no stroke or secondary, digit-leading names
await page.goto(`${BASE}/vanilla.html`)
await page.waitForSelector('#elements-material svg')
{
  const info = await page.locator('#elements-material svg').evaluateAll((els) => els.map((e) => [e.getAttribute('width'), e.getAttribute('viewBox')]))
  check('vanilla: material toElement renders five icons at 24 on the 960 grid with the origin 0 -960 while Default size is checked', info.length === 5 && info.every(([w, v]) => w === '24' && v === '0 -960 960 960'), JSON.stringify(info))
  const captions = await page.locator('#elements-material figcaption').allTextContents()
  check('vanilla: material shows favorite in outlined and outlined-fill, home in rounded-fill, 3d-rotation and 10k (digit-leading names imported by deep path)', JSON.stringify(captions) === JSON.stringify(['favorite (outlined)', 'favorite (outlined-fill)', 'home (rounded-fill)', '3d-rotation (sharp)', '10k (sharp-fill)']), JSON.stringify(captions))
  const fills = await page.locator('#elements-material svg').evaluateAll((els) => els.map((e) => [getComputedStyle(e.querySelector('path')).stroke, e.querySelector('path').getAttribute('stroke')]))
  check('vanilla: material icons have no stroke and are given none', fills.every(([s, a]) => s === 'none' && a === null), JSON.stringify(fills))
  const inks = await page.locator('#elements-material svg').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
  check('vanilla: material icons are 24 tall (the origin does not push them out of the box)', inks.every((h) => h === 24), JSON.stringify(inks))
  const snap = await page.locator('#elements-material').screenshot()
  check('vanilla: the material row paints', (await analyse(snap)).ink > 100, String((await analyse(snap)).ink))
  await page.locator('#design-material').uncheck()
  const sized = await page.locator('#elements-material svg').evaluateAll((els) => els.map((e) => e.getAttribute('width')))
  check('vanilla: unchecking Default size gives the size control (48) for material', sized.every((w) => w === '48'), JSON.stringify(sized))
  await page.locator('#design-material').check()
  const mm = await page.locator('#markup-material').textContent()
  check('vanilla: material toSvg string for favorite is 24 wide with the origin in its viewBox, a fill and no stroke', mm.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && mm.includes('width="24"') && mm.includes('viewBox="0 -960 960 960"') && mm.includes('fill="currentColor"') && !mm.includes('stroke-width'), mm.slice(0, 200))
  await page.screenshot({ path: `${SHOTS}/vanilla-material.png`, fullPage: true })
}

// Bootstrap Icons through <use>: one sprite, symbol "bootstrap-<name>", digit-leading names keep their name
await page.goto(`${BASE}/sprite.html`)
await page.waitForSelector('#bootstrap-heart')
await page.waitForTimeout(500)
{
  const heart = await shotOf('bootstrap-heart', [[225, 29, 72]])
  const hfill = await shotOf('bootstrap-heart-fill', [[225, 29, 72]])
  check('sprite: the bootstrap heart paints in the outer color through <use>, and the filled twin covers more', heart.near[0] > 5 && hfill.near[0] > heart.near[0], `outline ${heart.near[0]} px, fill ${hfill.near[0]} px`)
  const zero = await shotOf('bootstrap-0-circle', [[29, 78, 216]])
  check('sprite: the digit-leading symbol bootstrap-0-circle resolves and paints', zero.near[0] > 5, `blue px ${zero.near[0]}`)
  const files = await page.evaluate(async () => {
    const out = {}
    for (const use of document.querySelectorAll('#demo-bootstrap use')) {
      const [href, id] = use.getAttribute('href').split('#')
      const text = await (await fetch(href)).text()
      const m = new RegExp(`<symbol id="${id}" viewBox="([^"]+)"`).exec(text)
      out[id] = { viewBox: m?.[1], symbols: (text.match(/<symbol /g) ?? []).length }
    }
    return out
  })
  check('sprite: the bootstrap sprite holds 2078 symbols with viewBox 0 0 16 16 and every demo id exists', Object.keys(files).length === 4 && Object.values(files).every((f) => f.viewBox === '0 0 16 16' && f.symbols === 2078), JSON.stringify(files))
  await page.screenshot({ path: `${SHOTS}/sprite-bootstrap.png`, fullPage: true })
  await page.locator('#pack').selectOption('bootstrap')
  check('sprite: choosing Bootstrap Icons hides the style menu, the stroke control and the secondary color', (await page.locator('#style-label').isHidden()) && (await page.locator('#stroke-label').isHidden()) && (await page.locator('#secondary-label').isHidden()))
  const gsz = await page.locator('#grid svg').evaluateAll((els) => els.map((e) => e.getAttribute('width')))
  check('sprite: the bootstrap grid has 21 icons at 16 and paints (digit-leading names included)', gsz.length === 21 && gsz.every((x) => x === '16') && (await analyse(await page.locator('#grid').screenshot())).ink > 30, JSON.stringify(gsz))
  await page.screenshot({ path: `${SHOTS}/sprite-grid-bootstrap.png`, fullPage: true })
  await page.locator('#pack').selectOption('solar')
}

// Material Symbols through <use>: one sprite per style, symbol "material-<name>-<style>", the viewBox starts at 0 -960, digit-leading names keep their name
await page.goto(`${BASE}/sprite.html`)
await page.waitForSelector('#material-outlined')
await page.waitForTimeout(500)
{
  const idle = await shotOf('material-outlined', [[225, 29, 72]])
  const sel = await shotOf('material-outlined-fill', [[225, 29, 72]])
  check('sprite: the material favorite paints in the outer color through <use> (the origin is applied), and the -fill style covers more', idle.near[0] > 5 && sel.near[0] > idle.near[0], `outlined ${idle.near[0]} px, outlined-fill ${sel.near[0]} px`)
  const digit = await shotOf('material-3d-rotation', [[29, 78, 216]])
  check('sprite: the digit-leading symbol material-3d-rotation-sharp resolves and paints', digit.near[0] > 5, `blue px ${digit.near[0]}`)
  const files = await page.evaluate(async () => {
    const out = {}
    for (const use of document.querySelectorAll('#demo-material use')) {
      const [href, id] = use.getAttribute('href').split('#')
      const text = await (await fetch(href)).text()
      const m = new RegExp(`<symbol id="${id}" viewBox="([^"]+)"`).exec(text)
      out[id] = { viewBox: m?.[1], symbols: (text.match(/<symbol /g) ?? []).length }
    }
    return out
  })
  check('sprite: each material sprite holds 3945 symbols with viewBox 0 -960 960 960 and every demo id exists', Object.keys(files).length === 4 && Object.values(files).every((f) => f.viewBox === '0 -960 960 960' && f.symbols === 3945), JSON.stringify(files))
  await page.screenshot({ path: `${SHOTS}/sprite-material.png`, fullPage: true })
  await page.locator('#pack').selectOption('material')
  check('sprite: choosing Material Symbols keeps the style menu and hides the stroke control and the secondary color', (await page.locator('#style-label').isVisible()) && (await page.locator('#stroke-label').isHidden()) && (await page.locator('#secondary-label').isHidden()))
  check('sprite: the style menu lists the six styles', JSON.stringify(await page.locator('#style option').allTextContents()) === JSON.stringify(MATERIAL_STYLES), JSON.stringify(await page.locator('#style option').allTextContents()))
  const gsz = await page.locator('#grid svg').evaluateAll((els) => els.map((e) => e.getAttribute('width')))
  check('sprite: the material grid has 21 icons at 24 and paints (digit-leading names included)', gsz.length === 21 && gsz.every((x) => x === '24') && (await analyse(await page.locator('#grid').screenshot())).ink > 30, JSON.stringify(gsz))
  await page.locator('#style').selectOption('sharp-fill')
  check('sprite: a -fill style of the grid paints too', (await analyse(await page.locator('#grid').screenshot())).ink > 30)
  await page.screenshot({ path: `${SHOTS}/sprite-grid-material.png`, fullPage: true })
  await page.locator('#pack').selectOption('solar')
}

check('no console errors or warnings', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
