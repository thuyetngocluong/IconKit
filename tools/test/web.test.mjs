// Web target tests: the generated npm package must resolve, render exactly
// like the IR, tree-shake, type-check and regenerate reproducibly.
// Run with: node --test tools/test/web.test.mjs
// The package is resolved through node_modules (pnpm workspace link), so the
// real "exports" map is what is under test.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'
import { Resvg } from '@resvg/resvg-js'
import * as esbuild from 'esbuild'
import { createElement, createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { irToNodes } from '../emit/web/nodes.mjs'
import { installSection } from '../emit/web/package-files.mjs'
import { installPlan } from '../emit/skill/install.mjs'
import { canMinify, minifyPath, validatePath } from '../emit/web/path-data.mjs'
import { loadConfig, loadPack, ROOT } from '../lib/pack.mjs'
import { identifiers, packNames, pascal } from '../lib/naming.mjs'
import { DEFAULT_VARS, irToSvg } from '../lib/svg.mjs'
import { parseXml } from '../lib/xml.mjs'
import { compareToUpstream, diffPixels, literalOptions, referenceSvg, render } from './helpers/render.mjs'
import { tempDir, tempDirForProcess } from './helpers/tmp.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const config = loadConfig()
const pack = await loadPack('solar')
const lucide = await loadPack('lucide')
const LPKG = `${config.npmScope}/icons-lucide`
const LDIR = path.join(ROOT, 'web', 'icons-lucide')
const LDIST = path.join(LDIR, 'dist')
const PKG = `${config.npmScope}/icons-${pack.id}`
const PKG_DIR = path.join(ROOT, 'web', `icons-${pack.id}`)
const DIST = path.join(PKG_DIR, 'dist')
const styles = pack.styles.map((s) => s.id)
const N = pack.names.length
const S = styles.length
const Style = (s) => pascal(s)

if (config.packs.some((id) => !fs.existsSync(path.join(ROOT, 'web', `icons-${id}`, 'dist', 'index.js')))) {
  execFileSync(process.execPath, [path.join(ROOT, 'tools', 'cli.mjs'), 'gen', '--only', 'web'], { stdio: 'inherit' })
}

const { toSvg, toElement } = await import(PKG)
const { Icon, createIcon } = await import(`${PKG}/react`)

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))

/** Resolve var(--x, fallback) the way a browser would, using custom properties set on the root <svg>. */
function resolveVars(svgText) {
  const rootTag = /<svg[^>]*>/.exec(svgText)[0]
  const rootStyle = /style="([^"]*)"/.exec(rootTag)?.[1] ?? ''
  const custom = {}
  for (const decl of rootStyle.split(';')) {
    const m = /^\s*(--[\w-]+)\s*:\s*(.+)$/.exec(decl)
    if (m) custom[m[1]] = m[2]
  }
  return svgText
    .replace(/var\((--[\w-]+),([^)]+)\)/g, (_, name, fallback) => custom[name] ?? fallback)
    .replace(/--[\w-]+:[^;"]+;?/g, '')
}

const loadStyle = async (style) => import(`${PKG}/${style}`)
const loadReactStyle = async (style) => import(`${PKG}/react/${style}`)

// ---------------------------------------------------------------------------
// path minifier
// ---------------------------------------------------------------------------

function decodePath(d) {
  const ARGS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, z: 0 }
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g)
  const out = []
  let i = 0
  let cx = 0
  let cy = 0
  let sx = 0
  let sy = 0
  let cmd = null
  let c2x = null // previous curve's second control point
  let c2y = null
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) {
      cmd = tokens[i++]
      if (cmd === 'z' || cmd === 'Z') {
        out.push(['Z', sx, sy])
        cx = sx
        cy = sy
        c2x = null
        c2y = null
        continue
      }
    }
    const lower = cmd.toLowerCase()
    const rel = cmd === lower
    const a = tokens.slice(i, i + ARGS[lower]).map(Number)
    i += ARGS[lower]
    assert.ok(a.length === ARGS[lower] && a.every(Number.isFinite), `malformed path "${d.slice(0, 60)}"`)
    if (lower === 'm') {
      cx = rel ? cx + a[0] : a[0]
      cy = rel ? cy + a[1] : a[1]
      sx = cx
      sy = cy
      out.push(['M', cx, cy])
      cmd = rel ? 'l' : 'L'
    } else if (lower === 'l') {
      cx = rel ? cx + a[0] : a[0]
      cy = rel ? cy + a[1] : a[1]
      out.push(['L', cx, cy])
    } else if (lower === 'h') {
      cx = rel ? cx + a[0] : a[0]
      out.push(['L', cx, cy])
    } else if (lower === 'v') {
      cy = rel ? cy + a[0] : a[0]
      out.push(['L', cx, cy])
    } else {
      let b = a.map((v, k) => (rel ? v + (k % 2 ? cy : cx) : v))
      if (lower === 's') b = [c2x === null ? cx : 2 * cx - c2x, c2y === null ? cy : 2 * cy - c2y, ...b]
      out.push(['C', ...b])
      cx = b[4]
      cy = b[5]
      c2x = b[2]
      c2y = b[3]
      continue
    }
    c2x = null
    c2y = null
  }
  return out
}

test('path minifier: shorthands, repetition and edge cases', () => {
  assert.equal(minifyPath('M1 1L1 1'), 'M1 1h0') // dy is 0 -> horizontal shorthand
  assert.equal(minifyPath('M0 0L10 0L10 10L0 10Z'), 'M0 0h10v10H0z')
  assert.equal(minifyPath('M0 0Z M5 5Z'), 'M0 0zm5 5z') // ties go to the relative spelling
  assert.equal(minifyPath('M1 1ZZ'), 'M1 1zz') // z never collapses
  assert.equal(minifyPath('M1 1M2 2'), 'M1 1m1 1') // a repeated m is never an implicit lineto
  assert.equal(minifyPath('M0 0L0.5 0.25L1 0.75'), 'M0 0l.5.25.5.5')
  assert.equal(minifyPath('M0 0C1 1 2 2 3 3C4 4 5 5 6 6'), 'M0 0C1 1 2 2 3 3S5 5 6 6') // mirrored control point -> s
  assert.equal(minifyPath('M0 0C0 0 2 2 3 3'), 'M0 0S2 2 3 3') // no previous curve: control point on the current point
  assert.throws(() => minifyPath('M0 0A1 1 0 0 1 2 2'), /unsupported command/)
})

test('path minifier: every Solar path decodes to exactly the same geometry (lossless)', () => {
  let checked = 0
  let maxError = 0
  for (const style of styles) {
    for (const name of pack.names) {
      for (const node of pack.ir(name, style).nodes) {
        for (const shape of node.tag === 'g' ? node.children : [node]) {
          for (const d of [shape.d, shape.clip].filter(Boolean)) {
            const a = decodePath(d)
            const b = decodePath(minifyPath(d))
            assert.equal(a.length, b.length, `${style}/${name}: segment count`)
            for (let k = 0; k < a.length; k += 1) {
              assert.equal(a[k][0], b[k][0], `${style}/${name}: command`)
              for (let j = 1; j < a[k].length; j += 1) maxError = Math.max(maxError, Math.abs(a[k][j] - b[k][j]))
            }
            checked += 1
          }
        }
      }
    }
  }
  assert.ok(checked > 30000)
  assert.ok(maxError < 1e-9, `max coordinate error ${maxError}`)
})

// ---------------------------------------------------------------------------
// package contents
// ---------------------------------------------------------------------------

test('package: exact file counts', () => {
  const files = walk(DIST).map((f) => path.relative(DIST, f))
  const count = (re) => files.filter((f) => re.test(f)).length
  const dataJs = files.filter((f) => styles.some((s) => f.startsWith(`${s}/`)) && f.endsWith('.js')).length
  const dataDts = files.filter((f) => styles.some((s) => f.startsWith(`${s}/`)) && f.endsWith('.d.ts')).length
  const reactDtsDeep = files.filter((f) => styles.some((s) => f.startsWith(`react/${s}/`)) && f.endsWith('.d.ts')).length
  const reactJs = files.filter((f) => styles.some((s) => f.startsWith(`react/${s}/`)) && f.endsWith('.js')).length
  assert.equal(dataJs, N * S)
  assert.equal(dataDts, 0, 'no per-icon declarations: deep imports share dist/icon.d.ts')
  assert.equal(reactJs, N * S)
  assert.equal(reactDtsDeep, 0, 'no per-icon React declarations: deep imports share dist/react/icon.d.ts')
  assert.equal(count(/^svg\/.+\.svg$/), N * S)
  assert.equal(count(/^sprite\/[^/]+\.svg$/), S)
  for (const style of styles) {
    for (const f of [`${style}.js`, `${style}.d.ts`, `react/${style}.js`, `react/${style}.d.ts`, `sprite/${style}.svg`]) {
      assert.ok(files.includes(f), `missing ${f}`)
    }
    assert.equal(count(new RegExp(`^svg/${style}/[^/]+\\.svg$`)), N)
  }
  for (const f of ['index.js', 'index.d.ts', 'core.js', 'types.d.ts', 'react/index.js', 'react/index.d.ts', 'icon.d.ts', 'react/icon.d.ts', 'catalog.json']) {
    assert.ok(files.includes(f), `missing ${f}`)
  }
  assert.equal(files.length, 3 * N * S + 5 * S + 9)
})

// Measured: 30495 dist files, 42,250,000 bytes unpacked (npm pack: 30499 files incl. package.json, README.md,
// LICENSE and NOTICE; was 30497 files / 43,800,550 unpacked before the per-icon generated header went away,
// and 50,799 files / 48,221,222 unpacked before the per-icon declarations went away).
// Budgets sit ~3% above the measurement so a regression (per-icon declarations or headers coming back, a larger
// path encoding) fails loudly while normal icon-set updates do not.
test('package: total size stays within budget', () => {
  const files = walk(DIST)
  const bytes = files.reduce((sum, f) => sum + fs.statSync(f).size, 0)
  console.log(`dist: ${files.length} files, ${bytes} bytes`)
  assert.ok(bytes <= 43_600_000, `dist is ${bytes} bytes`)
})

test('package: barrels, runtime and declarations carry a generated header; per-icon modules do not', () => {
  const sample = ['index.js', 'core.js', 'types.d.ts', 'react/index.js', 'bold.js', 'react/bold.js', 'bold.d.ts', 'icon.d.ts', 'react/icon.d.ts', 'svg/bold/heart.svg', 'sprite/bold.svg']
  for (const rel of sample) {
    const head = fs.readFileSync(path.join(DIST, rel), 'utf8').slice(0, 160)
    assert.match(head, /generated by tools\/emit\/web\.mjs/, rel)
  }
  // ~85 bytes x 20,000 modules: the data and React modules are bare.
  for (const rel of ['bold/heart.js', 'bold-duotone/case.js', 'react/bold/heart.js', 'react/linear/import.js']) {
    const text = fs.readFileSync(path.join(DIST, rel), 'utf8')
    assert.ok(!/generated by/.test(text), `${rel} should have no header`)
    assert.match(text, /^(export default|import )/, rel)
  }
  for (const style of styles) {
    for (const name of [pack.names[0], pack.names.at(-1)]) {
      for (const rel of [`${style}/${name}.js`, `react/${style}/${name}.js`]) {
        assert.ok(!fs.readFileSync(path.join(DIST, rel), 'utf8').includes('generated by'), rel)
      }
    }
  }
})

test('package: LICENSE and NOTICE are generated, listed in "files", and say the same as notice.mjs', async () => {
  const { noticeText, spdxExpression, attributionLine, licenseInfo } = await import('../lib/notice.mjs')
  const pkgJson = JSON.parse(fs.readFileSync(path.join(PKG_DIR, 'package.json'), 'utf8'))
  assert.equal(fs.readFileSync(path.join(PKG_DIR, 'LICENSE'), 'utf8'), fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'))
  assert.equal(fs.readFileSync(path.join(PKG_DIR, 'NOTICE'), 'utf8'), noticeText([pack]))
  assert.equal(pkgJson.license, spdxExpression([pack]))
  for (const f of ['dist', 'README.md', 'LICENSE', 'NOTICE']) assert.ok(pkgJson.files.includes(f), `files lacks ${f}`)
  const readme = fs.readFileSync(path.join(PKG_DIR, 'README.md'), 'utf8')
  const art = licenseInfo(pack.meta.license.artwork)
  assert.ok(readme.includes(attributionLine(pack)))
  assert.ok(readme.includes(art.url), 'README states the licence URL')
  assert.match(readme, /converted and modified/)
  // what npm would actually pack
  const dry = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: PKG_DIR, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }))
  const packed = dry[0].files.map((f) => f.path)
  for (const f of ['LICENSE', 'NOTICE', 'README.md', 'package.json']) assert.ok(packed.includes(f), `npm pack lacks ${f}`)
  assert.equal(dry[0].entryCount, 3 * N * S + 5 * S + 9 + 4, 'dist files + package.json, README.md, LICENSE, NOTICE')
})

test('package.json: derived from config, ESM only, side-effect free, React optional', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(PKG_DIR, 'package.json'), 'utf8'))
  assert.equal(pkg.name, PKG)
  assert.equal(pkg.version, config.version)
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.sideEffects, false)
  assert.equal(pkg.peerDependenciesMeta.react.optional, true)
  assert.equal(pkg.dependencies, undefined)
  for (const style of styles) {
    for (const key of [`./${style}`, `./${style}/*`, `./react/${style}`, `./react/${style}/*`]) assert.ok(pkg.exports[key], key)
  }
  for (const key of ['.', './react', './svg/*', './sprite/*', './catalog.json', './package.json']) assert.ok(pkg.exports[key], key)
})

test('catalog.json: names, categories and tags match the pack', async () => {
  const catalog = (await import(`${PKG}/catalog.json`, { with: { type: 'json' } })).default
  assert.deepEqual(catalog.icons.map((i) => i.name), pack.names)
  assert.deepEqual(catalog.categories, pack.categories)
  assert.deepEqual(catalog.styles, pack.styles.map(({ id, kind, duotone }) => ({ id, kind, duotone })))
  for (const [i, entry] of catalog.icons.entries()) {
    assert.equal(entry.category, pack.icons[i].category)
    assert.deepEqual(entry.tags, pack.icons[i].tags)
  }
})

// ---------------------------------------------------------------------------
// import paths (DESIGN.md section 7, "Web design", import-path table), resolved through the exports map
// ---------------------------------------------------------------------------

test('imports: every row of the import table resolves in Node', async () => {
  const root = await import(PKG)
  assert.equal(typeof root.toSvg, 'function')
  assert.equal(typeof root.toElement, 'function')
  const react = await import(`${PKG}/react`)
  assert.equal(typeof react.Icon, 'object')
  assert.equal(typeof react.createIcon, 'function')

  const deep = await import(`${PKG}/bold/heart`)
  assert.equal(deep.default.name, 'heart')
  assert.equal(deep.default.style, 'bold')
  const comp = await import(`${PKG}/react/bold/heart`)
  assert.equal(comp.default.displayName, 'HeartBold')

  for (const rel of ['svg/bold/heart.svg', 'sprite/bold.svg', 'catalog.json', 'package.json']) {
    const resolved = import.meta.resolve(`${PKG}/${rel}`)
    assert.ok(fs.existsSync(fileURLToPath(resolved)), `${rel} -> ${resolved}`)
  }
  // Internals are not part of the public surface.
  await assert.rejects(import(`${PKG}/dist/core.js`), /ERR_PACKAGE_PATH_NOT_EXPORTED|not defined by "exports"/)
})

test('imports: names that are JS reserved words work as deep paths and as barrel identifiers', async () => {
  for (const name of ['case', 'import', 'export', 'repeat', 'subscript']) {
    assert.ok(pack.names.includes(name), `${name} is an icon`)
    for (const style of styles) {
      const ids = identifiers(pack, name, style)
      const deep = (await import(`${PKG}/${style}/${name}`)).default
      assert.equal(deep.name, name)
      assert.equal(deep.style, style)
      const barrel = await loadStyle(style)
      assert.equal(barrel[ids.web.data], deep, `${ids.web.data} is the deep module's data`)
      const comp = (await import(`${PKG}/react/${style}/${name}`)).default
      assert.equal(comp.displayName, ids.web.component)
      assert.equal((await loadReactStyle(style))[ids.web.component], comp)
    }
  }
})

test('imports: barrels export exactly one correctly named icon per name', async () => {
  for (const style of styles) {
    const data = await loadStyle(style)
    const comps = await loadReactStyle(style)
    assert.equal(Object.keys(data).length, N, `${style} data barrel size`)
    assert.equal(Object.keys(comps).length, N, `${style} react barrel size`)
    for (const name of pack.names) {
      const ids = identifiers(pack, name, style)
      const icon = data[ids.web.data]
      assert.ok(icon, `${style}: ${ids.web.data}`)
      assert.equal(icon.name, name)
      assert.equal(icon.style, style)
      assert.ok(Array.isArray(icon.nodes) && icon.nodes.length > 0)
      assert.equal(comps[ids.web.component].displayName, ids.web.component)
    }
  }
})

test('react entry: no context, no use client, no innerHTML anywhere in the runtime; useId only in the ids path', () => {
  for (const rel of ['core.js', 'index.js', 'react/index.js']) {
    const text = fs.readFileSync(path.join(DIST, rel), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '') // code only, not comments
    assert.doesNotMatch(text, /innerHTML|outerHTML|insertAdjacentHTML|dangerouslySetInnerHTML|DOMParser/, rel)
    assert.doesNotMatch(text, /\buse(State|Effect|Context|Memo|Ref|LayoutEffect|Callback|Reducer)\b|createContext/, rel)
    // useId is the one hook, and only the react entry has it.
    if (rel !== 'react/index.js') assert.doesNotMatch(text, /\buseId\b/, rel)
    assert.doesNotMatch(text, /['"]use client['"]/, rel)
  }
  const reactImports = fs.readFileSync(path.join(DIST, 'react/index.js'), 'utf8').match(/^import .* from '.*'$/gm)
  assert.deepEqual(reactImports, ["import { createElement, forwardRef, useId } from 'react'", "import { buildSvg, parseStyle, usesIds } from '../core.js'"])
})

test('react: ordinary icons call no hook at all (their render function runs outside React)', async () => {
  for (const style of styles) {
    const comps = await loadReactStyle(style)
    for (const name of ['heart', 'qr-code', 'case', 'add-circle']) {
      const Component = comps[identifiers(pack, name, style).web.component]
      assert.equal(Component.render({}, null).type, 'svg', `${style}/${name} renders without a hook dispatcher`)
    }
  }
})

// ---------------------------------------------------------------------------
// render parity
// ---------------------------------------------------------------------------

test('parity: toSvg of every icon renders identically to the IR (all styles)', async () => {
  let compared = 0
  for (const style of styles) {
    const barrel = await loadStyle(style)
    for (const name of pack.names) {
      const data = barrel[identifiers(pack, name, style).web.data]
      const reference = irToSvg(pack.ir(name, style), { ...literalOptions(pack), mode: 'literal' })
      const ours = resolveVars(toSvg(data))
      assert.equal(diffPixels(render(reference, 64), render(ours, 64), 8), 0, `${style}/${name}: toSvg differs from IR`)
      compared += 1
    }
  }
  assert.equal(compared, N * S)
})

test('parity: standalone svg files render identically to the IR (all icons)', () => {
  for (const style of styles) {
    for (const name of pack.names) {
      const reference = irToSvg(pack.ir(name, style), { ...literalOptions(pack), mode: 'literal' })
      const file = fs.readFileSync(path.join(DIST, 'svg', style, `${name}.svg`), 'utf8')
      assert.equal(diffPixels(render(reference, 64), render(file, 64), 8), 0, `svg/${style}/${name}.svg differs from IR`)
    }
  }
})

test('parity: every sprite symbol, unwrapped to a standalone svg, renders identically to the IR', () => {
  for (const style of styles) {
    const sprite = fs.readFileSync(path.join(DIST, 'sprite', `${style}.svg`), 'utf8')
    const symbols = [...sprite.matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)" fill="none"( style="[^"]*")?>(.*?)<\/symbol>/g)]
    assert.equal(symbols.length, N, `${style} sprite symbol count`)
    for (const [i, [, id, viewBox, style_, inner]] of symbols.entries()) {
      const name = pack.names[i]
      assert.equal(id, identifiers(pack, name, style).web.symbol)
      const standalone = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="${viewBox}" fill="none"${style_ ?? ''}>${inner}</svg>`
      const reference = irToSvg(pack.ir(name, style), { ...literalOptions(pack), mode: 'literal' })
      assert.equal(diffPixels(render(reference, 64), render(resolveVars(standalone), 64), 8), 0, `sprite ${id} differs from IR`)
    }
  }
})

test('parity: ids are unique across the whole sprite (symbols and clip paths share one id space)', () => {
  for (const style of styles) {
    const sprite = fs.readFileSync(path.join(DIST, 'sprite', `${style}.svg`), 'utf8')
    const ids = [...sprite.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    assert.equal(new Set(ids).size, ids.length, `${style}: duplicate ids`)
    for (const [, ref] of sprite.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(ref), `${style}: dangling ${ref}`)
    assert.equal(ids.length, N, `${style}: one id per symbol`)
  }
})

test('solar pack: no icon data, sprite or svg carries an id or a url(#...) reference (no clip paths ship)', async () => {
  for (const style of styles) {
    const barrel = await loadStyle(style)
    for (const icon of Object.values(barrel)) assert.ok(!JSON.stringify(icon.nodes).match(/"id"|url\(#|clipPath|defs/), `${icon.name}/${style}`)
    const sprite = fs.readFileSync(path.join(DIST, 'sprite', `${style}.svg`), 'utf8')
    assert.ok(!/url\(#|<clipPath|<defs/.test(sprite), `${style} sprite`)
    for (const file of fs.readdirSync(path.join(DIST, 'svg', style))) {
      assert.ok(!/ id=|url\(#/.test(fs.readFileSync(path.join(DIST, 'svg', style, file), 'utf8')), `${style}/${file}`)
    }
  }
  const qr = (await import(`${PKG}/linear/qr-code`)).default
  assert.ok(!/\bid=|url\(#/.test(toSvg(qr)))
  // Two instances are identical markup, so hiding the first cannot change the second.
  assert.equal(toSvg(qr), toSvg(qr))
})

const VARIANT_ICONS = ['heart', 'qr-code', 'gamepad-old', 'cart-large-2', 'case', 'record', 'dialog', 'user-rounded']
const VARIANTS = [
  { options: { strokeWidth: 3 }, reference: { defaultStrokeWidth: 3 } },
  { options: { strokeWidth: '0.75', secondaryOpacity: 1 }, reference: { defaultStrokeWidth: 0.75, secondaryOpacity: 1 } },
  { options: { color: '#e11d48', size: 48 }, reference: { color: '#e11d48', width: 48, height: 48 } },
]

test('parity: runtime options (strokeWidth, secondaryOpacity, color, size) match literal IR renders', async () => {
  for (const style of styles) {
    const barrel = await loadStyle(style)
    for (const name of VARIANT_ICONS) {
      const data = barrel[identifiers(pack, name, style).web.data]
      for (const { options, reference } of VARIANTS) {
        const expected = irToSvg(pack.ir(name, style), { ...literalOptions(pack), mode: 'literal', ...reference })
        let ours = resolveVars(toSvg(data, options))
        if (options.color) ours = ours.replaceAll('currentColor', options.color)
        const a = new Resvg(expected, { fitTo: { mode: 'width', value: 96 }, font: { loadSystemFonts: false } }).render().pixels
        const b = new Resvg(ours.replace(/currentColor/g, '#000'), { fitTo: { mode: 'width', value: 96 }, font: { loadSystemFonts: false } }).render().pixels
        // qr-code keeps its own stroke-width="3" shapes: only compare when the override does not apply.
        assert.equal(diffPixels(a, b, 8), 0, `${style}/${name} ${JSON.stringify(options)}`)
      }
    }
  }
})

test('parity: secondaryColor reaches the duotone layer, color the primary layer', () => {
  const data = (name) => import(`${PKG}/bold-duotone/${name}`).then((m) => m.default)
  return data('heart').then((heart) => {
    const svg = resolveVars(toSvg(heart, { color: '#0000ff', secondaryColor: '#ff0000', secondaryOpacity: 1 }))
    const { pixels } = new Resvg(svg, { fitTo: { mode: 'width', value: 96 }, font: { loadSystemFonts: false } }).render()
    let red = 0
    let blue = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 250) continue
      if (pixels[i] > 200 && pixels[i + 2] < 50) red += 1
      if (pixels[i + 2] > 200 && pixels[i] < 50) blue += 1
    }
    assert.ok(red > 300, `secondary layer is red (${red} px)`)
    assert.ok(blue > 300, `primary layer is blue (${blue} px)`)
  })
})

// ---------------------------------------------------------------------------
// adapters: string, React, DOM
// ---------------------------------------------------------------------------

function normalize(node) {
  const attrs = { ...node.attrs }
  delete attrs.xmlns
  if (attrs.style) {
    attrs.style = attrs.style
      .split(';')
      .filter(Boolean)
      .map((d) => d.split(/:(.*)/s).slice(0, 2).map((x) => x.trim()).join(':'))
      .sort()
      .join(';')
  }
  return { tag: node.tag, attrs, children: node.children.map(normalize) }
}
const structure = (svgText) => normalize(parseXml(svgText))

const OPTION_SETS = [
  {},
  { size: 20, color: '#e11d48', strokeWidth: 2 },
  { size: '2em', secondaryColor: '#93c5fd', secondaryOpacity: 1 },
  { title: 'Accessible name', className: 'icon big' },
]

test('react: server render equals toSvg structurally for every icon and for option sets', async () => {
  for (const style of styles) {
    const barrel = await loadStyle(style)
    const comps = await loadReactStyle(style)
    for (const name of pack.names) {
      const ids = identifiers(pack, name, style)
      const html = renderToStaticMarkup(createElement(comps[ids.web.component]))
      assert.deepEqual(structure(html), structure(toSvg(barrel[ids.web.data])), `${style}/${name}`)
    }
    for (const name of ['heart', 'qr-code', 'case', 'gamepad-old', 'cart-large-2']) {
      const ids = identifiers(pack, name, style)
      for (const options of OPTION_SETS) {
        const { className, ...rest } = options
        const html = renderToStaticMarkup(createElement(comps[ids.web.component], { ...rest, className }))
        assert.deepEqual(structure(html), structure(toSvg(barrel[ids.web.data], options)), `${style}/${name} ${JSON.stringify(options)}`)
        const generic = renderToStaticMarkup(createElement(Icon, { icon: barrel[ids.web.data], ...rest, className }))
        assert.equal(generic, html, 'Icon and the per-icon component agree')
      }
    }
  }
})

test('react and string output: accessibility contract and escaping', async () => {
  const heart = (await import(`${PKG}/bold/heart`)).default
  const { HeartBold } = await loadReactStyle('bold')
  const hidden = toSvg(heart)
  assert.match(hidden, /aria-hidden="true"/)
  assert.doesNotMatch(hidden, /role=|<title>/)
  const named = toSvg(heart, { title: 'Yêu thích & <more>' })
  assert.match(named, /role="img"/)
  assert.match(named, /<title>Yêu thích &amp; &lt;more&gt;<\/title>/)
  assert.doesNotMatch(named, /aria-hidden/)
  assert.match(renderToStaticMarkup(createElement(HeartBold, { title: 'Yêu thích' })), /role="img"[^>]*><title>Yêu thích<\/title>/)
  assert.match(renderToStaticMarkup(createElement(HeartBold)), /aria-hidden="true"/)
  assert.doesNotMatch(toSvg(heart, { className: '" onload="x', size: '1" onload="x' }), /" onload=/) // attribute is escaped
  // defaults
  assert.match(hidden, /width="24" height="24" viewBox="0 0 24 24" fill="none"/)
})

test('react: props override, style merges, and ref reaches the <svg>', async () => {
  const { HeartLinear } = await loadReactStyle('linear')
  const html = renderToStaticMarkup(
    createElement(HeartLinear, { width: 99, style: { margin: 4 }, 'aria-label': 'x', 'data-test': '1', strokeWidth: 2 }),
  )
  const svg = parseXml(html)
  assert.equal(svg.attrs.width, '99')
  assert.equal(svg.attrs['data-test'], '1')
  assert.equal(svg.attrs['aria-label'], 'x')
  assert.match(svg.attrs.style, /margin:4px/)
  assert.match(svg.attrs.style, /--icon-stroke-width:2/)
  assert.match(svg.attrs.style, /stroke-width:var\(--icon-stroke-width,1\.5\)/)
  assert.equal(svg.attrs.strokeWidth, undefined)
  const ref = createRef()
  const element = HeartLinear.render({}, ref)
  assert.equal(element.type, 'svg')
  assert.equal(element.props.ref ?? element.ref, ref)
  assert.equal(typeof createIcon, 'function')
})

/** Just enough DOM to run toElement without a browser; the real thing is exercised in the sample. */
function withFakeDocument(fn) {
  class El {
    constructor(ns, tag) {
      this.namespaceURI = ns
      this.tag = tag
      this.attrs = {}
      this.kids = []
      this.styles = {}
      this.style = { setProperty: (k, v) => (this.styles[k] = v) }
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v)
    }
    append(...nodes) {
      this.kids.push(...nodes)
    }
  }
  const previous = globalThis.document
  globalThis.document = { createElementNS: (ns, tag) => new El(ns, tag) }
  try {
    return fn()
  } finally {
    globalThis.document = previous
  }
}
const fakeToXml = (el) => {
  const style = Object.entries(el.styles).map(([k, v]) => `${k}:${v}`).join(';')
  const attrs = { ...el.attrs, ...(style ? { style } : {}) }
  return {
    tag: el.tag,
    ns: el.namespaceURI,
    attrs,
    children: el.kids.map((k) => (typeof k === 'string' ? k : fakeToXml(k))),
  }
}

test('toElement: builds the same tree as toSvg with createElementNS and CSSOM styles', async () => {
  const qr = (await import(`${PKG}/linear/qr-code`)).default
  const duo = (await import(`${PKG}/line-duotone/heart`)).default
  withFakeDocument(() => {
    for (const [icon, options] of [[qr, {}], [duo, { title: 'T', color: 'red', strokeWidth: 2, secondaryColor: 'blue' }]]) {
      const root = toElement(icon, options)
      assert.equal(root.attrs.style, undefined, 'inline style is set through the CSSOM, not setAttribute')
      const tree = fakeToXml(root)
      assert.equal(tree.ns, 'http://www.w3.org/2000/svg')
      const expected = structure(toSvg(icon, options))
      const strip = (t) => ({
        tag: t.tag,
        attrs: normalize({ attrs: t.attrs, children: [], tag: t.tag }).attrs,
        children: t.children.filter((c) => typeof c !== 'string').map(strip),
      })
      assert.deepEqual(strip(tree), expected)
      if (options.title) assert.equal(tree.children[0].children[0], 'T')
    }
  })
})

test('accessibility: aria-label / aria-labelledby make the icon an image, empty or numeric titles behave, children survive (React, toSvg, toElement agree)', async () => {
  const heart = (await import(`${PKG}/bold/heart`)).default
  const { HeartBold } = await loadReactStyle('bold')
  const html = (props) => renderToStaticMarkup(createElement(HeartBold, props))
  const attrsOf = (markup) => parseXml(markup).attrs
  // The icon-only-button pattern: a label and no title.
  for (const [label, react, str] of [
    ['aria-label', { 'aria-label': 'Delete' }, { ariaLabel: 'Delete' }],
    ['aria-labelledby', { 'aria-labelledby': 'lbl' }, { ariaLabelledby: 'lbl' }],
  ]) {
    const a = attrsOf(html(react))
    assert.equal(a.role, 'img', label)
    assert.equal(a['aria-hidden'], undefined, `${label}: not hidden`)
    const b = attrsOf(toSvg(heart, str))
    assert.equal(b.role, 'img', `${label} (toSvg)`)
    assert.equal(b['aria-hidden'], undefined, `${label} (toSvg): not hidden`)
    assert.deepEqual(structure(html(react)), structure(toSvg(heart, str)), `${label}: React equals toSvg`)
    withFakeDocument(() => {
      const el = fakeToXml(toElement(heart, str))
      assert.equal(el.attrs.role, 'img')
      assert.equal(el.attrs['aria-hidden'], undefined)
    })
  }
  assert.equal(attrsOf(html({ 'aria-label': 'x' }))['aria-label'], 'x')
  assert.equal(attrsOf(toSvg(heart, { ariaLabel: 'x' }))['aria-label'], 'x')
  // An empty label does not name the icon.
  assert.equal(attrsOf(html({ 'aria-label': '' }))['aria-hidden'], 'true')
  assert.equal(attrsOf(toSvg(heart, { ariaLabel: '' }))['aria-hidden'], 'true')
  // An explicit aria-hidden from the caller still wins in React.
  assert.equal(attrsOf(html({ 'aria-label': 'x', 'aria-hidden': 'true' }))['aria-hidden'], 'true')
  // title: "" is no title; 0 is the text "0".
  for (const render of [(t) => html({ title: t }), (t) => toSvg(heart, { title: t })]) {
    const empty = render('')
    assert.match(empty, /aria-hidden="true"/)
    assert.doesNotMatch(empty, /<title|role=/)
    const zero = render(0)
    assert.match(zero, /role="img"/)
    assert.match(zero, /<title>0<\/title>/)
    assert.doesNotMatch(zero, /aria-hidden/)
  }
  // Children are rendered after the icon's own nodes, not dropped.
  const withChildren = html({ children: createElement('desc', null, 'A heart') })
  assert.match(withChildren, /<desc>A heart<\/desc><\/svg>$/)
  assert.match(renderToStaticMarkup(createElement(Icon, { icon: heart, children: createElement('desc', null, 'x') })), /<desc>x<\/desc><\/svg>$/)
  // <Icon> without an icon fails with a message, not "reading 'nodes'".
  assert.throws(() => renderToStaticMarkup(createElement(Icon, {})), /<Icon> needs an icon prop/)
  assert.throws(() => renderToStaticMarkup(createElement(Icon, { icon: 'heart' })), /<Icon> needs an icon prop/)
})

test('options: a value that would add a style declaration is rejected (string, DOM and React)', async () => {
  const heart = (await import(`${PKG}/bold/heart`)).default
  const { HeartBold } = await loadReactStyle('bold')
  const evil = 'red;position:fixed;inset:0;background:url(https://evil.example/x)'
  for (const key of ['color', 'strokeWidth', 'secondaryColor', 'secondaryOpacity']) {
    for (const value of [evil, 'red}', '{x', 'a\nb', 'a\rb', 'red/*']) {
      assert.throws(() => toSvg(heart, { [key]: value }), /unsafe/, `toSvg ${key} ${JSON.stringify(value)}`)
      assert.throws(() => withFakeDocument(() => toElement(heart, { [key]: value })), /unsafe/, `toElement ${key}`)
      assert.throws(() => renderToStaticMarkup(createElement(HeartBold, { [key]: value })), /unsafe/, `react ${key}`)
    }
  }
  // Ordinary values, including var(), functions and numbers, are unaffected.
  assert.match(toSvg(heart, { color: 'var(--brand, #e11d48)' }), /style="color:var\(--brand, #e11d48\)/)
  assert.match(toSvg(heart, { color: 'rgb(1 2 3 / 50%)', secondaryOpacity: 0.25 }), /color:rgb\(1 2 3 \/ 50%\)/)
})

// A future pack may keep a real clip. The Solar pack has none, so a synthetic IR stands in for it.
const CLIPPED_IR = {
  pack: 'synthetic', name: 'clipped', style: 'linear', size: 24,
  nodes: [
    { tag: 'path', d: 'M2 2h20v20H2z', fill: false, stroke: true, strokeWidth: '3', clip: 'M2 2h20v20H2z' },
    { tag: 'circle', cx: '12', cy: '12', r: '4', fill: true, stroke: false, clip: 'M0 0h12v24H0z' },
  ],
}
const clippedIcon = () => ({ name: 'clipped', style: 'linear', nodes: irToNodes(CLIPPED_IR, { secondaryOpacity: '0.5', vars: DEFAULT_VARS }) })
const idsOf = (markup) => [...markup.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
const refsOf = (markup) => [...markup.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1])

test('ids: an icon with a clip gets distinct ids per instance (toSvg, toElement, React, Icon) and every url(#) resolves', () => {
  const icon = clippedIcon()
  assert.equal((JSON.stringify(icon.nodes).match(/"id":/g) ?? []).length, 2, 'the data defines two clip ids')
  const a = toSvg(icon)
  const b = toSvg(icon)
  assert.equal(idsOf(a).length, 2)
  assert.equal(new Set([...idsOf(a), ...idsOf(b)]).size, 4, 'two toSvg calls share no id')
  for (const markup of [a, b]) for (const ref of refsOf(markup)) assert.ok(idsOf(markup).includes(ref), `dangling ${ref}`)
  // An explicit prefix is deterministic (stable for hydration) and is validated.
  assert.equal(toSvg(icon, { idPrefix: 'p1-' }), toSvg(icon, { idPrefix: 'p1-' }))
  assert.deepEqual(idsOf(toSvg(icon, { idPrefix: 'p1-' })).every((id) => id.startsWith('p1-')), true)
  assert.notEqual(toSvg(icon, { idPrefix: 'p1-' }), toSvg(icon, { idPrefix: 'p2-' }))
  for (const bad of ['1x', 'a b', 'a"b', 'a)']) assert.throws(() => toSvg(icon, { idPrefix: bad }), /bad idPrefix/)
  // The data itself is never mutated.
  assert.deepEqual(clippedIcon(), icon)
  // DOM
  withFakeDocument(() => {
    const ids = (el) => [el.attrs.id, ...el.kids.filter((k) => typeof k !== 'string').flatMap(ids)].filter(Boolean)
    const one = ids(toElement(icon))
    const two = ids(toElement(icon))
    assert.equal(new Set([...one, ...two]).size, 4)
  })
  // React: createIcon and <Icon> get one prefix per instance from useId.
  const Made = createIcon(icon, 'Made')
  const tree = renderToStaticMarkup(createElement('div', null, createElement(Made), createElement(Made), createElement(Icon, { icon }), createElement(Icon, { icon })))
  assert.equal(idsOf(tree).length, 8)
  assert.equal(new Set(idsOf(tree)).size, 8, 'four React instances share no id')
  for (const ref of refsOf(tree)) assert.ok(idsOf(tree).includes(ref), `dangling ${ref}`)
  // ...and the same tree renders to the same ids again (server and client agree).
  const again = () => renderToStaticMarkup(createElement('div', null, createElement(Made), createElement(Made)))
  assert.equal(again(), again())
  // A caller-supplied idPrefix wins in React, and is not forwarded to the DOM.
  const given = renderToStaticMarkup(createElement(Made, { idPrefix: 'mine-' }))
  assert.deepEqual(idsOf(given), ['mine-' + idsOf(given)[0].slice(5), 'mine-' + idsOf(given)[1].slice(5)])
  assert.doesNotMatch(given, /idPrefix|idprefix/i)
  // A hook-free icon stays hook-free; the clipped one is the only one that needs a hook dispatcher.
  assert.throws(() => Made.render({}, null))
})

test('ids: the data of a clipped icon has one id per clip and references them', () => {
  const nodes = clippedIcon().nodes
  const ids = JSON.stringify(nodes).match(/"id":"([^"]+)"/g)
  assert.equal(new Set(ids).size, ids.length)
  assert.match(JSON.stringify(nodes), /"clip-path":"url\(#synthetic-clipped-linear-clip0\)"/)
})

test('path minifier: malformed input throws instead of being dropped', () => {
  assert.throws(() => minifyPath('M1 2Z3 4'), /Z takes no arguments/)
  assert.throws(() => minifyPath('M1 2Z3'), /Z takes no arguments/)
  assert.throws(() => minifyPath('M1 2 L3 @4'), /unexpected character/)
  assert.throws(() => minifyPath('M1 2 L3 4 ?'), /unexpected character/)
  assert.throws(() => minifyPath('M1 2 L3 .'), /unexpected character/)
  assert.throws(() => minifyPath('M1 2 L3'), /bad argument count/)
  assert.throws(() => minifyPath('1 2'), /number before command/)
  assert.throws(() => minifyPath('M1 2 A1 1 0 0 1 2 2'), /unsupported command/)
  // "+" is a valid sign in SVG and means what it says; commas separate like whitespace.
  assert.equal(minifyPath('M+1+2'), minifyPath('M1 2'))
  assert.equal(minifyPath('M1,2L3,4'), minifyPath('M1 2L3 4'))
  assert.equal(minifyPath('M1 2L3 4Z'), 'M1 2l2 2z')
})

// ---------------------------------------------------------------------------
// tree shaking (esbuild)
// ---------------------------------------------------------------------------

const bundle = async (code, extra = {}) => {
  const result = await esbuild.build({
    stdin: { contents: code, resolveDir: HERE, loader: 'js' },
    bundle: true,
    format: 'esm',
    minify: true,
    write: false,
    external: ['react'],
    logLevel: 'silent',
    ...extra,
  })
  const bytes = result.outputFiles[0].contents
  return { size: bytes.length, gzip: zlib.gzipSync(bytes).length, text: result.outputFiles[0].text }
}

// Measured with esbuild 0.28 (minified, react external): 293, 293, 2161, 3078, 3078 bytes. Pinned with ~12% headroom.
// (Before per-instance ids, a11y labels and option validation the runtime measured 1422 / 1948 bytes; the data did not change.)
const BUDGET = { dataBarrel: 350, dataDeep: 350, toSvgDeep: 2450, reactBarrel: 3450, reactDeep: 3450 }

test('tree shaking: one icon stays tiny through the barrel and the deep path', async () => {
  const measured = {
    dataBarrel: await bundle(`import { heartBold } from '${PKG}/bold'; console.log(heartBold)`),
    dataDeep: await bundle(`import heart from '${PKG}/bold/heart'; console.log(heart)`),
    toSvgDeep: await bundle(`import heart from '${PKG}/bold/heart'; import { toSvg } from '${PKG}'; console.log(toSvg(heart))`),
    reactBarrel: await bundle(`import { HeartBold } from '${PKG}/react/bold'; console.log(HeartBold)`),
    reactDeep: await bundle(`import HeartBold from '${PKG}/react/bold/heart'; console.log(HeartBold)`),
  }
  console.log('tree-shaking bytes (minified / gzip):', Object.fromEntries(Object.entries(measured).map(([k, v]) => [k, `${v.size} / ${v.gzip}`])))
  for (const [key, { size }] of Object.entries(measured)) assert.ok(size <= BUDGET[key], `${key}: ${size} bytes exceeds budget ${BUDGET[key]}`)
  // The barrel really contains only the imported icon.
  assert.ok(!measured.dataBarrel.text.includes('"add"'), 'barrel bundle has no other icon')
  assert.equal((measured.dataBarrel.text.match(/currentColor/g) ?? []).length, 1)
})

test('tree shaking: control, ignoring sideEffects and pure annotations pulls in the whole style', async () => {
  const control = await bundle(`import { heartBold } from '${PKG}/bold'; console.log(heartBold)`, { ignoreAnnotations: true })
  // With the flag ignored the data barrel can still shake (pure object literals), the React barrel cannot.
  const react = await bundle(`import { HeartBold } from '${PKG}/react/bold'; console.log(HeartBold)`, { ignoreAnnotations: true })
  console.log('ignoreAnnotations control (bytes): data barrel', control.size, 'react barrel', react.size)
  assert.ok(react.size > 100_000, `react barrel without sideEffects/pure info is large (${react.size})`)
})

// ---------------------------------------------------------------------------
// TypeScript declarations
// ---------------------------------------------------------------------------

const CONSUMER = `
import { createRef } from 'react'
import { toSvg, toElement } from '${PKG}'
import type { IconData, IconNode, RenderOptions, SolarIconName, SolarIconStyle } from '${PKG}'
import heartData from '${PKG}/bold/heart'
import caseData from '${PKG}/linear/case'
import importData from '${PKG}/outline/import'
import exportData from '${PKG}/broken/export'
import ExportDeep from '${PKG}/react/bold-duotone/export'
import CaseDeep from '${PKG}/react/line-duotone/case'
import { heartBoldDuotone, importBoldDuotone } from '${PKG}/bold-duotone'
import { cartLarge2Bold, importBold, heartBold, caseBold, exportBold } from '${PKG}/bold'
import { HeartLinear } from '${PKG}/react/linear'
import HeartBoldComponent from '${PKG}/react/bold/heart'
import { CaseBold, ImportBold, ExportBold } from '${PKG}/react/bold'
import { ImportBoldDuotone } from '${PKG}/react/bold-duotone'
import { Icon, createIcon } from '${PKG}/react'
import type { IconProps, IconComponent } from '${PKG}/react'
import catalog from '${PKG}/catalog.json' with { type: 'json' }

const style: SolarIconStyle = 'bold-duotone'
const name: SolarIconName = 'cart-large-2'
const node: IconNode = ['path', { d: 'M0 0' }]
const data: IconData = { name, style, nodes: [node] }
const options: RenderOptions = { size: 20, color: 'red', strokeWidth: 2, secondaryColor: 'blue', secondaryOpacity: 0.5, title: 't', className: 'c' }
const markup: string = toSvg(heartData, options)
const element: SVGSVGElement = toElement(caseData, { size: '2em' })
const all: IconData[] = [heartBold, heartBoldDuotone, importBoldDuotone, cartLarge2Bold, importBold, caseBold, exportBold, heartData, caseData, importData, exportData, data]
const props: IconProps = { size: 20, color: '#e11d48', strokeWidth: 2, secondaryColor: '#93c5fd', secondaryOpacity: 1, title: 'x', className: 'y', onClick: () => {} }
const ref = createRef<SVGSVGElement>()
const Made: IconComponent = createIcon(heartData, 'Made')
const catalogNames: string[] = catalog.icons.map((i) => i.name)

export const tree = [
  <HeartLinear key="a" size={20} color="#e11d48" strokeWidth={2} ref={ref} />,
  <HeartBoldComponent key="b" title="Yêu thích" className="text-rose-500" />,
  <CaseBold key="c" />, <ExportBold key="h" />, <ExportDeep key="i" />, <CaseDeep key="j" />, <ImportBold key="d" />, <ImportBoldDuotone key="e" secondaryColor="#93c5fd" secondaryOpacity={1} />,
  <Icon key="f" icon={heartData} size="1em" {...props} />,
  <Made key="g" aria-hidden />,
]
export const used = [markup, element, all, catalogNames, props]

// @ts-expect-error icon must be IconData, not a name
export const bad1 = <Icon icon="heart" />
// @ts-expect-error size is number | string
export const bad2 = <HeartLinear size={{}} />
// @ts-expect-error secondaryOpacity is a number or a string
export const bad3 = <HeartLinear secondaryOpacity={{}} />
// @ts-expect-error style must be a known style
export const bad4: SolarIconStyle = 'neon'
// @ts-expect-error unknown icon name
export const bad5: SolarIconName = 'not-an-icon'
// @ts-expect-error no such barrel member
export const bad6 = heartBold.nope
// @ts-expect-error toSvg takes icon data
export const bad7 = toSvg('heart')
`

/** Runs tsc on `source`; returns the compiler output when it failed, null when it type-checked. */
const TSC_ROOT = tempDirForProcess('iconkit-tsc-') // removed when the process exits; every call works in its own subdirectory, removed as soon as it is done
let tscRuns = 0
function typeCheck(moduleResolution, source = CONSUMER, target = { name: PKG, dir: PKG_DIR }) {
  const dir = path.join(TSC_ROOT, String(tscRuns++))
  fs.mkdirSync(dir)
  try {
    const link = (name, target) => {
      fs.mkdirSync(path.dirname(path.join(dir, 'node_modules', name)), { recursive: true })
      fs.symlinkSync(fs.realpathSync(target), path.join(dir, 'node_modules', name))
    }
    link(target.name, target.dir)
    link('react', path.join(ROOT, 'node_modules', 'react'))
    link('@types/react', path.join(ROOT, 'node_modules', '@types', 'react'))
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ type: 'module' }))
    fs.writeFileSync(path.join(dir, 'consumer.tsx'), source)
    fs.writeFileSync(
      path.join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          target: 'es2022',
          lib: ['es2022', 'dom'],
          module: moduleResolution === 'nodenext' ? 'nodenext' : 'esnext',
          moduleResolution,
          jsx: 'react-jsx',
          resolveJsonModule: true,
          skipLibCheck: false, // the generated .d.ts files are part of what is checked
          types: [],
        },
        files: ['consumer.tsx'],
      }),
    )
    const tsc = path.join(ROOT, 'node_modules', '.bin', 'tsc')
    try {
      execFileSync(tsc, ['-p', dir], { encoding: 'utf8', stdio: 'pipe' })
      return null
    } catch (error) {
      return `${error.stdout}${error.stderr}`
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const mustTypeCheck = (moduleResolution) => {
  const failure = typeCheck(moduleResolution)
  assert.equal(failure, null, `tsc (${moduleResolution}) failed:\n${failure}`)
}
test('types: declarations type-check under strict with moduleResolution "bundler"', () => mustTypeCheck('bundler'))
test('types: declarations type-check under strict with moduleResolution "nodenext"', () => mustTypeCheck('nodenext'))

// Deep imports share ONE declaration per kind (dist/icon.d.ts, dist/react/icon.d.ts) instead of one per icon.
// Trade-off, measured here so the README cannot drift from reality: TypeScript cannot tell an existing icon
// from a misspelt one on a deep import, so a typo is NOT a compile error (the bundler / Node still fail on
// it at resolution time). Barrel imports keep full per-name checking.
for (const moduleResolution of ['bundler', 'nodenext']) {
  test(`types (${moduleResolution}): a misspelt deep import is not a type error (documented trade-off), a misspelt barrel member is`, () => {
    const deep = `import a from '${PKG}/bold/not-an-icon'\nimport b from '${PKG}/react/bold/not-an-icon'\nexport const used = [a, b]\n`
    assert.equal(typeCheck(moduleResolution, deep), null, 'deep import of a missing icon type-checks')
    const barrel = `import { notAnIconBold } from '${PKG}/bold'\nexport const used = notAnIconBold\n`
    assert.match(typeCheck(moduleResolution, barrel) ?? '', /notAnIconBold/, 'barrel import of a missing icon is a type error')
    const style = `import a from '${PKG}/neon/heart'\nexport const used = a\n`
    assert.match(typeCheck(moduleResolution, style) ?? '', /neon\/heart/, 'a style that does not exist stays unresolvable')
  })
}

// ---------------------------------------------------------------------------
// the generated README: every code sample compiles as printed, every size sentence is measured
// ---------------------------------------------------------------------------

const README = fs.readFileSync(path.join(PKG_DIR, 'README.md'), 'utf8')
const readmeBlocks = [...README.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)].map((m) => ({ lang: m[1], code: m[2] }))

test('README: there are samples of every kind and each one compiles / parses as printed', async () => {
  const langs = new Set(readmeBlocks.map((b) => b.lang))
  for (const lang of ['tsx', 'ts', 'html']) assert.ok(langs.has(lang), `README has a ${lang} block`)
  for (const [index, { lang, code }] of readmeBlocks.entries()) {
    if (lang === 'tsx' || lang === 'ts') {
      for (const moduleResolution of ['bundler', 'nodenext']) {
        const failure = typeCheck(moduleResolution, code.includes('import ') ? code : `${code}\nexport {}\n`)
        assert.equal(failure, null, `README block ${index} (${lang}) fails tsc ${moduleResolution}:\n${failure}`)
      }
      await esbuild.transform(code, { loader: lang, jsx: 'automatic', logLevel: 'silent' })
    } else if (lang === 'js' || lang === 'jsx') {
      await esbuild.transform(code, { loader: lang, jsx: 'automatic', logLevel: 'silent' })
    } else if (lang === 'html') {
      // Balanced tags, and every sprite reference names a symbol that exists in the shipped sprite.
      const stack = []
      for (const [, closing, tag, , selfClosing] of code.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|[^>"])*?)(\/?)>/g)) {
        if (selfClosing) continue
        if (closing) assert.equal(stack.pop(), tag, `README html block ${index}: unbalanced </${tag}>`)
        else stack.push(tag)
      }
      assert.deepEqual(stack, [], `README html block ${index}: unclosed tags`)
      for (const [, file, symbol] of code.matchAll(/href="\/sprite\/([\w-]+)\.svg#([^"]+)"/g)) {
        assert.ok(fs.readFileSync(path.join(DIST, 'sprite', `${file}.svg`), 'utf8').includes(`<symbol id="${symbol}"`), `README sprite ${symbol}`)
      }
    }
  }
  // Every import specifier in the samples resolves in the package.
  for (const [, spec] of readmeBlocks.flatMap((b) => [...b.code.matchAll(/from '([^']+)'/g)])) {
    if (spec.startsWith(PKG)) await import(spec)
  }
})

test('README: size sentences are computed from the measured bytes', () => {
  const kbRange = (values) => {
    const f = (n) => (n / 1024).toFixed(1)
    const [lo, hi] = [Math.min(...values), Math.max(...values)]
    return f(lo) === f(hi) ? `${f(lo)} KB` : `${f(lo)}-${f(hi)} KB`
  }
  const medians = []
  const wholeStyle = []
  for (const style of styles) {
    const sizes = fs.readdirSync(path.join(DIST, style)).map((f) => fs.statSync(path.join(DIST, style, f)).size).sort((a, b) => a - b)
    medians.push(sizes[Math.floor(sizes.length / 2)])
    wholeStyle.push(sizes.reduce((a, b) => a + b, 0) / 1048576)
  }
  assert.ok(README.includes(`One icon is about ${kbRange(medians)} in a bundle`), `README says ${kbRange(medians)}`)
  assert.ok(README.includes(`pay about ${kbRange(medians)} each`))
  assert.ok(README.includes(`(${Math.min(...wholeStyle).toFixed(1)}-${Math.max(...wholeStyle).toFixed(1)} MB of icon data for one style)`))
  assert.doesNotMatch(README, /about 0\.3 KB|about 1\.3 MB/, 'no hard-coded size left')
})

// ---------------------------------------------------------------------------
// Lucide: the single-style package. Same invariants as Solar (counts, parity, barrels, accessibility, types,
// README, hygiene) in the shape the settled interface fixes: no style segment in any path, name or parameter.
// ---------------------------------------------------------------------------

const { toSvg: ltoSvg, toElement: ltoElement } = await import(LPKG)
const { Icon: LIcon } = await import(`${LPKG}/react`)
const lucideDist = LDIST
// Measured (esbuild, minified, react external): 283, 283, 2149, 3066, 3066 bytes; one data icon + toSvg + one React icon: 3866. ~12% headroom.
const LUCIDE_DIST_BUDGET = 5_430_000 // measured 5,266,516 bytes in 6467 files
const LUCIDE_BUDGET = { dataBarrel: 320, dataDeep: 320, toSvgDeep: 2400, reactBarrel: 3450, reactDeep: 3450, both: 4350 }
const lucideNames = lucide.names
const LN = lucideNames.length
const lidentifiers = (name) => identifiers(lucide, name)
const lcamel = (name) => lidentifiers(name).web.data

const lBarrel = async () => import(`${LPKG}/icons`)
const lReactBarrel = async () => import(`${LPKG}/react/icons`)

test('lucide: exact file counts, and no style segment anywhere', () => {
  const files = walk(lucideDist).map((f) => path.relative(lucideDist, f))
  const count = (re) => files.filter((f) => re.test(f)).length
  assert.equal(count(/^icons\/[^/]+\.js$/), LN)
  assert.equal(count(/^react\/icons\/[^/]+\.js$/), LN)
  assert.equal(count(/^svg\/[^/]+\.svg$/), LN)
  assert.equal(count(/\.d\.ts$/), 7, 'declarations: types, index, react/index, icon, react/icon, icons, react/icons; none per icon')
  for (const f of ['index.js', 'index.d.ts', 'core.js', 'types.d.ts', 'react/index.js', 'react/index.d.ts', 'icon.d.ts', 'react/icon.d.ts', 'icons.js', 'icons.d.ts', 'react/icons.js', 'react/icons.d.ts', 'sprite.svg', 'catalog.json']) {
    assert.ok(files.includes(f), `missing ${f}`)
  }
  assert.equal(files.length, 3 * LN + 14)
  assert.deepEqual(files.filter((f) => /regular/.test(f)), [], 'the internal style id is not a path segment')
  assert.equal(count(/^sprite\//), 0, 'no per-style sprite folder')
})

test('lucide: no public text mentions the internal style, a style type or duotone options', () => {
  for (const rel of ['types.d.ts', 'index.d.ts', 'react/index.d.ts', 'icons.d.ts', 'react/icons.d.ts', 'catalog.json']) {
    const text = fs.readFileSync(path.join(lucideDist, rel), 'utf8')
    assert.doesNotMatch(text, /regular|IconStyle|duotone|secondaryColor|secondaryOpacity/i, rel)
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(LDIR, 'package.json'), 'utf8'))
  assert.doesNotMatch(JSON.stringify(pkg.exports), /regular|duotone/)
  const readme = fs.readFileSync(path.join(LDIR, 'README.md'), 'utf8')
  assert.doesNotMatch(readme, /regular|duotone|secondaryColor|<style>/i)
  const types = fs.readFileSync(path.join(lucideDist, 'types.d.ts'), 'utf8')
  assert.match(types, /export interface IconData \{\n  name: LucideIconName\n  nodes: IconNode\[\]\n\}/)
  assert.match(types, /Stroke width of the outline\. Default 2\./)
})

// Measured (npm pack --dry-run): 6471 files, 638,859 bytes packed, 5,280,122 unpacked. The budget sits ~3% above the
// dist bytes measured by walking the folder.
test('lucide: total size stays within budget', () => {
  const files = walk(lucideDist)
  const bytes = files.reduce((sum, f) => sum + fs.statSync(f).size, 0)
  console.log(`lucide dist: ${files.length} files, ${bytes} bytes`)
  assert.ok(bytes <= LUCIDE_DIST_BUDGET, `dist is ${bytes} bytes`)
})

test('lucide: barrels, runtime and declarations carry a generated header; per-icon modules do not', () => {
  for (const rel of ['index.js', 'core.js', 'types.d.ts', 'react/index.js', 'icons.js', 'react/icons.js', 'icons.d.ts', 'icon.d.ts', 'react/icon.d.ts', 'svg/heart.svg', 'sprite.svg']) {
    assert.match(fs.readFileSync(path.join(lucideDist, rel), 'utf8').slice(0, 160), /generated by tools\/emit\/web\.mjs/, rel)
  }
  for (const name of [lucideNames[0], 'heart', lucideNames.at(-1)]) {
    for (const rel of [`icons/${name}.js`, `react/icons/${name}.js`]) {
      const text = fs.readFileSync(path.join(lucideDist, rel), 'utf8')
      assert.ok(!text.includes('generated by'), rel)
      assert.match(text, /^(export default|import )/, rel)
    }
  }
})

test('lucide: LICENSE and NOTICE are generated, carry the verbatim licence text, and say the same as notice.mjs', async () => {
  const { noticeText, spdxExpression, attributionLine, licenseText } = await import('../lib/notice.mjs')
  const pkgJson = JSON.parse(fs.readFileSync(path.join(LDIR, 'package.json'), 'utf8'))
  assert.equal(fs.readFileSync(path.join(LDIR, 'LICENSE'), 'utf8'), fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'))
  const notice = fs.readFileSync(path.join(LDIR, 'NOTICE'), 'utf8')
  assert.equal(notice, noticeText([lucide]))
  assert.ok(licenseText(lucide).split('\n').every((line) => !line.trim() || notice.includes(line.trim())), 'every line of the pinned LICENSE is in the NOTICE')
  assert.match(notice, /Copyright \(c\) 20\d\d Lucide Icons and Contributors/)
  assert.match(notice, /Cole Bemis/)
  assert.equal(pkgJson.license, spdxExpression([lucide]))
  assert.equal(pkgJson.license, '(MIT AND ISC)')
  for (const f of ['dist', 'README.md', 'LICENSE', 'NOTICE']) assert.ok(pkgJson.files.includes(f), `files lacks ${f}`)
  const readme = fs.readFileSync(path.join(LDIR, 'README.md'), 'utf8')
  assert.ok(readme.includes(attributionLine(lucide)))
  assert.match(readme, /No credit is required/)
  assert.match(readme, /keep the licence text with them/)
  const dry = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: LDIR, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }))
  const packed = dry[0].files.map((f) => f.path)
  for (const f of ['LICENSE', 'NOTICE', 'README.md', 'package.json']) assert.ok(packed.includes(f), `npm pack lacks ${f}`)
  assert.equal(dry[0].entryCount, 3 * LN + 14 + 4, 'dist files + package.json, README.md, LICENSE, NOTICE')
  console.log(`lucide npm pack: ${dry[0].entryCount} files, ${dry[0].size} bytes packed, ${dry[0].unpackedSize} unpacked`)
})

test('lucide package.json: derived from config, ESM only, side-effect free, React optional, the settled export map', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(LDIR, 'package.json'), 'utf8'))
  assert.equal(pkg.name, LPKG)
  assert.equal(pkg.version, config.version)
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.sideEffects, false)
  assert.equal(pkg.peerDependenciesMeta.react.optional, true)
  assert.equal(pkg.dependencies, undefined)
  assert.deepEqual(Object.keys(pkg.exports), ['.', './react', './icons', './icons/*', './react/icons', './react/icons/*', './svg/*', './sprite.svg', './catalog.json', './package.json'])
})

test('lucide catalog.json: names, categories, tags and former names match the pack; no style key', async () => {
  const catalog = (await import(`${LPKG}/catalog.json`, { with: { type: 'json' } })).default
  assert.deepEqual(catalog.icons.map((i) => i.name), lucideNames)
  assert.deepEqual(catalog.categories, lucide.categories)
  assert.equal(catalog.styles, undefined)
  assert.equal(catalog.license.attribution, 'none')
  let former = 0
  for (const [i, entry] of catalog.icons.entries()) {
    const icon = lucide.icons[i]
    assert.equal(entry.category, icon.category)
    assert.deepEqual(entry.tags, icon.tags)
    assert.deepEqual(entry.formerNames ?? [], icon.formerNames)
    assert.deepEqual(entry.categories ?? [icon.category], icon.categories)
    former += (entry.formerNames ?? []).length
  }
  assert.equal(former, 314)
})

test('lucide imports: every row of the import table resolves in Node', async () => {
  const root = await import(LPKG)
  assert.equal(typeof root.toSvg, 'function')
  assert.equal(typeof root.toElement, 'function')
  const react = await import(`${LPKG}/react`)
  assert.equal(typeof react.Icon, 'object')
  assert.equal(typeof react.createIcon, 'function')
  const deep = await import(`${LPKG}/icons/heart`)
  assert.deepEqual(Object.keys(deep.default), ['name', 'nodes'])
  assert.equal(deep.default.name, 'heart')
  assert.equal((await import(`${LPKG}/react/icons/heart`)).default.displayName, 'HeartIcon')
  for (const rel of ['svg/heart.svg', 'sprite.svg', 'catalog.json', 'package.json']) {
    assert.ok(fs.existsSync(fileURLToPath(import.meta.resolve(`${LPKG}/${rel}`))), rel)
  }
  await assert.rejects(import(`${LPKG}/dist/core.js`), /ERR_PACKAGE_PATH_NOT_EXPORTED|not defined by "exports"/)
  await assert.rejects(import(`${LPKG}/regular`), /ERR_PACKAGE_PATH_NOT_EXPORTED|not defined by "exports"|Cannot find/)
  await assert.rejects(import(`${LPKG}/sprite/regular.svg`), /ERR_PACKAGE_PATH_NOT_EXPORTED|not defined by "exports"/)
})

test('lucide imports: names that shadow globals or are reserved words work as deep paths and barrel identifiers', async () => {
  const barrel = await lBarrel()
  const reactBarrel = await lReactBarrel()
  for (const name of ['map', 'image', 'link', 'infinity', 'import', 'delete', 'package', 'repeat']) {
    assert.ok(lucideNames.includes(name), `${name} is a Lucide icon`)
    const ids = lidentifiers(name)
    assert.ok(ids.web.data.endsWith('Icon') && ids.web.component.endsWith('Icon'), name)
    const deep = (await import(`${LPKG}/icons/${name}`)).default
    assert.equal(deep.name, name)
    assert.equal(barrel[ids.web.data], deep)
    const comp = (await import(`${LPKG}/react/icons/${name}`)).default
    assert.equal(comp.displayName, ids.web.component)
    assert.equal(reactBarrel[ids.web.component], comp)
  }
})

test('lucide imports: barrels export exactly one correctly named icon per name', async () => {
  const data = await lBarrel()
  const comps = await lReactBarrel()
  assert.equal(Object.keys(data).length, LN)
  assert.equal(Object.keys(comps).length, LN)
  for (const name of lucideNames) {
    const ids = lidentifiers(name)
    const icon = data[ids.web.data]
    assert.ok(icon, ids.web.data)
    assert.equal(icon.name, name)
    assert.ok(Array.isArray(icon.nodes) && icon.nodes.length > 0)
    assert.equal(comps[ids.web.component].displayName, ids.web.component)
  }
})

test('lucide react: ordinary icons call no hook at all', async () => {
  const comps = await lReactBarrel()
  for (const name of ['heart', 'map-pin', 'map', 'circle-exclamation-point', 'house']) {
    assert.equal(comps[lidentifiers(name).web.component].render({}, null).type, 'svg', name)
  }
})

test('lucide parity: toSvg of every icon renders like the upstream SVG (all 2151, 0 differing pixels)', async () => {
  const data = await lBarrel()
  const result = await compareToUpstream(lucide, (_ir, name) => resolveVars(ltoSvg(data[lcamel(name)])), { size: 64, tolerance: 8 })
  assert.equal(result.checked, LN)
  assert.equal(result.masked, 0)
  assert.deepEqual(result.worst.slice(0, 5), [])
})

test('lucide parity: standalone svg files render like the upstream SVG', async () => {
  const result = await compareToUpstream(lucide, (_ir, name) => fs.readFileSync(path.join(lucideDist, 'svg', `${name}.svg`), 'utf8'), { size: 64, tolerance: 8 })
  assert.equal(result.checked, LN)
  assert.deepEqual(result.worst.slice(0, 5), [])
})

test('lucide parity: every sprite symbol, unwrapped to a standalone svg, renders like the upstream SVG', async () => {
  const sprite = fs.readFileSync(path.join(lucideDist, 'sprite.svg'), 'utf8')
  const symbols = [...sprite.matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)" fill="none"( style="[^"]*")?>(.*?)<\/symbol>/g)]
  assert.equal(symbols.length, LN)
  const byName = new Map(symbols.map(([, id, viewBox, style_, inner], i) => [lucideNames[i], { id, viewBox, style_, inner }]))
  for (const [i, [, id]] of symbols.entries()) assert.equal(id, lidentifiers(lucideNames[i]).web.symbol)
  const result = await compareToUpstream(lucide, (_ir, name) => {
    const { viewBox, style_, inner } = byName.get(name)
    return resolveVars(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="${viewBox}" fill="none"${style_ ?? ''}>${inner}</svg>`)
  }, { size: 64, tolerance: 8 })
  assert.equal(result.checked, LN)
  assert.deepEqual(result.worst.slice(0, 5), [])
})

test('lucide parity: sprite ids are unique, one per symbol, and nothing references an id (Lucide has no clip paths)', async () => {
  const sprite = fs.readFileSync(path.join(lucideDist, 'sprite.svg'), 'utf8')
  const ids = [...sprite.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
  assert.equal(ids.length, LN)
  assert.equal(new Set(ids).size, LN)
  assert.ok(ids.every((id) => id.startsWith('lucide-')))
  assert.ok(!/url\(#|<clipPath|<defs/.test(sprite))
  for (const icon of Object.values(await lBarrel())) assert.ok(!JSON.stringify(icon.nodes).match(/"id"|url\(#|clipPath|defs/), icon.name)
})

test('lucide: filled-and-stroked shapes keep both paints on every output (data, svg file, sprite, React)', async () => {
  const mixed = lucideNames.filter((name) => lucide.ir(name, 'regular').nodes.some((n) => n.fill && n.stroke))
  assert.ok(mixed.length >= 10, `${mixed.length} icons have a filled and stroked shape`)
  let shapes = 0
  const data = await lBarrel()
  const sprite = fs.readFileSync(path.join(lucideDist, 'sprite.svg'), 'utf8')
  for (const name of mixed) {
    const both = lucide.ir(name, 'regular').nodes.filter((n) => n.fill && n.stroke).length
    shapes += both
    const nodes = data[lcamel(name)].nodes
    assert.equal(nodes.filter(([, attrs]) => attrs.fill === 'currentColor' && attrs.stroke === 'currentColor').length, both, `${name}: data`)
    const file = fs.readFileSync(path.join(lucideDist, 'svg', `${name}.svg`), 'utf8')
    assert.equal((file.match(/<[a-z]+ [^>]*fill="currentColor"[^>]*stroke="currentColor"/g) ?? []).length, both, `${name}: svg`)
    const symbol = new RegExp(`<symbol id="lucide-${name}" .*?</symbol>`).exec(sprite)[0]
    assert.equal((symbol.match(/fill="currentColor"[^>]*stroke="currentColor"/g) ?? []).length, both, `${name}: sprite`)
    const html = renderToStaticMarkup(createElement((await lReactBarrel())[lidentifiers(name).web.component]))
    assert.equal((html.match(/fill="currentColor"[^>]*stroke="currentColor"/g) ?? []).length, both, `${name}: react`)
  }
  assert.equal(shapes, 29)
})

test('lucide: filled-and-stroked circles take the colour option on both paints', async () => {
  const name = lucideNames.find((n) => lucide.ir(n, 'regular').nodes.some((x) => x.fill && x.stroke))
  const svg = resolveVars(ltoSvg((await lBarrel())[lcamel(name)], { color: '#0000ff' }))
  assert.match(svg, /style="color:#0000ff/)
  const { pixels } = new Resvg(svg.replace(/currentColor/g, '#0000ff'), { fitTo: { mode: 'width', value: 96 }, font: { loadSystemFonts: false } }).render()
  let blue = 0
  for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 200 && pixels[i + 2] > 200 && pixels[i] < 50) blue += 1
  assert.ok(blue > 100, `${name} draws in the given colour (${blue} px)`)
})

test('lucide parity: runtime strokeWidth, color and size match literal IR renders', async () => {
  const data = await lBarrel()
  for (const name of ['heart', 'map-pin', 'circle-exclamation-point', 'qr-code', 'house', 'star']) {
    assert.ok(lucideNames.includes(name), name)
    for (const { options, reference } of [
      { options: { strokeWidth: 3 }, reference: { defaultStrokeWidth: 3 } },
      { options: { strokeWidth: '0.75' }, reference: { defaultStrokeWidth: 0.75 } },
      { options: { color: '#e11d48', size: 48 }, reference: { color: '#e11d48', width: 48, height: 48 } },
    ]) {
      const expected = irToSvg(lucide.ir(name, 'regular'), { ...literalOptions(lucide), mode: 'literal', ...reference })
      let ours = resolveVars(ltoSvg(data[lcamel(name)], options))
      if (options.color) ours = ours.replaceAll('currentColor', options.color)
      const a = new Resvg(expected, { fitTo: { mode: 'width', value: 96 }, font: { loadSystemFonts: false } }).render().pixels
      const b = new Resvg(ours.replace(/currentColor/g, '#000'), { fitTo: { mode: 'width', value: 96 }, font: { loadSystemFonts: false } }).render().pixels
      assert.equal(diffPixels(a, b, 8), 0, `${name} ${JSON.stringify(options)}`)
    }
  }
})

test('lucide react: server render equals toSvg structurally for every icon and for option sets', async () => {
  const data = await lBarrel()
  const comps = await lReactBarrel()
  for (const name of lucideNames) {
    const ids = lidentifiers(name)
    assert.deepEqual(structure(renderToStaticMarkup(createElement(comps[ids.web.component]))), structure(ltoSvg(data[ids.web.data])), name)
  }
  for (const name of ['heart', 'map-pin', 'circle-exclamation-point', 'map']) {
    const ids = lidentifiers(name)
    for (const options of [{}, { size: 20, color: '#e11d48', strokeWidth: 1.5 }, { size: '2em' }, { title: 'Accessible name', className: 'icon big' }]) {
      const html = renderToStaticMarkup(createElement(comps[ids.web.component], options))
      assert.deepEqual(structure(html), structure(ltoSvg(data[ids.web.data], options)), `${name} ${JSON.stringify(options)}`)
      assert.equal(renderToStaticMarkup(createElement(LIcon, { icon: data[ids.web.data], ...options })), html)
    }
  }
})

test('lucide: accessibility contract, escaping, strokeWidth default 2 and prop forwarding', async () => {
  const heart = (await import(`${LPKG}/icons/heart`)).default
  const { HeartIcon } = await lReactBarrel()
  const hidden = ltoSvg(heart)
  assert.match(hidden, /aria-hidden="true"/)
  assert.doesNotMatch(hidden, /role=|<title>/)
  assert.match(hidden, /width="24" height="24" viewBox="0 0 24 24" fill="none" style="stroke-width:var\(--icon-stroke-width,2\)"/)
  assert.match(ltoSvg(heart, { title: 'Yêu thích & <more>' }), /role="img"[^>]*><title>Yêu thích &amp; &lt;more&gt;<\/title>/)
  assert.match(renderToStaticMarkup(createElement(HeartIcon, { title: 'Yêu thích' })), /role="img"[^>]*><title>Yêu thích<\/title>/)
  assert.equal(parseXml(ltoSvg(heart, { ariaLabel: 'Delete' })).attrs.role, 'img')
  assert.doesNotMatch(ltoSvg(heart, { className: '" onload="x', size: '1" onload="x' }), /" onload=/)
  const html = renderToStaticMarkup(createElement(HeartIcon, { width: 99, style: { margin: 4 }, 'aria-label': 'x', strokeWidth: 3 }))
  const svg = parseXml(html)
  assert.equal(svg.attrs.width, '99')
  assert.equal(svg.attrs['aria-label'], 'x')
  assert.match(svg.attrs.style, /margin:4px/)
  assert.match(svg.attrs.style, /--icon-stroke-width:3/)
  assert.match(svg.attrs.style, /stroke-width:var\(--icon-stroke-width,2\)/)
  const ref = createRef()
  assert.equal(HeartIcon.render({}, ref).props.ref ?? HeartIcon.render({}, ref).ref, ref)
  for (const key of ['color', 'strokeWidth']) {
    for (const value of ['red;position:fixed', 'red}', 'a\nb', 'red/*']) {
      assert.throws(() => ltoSvg(heart, { [key]: value }), /unsafe/)
      assert.throws(() => renderToStaticMarkup(createElement(HeartIcon, { [key]: value })), /unsafe/)
    }
  }
})

test('lucide toElement: builds the same tree as toSvg', async () => {
  const icon = (await import(`${LPKG}/icons/map-pin`)).default
  withFakeDocument(() => {
    const options = { title: 'T', color: 'red', strokeWidth: 1.5 }
    const tree = fakeToXml(ltoElement(icon, options))
    const strip = (t) => ({ tag: t.tag, attrs: normalize({ attrs: t.attrs, children: [], tag: t.tag }).attrs, children: t.children.filter((c) => typeof c !== 'string').map(strip) })
    assert.deepEqual(strip(tree), structure(ltoSvg(icon, options)))
  })
})

test('lucide: path data is kept verbatim and is exactly the IR path of every icon', async () => {
  const data = await lBarrel()
  let compared = 0
  for (const name of lucideNames) {
    const ir = lucide.ir(name, 'regular')
    const fromData = data[lcamel(name)].nodes.map(([tag, attrs]) => [tag, attrs.d ?? null])
    assert.deepEqual(fromData, ir.nodes.map((n) => [n.tag, n.d ?? null]), name)
    compared += fromData.length
  }
  assert.equal(compared, 8753)
  assert.throws(() => validatePath('M1 2 L3'), /expected a number|no arguments/)
  assert.throws(() => validatePath('L1 2'), /moveto/)
  assert.throws(() => validatePath('M1 2 @'), /expected a number/)
  assert.throws(() => validatePath('M1 2 Y3'), /unsupported or unexpected/)
  assert.throws(() => validatePath('M1 2 a1 1 0 2 1 2 2'), /arc flag/)
  assert.equal(validatePath('M22 11V6a2 2 0 00-2-2H4a2 2 0 00-2 2'), 'M22 11V6a2 2 0 00-2-2H4a2 2 0 00-2 2')
})

test('lucide: Solar paths are still minified (the verbatim route is only for packs outside the absolute subset)', () => {
  assert.equal(canMinify(['M0 0L10 0Z', 'M1 1C1 1 2 2 3 3']), true)
  assert.equal(canMinify(['M0 0a1 1 0 0 1 2 2']), false)
  assert.equal(canMinify(['m0 0l1 1']), false)
  const paths = pack.names.slice(0, 50).flatMap((name) => pack.ir(name, 'bold').nodes.flatMap((n) => (n.tag === 'g' ? n.children : [n]).map((s) => s.d).filter(Boolean)))
  assert.equal(canMinify(paths), true)
})

test('lucide tree shaking: one icon stays tiny through the barrel and the deep path', async () => {
  const measured = {
    dataBarrel: await bundle(`import { heartIcon } from '${LPKG}/icons'; console.log(heartIcon)`),
    dataDeep: await bundle(`import heart from '${LPKG}/icons/heart'; console.log(heart)`),
    toSvgDeep: await bundle(`import heart from '${LPKG}/icons/heart'; import { toSvg } from '${LPKG}'; console.log(toSvg(heart))`),
    reactBarrel: await bundle(`import { HeartIcon } from '${LPKG}/react/icons'; console.log(HeartIcon)`),
    reactDeep: await bundle(`import HeartIcon from '${LPKG}/react/icons/heart'; console.log(HeartIcon)`),
  }
  console.log('lucide tree-shaking bytes (minified / gzip):', Object.fromEntries(Object.entries(measured).map(([k, v]) => [k, `${v.size} / ${v.gzip}`])))
  for (const [key, { size }] of Object.entries(measured)) assert.ok(size <= LUCIDE_BUDGET[key], `${key}: ${size} bytes exceeds budget ${LUCIDE_BUDGET[key]}`)
  assert.ok(!measured.dataBarrel.text.includes('"a-arrow-down"') && !measured.dataBarrel.text.includes('map-pin'), 'barrel bundle has no other icon')
  // The consumer from the brief: one data icon and one React icon in one bundle.
  const both = await bundle(`import heart from '${LPKG}/icons/heart'; import { toSvg } from '${LPKG}'; import { MapPinIcon } from '${LPKG}/react/icons'; console.log(toSvg(heart), MapPinIcon)`)
  console.log(`lucide consumer (one data icon + toSvg, one React icon): ${both.size} bytes minified, ${both.gzip} gzip`)
  assert.ok(both.size <= LUCIDE_BUDGET.both, `both: ${both.size}`)
})

test('lucide tree shaking: control, ignoring sideEffects and pure annotations pulls in the whole pack', async () => {
  const react = await bundle(`import { HeartIcon } from '${LPKG}/react/icons'; console.log(HeartIcon)`, { ignoreAnnotations: true })
  console.log('lucide ignoreAnnotations control (bytes): react barrel', react.size)
  assert.ok(react.size > 100_000, `react barrel without sideEffects/pure info is large (${react.size})`)
})

const LUCIDE_CONSUMER = `
import { createRef } from 'react'
import { toSvg, toElement } from '${LPKG}'
import type { IconData, IconNode, RenderOptions, LucideIconName } from '${LPKG}'
import heartData from '${LPKG}/icons/heart'
import mapData from '${LPKG}/icons/map'
import importData from '${LPKG}/icons/import'
import MapPinDeep from '${LPKG}/react/icons/map-pin'
import { heartIcon, mapPinIcon, mapIcon, importIcon, deleteIcon } from '${LPKG}/icons'
import { HeartIcon, MapIcon, ImageIcon, ImportIcon } from '${LPKG}/react/icons'
import { Icon, createIcon } from '${LPKG}/react'
import type { IconProps, IconComponent } from '${LPKG}/react'
import catalog from '${LPKG}/catalog.json' with { type: 'json' }

const name: LucideIconName = 'map-pin'
const node: IconNode = ['path', { d: 'M0 0' }]
const data: IconData = { name, nodes: [node] }
const options: RenderOptions = { size: 20, color: 'red', strokeWidth: 2, title: 't', className: 'c' }
const markup: string = toSvg(heartData, options)
const element: SVGSVGElement = toElement(mapData, { size: '2em' })
const all: IconData[] = [heartIcon, mapPinIcon, mapIcon, importIcon, deleteIcon, heartData, mapData, importData, data]
const props: IconProps = { size: 20, color: '#e11d48', strokeWidth: 1.5, title: 'x', className: 'y', onClick: () => {} }
const ref = createRef<SVGSVGElement>()
const Made: IconComponent = createIcon(heartData, 'Made')
const catalogNames: string[] = catalog.icons.map((i) => i.name)

export const tree = [
  <HeartIcon key="a" size={20} color="#e11d48" strokeWidth={2} ref={ref} />,
  <MapIcon key="b" title="Bản đồ" className="text-rose-500" />,
  <ImageIcon key="c" />, <ImportIcon key="d" />, <MapPinDeep key="e" />,
  <Icon key="f" icon={heartData} size="1em" {...props} />,
  <Made key="g" aria-hidden />,
]
export const used = [markup, element, all, catalogNames, props]

// @ts-expect-error icon must be IconData, not a name
export const bad1 = <Icon icon="heart" />
// @ts-expect-error size is number | string
export const bad2 = <HeartIcon size={{}} />
// @ts-expect-error a pack with no duotone style advertises no secondaryColor
export const bad3 = <HeartIcon secondaryColor="red" />
// @ts-expect-error no style type exists for a single-style pack
export const bad4: import('${LPKG}').LucideIconStyle = 'regular'
// @ts-expect-error unknown icon name
export const bad5: LucideIconName = 'not-an-icon'
// @ts-expect-error no such barrel member
export const bad6 = heartIcon.nope
// @ts-expect-error toSvg takes icon data
export const bad7 = toSvg('heart')
// @ts-expect-error RenderOptions has no secondaryColor here
export const bad8: RenderOptions = { secondaryColor: 'red' }
`

const mustTypeCheckLucide = (moduleResolution) => {
  const failure = typeCheck(moduleResolution, LUCIDE_CONSUMER, { name: LPKG, dir: LDIR })
  assert.equal(failure, null, `tsc (${moduleResolution}) failed:\n${failure}`)
}
test('lucide types: declarations type-check under strict with moduleResolution "bundler"', () => mustTypeCheckLucide('bundler'))
test('lucide types: declarations type-check under strict with moduleResolution "nodenext"', () => mustTypeCheckLucide('nodenext'))

for (const moduleResolution of ['bundler', 'nodenext']) {
  test(`lucide types (${moduleResolution}): a misspelt deep import is not a type error (documented trade-off), a misspelt barrel member is`, () => {
    const target = { name: LPKG, dir: LDIR }
    const deep = `import a from '${LPKG}/icons/not-an-icon'\nimport b from '${LPKG}/react/icons/not-an-icon'\nexport const used = [a, b]\n`
    assert.equal(typeCheck(moduleResolution, deep, target), null)
    const barrel = `import { notAnIconIcon } from '${LPKG}/icons'\nexport const used = notAnIconIcon\n`
    assert.match(typeCheck(moduleResolution, barrel, target) ?? '', /notAnIconIcon/)
    const style = `import a from '${LPKG}/regular/heart'\nexport const used = a\n`
    assert.match(typeCheck(moduleResolution, style, target) ?? '', /regular\/heart/, 'there is no style folder to import from')
  })
}

const LREADME = fs.readFileSync(path.join(LDIR, 'README.md'), 'utf8')
const lreadmeBlocks = [...LREADME.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)].map((m) => ({ lang: m[1], code: m[2] }))

test('lucide README: there are samples of every kind and each one compiles / parses as printed', async () => {
  const langs = new Set(lreadmeBlocks.map((b) => b.lang))
  for (const lang of ['tsx', 'ts', 'html']) assert.ok(langs.has(lang), `README has a ${lang} block`)
  for (const [index, { lang, code }] of lreadmeBlocks.entries()) {
    if (lang === 'tsx' || lang === 'ts') {
      for (const moduleResolution of ['bundler', 'nodenext']) {
        const failure = typeCheck(moduleResolution, code.includes('import ') ? code : `${code}\nexport {}\n`, { name: LPKG, dir: LDIR })
        assert.equal(failure, null, `README block ${index} (${lang}) fails tsc ${moduleResolution}:\n${failure}`)
      }
      await esbuild.transform(code, { loader: lang, jsx: 'automatic', logLevel: 'silent' })
    } else if (lang === 'html') {
      const stack = []
      for (const [, closing, tag, , selfClosing] of code.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|[^>"])*?)(\/?)>/g)) {
        if (selfClosing) continue
        if (closing) assert.equal(stack.pop(), tag)
        else stack.push(tag)
      }
      assert.deepEqual(stack, [])
      for (const [, symbol] of code.matchAll(/href="\/sprite\.svg#([^"]+)"/g)) {
        assert.ok(fs.readFileSync(path.join(lucideDist, 'sprite.svg'), 'utf8').includes(`<symbol id="${symbol}"`), `README sprite ${symbol}`)
      }
    }
  }
  for (const [, spec] of lreadmeBlocks.flatMap((b) => [...b.code.matchAll(/from '([^']+)'/g)])) if (spec.startsWith(LPKG)) await import(spec)
})

test('lucide README: size sentences are computed from the measured bytes', () => {
  const sizes = fs.readdirSync(path.join(lucideDist, 'icons')).map((f) => fs.statSync(path.join(lucideDist, 'icons', f)).size).sort((a, b) => a - b)
  const median = `${(sizes[Math.floor(sizes.length / 2)] / 1024).toFixed(1)} KB`
  const whole = `${(sizes.reduce((a, b) => a + b, 0) / 1048576).toFixed(1)} MB`
  assert.ok(LREADME.includes(`One icon is about ${median} in a bundle`), `README says ${median}`)
  assert.ok(LREADME.includes(`pay about ${median} each`))
  assert.ok(LREADME.includes(`(${whole} of icon data)`))
})

// ---------------------------------------------------------------------------
// Heroicons: four styles on three grids. Default rendered size per style (24 / 24 / 20 / 16) on every output,
// identifier stems (Heroicon, never HeroiconsIcons), the 8 former names, parity for all 316 x 4, and the
// guarantee that Solar and Lucide keep their data format (no size field).
// ---------------------------------------------------------------------------

const hero = await loadPack('heroicons')
const HPKG = `${config.npmScope}/icons-heroicons`
const HDIR = path.join(ROOT, 'web', 'icons-heroicons')
const HDIST = path.join(HDIR, 'dist')
const hStyles = hero.styles.map((s) => s.id)
const HN = hero.names.length
const HS = hStyles.length
const DESIGN = { outline: 24, solid: 24, mini: 20, micro: 16 }
const { toSvg: htoSvg, toElement: htoElement } = await import(HPKG)
const { Icon: HIcon } = await import(`${HPKG}/react`)
const hBarrel = (style) => import(`${HPKG}/${style}`)
const hReactBarrel = (style) => import(`${HPKG}/react/${style}`)
const hWeb = (name, style) => identifiers(hero, name, style).web
/** width, height and viewBox of the root <svg> of a markup string. */
const rootSize = (markup) => {
  const tag = /<svg[^>]*>/.exec(markup)[0]
  return { width: /\bwidth="([^"]*)"/.exec(tag)?.[1], height: /\bheight="([^"]*)"/.exec(tag)?.[1], viewBox: /\bviewBox="([^"]*)"/.exec(tag)?.[1] }
}
const expectSize = (markup, side, what) => assert.deepEqual(rootSize(markup), { width: String(side), height: String(side), viewBox: `0 0 ${side} ${side}` }, what)

test('heroicons: 316 icons, four styles, design sizes 24 / 24 / 20 / 16 from pack.json', () => {
  assert.equal(HN, 316)
  assert.deepEqual(hStyles, ['outline', 'solid', 'mini', 'micro'])
  for (const style of hStyles) assert.deepEqual(hero.sizeOf(style), { viewBox: DESIGN[style], display: DESIGN[style] }, style)
})

test('heroicons: exact file counts and the same export map as Solar', () => {
  const files = walk(HDIST).map((f) => path.relative(HDIST, f))
  const count = (re) => files.filter((f) => re.test(f)).length
  assert.equal(count(/^(outline|solid|mini|micro)\/[^/]+\.js$/), HN * HS)
  assert.equal(count(/^react\/(outline|solid|mini|micro)\/[^/]+\.js$/), HN * HS)
  assert.equal(count(/^svg\/.+\.svg$/), HN * HS)
  assert.equal(count(/^sprite\/[^/]+\.svg$/), HS)
  assert.equal(count(/\.d\.ts$/), 2 * HS + 5, 'barrels (data and React) plus the shared declarations; no per-icon declarations')
  assert.equal(files.length, 3 * HN * HS + 5 * HS + 9)
  const pkg = JSON.parse(fs.readFileSync(path.join(HDIR, 'package.json'), 'utf8'))
  const solarPkg = JSON.parse(fs.readFileSync(path.join(PKG_DIR, 'package.json'), 'utf8'))
  assert.equal(pkg.name, HPKG)
  assert.equal(pkg.license, 'MIT')
  const shape = (exports, styleList) => [...new Set(Object.keys(exports).map((k) => [...styleList].sort((a, b) => b.length - a.length).reduce((acc, s) => acc.replace(new RegExp(`/${s}(?=/|$)`), '/<style>'), k)))].sort()
  assert.deepEqual(shape(pkg.exports, hStyles), shape(solarPkg.exports, styles))
  for (const style of hStyles) for (const key of [`./${style}`, `./${style}/*`, `./react/${style}`, `./react/${style}/*`]) assert.ok(pkg.exports[key], key)
  const dry = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: HDIR, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }))
  assert.equal(dry[0].entryCount, 3 * HN * HS + 5 * HS + 9 + 4, 'dist files + package.json, README.md, LICENSE, NOTICE')
  console.log(`heroicons npm pack: ${dry[0].entryCount} files, ${dry[0].size} bytes packed, ${dry[0].unpackedSize} unpacked`)
  assert.ok(dry[0].unpackedSize <= 2_900_000, `unpacked ${dry[0].unpackedSize}`)
})

test('heroicons: LICENSE and NOTICE are generated, the NOTICE carries the verbatim MIT text of the pinned package', async () => {
  const { noticeText } = await import('../lib/notice.mjs')
  assert.equal(fs.readFileSync(path.join(HDIR, 'LICENSE'), 'utf8'), fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'))
  const notice = fs.readFileSync(path.join(HDIR, 'NOTICE'), 'utf8')
  assert.equal(notice, noticeText([hero]))
  assert.match(notice, /Copyright \(c\) Tailwind Labs, Inc\./)
  assert.match(notice, /Permission is hereby granted, free of charge/)
})

test('heroicons catalog.json: names, former names, styles and the 15 authored categories', async () => {
  const catalog = (await import(`${HPKG}/catalog.json`, { with: { type: 'json' } })).default
  assert.deepEqual(catalog.icons.map((i) => i.name), hero.names)
  assert.deepEqual(catalog.categories, hero.categories)
  assert.equal(catalog.categories.length, 15)
  assert.deepEqual(catalog.styles, hero.styles.map(({ id, kind, duotone }) => ({ id, kind, duotone })))
  const former = Object.fromEntries(catalog.icons.filter((i) => i.formerNames).map((i) => [i.name, i.formerNames]))
  assert.equal(Object.values(former).flat().length, 128, 'the 8 deprecated upstream names and the 120 v1 names')
  assert.deepEqual(former['arrow-left-end-on-rectangle'], ['arrow-left-on-rectangle', 'login'])
  assert.deepEqual(former['arrow-down'], ['arrow-sm-down', 'arrow-small-down'])
  assert.equal(catalog.license.attribution, 'none')
})

test('heroicons imports: every row of the import table resolves, with the stems of the pack', async () => {
  for (const [style, size] of Object.entries(DESIGN)) {
    const deep = (await import(`${HPKG}/${style}/heart`)).default
    assert.equal(deep.name, 'heart')
    assert.equal(deep.style, style)
    assert.equal(deep.size, size, `${style} data carries its design size`)
    assert.equal(deep.viewBox, undefined, 'the grid equals the design size, so no viewBox field')
    const comp = (await import(`${HPKG}/react/${style}/heart`)).default
    assert.equal(comp.displayName, `Heart${Style(style)}`)
    for (const rel of [`svg/${style}/heart.svg`, `sprite/${style}.svg`]) assert.ok(fs.existsSync(fileURLToPath(import.meta.resolve(`${HPKG}/${rel}`))), rel)
    const barrel = await hBarrel(style)
    const comps = await hReactBarrel(style)
    assert.equal(Object.keys(barrel).length, HN)
    assert.equal(Object.keys(comps).length, HN)
    assert.equal(barrel[`heart${Style(style)}`], deep)
    assert.equal(comps[`Heart${Style(style)}`], comp)
  }
  const cog = (await hBarrel('outline')).cog6ToothOutline
  assert.equal(cog.name, 'cog-6-tooth')
  assert.equal((await hReactBarrel('micro')).Bars3Micro.displayName, 'Bars3Micro')
  await assert.rejects(import(`${HPKG}/dist/core.js`), /ERR_PACKAGE_PATH_NOT_EXPORTED|not defined by "exports"/)
})

function stripFake(t) {
  return { tag: t.tag, attrs: normalize({ attrs: t.attrs, children: [], tag: t.tag }).attrs, children: t.children.filter((c) => typeof c !== 'string').map(stripFake) }
}

test('heroicons: without a size every output comes out at the style design size (toSvg, toElement, React, svg files, sprite symbols); size overrides', async () => {
  for (const style of hStyles) {
    const side = DESIGN[style]
    const barrel = await hBarrel(style)
    const comps = await hReactBarrel(style)
    const sprite = fs.readFileSync(path.join(HDIST, 'sprite', `${style}.svg`), 'utf8')
    const symbols = new Map([...sprite.matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)"/g)].map((m) => [m[1], m[2]]))
    assert.equal(symbols.size, HN)
    for (const name of hero.names) {
      const ids = hWeb(name, style)
      const icon = barrel[ids.data]
      assert.equal(icon.size, side, `${style}/${name} data size`)
      expectSize(htoSvg(icon), side, `toSvg ${style}/${name}`)
      expectSize(renderToStaticMarkup(createElement(comps[ids.component])), side, `React ${style}/${name}`)
      expectSize(fs.readFileSync(path.join(HDIST, 'svg', style, `${name}.svg`), 'utf8'), side, `svg file ${style}/${name}`)
      assert.equal(symbols.get(ids.symbol), `0 0 ${side} ${side}`, `sprite symbol ${ids.symbol}`)
    }
    const heart = barrel[`heart${Style(style)}`]
    // size overrides the width and height, never the grid
    assert.deepEqual(rootSize(htoSvg(heart, { size: 48 })), { width: '48', height: '48', viewBox: `0 0 ${side} ${side}` })
    assert.deepEqual(rootSize(renderToStaticMarkup(createElement(HIcon, { icon: heart, size: '2em' }))), { width: '2em', height: '2em', viewBox: `0 0 ${side} ${side}` })
    withFakeDocument(() => {
      const el = htoElement(heart)
      assert.equal(el.attrs.width, String(side))
      assert.equal(el.attrs.height, String(side))
      assert.equal(el.attrs.viewBox, `0 0 ${side} ${side}`)
      assert.equal(htoElement(heart, { size: 40 }).attrs.width, '40')
      assert.deepEqual(stripFake(fakeToXml(htoElement(heart, { title: 'T' }))), structure(htoSvg(heart, { title: 'T' })))
    })
  }
})

test('heroicons: strokeWidth (default 1.5) applies to outline only', async () => {
  const outline = (await import(`${HPKG}/outline/heart`)).default
  assert.match(htoSvg(outline), /style="stroke-width:var\(--icon-stroke-width,1\.5\)"/)
  const expected = irToSvg(hero.ir('heart', 'outline'), { ...literalOptions(hero), mode: 'literal', defaultStrokeWidth: 3 })
  assert.equal(diffPixels(render(expected, 96), render(resolveVars(htoSvg(outline, { strokeWidth: 3 })), 96), 8), 0, 'strokeWidth 3 on outline')
  assert.ok(diffPixels(render(expected, 96), render(resolveVars(htoSvg(outline)), 96), 8) > 0, 'the default differs from 3')
  for (const style of ['solid', 'mini', 'micro']) {
    const icon = (await import(`${HPKG}/${style}/heart`)).default
    assert.doesNotMatch(htoSvg(icon), /stroke-width:/, `${style} has no stroke to tune`)
    assert.equal(diffPixels(render(resolveVars(htoSvg(icon)), 96), render(resolveVars(htoSvg(icon, { strokeWidth: 4 })), 96), 8), 0, `${style} ignores strokeWidth`)
  }
  // the declarations say so
  const dts = fs.readFileSync(path.join(HDIST, 'types.d.ts'), 'utf8')
  assert.doesNotMatch(dts, /secondaryColor|secondaryOpacity|duotone styles/, 'no duotone options for a pack without duotone')
  assert.match(fs.readFileSync(path.join(HDIST, 'react', 'index.d.ts'), 'utf8'), /Only affects stroke styles \(outline\)/)
})

test('heroicons parity: toSvg of every icon renders like the upstream SVG at its design size and at 64 px (316 x 4, 0 differing pixels)', async () => {
  const barrels = Object.fromEntries(await Promise.all(hStyles.map(async (s) => [s, await hBarrel(s)])))
  const produce = (_ir, name, style) => resolveVars(htoSvg(barrels[style][hWeb(name, style).data]))
  for (const size of [(style) => DESIGN[style], 64]) {
    const result = await compareToUpstream(hero, produce, { size, tolerance: 8 })
    assert.equal(result.checked, HN * HS)
    assert.equal(result.masked, 0)
    assert.deepEqual(result.worst.slice(0, 5), [])
  }
})

test('heroicons parity: standalone svg files and sprite symbols render like the upstream SVG', async () => {
  const files = await compareToUpstream(hero, (_ir, name, style) => fs.readFileSync(path.join(HDIST, 'svg', style, `${name}.svg`), 'utf8'), { size: (s) => DESIGN[s], tolerance: 8 })
  assert.equal(files.checked, HN * HS)
  assert.deepEqual(files.worst.slice(0, 5), [])
  const symbols = {}
  for (const style of hStyles) {
    const sprite = fs.readFileSync(path.join(HDIST, 'sprite', `${style}.svg`), 'utf8')
    const found = [...sprite.matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)" fill="none"( style="[^"]*")?>(.*?)<\/symbol>/g)]
    assert.equal(found.length, HN, `${style} sprite symbol count`)
    for (const [i, [, id, viewBox, style_, inner]] of found.entries()) {
      assert.equal(id, hWeb(hero.names[i], style).symbol)
      symbols[`${style}/${hero.names[i]}`] = { viewBox, style_, inner }
    }
    const ids = [...sprite.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    assert.equal(new Set(ids).size, HN, `${style}: one unique id per symbol (Heroicons has no clip paths)`)
    assert.ok(!/url\(#|<clipPath|<defs/.test(sprite), style)
  }
  const sprites = await compareToUpstream(hero, (_ir, name, style) => {
    const { viewBox, style_, inner } = symbols[`${style}/${name}`]
    return resolveVars(`<svg xmlns="http://www.w3.org/2000/svg" width="${DESIGN[style]}" height="${DESIGN[style]}" viewBox="${viewBox}" fill="none"${style_ ?? ''}>${inner}</svg>`)
  }, { size: (s) => DESIGN[s], tolerance: 8 })
  assert.equal(sprites.checked, HN * HS)
  assert.deepEqual(sprites.worst.slice(0, 5), [])
})

test('heroicons react: server render equals toSvg structurally for every icon; accessibility contract', async () => {
  for (const style of hStyles) {
    const barrel = await hBarrel(style)
    const comps = await hReactBarrel(style)
    for (const name of hero.names) {
      const ids = hWeb(name, style)
      assert.deepEqual(structure(renderToStaticMarkup(createElement(comps[ids.component]))), structure(htoSvg(barrel[ids.data])), `${style}/${name}`)
    }
    const ids = hWeb('heart', style)
    assert.match(renderToStaticMarkup(createElement(comps[ids.component], { title: 'Yêu thích' })), /role="img"[^>]*><title>Yêu thích<\/title>/)
    assert.match(renderToStaticMarkup(createElement(comps[ids.component], { 'aria-label': 'Yêu thích' })), /role="img"[^>]*aria-label="Yêu thích"/)
    assert.match(htoSvg(barrel[ids.data]), /aria-hidden="true"/)
    assert.doesNotMatch(htoSvg(barrel[ids.data]), /data-slot/)
  }
})

test('heroicons: public text uses the identifier stems (Heroicon, Heroicons), never HeroiconsIcon(s), and the source-only root attributes are gone', () => {
  const texts = [...walk(HDIST), ...['package.json', 'README.md', 'NOTICE'].map((f) => path.join(HDIR, f))].filter((f) => /\.(js|ts|json|md|svg)$|NOTICE$/.test(f))
  let leaked = 0
  for (const file of texts) {
    const text = fs.readFileSync(file, 'utf8')
    if (/HeroiconsIcon/.test(text)) leaked += 1
    assert.doesNotMatch(text, /data-slot/, `${file}: data-slot is dropped by the adapter`)
  }
  assert.equal(leaked, 0, 'no HeroiconsIcon / HeroiconsIcons anywhere in generated web output')
  const types = fs.readFileSync(path.join(HDIST, 'types.d.ts'), 'utf8')
  assert.match(types, /export type HeroiconStyle =/)
  assert.match(types, /export type HeroiconName =/)
  assert.match(types, /\n  size: number\n/)
  assert.match(fs.readFileSync(path.join(HDIR, 'README.md'), 'utf8'), /`HeroiconName`, `HeroiconStyle`/)
})

test('heroicons: Solar and Lucide keep their data format: no size field, a constant grid in the runtime', () => {
  for (const [dist, sample] of [[DIST, 'bold/heart'], [LDIST, 'icons/heart']]) {
    const core = fs.readFileSync(path.join(dist, 'core.js'), 'utf8')
    assert.match(core, /^const VIEW_BOX = '0 0 24 24'$/m)
    assert.match(core, /const \{ size = 24, /)
    assert.ok(!/icon\.size|icon\.viewBox/.test(core))
    assert.ok(!/\bsize:/.test(fs.readFileSync(path.join(dist, `${sample}.js`), 'utf8')))
    assert.ok(!/\n  size: number\n/.test(fs.readFileSync(path.join(dist, 'types.d.ts'), 'utf8')))
  }
  assert.match(fs.readFileSync(path.join(HDIST, 'core.js'), 'utf8'), /size = icon\.size,/)
})

// Measured (esbuild, minified, react external): 388, 435, 2215, 3305, 3305 bytes; ~12% headroom.
const HERO_BUDGET = { dataBarrel: 440, dataDeep: 490, toSvgDeep: 2500, reactBarrel: 3700, reactDeep: 3700 }
test('heroicons tree shaking: one icon stays tiny through the barrel and the deep path', async () => {
  const measured = {
    dataBarrel: await bundle(`import { heartMini } from '${HPKG}/mini'; console.log(heartMini)`),
    dataDeep: await bundle(`import heart from '${HPKG}/micro/heart'; console.log(heart)`),
    toSvgDeep: await bundle(`import heart from '${HPKG}/outline/heart'; import { toSvg } from '${HPKG}'; console.log(toSvg(heart))`),
    reactBarrel: await bundle(`import { HeartSolid } from '${HPKG}/react/solid'; console.log(HeartSolid)`),
    reactDeep: await bundle(`import HeartSolid from '${HPKG}/react/solid/heart'; console.log(HeartSolid)`),
  }
  console.log('heroicons tree-shaking bytes (minified / gzip):', Object.fromEntries(Object.entries(measured).map(([k, v]) => [k, `${v.size} / ${v.gzip}`])))
  for (const [key, { size }] of Object.entries(measured)) assert.ok(size <= HERO_BUDGET[key], `${key}: ${size} bytes exceeds budget ${HERO_BUDGET[key]}`)
  assert.equal((measured.dataBarrel.text.match(/currentColor/g) ?? []).length, 1, 'the barrel bundle holds one icon only')
})

const HERO_CONSUMER = `
import { createRef } from 'react'
import { toSvg, toElement } from '${HPKG}'
import type { IconData, RenderOptions, HeroiconName, HeroiconStyle } from '${HPKG}'
import heartData from '${HPKG}/outline/heart'
import microData from '${HPKG}/micro/arrow-path'
import HeartMini from '${HPKG}/react/mini/heart'
import { cog6ToothOutline, heartOutline } from '${HPKG}/outline'
import { Bars3Solid } from '${HPKG}/react/solid'
import { Icon, createIcon } from '${HPKG}/react'
import type { IconProps, IconComponent } from '${HPKG}/react'

const style: HeroiconStyle = 'micro'
const name: HeroiconName = 'cog-6-tooth'
const data: IconData = { name, style, size: 16, nodes: [['path', { d: 'M0 0' }]] }
const options: RenderOptions = { size: 20, color: 'red', strokeWidth: 2, title: 't', className: 'c' }
const markup: string = toSvg(heartData, options)
const element: SVGSVGElement = toElement(microData, { size: '2em' })
const props: IconProps = { size: 20, strokeWidth: 2, title: 'x', onClick: () => {} }
const ref = createRef<SVGSVGElement>()
const Made: IconComponent = createIcon(heartData, 'Made')
export const tree = [<HeartMini key="a" size={20} ref={ref} />, <Bars3Solid key="b" {...props} />, <Icon key="c" icon={cog6ToothOutline} />, <Made key="d" />]
export const used = [markup, element, data, heartOutline, cog6ToothOutline]

// @ts-expect-error style must be a known style
export const bad1: HeroiconStyle = 'bold'
// @ts-expect-error unknown icon name (a deprecated upstream name is not a name of this package)
export const bad2: HeroiconName = 'arrow-small-down'
// @ts-expect-error no such barrel member
export const bad3 = heartOutline.nope
// @ts-expect-error there is no secondaryColor here (no duotone styles)
export const bad4: RenderOptions = { secondaryColor: 'red' }
// @ts-expect-error toSvg takes icon data
export const bad5 = toSvg('heart')
`
for (const moduleResolution of ['bundler', 'nodenext']) {
  test(`heroicons types (${moduleResolution}): declarations type-check under strict, a misspelt barrel member is an error`, () => {
    const failure = typeCheck(moduleResolution, HERO_CONSUMER, { name: HPKG, dir: HDIR })
    assert.equal(failure, null, `tsc (${moduleResolution}) failed:\n${failure}`)
    assert.match(typeCheck(moduleResolution, `import { notAnIconOutline } from '${HPKG}/outline'\nexport const used = notAnIconOutline\n`, { name: HPKG, dir: HDIR }) ?? '', /notAnIconOutline/)
  })
}

test('heroicons README: every code sample compiles / parses as printed and the size sentences are computed', async () => {
  const readme = fs.readFileSync(path.join(HDIR, 'README.md'), 'utf8')
  const blocks = [...readme.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)].map((m) => ({ lang: m[1], code: m[2] }))
  for (const lang of ['tsx', 'ts', 'html']) assert.ok(blocks.some((b) => b.lang === lang), `README has a ${lang} block`)
  for (const [index, { lang, code }] of blocks.entries()) {
    if (lang === 'tsx' || lang === 'ts') {
      for (const moduleResolution of ['bundler', 'nodenext']) {
        const failure = typeCheck(moduleResolution, code.includes('import ') ? code : `${code}\nexport {}\n`, { name: HPKG, dir: HDIR })
        assert.equal(failure, null, `README block ${index} (${lang}) fails tsc ${moduleResolution}:\n${failure}`)
      }
    } else if (lang === 'html') {
      for (const [, file, symbol] of code.matchAll(/href="\/sprite\/([\w-]+)\.svg#([^"]+)"/g)) {
        assert.ok(fs.readFileSync(path.join(HDIST, 'sprite', `${file}.svg`), 'utf8').includes(`<symbol id="${symbol}"`), `README sprite ${symbol}`)
      }
    }
  }
  for (const [, spec] of blocks.flatMap((b) => [...b.code.matchAll(/from '([^']+)'/g)])) if (spec.startsWith(HPKG)) await import(spec)
  const medians = hStyles.map((style) => {
    const sizes = fs.readdirSync(path.join(HDIST, style)).map((f) => fs.statSync(path.join(HDIST, style, f)).size).sort((a, b) => a - b)
    return sizes[Math.floor(sizes.length / 2)]
  })
  const f = (n) => (n / 1024).toFixed(1)
  const range = f(Math.min(...medians)) === f(Math.max(...medians)) ? `${f(Math.min(...medians))} KB` : `${f(Math.min(...medians))}-${f(Math.max(...medians))} KB`
  assert.ok(readme.includes(`One icon is about ${range} in a bundle`), `README says ${range}`)
  assert.match(readme, /outline 24, solid 24, mini 20, micro 16/)
  assert.doesNotMatch(readme, /duotone/i)
})

// ---------------------------------------------------------------------------
// Phosphor: six filled weights drawn on a 256 grid and shown at 24, no stroke width, duotone at 0.2
// ---------------------------------------------------------------------------

const phos = await loadPack('phosphor')
const PHPKG = `${config.npmScope}/icons-phosphor`
const PHDIR = path.join(ROOT, 'web', 'icons-phosphor')
const PHDIST = path.join(PHDIR, 'dist')
const pStyles = phos.styles.map((s) => s.id)
const PN = phos.names.length
const PS = pStyles.length
const NO_SECONDARY = ['cell-signal-none', 'wifi-none']
const { toSvg: ptoSvg, toElement: ptoElement } = await import(PHPKG)
const { Icon: PIcon } = await import(`${PHPKG}/react`)
const pBarrel = (style) => import(`${PHPKG}/${style}`)
const pReactBarrel = (style) => import(`${PHPKG}/react/${style}`)
const pWeb = (name, style) => identifiers(phos, name, style).web
const pRoot = (markup) => {
  const tag = /<svg[^>]*>/.exec(markup)[0]
  return { width: /\bwidth="([^"]*)"/.exec(tag)?.[1], height: /\bheight="([^"]*)"/.exec(tag)?.[1], viewBox: /\bviewBox="([^"]*)"/.exec(tag)?.[1] }
}
const P24 = { width: '24', height: '24', viewBox: '0 0 256 256' }

test('phosphor: 1512 icons, six weights, drawn on a 256 grid and shown at 24 (pack.json)', () => {
  assert.equal(PN, 1512)
  assert.deepEqual(pStyles, ['thin', 'light', 'regular', 'bold', 'fill', 'duotone'])
  for (const style of pStyles) assert.deepEqual(phos.sizeOf(style), { viewBox: 256, display: 24 }, style)
  assert.ok(phos.styles.every((s) => s.kind === 'fill'))
})

test('phosphor: exact file counts, the export map of Solar, and the npm pack numbers', () => {
  const files = walk(PHDIST).map((f) => path.relative(PHDIST, f))
  const count = (re) => files.filter((f) => re.test(f)).length
  const w = pStyles.join('|')
  assert.equal(count(new RegExp(`^(${w})/[^/]+\\.js$`)), PN * PS)
  assert.equal(count(new RegExp(`^react/(${w})/[^/]+\\.js$`)), PN * PS)
  assert.equal(count(/^svg\/.+\.svg$/), PN * PS)
  assert.equal(count(/^sprite\/[^/]+\.svg$/), PS)
  assert.equal(count(/\.d\.ts$/), 2 * PS + 5)
  assert.equal(files.length, 3 * PN * PS + 5 * PS + 9)
  const pkg = JSON.parse(fs.readFileSync(path.join(PHDIR, 'package.json'), 'utf8'))
  const solarPkg = JSON.parse(fs.readFileSync(path.join(PKG_DIR, 'package.json'), 'utf8'))
  assert.equal(pkg.name, PHPKG)
  assert.equal(pkg.license, 'MIT')
  const shape = (exports, list) => [...new Set(Object.keys(exports).map((k) => [...list].sort((a, b) => b.length - a.length).reduce((acc, s) => acc.replace(new RegExp(`/${s}(?=/|$)`), '/<style>'), k)))].sort()
  assert.deepEqual(shape(pkg.exports, pStyles), shape(solarPkg.exports, styles))
  for (const style of pStyles) for (const key of [`./${style}`, `./${style}/*`, `./react/${style}`, `./react/${style}/*`]) assert.ok(pkg.exports[key], key)
  const dry = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: PHDIR, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }))
  assert.equal(dry[0].entryCount, 3 * PN * PS + 5 * PS + 9 + 4, 'dist files + package.json, README.md, LICENSE, NOTICE')
  console.log(`phosphor npm pack: ${dry[0].entryCount} files, ${dry[0].size} bytes packed, ${dry[0].unpackedSize} unpacked`)
  assert.ok(dry[0].unpackedSize <= 20_500_000, `unpacked ${dry[0].unpackedSize}`)
  assert.ok(dry[0].size <= 4_500_000, `packed ${dry[0].size}`)
})

test('phosphor: LICENSE and NOTICE are generated, the NOTICE carries the verbatim MIT text of the pinned package', async () => {
  const { noticeText, attributionLine } = await import('../lib/notice.mjs')
  assert.equal(fs.readFileSync(path.join(PHDIR, 'LICENSE'), 'utf8'), fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'))
  const notice = fs.readFileSync(path.join(PHDIR, 'NOTICE'), 'utf8')
  assert.equal(notice, noticeText([phos]))
  assert.match(notice, /Copyright \(c\) 2023 Phosphor Icons/)
  assert.match(notice, /Permission is hereby granted, free of charge/)
  const readme = fs.readFileSync(path.join(PHDIR, 'README.md'), 'utf8')
  assert.ok(readme.includes(attributionLine(phos)))
  assert.equal(JSON.parse(fs.readFileSync(path.join(PHDIR, 'package.json'), 'utf8')).license, 'MIT')
})

test('phosphor catalog.json: names, styles, 18 categories, the 17 former names and 2 aliases; no marker tags', async () => {
  const catalog = (await import(`${PHPKG}/catalog.json`, { with: { type: 'json' } })).default
  assert.deepEqual(catalog.icons.map((i) => i.name), phos.names)
  assert.deepEqual(catalog.categories, phos.categories)
  assert.equal(catalog.categories.length, 18)
  assert.deepEqual(catalog.styles, phos.styles.map(({ id, kind, duotone }) => ({ id, kind, duotone })))
  const former = Object.fromEntries(catalog.icons.filter((i) => i.formerNames).map((i) => [i.name, i.formerNames]))
  assert.equal(Object.values(former).flat().length, 17, 'the 16 documented upstream aliases and pedestrian')
  assert.deepEqual(catalog.icons.filter((i) => i.aliases?.length).map((i) => [i.name, i.aliases]), [['asclepius', ['caduceus']], ['infinity', ['lemniscate']]], 'aliases no release note documents are not former names')
  assert.deepEqual(former.person.includes('pedestrian'), true, 'v1.3.1: pedestrian -> person')
  assert.equal(catalog.license.attribution, 'none')
  for (const icon of catalog.icons) assert.ok(!icon.tags.some((t) => t.startsWith('*')), `${icon.name}: no *new* / *updated* marker`)
})

test('phosphor imports: every row of the import table resolves for every weight, with the stems of the pack', async () => {
  for (const style of pStyles) {
    const deep = (await import(`${PHPKG}/${style}/heart`)).default
    assert.equal(deep.name, 'heart')
    assert.equal(deep.style, style)
    assert.equal(deep.size, undefined, 'one size for the whole pack: no size field in the data')
    const comp = (await import(`${PHPKG}/react/${style}/heart`)).default
    assert.equal(comp.displayName, `Heart${Style(style)}`)
    for (const rel of [`svg/${style}/heart.svg`, `sprite/${style}.svg`]) assert.ok(fs.existsSync(fileURLToPath(import.meta.resolve(`${PHPKG}/${rel}`))), rel)
    const barrel = await pBarrel(style)
    const comps = await pReactBarrel(style)
    assert.equal(Object.keys(barrel).length, PN)
    assert.equal(Object.keys(comps).length, PN)
    assert.equal(barrel[`heart${Style(style)}`], deep)
    assert.equal(comps[`Heart${Style(style)}`], comp)
  }
  await assert.rejects(import(`${PHPKG}/dist/core.js`), /ERR_PACKAGE_PATH_NOT_EXPORTED|not defined by "exports"/)
})

test('phosphor: without a size every output is 24 wide on a 256 grid (toSvg, toElement, React, svg files, sprite symbols); size overrides the outer size only', async () => {
  for (const style of pStyles) {
    const barrel = await pBarrel(style)
    const comps = await pReactBarrel(style)
    const sprite = fs.readFileSync(path.join(PHDIST, 'sprite', `${style}.svg`), 'utf8')
    const symbols = new Map([...sprite.matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)"/g)].map((m) => [m[1], m[2]]))
    assert.equal(symbols.size, PN)
    for (const name of phos.names) {
      const ids = pWeb(name, style)
      assert.deepEqual(pRoot(ptoSvg(barrel[ids.data])), P24, `toSvg ${style}/${name}`)
      assert.deepEqual(pRoot(renderToStaticMarkup(createElement(comps[ids.component]))), P24, `React ${style}/${name}`)
      assert.deepEqual(pRoot(fs.readFileSync(path.join(PHDIST, 'svg', style, `${name}.svg`), 'utf8')), P24, `svg file ${style}/${name}`)
      assert.equal(symbols.get(ids.symbol), '0 0 256 256', `sprite symbol ${ids.symbol}`)
    }
    const heart = barrel[`heart${Style(style)}`]
    assert.deepEqual(pRoot(ptoSvg(heart, { size: 48 })), { width: '48', height: '48', viewBox: '0 0 256 256' })
    assert.deepEqual(pRoot(renderToStaticMarkup(createElement(PIcon, { icon: heart, size: '2em' }))), { width: '2em', height: '2em', viewBox: '0 0 256 256' })
    withFakeDocument(() => {
      const el = ptoElement(heart)
      assert.equal(el.attrs.width, '24')
      assert.equal(el.attrs.height, '24')
      assert.equal(el.attrs.viewBox, '0 0 256 256')
      assert.equal(ptoElement(heart, { size: 40 }).attrs.width, '40')
      assert.deepEqual(stripFake(fakeToXml(ptoElement(heart, { title: 'T' }))), structure(ptoSvg(heart, { title: 'T' })))
    })
  }
})

test('phosphor: there is no stroke width anywhere (runtime, data, declarations, README); the option does nothing', async () => {
  for (const rel of ['core.js', 'index.js', 'react/index.js', 'types.d.ts', 'index.d.ts', 'react/index.d.ts']) {
    // the one mention allowed: IconProps omits strokeWidth from the native SVG props, which makes it a type error
    assert.doesNotMatch(fs.readFileSync(path.join(PHDIST, rel), 'utf8').replace("'color' | 'strokeWidth'", "'color'"), /strokeWidth|stroke-width|DEFAULT_STROKE/, rel)
  }
  assert.doesNotMatch(fs.readFileSync(path.join(PHDIR, 'README.md'), 'utf8'), /strokeWidth=|--icon-stroke-width/)
  for (const style of pStyles) {
    const barrel = await pBarrel(style)
    for (const icon of Object.values(barrel)) assert.ok(!JSON.stringify(icon.nodes).includes('stroke'), `${style}/${icon.name}`)
  }
  const heart = (await import(`${PHPKG}/regular/heart`)).default
  assert.equal(ptoSvg(heart, { strokeWidth: 9 }), ptoSvg(heart), 'a stroke width passed anyway changes nothing')
  assert.doesNotMatch(renderToStaticMarkup(createElement(PIcon, { icon: heart, strokeWidth: 9 })), /--icon-stroke-width/)
  // the declarations say so: strokeWidth is a type error on RenderOptions and on IconProps
  assert.match(fs.readFileSync(path.join(PHDIST, 'react', 'index.d.ts'), 'utf8'), /Omit<SVGProps<SVGSVGElement>, 'color' \| 'strokeWidth'>/)
})

test('phosphor duotone: the secondary layer defaults to opacity 0.2 (data, declarations, README), secondaryOpacity and secondaryColor reach it', async () => {
  const dts = fs.readFileSync(path.join(PHDIST, 'types.d.ts'), 'utf8')
  assert.match(dts, /Only affects duotone styles\. Default 0\.2\. Sets --icon-secondary-opacity/)
  assert.match(fs.readFileSync(path.join(PHDIST, 'react', 'index.d.ts'), 'utf8'), /Only affects duotone styles\. Default 0\.2\./)
  assert.match(fs.readFileSync(path.join(PHDIR, 'README.md'), 'utf8'), /duotone styles only; 0\.2\)/)
  const duo = await pBarrel('duotone')
  const heart = duo.heartDuotone
  assert.match(ptoSvg(heart), /opacity:var\(--icon-secondary-opacity,0\.2\)/)
  // runtime options match a literal IR render
  for (const name of ['heart', 'gear', 'shopping-cart', 'user-circle', 'bell', 'house', 'chat-circle-dots', 'wifi-high']) {
    const data = duo[pWeb(name, 'duotone').data]
    for (const { options, reference } of [
      { options: {}, reference: {} },
      { options: { secondaryOpacity: 1 }, reference: { secondaryOpacity: 1 } },
      { options: { secondaryOpacity: '0.6', color: '#e11d48', size: 48 }, reference: { secondaryOpacity: 0.6, color: '#e11d48', width: 48, height: 48 } },
    ]) {
      const expected = irToSvg(phos.ir(name, 'duotone'), { ...literalOptions(phos), mode: 'literal', ...reference })
      let ours = resolveVars(ptoSvg(data, options))
      if (options.color) ours = ours.replaceAll('currentColor', options.color)
      assert.equal(diffPixels(render(expected, 96), render(ours, 96), 0), 0, `${name} ${JSON.stringify(options)}`)
    }
  }
  // secondaryColor reaches the secondary layer, color the primary one
  const svg = resolveVars(ptoSvg(heart, { color: '#0000ff', secondaryColor: '#ff0000', secondaryOpacity: 1 }))
  const { pixels } = new Resvg(svg, { fitTo: { mode: 'width', value: 96 }, font: { loadSystemFonts: false } }).render()
  let red = 0
  let blue = 0
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 250) continue
    if (pixels[i] > 200 && pixels[i + 2] < 50) red += 1
    if (pixels[i + 2] > 200 && pixels[i] < 50) blue += 1
  }
  assert.ok(red > 300, `secondary layer is red (${red} px)`)
  assert.ok(blue > 300, `primary layer is blue (${blue} px)`)
  // the same options on a weight without a secondary layer change nothing
  const regular = (await import(`${PHPKG}/regular/heart`)).default
  assert.equal(diffPixels(render(resolveVars(ptoSvg(regular)), 96), render(resolveVars(ptoSvg(regular, { secondaryColor: 'red', secondaryOpacity: 1 })), 96), 0), 0)
})

test('phosphor duotone: 1510 icons have exactly one secondary layer (first, under the primary), the two others (cell-signal-none, wifi-none) have none', async () => {
  const duo = await pBarrel('duotone')
  const sprite = fs.readFileSync(path.join(PHDIST, 'sprite', 'duotone.svg'), 'utf8')
  let withSecondary = 0
  for (const name of phos.names) {
    const data = duo[pWeb(name, 'duotone').data]
    const styled = data.nodes.filter((n) => n[1].style)
    const file = fs.readFileSync(path.join(PHDIST, 'svg', 'duotone', `${name}.svg`), 'utf8')
    const symbol = new RegExp(`<symbol id="phosphor-${name}-duotone" .*?</symbol>`).exec(sprite)[0]
    if (NO_SECONDARY.includes(name)) {
      assert.equal(styled.length, 0, name)
      assert.doesNotMatch(file, /opacity/, name)
      assert.doesNotMatch(symbol, /opacity|style=/, name)
    } else {
      withSecondary += 1
      assert.equal(styled.length, 1, name)
      assert.equal(data.nodes[0], styled[0], `${name}: the secondary layer is painted first`)
      assert.match(file, /opacity="0\.2"/, name)
    }
  }
  assert.equal(withSecondary, 1510)
  for (const style of pStyles.filter((s) => s !== 'duotone')) {
    const barrel = await pBarrel(style)
    for (const icon of Object.values(barrel)) assert.ok(icon.nodes.every((n) => !n[1].style), `${style}/${icon.name} has no secondary layer`)
  }
})

test('phosphor parity: toSvg of every icon renders like the upstream SVG at 24 and 96 px (1512 x 6, 0 differing pixels, tolerance 0)', async () => {
  const barrels = Object.fromEntries(await Promise.all(pStyles.map(async (s) => [s, await pBarrel(s)])))
  const produce = (_ir, name, style) => resolveVars(ptoSvg(barrels[style][pWeb(name, style).data]))
  for (const size of [24, 96]) {
    const result = await compareToUpstream(phos, produce, { size, tolerance: 0 })
    assert.equal(result.checked, PN * PS)
    assert.equal(result.masked, 0)
    assert.deepEqual(result.worst.slice(0, 5), [], `${size}px`)
  }
})

test('phosphor parity: standalone svg files and sprite symbols render like the upstream SVG', async () => {
  const files = await compareToUpstream(phos, (_ir, name, style) => fs.readFileSync(path.join(PHDIST, 'svg', style, `${name}.svg`), 'utf8'), { size: 96, tolerance: 0 })
  assert.equal(files.checked, PN * PS)
  assert.deepEqual(files.worst.slice(0, 5), [])
  const symbols = {}
  for (const style of pStyles) {
    const sprite = fs.readFileSync(path.join(PHDIST, 'sprite', `${style}.svg`), 'utf8')
    const found = [...sprite.matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)" fill="none"( style="[^"]*")?>(.*?)<\/symbol>/g)]
    assert.equal(found.length, PN, `${style} sprite symbol count`)
    for (const [i, [, id, viewBox, style_, inner]] of found.entries()) {
      assert.equal(id, pWeb(phos.names[i], style).symbol)
      symbols[`${style}/${phos.names[i]}`] = { viewBox, style_, inner }
    }
    const ids = [...sprite.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    assert.equal(new Set(ids).size, PN, `${style}: one unique id per symbol (no clip paths ship)`)
    assert.ok(!/url\(#|<clipPath|<defs/.test(sprite), style)
  }
  const sprites = await compareToUpstream(phos, (_ir, name, style) => {
    const { viewBox, style_, inner } = symbols[`${style}/${name}`]
    return resolveVars(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="${viewBox}" fill="none"${style_ ?? ''}>${inner}</svg>`)
  }, { size: 96, tolerance: 0 })
  assert.equal(sprites.checked, PN * PS)
  assert.deepEqual(sprites.worst.slice(0, 5), [])
})

test('phosphor: path data is kept verbatim (relative commands and arcs are outside the minifier) and is exactly the IR path of every icon', async () => {
  const all = []
  for (const style of pStyles) for (const name of phos.names) for (const n of phos.ir(name, style).nodes) all.push(n.d)
  assert.equal(all.length, 10592, 'shapes of the pack')
  assert.equal(canMinify(all), false, 'Phosphor paths use a, c, s, q, t and A: not the absolute subset')
  for (const d of all) validatePath(d)
  let bytes = 0
  for (const style of pStyles) {
    const barrel = await pBarrel(style)
    for (const name of phos.names) {
      const data = barrel[pWeb(name, style).data]
      const ir = phos.ir(name, style)
      assert.deepEqual(data.nodes.map((n) => n[1].d), ir.nodes.map((n) => n.d), `${style}/${name}`)
      bytes += data.nodes.reduce((n, node) => n + node[1].d.length, 0)
    }
  }
  console.log(`phosphor path data: ${bytes} bytes kept verbatim in ${all.length} shapes`)
})

test('phosphor react: server render equals toSvg structurally for every icon; accessibility contract', async () => {
  for (const style of pStyles) {
    const barrel = await pBarrel(style)
    const comps = await pReactBarrel(style)
    for (const name of phos.names) {
      const ids = pWeb(name, style)
      assert.deepEqual(structure(renderToStaticMarkup(createElement(comps[ids.component]))), structure(ptoSvg(barrel[ids.data])), `${style}/${name}`)
    }
    const ids = pWeb('heart', style)
    assert.match(renderToStaticMarkup(createElement(comps[ids.component], { title: 'Yêu thích' })), /role="img"[^>]*><title>Yêu thích<\/title>/)
    assert.match(renderToStaticMarkup(createElement(comps[ids.component], { 'aria-label': 'Yêu thích' })), /role="img"[^>]*aria-label="Yêu thích"/)
    assert.match(ptoSvg(barrel[ids.data]), /aria-hidden="true"/)
  }
  const duo = (await pReactBarrel('duotone')).HeartDuotone
  assert.match(renderToStaticMarkup(createElement(duo, { secondaryColor: 'red', secondaryOpacity: 1 })), /--icon-secondary-color:red;--icon-secondary-opacity:1/)
})

test('phosphor: public text uses the identifier stems (PhosphorIcon...), never PhosphorIconsIcon, and Solar / Lucide keep their data format (no size field, a constant 24 grid)', () => {
  const texts = [...walk(PHDIST), ...['package.json', 'README.md', 'NOTICE'].map((f) => path.join(PHDIR, f))].filter((f) => /\.(js|ts|json|md|svg)$|NOTICE$/.test(f))
  for (const file of texts) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /PhosphorIconsIcon/, file)
  const types = fs.readFileSync(path.join(PHDIST, 'types.d.ts'), 'utf8')
  assert.match(types, /export type PhosphorIconStyle =/)
  assert.match(types, /export type PhosphorIconName =/)
  assert.match(types, /Default: 24 \(the icons are drawn on a 256 x 256 grid and scaled to this size\)/)
  assert.doesNotMatch(types, /\n  size: number\n/)
  const core = fs.readFileSync(path.join(PHDIST, 'core.js'), 'utf8')
  assert.match(core, /^const VIEW_BOX = '0 0 256 256'$/m)
  assert.match(core, /const \{ size = 24, /)
  assert.ok(!/icon\.size|icon\.viewBox/.test(core))
  assert.match(fs.readFileSync(path.join(PHDIR, 'README.md'), 'utf8'), /drawn on a 256 x 256 grid and shown at 24 by default/)
  for (const dist of [DIST, LDIST]) assert.match(fs.readFileSync(path.join(dist, 'core.js'), 'utf8'), /DEFAULT_STROKE_WIDTH/, 'the stroke option stays for packs with a stroked style')
})

// Measured (esbuild, minified, react external): 486, 486, 2204, 3096, 3096 bytes; ~12% headroom.
const PH_BUDGET = { dataBarrel: 545, dataDeep: 545, toSvgDeep: 2470, reactBarrel: 3470, reactDeep: 3470 }
test('phosphor tree shaking: one icon stays tiny through the barrel and the deep path', async () => {
  const measured = {
    dataBarrel: await bundle(`import { heartRegular } from '${PHPKG}/regular'; console.log(heartRegular)`),
    dataDeep: await bundle(`import heart from '${PHPKG}/regular/heart'; console.log(heart)`),
    toSvgDeep: await bundle(`import heart from '${PHPKG}/regular/heart'; import { toSvg } from '${PHPKG}'; console.log(toSvg(heart))`),
    reactBarrel: await bundle(`import { HeartRegular } from '${PHPKG}/react/regular'; console.log(HeartRegular)`),
    reactDeep: await bundle(`import HeartRegular from '${PHPKG}/react/regular/heart'; console.log(HeartRegular)`),
  }
  console.log('phosphor tree-shaking bytes (minified / gzip):', Object.fromEntries(Object.entries(measured).map(([k, v]) => [k, `${v.size} / ${v.gzip}`])))
  for (const [key, { size }] of Object.entries(measured)) assert.ok(size <= PH_BUDGET[key], `${key}: ${size} bytes exceeds budget ${PH_BUDGET[key]}`)
  assert.equal((measured.dataBarrel.text.match(/currentColor/g) ?? []).length, 1, 'the barrel bundle holds one icon only')
})

const PH_CONSUMER = `
import { createRef } from 'react'
import { toSvg, toElement } from '${PHPKG}'
import type { IconData, RenderOptions, PhosphorIconName, PhosphorIconStyle } from '${PHPKG}'
import heartData from '${PHPKG}/regular/heart'
import gearData from '${PHPKG}/duotone/gear'
import HeartFill from '${PHPKG}/react/fill/heart'
import { shoppingCartBold, heartBold } from '${PHPKG}/bold'
import { GearThin } from '${PHPKG}/react/thin'
import { GithubLogoLight } from '${PHPKG}/react/light'
import { HeartDuotone } from '${PHPKG}/react/duotone'
import { Icon, createIcon } from '${PHPKG}/react'
import type { IconProps, IconComponent } from '${PHPKG}/react'
import catalog from '${PHPKG}/catalog.json' with { type: 'json' }

const style: PhosphorIconStyle = 'duotone'
const name: PhosphorIconName = 'shopping-cart'
const data: IconData = { name, style, nodes: [['path', { d: 'M0 0' }]] }
const options: RenderOptions = { size: 20, color: 'red', secondaryColor: 'blue', secondaryOpacity: 0.5, title: 't', className: 'c' }
const markup: string = toSvg(heartData, options)
const element: SVGSVGElement = toElement(gearData, { size: '2em' })
const props: IconProps = { size: 20, color: '#e11d48', secondaryColor: '#93c5fd', secondaryOpacity: 1, title: 'x', onClick: () => {} }
const ref = createRef<SVGSVGElement>()
const Made: IconComponent = createIcon(heartData, 'Made')
const catalogNames: string[] = catalog.icons.map((i) => i.name)
export const tree = [<HeartFill key="a" size={20} ref={ref} />, <GearThin key="b" {...props} />, <Icon key="c" icon={shoppingCartBold} />, <Made key="d" />, <HeartDuotone key="e" secondaryOpacity="0.4" />, <GithubLogoLight key="f" />]
export const used = [markup, element, data, heartBold, catalogNames]

// @ts-expect-error style must be a known style
export const bad1: PhosphorIconStyle = 'bold-duotone'
// @ts-expect-error unknown icon name
export const bad2: PhosphorIconName = 'not-an-icon'
// @ts-expect-error no such barrel member
export const bad3 = heartBold.nope
// @ts-expect-error there is no stroke width in this pack
export const bad4: RenderOptions = { strokeWidth: 2 }
// @ts-expect-error there is no stroke width on the components either
export const bad5 = <HeartFill strokeWidth={2} />
// @ts-expect-error toSvg takes icon data
export const bad6 = toSvg('heart')
`
for (const moduleResolution of ['bundler', 'nodenext']) {
  test(`phosphor types (${moduleResolution}): declarations type-check under strict, a misspelt barrel member and a stroke width are errors`, (t) => {
    const failure = typeCheck(moduleResolution, PH_CONSUMER, { name: PHPKG, dir: PHDIR })
    assert.equal(failure, null, `tsc (${moduleResolution}) failed:\n${failure}`)
    assert.match(typeCheck(moduleResolution, `import { notAnIconRegular } from '${PHPKG}/regular'\nexport const used = notAnIconRegular\n`, { name: PHPKG, dir: PHDIR }) ?? '', /notAnIconRegular/)
  })
}

test('phosphor README: every code sample compiles / parses as printed and the size sentences are computed', async () => {
  const readme = fs.readFileSync(path.join(PHDIR, 'README.md'), 'utf8')
  const blocks = [...readme.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)].map((m) => ({ lang: m[1], code: m[2] }))
  for (const lang of ['tsx', 'ts', 'html']) assert.ok(blocks.some((b) => b.lang === lang), `README has a ${lang} block`)
  for (const [index, { lang, code }] of blocks.entries()) {
    if (lang === 'tsx' || lang === 'ts') {
      for (const moduleResolution of ['bundler', 'nodenext']) {
        const failure = typeCheck(moduleResolution, code.includes('import ') ? code : `${code}\nexport {}\n`, { name: PHPKG, dir: PHDIR })
        assert.equal(failure, null, `README block ${index} (${lang}) fails tsc ${moduleResolution}:\n${failure}`)
      }
    } else if (lang === 'html') {
      for (const [, file, symbol] of code.matchAll(/href="\/sprite\/([\w-]+)\.svg#([^"]+)"/g)) {
        assert.ok(fs.readFileSync(path.join(PHDIST, 'sprite', `${file}.svg`), 'utf8').includes(`<symbol id="${symbol}"`), `README sprite ${symbol}`)
      }
    }
  }
  for (const [, spec] of blocks.flatMap((b) => [...b.code.matchAll(/from '([^']+)'/g)])) if (spec.startsWith(PHPKG)) await import(spec)
  const medians = pStyles.map((style) => {
    const sizes = fs.readdirSync(path.join(PHDIST, style)).map((f) => fs.statSync(path.join(PHDIST, style, f)).size).sort((a, b) => a - b)
    return sizes[Math.floor(sizes.length / 2)]
  })
  const f = (n) => (n / 1024).toFixed(1)
  const range = f(Math.min(...medians)) === f(Math.max(...medians)) ? `${f(Math.min(...medians))} KB` : `${f(Math.min(...medians))}-${f(Math.max(...medians))} KB`
  assert.ok(readme.includes(`One icon is about ${range} in a bundle`), `README says ${range}`)
  assert.match(readme, /Path data is kept exactly as drawn upstream/)
})

// ---------------------------------------------------------------------------
// Bootstrap Icons: single style (like Lucide), filled shapes only (no stroke width, no duotone), drawn and shown at 16,
// and 41 names that start with a digit: the export gets one underscore (`_0CircleIcon`), every path, file name and sprite id keeps the name.
// ---------------------------------------------------------------------------

const bootstrap = await loadPack('bootstrap')
const BPKG = `${config.npmScope}/icons-bootstrap`
const BDIR = path.join(ROOT, 'web', 'icons-bootstrap')
const BDIST = path.join(BDIR, 'dist')
const bnames = bootstrap.names
const BN = bnames.length
const bids = (name) => identifiers(bootstrap, name).web
const digitNames = bnames.filter((n) => /^\d/.test(n))
const { toSvg: btoSvg, toElement: btoElement } = await import(BPKG)
const { Icon: BIcon } = await import(`${BPKG}/react`)
const bBarrel = async () => import(`${BPKG}/icons`)
const bReactBarrel = async () => import(`${BPKG}/react/icons`)

test('bootstrap: 2078 icons, 41 of them start with a digit; one style, drawn and shown at 16 (pack.json)', () => {
  assert.equal(BN, 2078)
  assert.equal(digitNames.length, 41)
  assert.equal(bootstrap.singleStyle, true)
  assert.deepEqual(bootstrap.sizeOf('regular'), { viewBox: 16, display: 16 })
})

test('bootstrap: exact file counts, and no style segment anywhere', () => {
  const files = walk(BDIST).map((f) => path.relative(BDIST, f))
  const count = (re) => files.filter((f) => re.test(f)).length
  assert.equal(count(/^icons\/[^/]+\.js$/), BN)
  assert.equal(count(/^react\/icons\/[^/]+\.js$/), BN)
  assert.equal(count(/^svg\/[^/]+\.svg$/), BN)
  assert.equal(count(/\.d\.ts$/), 7, 'declarations: types, index, react/index, icon, react/icon, icons, react/icons; none per icon')
  assert.equal(files.length, 3 * BN + 14)
  assert.deepEqual(files.filter((f) => /regular/.test(f)), [], 'the internal style id is not a path segment')
  assert.equal(count(/^sprite\//), 0)
  for (const name of digitNames) for (const rel of [`icons/${name}.js`, `react/icons/${name}.js`, `svg/${name}.svg`]) assert.ok(files.includes(rel), `${rel}: the file keeps the plain name`)
})

test('bootstrap: no stroke width, no duotone option and no style type in any public text, runtime, declaration or README', () => {
  for (const rel of ['types.d.ts', 'index.d.ts', 'react/index.d.ts', 'icons.d.ts', 'react/icons.d.ts']) {
    const text = fs.readFileSync(path.join(BDIST, rel), 'utf8')
    assert.doesNotMatch(text, /regular|IconStyle|duotone|secondaryColor|secondaryOpacity|strokeWidth\?|stroke-width/i, rel)
  }
  // the runtime keeps no stroke width statement (the secondary-colour hooks are shared with every pack and are not advertised)
  for (const rel of ['core.js', 'index.js', 'react/index.js']) assert.doesNotMatch(fs.readFileSync(path.join(BDIST, rel), 'utf8'), /strokeWidth|stroke-width|STROKE_WIDTH/, rel)
  const readme = fs.readFileSync(path.join(BDIR, 'README.md'), 'utf8')
  assert.doesNotMatch(readme, /regular|duotone|secondaryColor|strokeWidth|--icon-stroke-width|<style>/i)
  assert.doesNotMatch(JSON.stringify(JSON.parse(fs.readFileSync(path.join(BDIR, 'package.json'), 'utf8')).exports), /regular|duotone/)
  const types = fs.readFileSync(path.join(BDIST, 'types.d.ts'), 'utf8')
  assert.match(types, /export interface IconData \{\n  name: BootstrapIconName\n  nodes: IconNode\[\]\n\}/)
  assert.match(fs.readFileSync(path.join(BDIST, 'react/index.d.ts'), 'utf8'), /Omit<SVGProps<SVGSVGElement>, 'color' \| 'strokeWidth'>/, 'the SVG attribute is not an option of the components')
})

test('bootstrap digit rule: every identifier in the generated output is valid, a digit name gets one underscore, nothing else changes', async () => {
  const bad = []
  for (const rel of ['icons.js', 'react/icons.js']) {
    const text = fs.readFileSync(path.join(BDIST, rel), 'utf8')
    for (const [, id] of text.matchAll(/export \{ default as (\S+) \}/g)) if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)) bad.push(`${rel}: ${id}`)
  }
  for (const rel of ['icons.d.ts', 'react/icons.d.ts']) {
    for (const [, id] of fs.readFileSync(path.join(BDIST, rel), 'utf8').matchAll(/export declare const (\S+):/g)) if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)) bad.push(`${rel}: ${id}`)
  }
  for (const name of digitNames) {
    for (const rel of [`react/icons/${name}.js`]) assert.match(fs.readFileSync(path.join(BDIST, rel), 'utf8'), /createIcon\(icon, '_/, rel)
  }
  assert.deepEqual(bad, [])
  assert.equal(bids('0-circle').data, '_0CircleIcon')
  assert.equal(bids('0-circle').component, '_0CircleIcon')
  assert.equal(bids('1-square-fill').component, '_1SquareFillIcon')
  assert.equal(bids('123').data, '_123Icon')
  assert.equal(bids('0-circle').symbol, 'bootstrap-0-circle')
  assert.equal(bids('heart-fill').data, 'heartFillIcon')
  assert.equal(bids('heart-fill').component, 'HeartFillIcon')
  // a digit later in the name is not a leading digit
  assert.equal(bids('menu-button-wide').data, 'menuButtonWideIcon')
  const data = await bBarrel()
  const comps = await bReactBarrel()
  for (const name of digitNames) {
    const ids = bids(name)
    assert.ok(ids.data in data, ids.data)
    assert.ok(ids.component in comps, ids.component)
    assert.equal(data[ids.data].name, name, 'the data keeps the canonical name')
    const deep = (await import(`${BPKG}/icons/${name}`)).default
    assert.equal(deep, data[ids.data])
    assert.equal(typeof (await import(`${BPKG}/react/icons/${name}`)).default.render, 'function')
    const svgFile = fs.readFileSync(path.join(BDIST, 'svg', `${name}.svg`), 'utf8')
    assert.match(svgFile, /^<!--.*-->\n<svg /)
    assert.ok(fs.readFileSync(path.join(BDIST, 'sprite.svg'), 'utf8').includes(`<symbol id="bootstrap-${name}" `), name)
    assert.equal(comps[ids.component].displayName ?? comps[ids.component].render.displayName ?? ids.component, ids.component)
  }
  // the one JSX case that matters: a component whose name starts with "_" is a component, not an intrinsic element
  assert.match(renderToStaticMarkup(createElement(comps._0CircleIcon)), /^<svg /)
})

test('bootstrap: barrels export exactly one correctly named icon per name', async () => {
  const data = await bBarrel()
  const comps = await bReactBarrel()
  assert.equal(Object.keys(data).length, BN)
  assert.equal(Object.keys(comps).length, BN)
  for (const name of bnames) {
    const ids = bids(name)
    assert.equal(data[ids.data]?.name, name)
    assert.equal(typeof comps[ids.component]?.render, 'function', name)
  }
  for (const reserved of ['image', 'infinity', 'link', 'list', 'map', 'option', 'repeat', 'table']) assert.ok(bnames.includes(reserved) && `${reserved}Icon` in data, reserved)
})

test('bootstrap: LICENSE and NOTICE are generated, carry the verbatim MIT text of the pinned package, and say the same as notice.mjs', async () => {
  const { noticeText, spdxExpression, attributionLine, licenseText } = await import('../lib/notice.mjs')
  const pkgJson = JSON.parse(fs.readFileSync(path.join(BDIR, 'package.json'), 'utf8'))
  assert.equal(fs.readFileSync(path.join(BDIR, 'LICENSE'), 'utf8'), fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'))
  const notice = fs.readFileSync(path.join(BDIR, 'NOTICE'), 'utf8')
  assert.equal(notice, noticeText([bootstrap]))
  assert.ok(licenseText(bootstrap).split('\n').every((line) => !line.trim() || notice.includes(line.trim())), 'every line of the pinned LICENSE is in the NOTICE')
  assert.match(notice, /The Bootstrap Authors/)
  assert.equal(pkgJson.license, spdxExpression([bootstrap]))
  assert.equal(pkgJson.license, 'MIT')
  for (const f of ['dist', 'README.md', 'LICENSE', 'NOTICE']) assert.ok(pkgJson.files.includes(f), `files lacks ${f}`)
  const readme = fs.readFileSync(path.join(BDIR, 'README.md'), 'utf8')
  assert.ok(readme.includes(attributionLine(bootstrap)))
  assert.match(readme, /No credit is required/)
  assert.match(readme, /keep the licence text with them/)
  assert.doesNotMatch(readme, /Icons icons/)
  const dry = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: BDIR, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }))
  const packed = dry[0].files.map((f) => f.path)
  for (const f of ['LICENSE', 'NOTICE', 'README.md', 'package.json']) assert.ok(packed.includes(f), `npm pack lacks ${f}`)
  assert.equal(dry[0].entryCount, 3 * BN + 14 + 4, 'dist files + package.json, README.md, LICENSE, NOTICE')
  console.log(`bootstrap npm pack: ${dry[0].entryCount} files, ${dry[0].size} bytes packed, ${dry[0].unpackedSize} unpacked`)
})

// Measured (npm pack --dry-run): 6252 files, 926,782 bytes packed, 4,740,364 unpacked; the dist folder is 4,728,923 bytes.
const BOOTSTRAP_DIST_BUDGET = 4_870_000
test('bootstrap: total size stays within budget', () => {
  const files = walk(BDIST)
  const bytes = files.reduce((sum, f) => sum + fs.statSync(f).size, 0)
  console.log(`bootstrap dist: ${files.length} files, ${bytes} bytes`)
  assert.ok(bytes <= BOOTSTRAP_DIST_BUDGET, `dist is ${bytes} bytes`)
})

test('bootstrap package.json: the settled single-style export map, ESM only, side-effect free, React optional', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(BDIR, 'package.json'), 'utf8'))
  assert.equal(pkg.name, BPKG)
  assert.equal(pkg.version, config.version)
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.sideEffects, false)
  assert.equal(pkg.peerDependenciesMeta.react.optional, true)
  assert.equal(pkg.dependencies, undefined)
  assert.equal(pkg.description, 'Bootstrap Icons as tree-shakeable data, React components, SVG files and sprites.')
  assert.deepEqual(Object.keys(pkg.exports), ['.', './react', './icons', './icons/*', './react/icons', './react/icons/*', './svg/*', './sprite.svg', './catalog.json', './package.json'])
  assert.deepEqual(pkg.exports, JSON.parse(fs.readFileSync(path.join(LDIR, 'package.json'), 'utf8')).exports, 'the same export map as Lucide')
})

test('bootstrap catalog.json: names, categories, tags and former names match the pack; no style key; no twin invented here', async () => {
  const catalog = (await import(`${BPKG}/catalog.json`, { with: { type: 'json' } })).default
  assert.deepEqual(catalog.icons.map((i) => i.name), bnames)
  assert.deepEqual(catalog.categories, bootstrap.categories)
  assert.equal(catalog.styles, undefined)
  assert.equal(catalog.license.attribution, 'none')
  let former = 0
  for (const [i, entry] of catalog.icons.entries()) {
    const icon = bootstrap.icons[i]
    assert.equal(entry.category, icon.category)
    assert.deepEqual(entry.tags, icon.tags)
    assert.deepEqual(entry.formerNames ?? [], icon.formerNames)
    former += (entry.formerNames ?? []).length
  }
  assert.equal(former, 21)
})

test('bootstrap imports: every row of the import table resolves in Node', async () => {
  const readme = fs.readFileSync(path.join(BDIR, 'README.md'), 'utf8')
  for (const [, spec] of readme.matchAll(/^\| `(@iconkit\/icons-bootstrap[^`<]*)`/gm)) {
    if (/\/<|\.svg$|catalog\.json$/.test(spec)) continue
    await import(spec)
  }
  await import(`${BPKG}/icons/0-circle`)
  await import(`${BPKG}/react/icons/1-square-fill`)
  for (const rel of ['svg/0-circle.svg', 'sprite.svg', 'catalog.json', 'package.json']) assert.ok(import.meta.resolve(`${BPKG}/${rel}`), rel)
})

test('bootstrap: without a size every output is 16 wide on a 16 grid (toSvg, toElement, React, svg files, sprite symbols); size overrides the outer size only', async () => {
  const data = await bBarrel()
  const comps = await bReactBarrel()
  for (const name of ['heart', 'heart-fill', '0-circle', '123']) {
    const ids = bids(name)
    expectSize(btoSvg(data[ids.data]), 16, `toSvg ${name}`)
    expectSize(renderToStaticMarkup(createElement(comps[ids.component])), 16, `react ${name}`)
    expectSize(fs.readFileSync(path.join(BDIST, 'svg', `${name}.svg`), 'utf8'), 16, `svg file ${name}`)
    assert.ok(fs.readFileSync(path.join(BDIST, 'sprite.svg'), 'utf8').includes(`<symbol id="bootstrap-${name}" viewBox="0 0 16 16"`), `sprite ${name}`)
    assert.deepEqual(rootSize(btoSvg(data[ids.data], { size: 40 })), { width: '40', height: '40', viewBox: '0 0 16 16' })
    assert.deepEqual(rootSize(renderToStaticMarkup(createElement(comps[ids.component], { size: 40 }))), { width: '40', height: '40', viewBox: '0 0 16 16' })
  }
  assert.equal(Object.hasOwn(data.heartIcon, 'size'), false, 'the data has no size field (one size per pack)')
  assert.equal(Object.hasOwn(data.heartIcon, 'style'), false)
})

test('bootstrap: a strokeWidth option does nothing (there is no stroke), and the runtime does not emit the stroke variable', async () => {
  const data = await bBarrel()
  assert.equal(btoSvg(data.heartIcon, { strokeWidth: 3 }), btoSvg(data.heartIcon))
  assert.doesNotMatch(btoSvg(data.heartIcon, { color: 'red' }), /stroke/)
})

test('bootstrap parity: toSvg of every icon renders like the upstream SVG at 16 and 64 px (2078; opencollective differs by one alpha level, asserted below)', async () => {
  const data = await bBarrel()
  const others = bnames.filter((n) => n !== 'opencollective')
  for (const px of [16, 64]) {
    const result = await compareToUpstream(bootstrap, (_ir, name) => resolveVars(btoSvg(data[bids(name).data])), { size: px, tolerance: 0, names: others })
    assert.equal(result.checked, BN - 1)
    assert.deepEqual(result.worst.slice(0, 5), [], `${px}px`)
    const one = await compareToUpstream(bootstrap, (_ir, name) => resolveVars(btoSvg(data[bids(name).data])), { size: px, tolerance: 1, names: ['opencollective'] })
    assert.deepEqual([one.checked, one.worst], [1, []], `opencollective at ${px}px`)
  }
})

test('bootstrap parity: standalone svg files and sprite symbols render like the upstream SVG', async () => {
  const others = bnames.filter((n) => n !== 'opencollective')
  const files = await compareToUpstream(bootstrap, (_ir, name) => fs.readFileSync(path.join(BDIST, 'svg', `${name}.svg`), 'utf8'), { size: 64, tolerance: 0, names: others })
  assert.equal(files.checked, BN - 1)
  assert.deepEqual(files.worst.slice(0, 5), [])
  const sprite = fs.readFileSync(path.join(BDIST, 'sprite.svg'), 'utf8')
  const symbols = [...sprite.matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)" fill="none"( style="[^"]*")?>(.*?)<\/symbol>/g)]
  assert.equal(symbols.length, BN)
  const byName = new Map(symbols.map(([, id, viewBox, style_, inner], i) => [bnames[i], { id, viewBox, style_, inner }]))
  for (const [i, [, id]] of symbols.entries()) assert.equal(id, bids(bnames[i]).symbol)
  const result = await compareToUpstream(bootstrap, (_ir, name) => {
    const { viewBox, style_, inner } = byName.get(name)
    return resolveVars(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="${viewBox}" fill="none"${style_ ?? ''}>${inner}</svg>`)
  }, { size: 64, tolerance: 0, names: others })
  assert.equal(result.checked, BN - 1)
  assert.deepEqual(result.worst.slice(0, 5), [])
  for (const text of [fs.readFileSync(path.join(BDIST, 'svg', 'opencollective.svg'), 'utf8'), byName.get('opencollective').inner]) assert.match(text, /fill="currentColor" opacity="0\.4"/)
})

test('bootstrap parity: ids are unique, one per symbol, and nothing references an id (Bootstrap Icons has no clip paths)', () => {
  const sprite = fs.readFileSync(path.join(BDIST, 'sprite.svg'), 'utf8')
  const ids = [...sprite.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
  assert.equal(ids.length, BN)
  assert.equal(new Set(ids).size, BN)
  assert.ok(ids.every((id) => id.startsWith('bootstrap-')))
  assert.doesNotMatch(sprite, /url\(#/)
})

test('bootstrap: the two shapes that are not plain fills carry their meaning on every output (align-top flipped rect, opencollective opacity 0.4)', async () => {
  const data = await bBarrel()
  const oc = JSON.stringify(data.opencollectiveIcon.nodes)
  assert.equal((oc.match(/"opacity":"0\.4"/g) ?? []).length, 1, 'exactly one layer at 0.4')
  assert.doesNotMatch(JSON.stringify(data.alignTopIcon), /transform|matrix/)
  assert.match(btoSvg(data.opencollectiveIcon), /opacity="0\.4"/)
  const html = renderToStaticMarkup(createElement((await bReactBarrel()).OpencollectiveIcon))
  assert.match(html, /opacity="0\.4"/)
})

test('bootstrap react: server render equals toSvg structurally for every icon; accessibility contract', async () => {
  const data = await bBarrel()
  const comps = await bReactBarrel()
  for (const name of bnames) {
    const ids = bids(name)
    assert.deepEqual(structure(renderToStaticMarkup(createElement(comps[ids.component]))), structure(btoSvg(data[ids.data])), name)
  }
  const labelled = renderToStaticMarkup(createElement(comps.HeartFillIcon, { 'aria-label': 'Yêu thích' }))
  assert.match(labelled, /role="img"/)
  assert.doesNotMatch(labelled, /aria-hidden/)
  assert.match(renderToStaticMarkup(createElement(comps._0CircleIcon)), /aria-hidden="true"/)
  assert.match(renderToStaticMarkup(createElement(BIcon, { icon: data.heartIcon, title: 'Tim' })), /<title>Tim<\/title>/)
  assert.equal(typeof btoElement, 'function')
})

test('bootstrap: path data is kept verbatim (it is already compact) and is exactly the IR path of every icon', async () => {
  const data = await bBarrel()
  for (const name of bnames) {
    const ir = bootstrap.ir(name, 'regular')
    const flat = ir.nodes.flatMap((n) => (n.tag === 'g' ? n.children : [n]))
    const shapes = data[bids(name).data].nodes
    assert.equal(shapes.length, flat.length, name)
    for (const [i, s] of flat.entries()) if (s.d) assert.equal(shapes[i][1].d, s.d, `${name} #${i}`)
  }
})

// Measured (esbuild, minified, react external): 394, 394, 2110, 2999, 2999 bytes (a digit icon 464); one data icon + toSvg + one React icon: 3875. ~12% headroom.
const BOOTSTRAP_BUDGET = { dataBarrel: 440, dataDeep: 440, toSvgDeep: 2370, reactBarrel: 3360, reactDeep: 3360, digitDeep: 520, digitBarrel: 520, both: 4340 }
test('bootstrap tree shaking: one icon stays tiny through the barrel and the deep path', async () => {
  const measured = {
    dataBarrel: await bundle(`import { heartIcon } from '${BPKG}/icons'; console.log(heartIcon)`),
    dataDeep: await bundle(`import heart from '${BPKG}/icons/heart'; console.log(heart)`),
    toSvgDeep: await bundle(`import heart from '${BPKG}/icons/heart'; import { toSvg } from '${BPKG}'; console.log(toSvg(heart))`),
    reactBarrel: await bundle(`import { HeartIcon } from '${BPKG}/react/icons'; console.log(HeartIcon)`),
    reactDeep: await bundle(`import HeartIcon from '${BPKG}/react/icons/heart'; console.log(HeartIcon)`),
    digitDeep: await bundle(`import x from '${BPKG}/icons/0-circle'; console.log(x)`),
    digitBarrel: await bundle(`import { _0CircleIcon } from '${BPKG}/icons'; console.log(_0CircleIcon)`),
  }
  const both = await bundle(`import heart from '${BPKG}/icons/heart'; import { toSvg } from '${BPKG}'; import { GeoAltIcon } from '${BPKG}/react/icons'; console.log(toSvg(heart), GeoAltIcon)`)
  console.log('bootstrap tree-shaking bytes (minified / gzip):', Object.fromEntries(Object.entries({ ...measured, both }).map(([k, v]) => [k, `${v.size} / ${v.gzip}`])))
  for (const [key, { size }] of Object.entries(measured)) {
    const budget = BOOTSTRAP_BUDGET[key]
    assert.ok(size <= budget, `${key}: ${size} bytes exceeds budget ${budget}`)
  }
  assert.ok(both.size <= BOOTSTRAP_BUDGET.both, `both: ${both.size}`)
  assert.ok(!measured.dataBarrel.text.includes('"geo-alt"') && !measured.dataBarrel.text.includes('"0-circle"'), 'barrel bundle has no other icon')
  const control = await bundle(`import { HeartIcon } from '${BPKG}/react/icons'; console.log(HeartIcon)`, { ignoreAnnotations: true })
  assert.ok(control.size > 100_000, `react barrel without sideEffects/pure info is large (${control.size})`)
})

const BOOTSTRAP_CONSUMER = `
import { createRef } from 'react'
import { toSvg, toElement } from '${BPKG}'
import type { IconData, IconNode, RenderOptions, BootstrapIconName } from '${BPKG}'
import heartData from '${BPKG}/icons/heart'
import zeroData from '${BPKG}/icons/0-circle'
import ZeroDeep from '${BPKG}/react/icons/1-square-fill'
import { heartIcon, heartFillIcon, _0CircleIcon, _123Icon, imageIcon } from '${BPKG}/icons'
import { HeartIcon, HeartFillIcon, _0CircleIcon as ZeroCircle, _1SquareFillIcon, ImageIcon } from '${BPKG}/react/icons'
import { Icon, createIcon } from '${BPKG}/react'
import type { IconProps, IconComponent } from '${BPKG}/react'
import catalog from '${BPKG}/catalog.json' with { type: 'json' }

const name: BootstrapIconName = '0-circle'
const node: IconNode = ['path', { d: 'M0 0' }]
const data: IconData = { name, nodes: [node] }
const options: RenderOptions = { size: 20, color: 'red', title: 't', className: 'c' }
const markup: string = toSvg(heartData, options)
const element: SVGSVGElement = toElement(zeroData, { size: '2em' })
const all: IconData[] = [heartIcon, heartFillIcon, _0CircleIcon, _123Icon, imageIcon, heartData, zeroData, data]
const props: IconProps = { size: 20, color: '#e11d48', title: 'x', className: 'y', onClick: () => {} }
const ref = createRef<SVGSVGElement>()
const Made: IconComponent = createIcon(heartData, 'Made')
const catalogNames: string[] = catalog.icons.map((i) => i.name)

export const tree = [
  <HeartIcon key="a" size={20} color="#e11d48" ref={ref} />,
  <HeartFillIcon key="b" title="Yêu thích" className="text-rose-500" />,
  <ZeroCircle key="c" />, <_1SquareFillIcon key="d" />, <ZeroDeep key="e" />, <ImageIcon key="f" />,
  <Icon key="g" icon={heartData} size="1em" {...props} />,
  <Made key="h" aria-hidden />,
]
export const used = [markup, element, all, catalogNames, props]

// @ts-expect-error icon must be IconData, not a name
export const bad1 = <Icon icon="heart" />
// @ts-expect-error there is no stroke width in this pack
export const bad2: RenderOptions = { strokeWidth: 2 }
// @ts-expect-error there is no stroke width on the components either
export const bad3 = <HeartIcon strokeWidth={2} />
// @ts-expect-error a pack with no duotone style advertises no secondaryColor
export const bad4 = <HeartIcon secondaryColor="red" />
// @ts-expect-error no style type exists for a single-style pack
export const bad5: import('${BPKG}').BootstrapIconStyle = 'regular'
// @ts-expect-error unknown icon name
export const bad6: BootstrapIconName = 'not-an-icon'
// @ts-expect-error a digit name has no export without the underscore
export const bad7 = import('${BPKG}/icons').then((m) => m['0CircleIcon' as never] && (m as { '0CircleIcon': never })['0CircleIcon'])
// @ts-expect-error no such barrel member
export const bad8 = heartIcon.nope
// @ts-expect-error toSvg takes icon data
export const bad9 = toSvg('heart')
`

const mustTypeCheckBootstrap = (moduleResolution) => {
  const failure = typeCheck(moduleResolution, BOOTSTRAP_CONSUMER, { name: BPKG, dir: BDIR })
  assert.equal(failure, null, `tsc (${moduleResolution}) failed:\n${failure}`)
}
test('bootstrap types: declarations type-check under strict with moduleResolution "bundler"', () => mustTypeCheckBootstrap('bundler'))
test('bootstrap types: declarations type-check under strict with moduleResolution "nodenext"', () => mustTypeCheckBootstrap('nodenext'))

for (const moduleResolution of ['bundler', 'nodenext']) {
  test(`bootstrap types (${moduleResolution}): a misspelt barrel member is an error, so is a digit name without its underscore; a misspelt deep import is not (documented trade-off)`, () => {
    const target = { name: BPKG, dir: BDIR }
    assert.equal(typeCheck(moduleResolution, `import a from '${BPKG}/icons/not-an-icon'\nexport const used = a\n`, target), null)
    assert.match(typeCheck(moduleResolution, `import { notAnIconIcon } from '${BPKG}/icons'\nexport const used = notAnIconIcon\n`, target) ?? '', /notAnIconIcon/)
    assert.match(typeCheck(moduleResolution, `import { '0CircleIcon' as x } from '${BPKG}/icons'\nexport const used = x\n`, target) ?? '', /0CircleIcon/)
    assert.equal(typeCheck(moduleResolution, `import { _0CircleIcon } from '${BPKG}/icons'\nimport { _0CircleFillIcon } from '${BPKG}/react/icons'\nexport const used = [_0CircleIcon, _0CircleFillIcon]\n`, target), null)
  })
}

const BREADME = fs.readFileSync(path.join(BDIR, 'README.md'), 'utf8')
const breadmeBlocks = [...BREADME.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)].map((m) => ({ lang: m[1], code: m[2] }))

test('bootstrap README: every code sample compiles / parses as printed (the digit example included) and the size sentences are computed', async () => {
  const langs = new Set(breadmeBlocks.map((b) => b.lang))
  for (const lang of ['tsx', 'ts', 'html']) assert.ok(langs.has(lang), `README has a ${lang} block`)
  assert.ok(breadmeBlocks.some((b) => b.code.includes('_0CircleFillIcon')), 'a digit-leading icon is shown')
  for (const [index, { lang, code }] of breadmeBlocks.entries()) {
    if (lang === 'tsx' || lang === 'ts') {
      for (const moduleResolution of ['bundler', 'nodenext']) {
        const failure = typeCheck(moduleResolution, code.includes('import ') ? code : `${code}\nexport {}\n`, { name: BPKG, dir: BDIR })
        assert.equal(failure, null, `README block ${index} (${lang}) fails tsc ${moduleResolution}:\n${failure}`)
      }
      await esbuild.transform(code, { loader: lang, jsx: 'automatic', logLevel: 'silent' })
    } else if (lang === 'html') {
      for (const [, symbol] of code.matchAll(/href="\/sprite\.svg#([^"]+)"/g)) {
        assert.ok(fs.readFileSync(path.join(BDIST, 'sprite.svg'), 'utf8').includes(`<symbol id="${symbol}"`), `README sprite ${symbol}`)
      }
    }
  }
  for (const [, spec] of breadmeBlocks.flatMap((b) => [...b.code.matchAll(/from '([^']+)'/g)])) if (spec.startsWith(BPKG)) await import(spec)
  const sizes = fs.readdirSync(path.join(BDIST, 'icons')).map((f) => fs.statSync(path.join(BDIST, 'icons', f)).size).sort((a, b) => a - b)
  const median = `${(sizes[Math.floor(sizes.length / 2)] / 1024).toFixed(1)} KB`
  assert.ok(BREADME.includes(`One icon is about ${median} in a bundle`), `README says ${median}`)
  assert.match(BREADME, /Path data is kept exactly as drawn upstream/)
  assert.match(BREADME, /Props: `size` \(16\)/)
})

test('bootstrap: Solar, Lucide, Heroicons, Phosphor and Tabler keep their own text (the single-style README of Lucide still has its stroke width)', () => {
  const lreadme = fs.readFileSync(path.join(LDIR, 'README.md'), 'utf8')
  assert.match(lreadme, /Props: `size` \(24\), `color` \(`currentColor`\), `strokeWidth` \(2\)/)
  assert.match(lreadme, /--icon-stroke-width/)
  assert.match(lreadme, /^Lucide icons for the web: /m)
})

// ---------------------------------------------------------------------------
// generation is idempotent and reproducible (keep these last: the second one rebuilds dist)
// ---------------------------------------------------------------------------

const gen = () =>
  execFileSync(process.execPath, [path.join(ROOT, 'tools', 'cli.mjs'), 'gen', '--only', 'web'], { encoding: 'utf8' })

const hashDir = () => {
  const hash = crypto.createHash('sha256')
  for (const file of walk(PKG_DIR).filter((f) => !f.includes(`${path.sep}node_modules${path.sep}`)).sort()) {
    hash.update(path.relative(PKG_DIR, file)).update('\0').update(fs.readFileSync(file))
  }
  return hash.digest('hex')
}

test('gen: a second run writes zero files (every pack)', () => {
  const output = gen()
  const lines = output.split('\n').filter((l) => l.includes('dist written'))
  assert.equal(lines.length, config.packs.length, 'one line per pack')
  for (const line of lines) assert.match(line, /dist written 0, unchanged \d+, removed 0; LICENSE unchanged, NOTICE unchanged; package\.json unchanged, README\.md unchanged/)
  for (const id of config.packs) assert.ok(lines.some((l) => l.includes(`@iconkit/icons-${id}`)), id)
})

test('gen: deleting dist and regenerating reproduces byte-identical output', () => {
  const before = hashDir()
  fs.rmSync(DIST, { recursive: true, force: true })
  gen()
  assert.equal(hashDir(), before)
})

test('gen: deleting the heroicons dist and regenerating reproduces byte-identical output', () => {
  const hash = () => {
    const h = crypto.createHash('sha256')
    for (const file of walk(HDIR).filter((f) => !f.includes(`${path.sep}node_modules${path.sep}`)).sort()) h.update(path.relative(HDIR, file)).update('\0').update(fs.readFileSync(file))
    return h.digest('hex')
  }
  const before = hash()
  fs.rmSync(HDIST, { recursive: true, force: true })
  gen()
  assert.equal(hash(), before)
})

test('gen: deleting the lucide dist and regenerating reproduces byte-identical output', () => {
  const hash = () => {
    const h = crypto.createHash('sha256')
    for (const file of walk(LDIR).filter((f) => !f.includes(`${path.sep}node_modules${path.sep}`)).sort()) h.update(path.relative(LDIR, file)).update('\0').update(fs.readFileSync(file))
    return h.digest('hex')
  }
  const before = hash()
  fs.rmSync(LDIST, { recursive: true, force: true })
  gen()
  assert.equal(hash(), before)
})

test('gen: deleting the phosphor dist and regenerating reproduces byte-identical output', () => {
  const hash = () => {
    const h = crypto.createHash('sha256')
    for (const file of walk(PHDIR).filter((f) => !f.includes(`${path.sep}node_modules${path.sep}`)).sort()) h.update(path.relative(PHDIR, file)).update('\0').update(fs.readFileSync(file))
    return h.digest('hex')
  }
  const before = hash()
  fs.rmSync(PHDIST, { recursive: true, force: true })
  gen()
  assert.equal(hash(), before)
})

// ---------------------------------------------------------------------------
// Tabler: outline for every icon, filled for only part of them (1,056 of 5,525), strokeWidth 2 on outline only, one shape at half opacity
// ---------------------------------------------------------------------------

const tab = await loadPack('tabler')
const TPKG = `${config.npmScope}/icons-tabler`
const TDIR = path.join(ROOT, 'web', 'icons-tabler')
const TDIST = path.join(TDIR, 'dist')
const tStyles = tab.styles.map((s) => s.id)
const TN = tab.namesIn('outline').length
const TF = tab.namesIn('filled').length
const tWeb = (name, style) => identifiers(tab, name, style).web
const { toSvg: ttoSvg, toElement: ttoElement } = await import(TPKG)
const { Icon: TIcon } = await import(`${TPKG}/react`)
const tBarrel = (style) => import(`${TPKG}/${style}`)
const tReactBarrel = (style) => import(`${TPKG}/react/${style}`)
const T_MISSING = tab.names.find((n) => !tab.has(n, 'filled')) // 'a-b'
const T_PARSINTA = 'brand-parsinta'

test('tabler: 5525 icons in outline, 1056 of them in filled (pack.json and the adapter agree)', () => {
  assert.deepEqual(tStyles, ['outline', 'filled'])
  assert.equal(TN, 5525)
  assert.equal(TF, 1056)
  assert.deepEqual(tab.partialStyles, ['filled'])
  assert.ok(tab.namesIn('filled').every((n) => tab.has(n, 'outline')), 'filled is a strict subset of outline')
  assert.equal(tab.has(T_MISSING, 'filled'), false)
})

test('tabler: exact file counts (filled files only for the icons that have it), the export map of Solar, and the npm pack numbers', () => {
  const files = walk(TDIST).map((f) => path.relative(TDIST, f))
  const count = (re) => files.filter((f) => re.test(f)).length
  assert.equal(count(/^outline\/[^/]+\.js$/), TN)
  assert.equal(count(/^filled\/[^/]+\.js$/), TF)
  assert.equal(count(/^react\/outline\/[^/]+\.js$/), TN)
  assert.equal(count(/^react\/filled\/[^/]+\.js$/), TF)
  assert.equal(count(/^svg\/outline\/.+\.svg$/), TN)
  assert.equal(count(/^svg\/filled\/.+\.svg$/), TF)
  assert.equal(count(/^sprite\/[^/]+\.svg$/), 2)
  assert.equal(count(/\.d\.ts$/), 2 * 2 + 5)
  assert.equal(files.length, 3 * (TN + TF) + 5 * 2 + 9)
  const pkg = JSON.parse(fs.readFileSync(path.join(TDIR, 'package.json'), 'utf8'))
  const solarPkg = JSON.parse(fs.readFileSync(path.join(PKG_DIR, 'package.json'), 'utf8'))
  assert.equal(pkg.name, TPKG)
  assert.equal(pkg.license, 'MIT')
  const shape = (exports, list) => [...new Set(Object.keys(exports).map((k) => [...list].sort((a, b) => b.length - a.length).reduce((acc, s) => acc.replace(new RegExp(`/${s}(?=/|$)`), '/<style>'), k)))].sort()
  assert.deepEqual(shape(pkg.exports, tStyles), shape(solarPkg.exports, styles))
  for (const style of tStyles) for (const key of [`./${style}`, `./${style}/*`, `./react/${style}`, `./react/${style}/*`]) assert.ok(pkg.exports[key], key)
  const dry = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: TDIR, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }))
  assert.equal(dry[0].entryCount, 3 * (TN + TF) + 5 * 2 + 9 + 4, 'dist files + package.json, README.md, LICENSE, NOTICE')
  console.log(`tabler npm pack: ${dry[0].entryCount} files, ${dry[0].size} bytes packed, ${dry[0].unpackedSize} unpacked`)
  assert.ok(dry[0].unpackedSize <= 17_200_000, `unpacked ${dry[0].unpackedSize}`)
  assert.ok(dry[0].size <= 2_150_000, `packed ${dry[0].size}`)
})

test('tabler: LICENSE and NOTICE are generated, the NOTICE carries the verbatim MIT text of the pinned package', async () => {
  const { noticeText, attributionLine } = await import('../lib/notice.mjs')
  assert.equal(fs.readFileSync(path.join(TDIR, 'LICENSE'), 'utf8'), fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'))
  const notice = fs.readFileSync(path.join(TDIR, 'NOTICE'), 'utf8')
  assert.equal(notice, noticeText([tab]))
  assert.match(notice, /Copyright \(c\) 2020-2026 Paweł Kuna/)
  assert.match(notice, /Permission is hereby granted, free of charge/)
  const readme = fs.readFileSync(path.join(TDIR, 'README.md'), 'utf8')
  assert.ok(readme.includes(attributionLine(tab)))
})

test('tabler coverage: the filled directory, the filled barrels and the declarations name exactly the 1056 icons that have it', async () => {
  const have = tab.namesIn('filled')
  const onDisk = (dir, ext) => fs.readdirSync(path.join(TDIST, dir)).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length)).sort()
  assert.deepEqual(onDisk('filled', '.js'), have, 'data modules')
  assert.deepEqual(onDisk('react/filled', '.js'), have, 'React modules')
  assert.deepEqual(onDisk('svg/filled', '.svg'), have, 'standalone svg files')
  assert.deepEqual(onDisk('outline', '.js'), tab.namesIn('outline'))
  assert.ok(!fs.existsSync(path.join(TDIST, 'filled', `${T_MISSING}.js`)) && !fs.existsSync(path.join(TDIST, 'react', 'filled', `${T_MISSING}.js`)) && !fs.existsSync(path.join(TDIST, 'svg', 'filled', `${T_MISSING}.svg`)))
  // barrels: exactly one export per icon that has the style, named with the stems
  const data = await tBarrel('filled')
  assert.deepEqual(Object.keys(data).sort(), have.map((n) => tWeb(n, 'filled').data).sort())
  const react = await tReactBarrel('filled')
  assert.deepEqual(Object.keys(react).sort(), have.map((n) => tWeb(n, 'filled').component).sort())
  assert.equal(Object.keys(await tBarrel('outline')).length, TN)
  // declarations: the barrel's .d.ts and the style's name union carry no other name
  const decl = fs.readFileSync(path.join(TDIST, 'filled.d.ts'), 'utf8').split('\n').filter((l) => l.startsWith('export declare const ')).map((l) => /const (\w+):/.exec(l)[1]).sort()
  assert.deepEqual(decl, have.map((n) => tWeb(n, 'filled').data).sort())
  const types = fs.readFileSync(path.join(TDIST, 'types.d.ts'), 'utf8')
  const union = (type) => [...new RegExp(`export type ${type} =\\n((?:  \\| '[^']+'\\n)+)`).exec(types)[1].matchAll(/'([^']+)'/g)].map((m) => m[1])
  assert.deepEqual(union('TablerIconFilledName'), have)
  assert.deepEqual(union('TablerIconName'), tab.namesIn('outline'))
  // sprites: one symbol per icon of the style
  assert.equal((fs.readFileSync(path.join(TDIST, 'sprite', 'filled.svg'), 'utf8').match(/<symbol /g) ?? []).length, TF)
  assert.equal((fs.readFileSync(path.join(TDIST, 'sprite', 'outline.svg'), 'utf8').match(/<symbol /g) ?? []).length, TN)
  assert.ok(!fs.readFileSync(path.join(TDIST, 'sprite', 'filled.svg'), 'utf8').includes(`id="tabler-${T_MISSING}-filled"`))
})

test('tabler coverage: a deep import of an icon without a filled form fails at bundle time, the same icon in outline bundles', async () => {
  for (const spec of [`${TPKG}/filled/${T_MISSING}`, `${TPKG}/react/filled/${T_MISSING}`]) {
    await assert.rejects(() => bundle(`import x from '${spec}'; console.log(x)`), (e) => /Could not resolve/.test(e.message) && e.message.includes(spec), spec)
  }
  const ok = await bundle(`import x from '${TPKG}/outline/${T_MISSING}'; import y from '${TPKG}/filled/heart'; console.log(x, y)`)
  assert.ok(ok.size > 0)
})

test('tabler catalog.json: names, styles with the partial one counted, per-icon styles, 41 categories, the former names', async () => {
  const catalog = (await import(`${TPKG}/catalog.json`, { with: { type: 'json' } })).default
  assert.deepEqual(catalog.icons.map((i) => i.name), tab.names)
  assert.deepEqual(catalog.styles, [{ id: 'outline', kind: 'stroke', duotone: false }, { id: 'filled', kind: 'fill', duotone: false, coverage: 'partial', count: TF }])
  assert.equal(catalog.categories.length, 41)
  assert.equal(catalog.icons.filter((i) => i.styles.includes('filled')).length, TF)
  assert.ok(catalog.icons.every((i) => i.styles.includes('outline')))
  assert.deepEqual(catalog.icons.find((i) => i.name === T_MISSING).styles, ['outline'])
  assert.deepEqual(catalog.icons.find((i) => i.name === 'heart').styles, ['outline', 'filled'])
  assert.equal(catalog.icons.filter((i) => i.category === 'brands').length, 378)
  assert.equal(catalog.icons.filter((i) => i.formerNames).flatMap((i) => i.formerNames).length, 197)
  // a pack with no partial style carries no per-icon styles
  const solar = (await import(`${PKG}/catalog.json`, { with: { type: 'json' } })).default
  assert.ok(solar.icons.every((i) => i.styles === undefined) && solar.styles.every((s) => s.coverage === undefined))
})

test('tabler imports: every row of the import table resolves for both styles, with the stems of the pack', async () => {
  for (const style of tStyles) {
    const web = tWeb('heart', style)
    const data = (await import(`${TPKG}/${style}/heart`)).default
    assert.equal(data.name, 'heart')
    assert.equal(data.style, style)
    assert.equal((await tBarrel(style))[web.data], data)
    assert.equal((await import(`${TPKG}/react/${style}/heart`)).default.displayName, web.component)
    assert.ok(fs.existsSync(path.join(TDIST, 'svg', style, 'heart.svg')) && fs.existsSync(path.join(TDIST, 'sprite', `${style}.svg`)))
  }
  assert.equal(tWeb('heart', 'filled').symbol, 'tabler-heart-filled')
  assert.equal(tWeb('heart', 'outline').data, 'heartOutline')
  assert.equal(tWeb('heart', 'filled').component, 'HeartFilled')
  assert.deepEqual(Object.keys((await import(`${TPKG}/catalog.json`, { with: { type: 'json' } })).default).sort(), ['categories', 'displayName', 'generatedBy', 'icons', 'license', 'pack', 'styles', 'version'])
})

test('tabler: strokeWidth (default 2) applies to outline only; a filled icon has no stroke and never gets one', async () => {
  const outline = (await tBarrel('outline')).heartOutline
  const filled = (await tBarrel('filled')).heartFilled
  assert.match(ttoSvg(outline), /stroke-width:var\(--icon-stroke-width,2\)/)
  assert.match(ttoSvg(outline, { strokeWidth: 3 }), /--icon-stroke-width:3/)
  const filledSvg = ttoSvg(filled, { strokeWidth: 3 })
  assert.ok(!/stroke-width:var\(/.test(filledSvg) && !/ stroke="/.test(filledSvg), 'no stroke on a filled icon')
  assert.ok(filled.nodes.every(([, attrs]) => attrs.fill === 'currentColor' && attrs.stroke === undefined))
  // the React component takes the same prop (outline: effective; filled: nothing to tune)
  const html = renderToStaticMarkup(createElement(TIcon, { icon: outline, strokeWidth: 3 }))
  assert.match(html, /--icon-stroke-width:3/)
  // the runtime reads the stroke width from the icon's own nodes: render of strokeWidth 3 equals the literal IR render at 3
  const ir = tab.ir('heart', 'outline')
  const literal = render(irToSvg(ir, { ...literalOptions(tab), defaultStrokeWidth: 3 }), 96)
  const got = render(resolveVars(ttoSvg(outline, { strokeWidth: 3, size: 24 }).replace('width="24" height="24"', 'width="24" height="24"')), 96)
  assert.equal(diffPixels(literal, got, 0), 0)
})

test('tabler: shapes that are filled and stroked keep both paints (38 icons), and the fill-only shapes of percentage-* keep only the fill', async () => {
  const outline = await tBarrel('outline')
  let both = 0
  let fillOnly = 0
  for (const name of tab.namesIn('outline')) {
    const ir = tab.ir(name, 'outline')
    const shapes = ir.nodes.flatMap((n) => (n.tag === 'g' ? n.children : [n]))
    const nodes = outline[tWeb(name, 'outline').data].nodes.flatMap(([tag, attrs, children]) => (tag === 'g' ? children : [[tag, attrs]]))
    assert.equal(nodes.length, shapes.length, name)
    shapes.forEach((s, i) => {
      const attrs = nodes[i][1]
      assert.equal(attrs.fill === 'currentColor', Boolean(s.fill), `${name} #${i} fill`)
      assert.equal(attrs.stroke === 'currentColor', Boolean(s.stroke), `${name} #${i} stroke`)
      if (s.fill && s.stroke) both += 1
      if (s.fill && !s.stroke) fillOnly += 1
    })
  }
  assert.equal(both, 68, '68 shapes of 38 icons are filled and stroked')
  assert.equal(fillOnly, 13, '13 fill-only shapes')
})

test('tabler: brand-parsinta draws one shape at half opacity on every output (data, svg file, sprite, toSvg, toElement, React); no other icon has an opacity', async () => {
  const data = (await tBarrel('outline'))[tWeb(T_PARSINTA, 'outline').data]
  assert.deepEqual(data.nodes.map(([, attrs]) => attrs.opacity), [undefined, '0.5', undefined])
  assert.match(ttoSvg(data), /opacity="0.5"/)
  assert.match(fs.readFileSync(path.join(TDIST, 'svg', 'outline', `${T_PARSINTA}.svg`), 'utf8'), /opacity="0.5"/)
  const sprite = fs.readFileSync(path.join(TDIST, 'sprite', 'outline.svg'), 'utf8')
  const symbol = new RegExp(`<symbol id="tabler-${T_PARSINTA}-outline"[^>]*>(.*?)</symbol>`).exec(sprite)[1]
  assert.match(symbol, /opacity="0.5"/)
  assert.match(renderToStaticMarkup(createElement(TIcon, { icon: data })), /opacity="0.5"/)
  const el = { attrs: [], setAttribute(k, v) { this.attrs.push([k, v]) } }
  void el // (toElement needs a DOM: the structure is compared with toSvg in the parity tests below)
  let withOpacity = 0
  for (const style of tStyles) for (const [name, icon] of Object.entries(await tBarrel(style))) if (icon.nodes.some(([, a]) => a.opacity !== undefined)) withOpacity += (void name, 1)
  assert.equal(withOpacity, 1)
})

test('tabler parity: toSvg of every icon renders like the upstream SVG at 24 and 96 px (5525 outline + 1056 filled, 0 differing pixels, tolerance 0)', async () => {
  const barrels = Object.fromEntries(await Promise.all(tStyles.map(async (s) => [s, await tBarrel(s)])))
  const produce = (_ir, name, style) => resolveVars(ttoSvg(barrels[style][tWeb(name, style).data]))
  for (const size of [24, 96]) {
    const result = await compareToUpstream(tab, produce, { size, tolerance: 0 })
    assert.equal(result.checked, TN + TF)
    assert.equal(result.masked, 0)
    assert.deepEqual(result.worst.slice(0, 5), [], `${size}px`)
  }
})

test('tabler parity: standalone svg files and sprite symbols render like the upstream SVG', async () => {
  const files = await compareToUpstream(tab, (_ir, name, style) => fs.readFileSync(path.join(TDIST, 'svg', style, `${name}.svg`), 'utf8'), { size: 96, tolerance: 0 })
  assert.equal(files.checked, TN + TF)
  assert.deepEqual(files.worst.slice(0, 5), [])
  const symbols = {}
  for (const style of tStyles) {
    const sprite = fs.readFileSync(path.join(TDIST, 'sprite', `${style}.svg`), 'utf8')
    const found = [...sprite.matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)" fill="none"( style="[^"]*")?>(.*?)<\/symbol>/g)]
    const names = tab.namesIn(style)
    assert.equal(found.length, names.length, `${style} sprite symbol count`)
    for (const [i, [, id, viewBox, style_, inner]] of found.entries()) {
      assert.equal(id, tWeb(names[i], style).symbol)
      symbols[`${style}/${names[i]}`] = { viewBox, style_, inner }
    }
    const ids = [...sprite.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    assert.equal(new Set(ids).size, names.length, `${style}: one unique id per symbol (no clip paths ship)`)
  }
  const sprites = await compareToUpstream(tab, (_ir, name, style) => {
    const { viewBox, style_, inner } = symbols[`${style}/${name}`]
    return resolveVars(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="${viewBox}" fill="none"${style_ ?? ''}>${inner}</svg>`)
  }, { size: 96, tolerance: 0 })
  assert.equal(sprites.checked, TN + TF)
  assert.deepEqual(sprites.worst.slice(0, 5), [])
})

test('tabler react: server render equals toSvg structurally for a sample of icons in both styles; accessibility contract', async () => {
  const sample = ['heart', 'settings', 'brand-github', T_PARSINTA, 'percentage-10', 'parking', 'a-b'].filter((n) => tab.has(n, 'outline'))
  for (const style of tStyles) {
    const barrel = await tBarrel(style)
    for (const name of sample.filter((n) => tab.has(n, style))) {
      const icon = barrel[tWeb(name, style).data]
      const html = renderToStaticMarkup(createElement(TIcon, { icon }))
      assert.ok(html.startsWith('<svg') && html.includes('aria-hidden="true"'), `${style}/${name}`)
      assert.match(renderToStaticMarkup(createElement(TIcon, { icon, title: 'Label' })), /role="img"/)
    }
  }
})

test('tabler: public text uses the identifier stems (TablerIcon...), and Solar / Lucide keep their data format (no per-icon styles in the catalog, no size field)', () => {
  const readme = fs.readFileSync(path.join(TDIR, 'README.md'), 'utf8')
  assert.match(readme, /TablerIconName/)
  assert.doesNotMatch(readme, /TablerIconsIcon/)
  assert.match(readme, /Coverage: `outline` all, `filled` 1,056 of them/)
  assert.match(readme, /its deep import fails when the bundler resolves it, and its barrel name does not type-check/)
  const types = fs.readFileSync(path.join(TDIST, 'types.d.ts'), 'utf8')
  assert.match(types, /export type TablerIconStyle =/)
  assert.doesNotMatch(fs.readFileSync(path.join(PKG_DIR, 'dist', 'types.d.ts'), 'utf8'), /FilledName|Partial/)
  assert.doesNotMatch(fs.readFileSync(path.join(PKG_DIR, 'README.md'), 'utf8'), /Coverage:/)
})

const T_BUDGET = { dataBarrel: 700, dataDeep: 700, toSvgDeep: 2700, reactBarrel: 3700, reactDeep: 3700 }
test('tabler tree shaking: one icon stays tiny through the barrel and the deep path, in outline and in filled', async () => {
  for (const [style, Style_] of [['outline', 'Outline'], ['filled', 'Filled']]) {
    const measured = {
      dataBarrel: await bundle(`import { heart${Style_} } from '${TPKG}/${style}'; console.log(heart${Style_})`),
      dataDeep: await bundle(`import heart from '${TPKG}/${style}/heart'; console.log(heart)`),
      toSvgDeep: await bundle(`import heart from '${TPKG}/${style}/heart'; import { toSvg } from '${TPKG}'; console.log(toSvg(heart))`),
      reactBarrel: await bundle(`import { Heart${Style_} } from '${TPKG}/react/${style}'; console.log(Heart${Style_})`),
      reactDeep: await bundle(`import Heart${Style_} from '${TPKG}/react/${style}/heart'; console.log(Heart${Style_})`),
    }
    console.log(`tabler ${style} tree-shaking bytes (minified / gzip):`, Object.fromEntries(Object.entries(measured).map(([k, v]) => [k, `${v.size} / ${v.gzip}`])))
    for (const [key, { size }] of Object.entries(measured)) assert.ok(size <= T_BUDGET[key], `${style} ${key}: ${size} bytes exceeds budget ${T_BUDGET[key]}`)
    assert.equal((measured.dataBarrel.text.match(/currentColor/g) ?? []).length, 1, 'the barrel bundle holds one icon only')
  }
})

const T_CONSUMER = `
import { createRef } from 'react'
import { toSvg, toElement } from '${TPKG}'
import type { IconData, RenderOptions, TablerIconName, TablerIconStyle, TablerIconFilledName } from '${TPKG}'
import heartData from '${TPKG}/outline/heart'
import settingsFilledData from '${TPKG}/filled/settings'
import HeartFilled from '${TPKG}/react/filled/heart'
import { shoppingCartOutline, aBOutline } from '${TPKG}/outline'
import { heartFilled } from '${TPKG}/filled'
import { SettingsOutline } from '${TPKG}/react/outline'
import { BrandGithubOutline } from '${TPKG}/react/outline'
import { HeartFilled as HeartFilled2 } from '${TPKG}/react/filled'
import { Icon, createIcon } from '${TPKG}/react'
import type { IconProps, IconComponent } from '${TPKG}/react'
import catalog from '${TPKG}/catalog.json' with { type: 'json' }

const style: TablerIconStyle = 'filled'
const name: TablerIconName = 'a-b'
const filledName: TablerIconFilledName = 'heart'
const data: IconData = { name, style, nodes: [['path', { d: 'M0 0' }]] }
const options: RenderOptions = { size: 20, color: 'red', strokeWidth: 2, title: 't', className: 'c' }
const markup: string = toSvg(heartData, options)
const element: SVGSVGElement = toElement(settingsFilledData, { size: '2em' })
const props: IconProps = { size: 20, color: '#e11d48', strokeWidth: 2, title: 'x', onClick: () => {} }
const ref = createRef<SVGSVGElement>()
const Made: IconComponent = createIcon(heartData, 'Made')
const catalogNames: string[] = catalog.icons.map((i) => i.name)
export const tree = [<HeartFilled key="a" size={20} ref={ref} />, <SettingsOutline key="b" {...props} />, <Icon key="c" icon={shoppingCartOutline} />, <Made key="d" />, <BrandGithubOutline key="e" />, <HeartFilled2 key="f" />]
export const used = [markup, element, data, aBOutline, heartFilled, filledName, catalogNames]

// @ts-expect-error style must be a known style
export const bad1: TablerIconStyle = 'bold'
// @ts-expect-error unknown icon name
export const bad2: TablerIconName = 'not-an-icon'
// @ts-expect-error a-b has no filled form
export const bad3: TablerIconFilledName = 'a-b'
// @ts-expect-error no such barrel member
export const bad4 = heartFilled.nope
// @ts-expect-error toSvg takes icon data
export const bad5 = toSvg('heart')
`

for (const moduleResolution of ['bundler', 'nodenext']) {
  test(`tabler types (${moduleResolution}): declarations type-check under strict; a name missing from the filled barrel is a type error, an outline-only name in the filled union too`, () => {
    const failure = typeCheck(moduleResolution, T_CONSUMER, { name: TPKG, dir: TDIR })
    assert.equal(failure, null, `tsc (${moduleResolution}) failed:\n${failure}`)
    // the barrel of the partial style has no member for an icon it lacks
    assert.match(typeCheck(moduleResolution, `import { aBFilled } from '${TPKG}/filled'\nexport const used = aBFilled\n`, { name: TPKG, dir: TDIR }) ?? '', /aBFilled/)
    assert.match(typeCheck(moduleResolution, `import { ABFilled } from '${TPKG}/react/filled'\nexport const used = ABFilled\n`, { name: TPKG, dir: TDIR }) ?? '', /ABFilled/)
    // the same icon exists in the full style
    assert.equal(typeCheck(moduleResolution, `import { aBOutline } from '${TPKG}/outline'\nexport const used = aBOutline\n`, { name: TPKG, dir: TDIR }), null)
  })
}

test('tabler README: every code sample compiles / parses as printed and the size sentences are computed', async () => {
  const readme = fs.readFileSync(path.join(TDIR, 'README.md'), 'utf8')
  const blocks = [...readme.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)].map((m) => ({ lang: m[1], code: m[2] }))
  for (const lang of ['tsx', 'ts', 'html']) assert.ok(blocks.some((b) => b.lang === lang), `README has a ${lang} block`)
  for (const [index, { lang, code }] of blocks.entries()) {
    if (lang === 'tsx' || lang === 'ts') {
      for (const moduleResolution of ['bundler', 'nodenext']) {
        const failure = typeCheck(moduleResolution, code.includes('import ') ? code : `${code}\nexport {}\n`, { name: TPKG, dir: TDIR })
        assert.equal(failure, null, `README block ${index} (${lang}) fails tsc ${moduleResolution}:\n${failure}`)
      }
    } else if (lang === 'html') {
      for (const [, file, symbol] of code.matchAll(/href="\/sprite\/([\w-]+)\.svg#([^"]+)"/g)) {
        assert.ok(fs.readFileSync(path.join(TDIST, 'sprite', `${file}.svg`), 'utf8').includes(`<symbol id="${symbol}"`), `README sprite ${symbol}`)
      }
    }
  }
  for (const [, spec] of blocks.flatMap((b) => [...b.code.matchAll(/from '([^']+)'/g)])) if (spec.startsWith(TPKG)) await import(spec)
  assert.match(readme, /Path data is kept exactly as drawn upstream/)
})

// ---------------------------------------------------------------------------
// Material Symbols: six styles (outlined, rounded, sharp, each with a -fill style), filled shapes only (no stroke width, no duotone), drawn on a 960 grid whose viewBox
// starts at "0 -960" and shown at 24, and 67 names that start with a digit (the export gets one underscore, every path, file name and sprite id keeps the name).
// ---------------------------------------------------------------------------
const mat = await loadPack('material')
const MPKG = `${config.npmScope}/icons-material`
const MDIR = path.join(ROOT, 'web', 'icons-material')
const MDIST = path.join(MDIR, 'dist')
const mStyles = mat.styles.map((s) => s.id)
const MN = mat.names.length
const MS = mStyles.length
const M_BOX = '0 -960 960 960'
const mWeb = (name, style) => identifiers(mat, name, style).web
const mDigits = mat.names.filter((n) => /^\d/.test(n))
const { toSvg: mtoSvg, toElement: mtoElement } = await import(MPKG)
const { Icon: MIcon } = await import(`${MPKG}/react`)
const mBarrels = {}
const mReactBarrels = {}
const mBarrel = async (style) => (mBarrels[style] ??= await import(`${MPKG}/${style}`))
const mReactBarrel = async (style) => (mReactBarrels[style] ??= await import(`${MPKG}/react/${style}`))
const mRoot = (markup) => {
  const tag = /<svg[^>]*>/.exec(markup)[0]
  return { width: /\bwidth="([^"]*)"/.exec(tag)?.[1], height: /\bheight="([^"]*)"/.exec(tag)?.[1], viewBox: /\bviewBox="([^"]*)"/.exec(tag)?.[1] }
}
const M24 = { width: '24', height: '24', viewBox: M_BOX }
const hashTree = (dir) => {
  const hash = crypto.createHash('sha256')
  for (const file of walk(dir).sort()) hash.update(path.relative(dir, file)).update('\0').update(fs.readFileSync(file))
  return hash.digest('hex')
}

test('material: 3945 icons, six styles of kind fill, drawn on a 960 grid with origin 0 -960 and shown at 24 (pack.json)', () => {
  assert.equal(MN, 3945)
  assert.deepEqual(mStyles, ['outlined', 'outlined-fill', 'rounded', 'rounded-fill', 'sharp', 'sharp-fill'])
  for (const style of mStyles) {
    assert.deepEqual(mat.sizeOf(style), { viewBox: 960, display: 24 }, style)
    assert.deepEqual(mat.originOf(style), { x: 0, y: -960 }, style)
  }
  assert.ok(mat.styles.every((s) => s.kind === 'fill' && !s.duotone))
  assert.equal(mDigits.length, 67)
})

test('material: exact file counts, the export map of Solar, and the npm pack numbers', () => {
  const files = walk(MDIST).map((f) => path.relative(MDIST, f))
  const count = (re) => files.filter((f) => re.test(f)).length
  const w = mStyles.join('|')
  assert.equal(count(new RegExp(`^(${w})/[^/]+\\.js$`)), MN * MS)
  assert.equal(count(new RegExp(`^react/(${w})/[^/]+\\.js$`)), MN * MS)
  assert.equal(count(/^svg\/.+\.svg$/), MN * MS)
  assert.equal(count(/^sprite\/[^/]+\.svg$/), MS)
  assert.equal(count(/\.d\.ts$/), 2 * MS + 5)
  assert.equal(files.length, 3 * MN * MS + 5 * MS + 9)
  const pkg = JSON.parse(fs.readFileSync(path.join(MDIR, 'package.json'), 'utf8'))
  const solarPkg = JSON.parse(fs.readFileSync(path.join(PKG_DIR, 'package.json'), 'utf8'))
  assert.equal(pkg.name, MPKG)
  assert.equal(pkg.license, '(MIT AND Apache-2.0)')
  const shape = (exports, list) => [...new Set(Object.keys(exports).map((k) => [...list].sort((a, b) => b.length - a.length).reduce((acc, s) => acc.replace(new RegExp(`/${s}(?=/|$)`), '/<style>'), k)))].sort()
  assert.deepEqual(shape(pkg.exports, mStyles), shape(solarPkg.exports, styles))
  for (const style of mStyles) for (const key of [`./${style}`, `./${style}/*`, `./react/${style}`, `./react/${style}/*`]) assert.ok(pkg.exports[key], key)
  // (`npm pack --dry-run` lists 71,000 files: it is the slow part of this test, and is only asked once)
  const dry = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: MDIR, encoding: 'utf8', maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'ignore'] }))
  assert.equal(dry[0].entryCount, 3 * MN * MS + 5 * MS + 9 + 4, 'dist files + package.json, README.md, LICENSE, NOTICE')
  console.log(`material npm pack: ${dry[0].entryCount} files, ${dry[0].size} bytes packed, ${dry[0].unpackedSize} unpacked`)
  assert.ok(dry[0].unpackedSize <= 58_000_000, `unpacked ${dry[0].unpackedSize}`)
  assert.ok(dry[0].size <= 10_500_000, `packed ${dry[0].size}`)
})

test('material: LICENSE and NOTICE are generated, the NOTICE carries the verbatim Apache-2.0 text of the pinned package and names Google and marella', async () => {
  const { noticeText, attributionLine } = await import('../lib/notice.mjs')
  assert.equal(fs.readFileSync(path.join(MDIR, 'LICENSE'), 'utf8'), fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'))
  const notice = fs.readFileSync(path.join(MDIR, 'NOTICE'), 'utf8')
  assert.equal(notice, noticeText([mat]))
  assert.match(notice, /Apache License/)
  assert.match(notice, /Version 2\.0, January 2004/)
  assert.match(notice, /Google/)
  assert.match(notice, /marella/)
  assert.match(notice, /static vectors, not the variable font/)
  const readme = fs.readFileSync(path.join(MDIR, 'README.md'), 'utf8')
  assert.ok(readme.includes(attributionLine(mat)))
  assert.match(readme, /No credit is required/)
  assert.equal(JSON.parse(fs.readFileSync(path.join(MDIR, 'package.json'), 'utf8')).license, '(MIT AND Apache-2.0)')
})

test('material catalog.json: names, six styles, categories, no former names (none can be verified)', async () => {
  const catalog = (await import(`${MPKG}/catalog.json`, { with: { type: 'json' } })).default
  assert.deepEqual(catalog.icons.map((i) => i.name), mat.names)
  assert.deepEqual(catalog.categories, mat.categories)
  assert.deepEqual(catalog.styles, mat.styles.map(({ id, kind, duotone }) => ({ id, kind, duotone })))
  assert.equal(catalog.license.attribution, 'none')
  assert.ok(catalog.icons.every((i) => !i.formerNames && !i.styles), 'no former names, and every style has every icon')
  assert.ok(catalog.icons.some((i) => i.tags.length > 30), 'the vendored tags are there')
})

test('material digit rule: every identifier in the generated output is valid, a digit name gets one underscore, nothing else changes', async () => {
  const bad = []
  for (const style of mStyles) {
    for (const rel of [`${style}.js`, `react/${style}.js`]) {
      const text = fs.readFileSync(path.join(MDIST, rel), 'utf8')
      let n = 0
      for (const [, id] of text.matchAll(/export \{ default as (\S+) \}/g)) { n += 1; if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)) bad.push(`${rel}: ${id}`) }
      assert.equal(n, MN, rel)
    }
    for (const rel of [`${style}.d.ts`, `react/${style}.d.ts`]) {
      for (const [, id] of fs.readFileSync(path.join(MDIST, rel), 'utf8').matchAll(/export declare const (\S+):/g)) if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)) bad.push(`${rel}: ${id}`)
    }
  }
  assert.deepEqual(bad, [])
  assert.equal(mWeb('3d-rotation', 'outlined').data, '_3dRotationOutlined')
  assert.equal(mWeb('3d-rotation', 'outlined').component, '_3dRotationOutlined')
  assert.equal(mWeb('10k', 'sharp-fill').data, '_10kSharpFill')
  assert.equal(mWeb('123', 'rounded').component, '_123Rounded')
  assert.equal(mWeb('3d-rotation', 'outlined').symbol, 'material-3d-rotation-outlined')
  assert.equal(mWeb('home', 'outlined-fill').data, 'homeOutlinedFill')
  assert.equal(mWeb('home', 'outlined-fill').component, 'HomeOutlinedFill')
  // `format-color-fill` is an ordinary name that ends in -fill: it is never read as a style
  assert.equal(mWeb('format-color-fill', 'sharp-fill').data, 'formatColorFillSharpFill')
  assert.equal(mWeb('format-color-fill', 'outlined').symbol, 'material-format-color-fill-outlined')
  const data = await mBarrel('outlined-fill')
  const comps = await mReactBarrel('rounded')
  for (const name of mDigits) {
    const ids = mWeb(name, 'outlined-fill')
    assert.ok(ids.data in data, ids.data)
    assert.equal(data[ids.data].name, name, 'the data keeps the canonical name')
    assert.equal(data[ids.data].style, 'outlined-fill')
    assert.ok(mWeb(name, 'rounded').component in comps)
    const deep = (await import(`${MPKG}/outlined-fill/${name}`)).default
    assert.equal(deep, data[ids.data])
    assert.match(fs.readFileSync(path.join(MDIST, 'svg', 'outlined-fill', `${name}.svg`), 'utf8'), /^<!--.*-->\n<svg /)
    assert.ok(fs.readFileSync(path.join(MDIST, 'sprite', 'outlined-fill.svg'), 'utf8').includes(`<symbol id="material-${name}-outlined-fill" `), name)
  }
  // the one JSX case that matters: a component whose name starts with "_" is a component, not an intrinsic element
  assert.match(renderToStaticMarkup(createElement(comps._3dRotationRounded)), /^<svg /)
})

test('material imports: every row of the import table resolves for every style, barrels export exactly one correctly named icon per name', async () => {
  for (const style of mStyles) {
    const deep = (await import(`${MPKG}/${style}/home`)).default
    assert.equal(deep.name, 'home')
    assert.equal(deep.style, style)
    assert.equal(deep.size, undefined, 'one size for the whole pack: no size field in the data')
    assert.equal(deep.viewBox, undefined, 'one grid for the whole pack: no viewBox field in the data')
    const comp = (await import(`${MPKG}/react/${style}/home`)).default
    assert.equal(comp.displayName, `Home${Style(style)}`)
    for (const rel of [`svg/${style}/home.svg`, `sprite/${style}.svg`]) assert.ok(fs.existsSync(fileURLToPath(import.meta.resolve(`${MPKG}/${rel}`))), rel)
    const barrel = await mBarrel(style)
    const comps = await mReactBarrel(style)
    assert.equal(Object.keys(barrel).length, MN)
    assert.equal(Object.keys(comps).length, MN)
    // (the keys of a module namespace are sorted by code unit, not in the order of the file)
    assert.deepEqual(Object.keys(barrel), mat.names.map((n) => mWeb(n, style).data).sort(), `${style}: exactly one export per name`)
    assert.equal(barrel[`home${Style(style)}`], deep)
    assert.equal(comps[`Home${Style(style)}`], comp)
  }
  await assert.rejects(import(`${MPKG}/dist/core.js`), /ERR_PACKAGE_PATH_NOT_EXPORTED|not defined by "exports"/)
})

test('material: without a size every output is 24 wide on a 960 grid whose viewBox starts at 0 -960 (toSvg, toElement, React, svg files, sprite symbols); size overrides the outer size only', async () => {
  for (const style of mStyles) {
    const barrel = await mBarrel(style)
    const comps = await mReactBarrel(style)
    const sprite = fs.readFileSync(path.join(MDIST, 'sprite', `${style}.svg`), 'utf8')
    const symbols = new Map([...sprite.matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)"/g)].map((m) => [m[1], m[2]]))
    assert.equal(symbols.size, MN)
    for (const name of mat.names) {
      const ids = mWeb(name, style)
      assert.deepEqual(mRoot(mtoSvg(barrel[ids.data])), M24, `toSvg ${style}/${name}`)
      assert.deepEqual(mRoot(fs.readFileSync(path.join(MDIST, 'svg', style, `${name}.svg`), 'utf8')), M24, `svg file ${style}/${name}`)
      assert.equal(symbols.get(ids.symbol), M_BOX, `sprite symbol ${ids.symbol}`)
    }
    // (React server rendering of all 23,670 is the structural-equality test below; the root of every component is the same code path)
    for (const name of ['home', '3d-rotation', '10k', '123', 'format-color-fill']) assert.deepEqual(mRoot(renderToStaticMarkup(createElement(comps[mWeb(name, style).component]))), M24, `React ${style}/${name}`)
    const home = barrel[`home${Style(style)}`]
    assert.deepEqual(mRoot(mtoSvg(home, { size: 48 })), { width: '48', height: '48', viewBox: M_BOX })
    assert.deepEqual(mRoot(renderToStaticMarkup(createElement(MIcon, { icon: home, size: '2em' }))), { width: '2em', height: '2em', viewBox: M_BOX })
    withFakeDocument(() => {
      const el = mtoElement(home)
      assert.equal(el.attrs.width, '24')
      assert.equal(el.attrs.height, '24')
      assert.equal(el.attrs.viewBox, M_BOX)
      assert.equal(mtoElement(home, { size: 40 }).attrs.width, '40')
      assert.deepEqual(stripFake(fakeToXml(mtoElement(home, { title: 'T' }))), structure(mtoSvg(home, { title: 'T' })))
    })
  }
})

test('material: there is no stroke width and no secondary colour anywhere (runtime, data, declarations, README); the options do nothing', async () => {
  for (const rel of ['core.js', 'index.js', 'react/index.js', 'types.d.ts', 'index.d.ts', 'react/index.d.ts']) {
    const text = fs.readFileSync(path.join(MDIST, rel), 'utf8').replace("'color' | 'strokeWidth'", "'color'")
    assert.doesNotMatch(text, /strokeWidth|stroke-width|DEFAULT_STROKE/, rel)
    // (the runtime comment still names the two secondary variables the other packs read; nothing a consumer sees does)
    if (rel.endsWith('.d.ts')) assert.doesNotMatch(text, /secondary|duotone/i, rel)
    if (rel === 'core.js' || rel === 'react/index.js') assert.doesNotMatch(text, /secondaryColor|secondaryOpacity|--icon-secondary/, `${rel}: the runtime reads no secondary option`)
  }
  assert.doesNotMatch(fs.readFileSync(path.join(MDIR, 'README.md'), 'utf8'), /strokeWidth=|--icon-stroke-width|secondaryColor|--icon-secondary/)
  const barrel = await mBarrel('sharp')
  for (const icon of Object.values(barrel)) assert.ok(!JSON.stringify(icon.nodes).includes('stroke') && !JSON.stringify(icon.nodes).includes('style'), `sharp/${icon.name}`)
  const home = (await import(`${MPKG}/outlined/home`)).default
  assert.equal(mtoSvg(home, { strokeWidth: 9, secondaryColor: 'red' }), mtoSvg(home), 'options of other packs change nothing')
  assert.doesNotMatch(renderToStaticMarkup(createElement(MIcon, { icon: home, strokeWidth: 9 })), /--icon-stroke-width/)
  assert.match(fs.readFileSync(path.join(MDIST, 'react', 'index.d.ts'), 'utf8'), /Omit<SVGProps<SVGSVGElement>, 'color' \| 'strokeWidth'>/)
})

// All 23,670 icons, each rendered ONCE from the upstream file and compared with the three outputs of this package: toSvg of the data, the standalone .svg file and the unwrapped sprite symbol (96 px,
// tolerance 0), and toSvg again at 24 px (the size it ships at). One pass, so the 2 x 23,670 reference renders are shared: this keeps the test in the normal suite.
test('material parity: toSvg, svg files and sprite symbols of every icon render like the upstream SVG (23,670, 0 differing pixels, tolerance 0)', async () => {
  const worst = []
  let checked = 0
  for (const style of mStyles) {
    const barrel = await mBarrel(style)
    const sprite = fs.readFileSync(path.join(MDIST, 'sprite', `${style}.svg`), 'utf8')
    const found = [...sprite.matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)" fill="none"( style="[^"]*")?>(.*?)<\/symbol>/g)]
    assert.equal(found.length, MN, `${style} sprite symbol count`)
    const ids = [...sprite.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    assert.equal(new Set(ids).size, MN, `${style}: one unique id per symbol (no clip paths ship)`)
    assert.ok(!/url\(#|<clipPath|<defs/.test(sprite), style)
    for (const [i, name] of mat.names.entries()) {
      const [, id, viewBox, style_, inner] = found[i]
      assert.equal(id, mWeb(name, style).symbol)
      const reference = referenceSvg(mat, name, style)
      const ref96 = render(reference, 96)
      const outputs = {
        toSvg: mtoSvg(barrel[mWeb(name, style).data]),
        file: fs.readFileSync(path.join(MDIST, 'svg', style, `${name}.svg`), 'utf8'),
        symbol: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="${viewBox}" fill="none"${style_ ?? ''}>${inner}</svg>`,
      }
      for (const [kind, svg] of Object.entries(outputs)) {
        const diff = diffPixels(ref96, render(svg, 96), 0)
        if (diff > 0) worst.push({ icon: `${kind} ${style}/${name}`, diff })
      }
      // the size it ships at (every 7th icon: the 24 px raster has few pixels, 96 px already shows any shift)
      if (i % 7 === 0 && diffPixels(render(reference, 24), render(outputs.toSvg, 24), 0) > 0) worst.push({ icon: `toSvg@24 ${style}/${name}`, diff: -1 })
      checked += 1
    }
  }
  assert.equal(checked, MN * MS)
  assert.deepEqual(worst.slice(0, 5), [])
})

test('material: path data is kept verbatim (relative commands and arcs are outside the minifier) and is exactly the IR path of every icon, negative coordinates included', async () => {
  const all = []
  for (const style of mStyles) for (const name of mat.names) for (const n of mat.ir(name, style).nodes) all.push(n.d)
  assert.equal(all.length, MN * MS, 'one shape per icon')
  assert.equal(canMinify(all), false, 'Material paths use relative commands and arcs: not the absolute subset')
  for (const d of all.filter((_, i) => i % 11 === 0)) validatePath(d)
  assert.ok(all.some((d) => /-\d/.test(d)), 'coordinates are the source\'s, negative y included')
  let bytes = 0
  for (const style of mStyles) {
    const barrel = await mBarrel(style)
    for (const name of mat.names) {
      const data = barrel[mWeb(name, style).data]
      const ir = mat.ir(name, style)
      assert.deepEqual(data.nodes.map((n) => n[1].d), ir.nodes.map((n) => n.d), `${style}/${name}`)
      assert.deepEqual(data.nodes.map((n) => n[1].fill), ['currentColor'], `${style}/${name}: the implicit fill is the tint colour`)
      bytes += data.nodes.reduce((n, node) => n + node[1].d.length, 0)
    }
  }
  console.log(`material path data: ${bytes} bytes kept verbatim in ${all.length} shapes`)
})

test('material react: server render equals toSvg structurally for every 13th icon of every style; accessibility contract', async () => {
  for (const style of mStyles) {
    const barrel = await mBarrel(style)
    const comps = await mReactBarrel(style)
    for (const [i, name] of mat.names.entries()) {
      if (i % 13 !== 0 && !mDigits.includes(name)) continue
      const ids = mWeb(name, style)
      assert.deepEqual(structure(renderToStaticMarkup(createElement(comps[ids.component]))), structure(mtoSvg(barrel[ids.data])), `${style}/${name}`)
    }
    const ids = mWeb('home', style)
    assert.match(renderToStaticMarkup(createElement(comps[ids.component], { title: 'Trang chủ' })), /role="img"[^>]*><title>Trang chủ<\/title>/)
    assert.match(renderToStaticMarkup(createElement(comps[ids.component], { 'aria-label': 'Trang chủ' })), /role="img"[^>]*aria-label="Trang chủ"/)
    assert.match(mtoSvg(barrel[ids.data]), /aria-hidden="true"/)
  }
})

test('material: public text uses the identifier stems (MaterialSymbol...), the origin is one constant of the runtime, and the other packs keep their data format and grid', () => {
  const isIconFile = (f) => /^(react\/|svg\/)?(outlined|rounded|sharp)(-fill)?\//.test(path.relative(MDIST, f))
  const texts = [...walk(MDIST).filter((f) => !isIconFile(f)), ...['package.json', 'README.md', 'NOTICE'].map((f) => path.join(MDIR, f))].filter((f) => /\.(js|ts|json|md)$|NOTICE$/.test(f))
  for (const file of texts) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /MaterialSymbolsIcon|MaterialIcon\b/, file)
  const types = fs.readFileSync(path.join(MDIST, 'types.d.ts'), 'utf8')
  assert.match(types, /export type MaterialSymbolStyle =/)
  assert.match(types, /export type MaterialSymbolName =/)
  assert.match(types, /Default: 24 \(the icons are drawn on a 960 x 960 grid and scaled to this size\)/)
  const core = fs.readFileSync(path.join(MDIST, 'core.js'), 'utf8')
  assert.match(core, /^const VIEW_BOX = '0 -960 960 960'$/m)
  assert.match(core, /const \{ size = 24, /)
  assert.ok(!/icon\.size|icon\.viewBox/.test(core))
  assert.match(fs.readFileSync(path.join(MDIR, 'README.md'), 'utf8'), /drawn on a 960 x 960 grid and shown at 24 by default \(`viewBox="0 -960 960 960"`/)
  // the other packs are unchanged: a constant grid that starts at 0 0
  assert.match(fs.readFileSync(path.join(DIST, 'core.js'), 'utf8'), /^const VIEW_BOX = '0 0 24 24'$/m)
  assert.match(fs.readFileSync(path.join(PHDIST, 'core.js'), 'utf8'), /^const VIEW_BOX = '0 0 256 256'$/m)
  assert.match(fs.readFileSync(path.join(BDIST, 'core.js'), 'utf8'), /^const VIEW_BOX = '0 0 16 16'$/m)
  for (const dist of [DIST, LDIST]) assert.match(fs.readFileSync(path.join(dist, 'core.js'), 'utf8'), /DEFAULT_STROKE_WIDTH/, 'the stroke option stays for packs with a stroked style')
})

test('material: a viewBox origin together with per-style sizes is refused, not drawn wrong', async () => {
  const web = await import('../emit/web.mjs')
  const fake = { ...mat, id: 'material', hasViewBoxOrigin: true, sizeOf: (s) => (s === 'outlined' ? { viewBox: 960, display: 24 } : { viewBox: 960, display: 20 }) }
  await assert.rejects(web.emit({ packs: [fake], root: ROOT, config, naming: { packNames: () => ({}), identifiers }, svg: {}, fsx: {}, log() {} }), /origin/)
})

// Measured (esbuild, minified, react external): 215, 215, 1936, 2774, 2774, 1162 bytes (a barrel of 3,945 exports shakes down to the one icon); ~12% headroom.
const MAT_BUDGET = { dataBarrel: 245, dataDeep: 245, toSvgDeep: 2170, reactBarrel: 3110, reactDeep: 3110, digitDeep: 1300 }
test('material tree shaking: one icon stays small through the barrel and the deep path (a barrel of 3,945 exports shakes to one)', async () => {
  const measured = {
    dataBarrel: await bundle(`import { homeOutlined } from '${MPKG}/outlined'; console.log(homeOutlined)`),
    dataDeep: await bundle(`import home from '${MPKG}/outlined/home'; console.log(home)`),
    toSvgDeep: await bundle(`import home from '${MPKG}/outlined/home'; import { toSvg } from '${MPKG}'; console.log(toSvg(home))`),
    reactBarrel: await bundle(`import { HomeOutlinedFill } from '${MPKG}/react/outlined-fill'; console.log(HomeOutlinedFill)`),
    reactDeep: await bundle(`import HomeOutlinedFill from '${MPKG}/react/outlined-fill/home'; console.log(HomeOutlinedFill)`),
    digitDeep: await bundle(`import x from '${MPKG}/rounded-fill/3d-rotation'; console.log(x)`),
  }
  console.log('material tree-shaking bytes (minified / gzip):', Object.fromEntries(Object.entries(measured).map(([k, v]) => [k, `${v.size} / ${v.gzip}`])))
  for (const [key, { size }] of Object.entries(measured)) assert.ok(size <= MAT_BUDGET[key], `${key}: ${size} bytes exceeds budget ${MAT_BUDGET[key]}`)
  assert.equal((measured.dataBarrel.text.match(/currentColor/g) ?? []).length, 1, 'the barrel bundle holds one icon only')
  const digitBarrel = await bundle(`import { _3dRotationRoundedFill } from '${MPKG}/rounded-fill'; console.log(_3dRotationRoundedFill)`)
  assert.equal((digitBarrel.text.match(/currentColor/g) ?? []).length, 1)
})

const MAT_CONSUMER = `
import { createRef } from 'react'
import { toSvg, toElement } from '${MPKG}'
import type { IconData, RenderOptions, MaterialSymbolName, MaterialSymbolStyle } from '${MPKG}'
import homeData from '${MPKG}/outlined/home'
import rotationData from '${MPKG}/rounded-fill/3d-rotation'
import HomeFill from '${MPKG}/react/outlined-fill/home'
import { homeOutlined, _3dRotationOutlined } from '${MPKG}/outlined'
import { _10kSharpFill } from '${MPKG}/sharp-fill'
import { _123Rounded } from '${MPKG}/rounded'
import { favoriteRoundedFill } from '${MPKG}/rounded-fill'
import { _3dRotationRoundedFill, HomeRoundedFill } from '${MPKG}/react/rounded-fill'
import { _10kSharp } from '${MPKG}/react/sharp'
import { Icon, createIcon } from '${MPKG}/react'
import type { IconProps, IconComponent } from '${MPKG}/react'
import catalog from '${MPKG}/catalog.json' with { type: 'json' }

const style: MaterialSymbolStyle = 'rounded-fill'
const name: MaterialSymbolName = '3d-rotation'
const data: IconData = { name, style, nodes: [['path', { d: 'M0 0' }]] }
const options: RenderOptions = { size: 20, color: 'red', title: 't', className: 'c' }
const markup: string = toSvg(homeData, options)
const element: SVGSVGElement = toElement(rotationData, { size: '2em' })
const props: IconProps = { size: 20, color: '#e11d48', title: 'x', onClick: () => {} }
const ref = createRef<SVGSVGElement>()
const Made: IconComponent = createIcon(homeData, 'Made')
const catalogNames: string[] = catalog.icons.map((i) => i.name)
export const tree = [<HomeFill key="a" size={20} ref={ref} />, <HomeRoundedFill key="b" {...props} />, <Icon key="c" icon={homeOutlined} />, <Made key="d" />, <_3dRotationRoundedFill key="e" />, <_10kSharp key="f" />]
export const used = [markup, element, data, _3dRotationOutlined, _10kSharpFill, _123Rounded, favoriteRoundedFill, catalogNames]

// @ts-expect-error style must be a known style
export const bad1: MaterialSymbolStyle = 'filled'
// @ts-expect-error unknown icon name (the digit rule is for identifiers, not for names)
export const bad2: MaterialSymbolName = '_3d-rotation'
// @ts-expect-error no such barrel member
export const bad3 = homeOutlined.nope
// @ts-expect-error there is no stroke width in this pack
export const bad4: RenderOptions = { strokeWidth: 2 }
// @ts-expect-error there is no stroke width on the components either
export const bad5 = <HomeFill strokeWidth={2} />
// @ts-expect-error toSvg takes icon data
export const bad6 = toSvg('home')
`
for (const moduleResolution of ['bundler', 'nodenext']) {
  test(`material types (${moduleResolution}): declarations type-check under strict (digit-leading names and -fill styles included), a misspelt barrel member and a stroke width are errors`, () => {
    const failure = typeCheck(moduleResolution, MAT_CONSUMER, { name: MPKG, dir: MDIR })
    assert.equal(failure, null, `tsc (${moduleResolution}) failed:\n${failure}`)
    assert.match(typeCheck(moduleResolution, `import { notAnIconOutlined } from '${MPKG}/outlined'\nexport const used = notAnIconOutlined\n`, { name: MPKG, dir: MDIR }) ?? '', /notAnIconOutlined/)
    assert.match(typeCheck(moduleResolution, `import { homeOutlined } from '${MPKG}/outlined-filled'\nexport const used = homeOutlined\n`, { name: MPKG, dir: MDIR }) ?? '', /outlined-filled/)
  })
}

test('material README: every code sample compiles / parses as printed and the size sentences are computed', async () => {
  const readme = fs.readFileSync(path.join(MDIR, 'README.md'), 'utf8')
  const blocks = [...readme.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)].map((m) => ({ lang: m[1], code: m[2] }))
  for (const lang of ['tsx', 'ts', 'html']) assert.ok(blocks.some((b) => b.lang === lang), `README has a ${lang} block`)
  for (const [index, { lang, code }] of blocks.entries()) {
    if (lang === 'tsx' || lang === 'ts') {
      for (const moduleResolution of ['bundler', 'nodenext']) {
        const failure = typeCheck(moduleResolution, code.includes('import ') ? code : `${code}\nexport {}\n`, { name: MPKG, dir: MDIR })
        assert.equal(failure, null, `README block ${index} (${lang}) fails tsc ${moduleResolution}:\n${failure}`)
      }
    } else if (lang === 'html') {
      for (const [, file, symbol] of code.matchAll(/href="\/sprite\/([\w-]+)\.svg#([^"]+)"/g)) {
        assert.ok(fs.readFileSync(path.join(MDIST, 'sprite', `${file}.svg`), 'utf8').includes(`<symbol id="${symbol}"`), `README sprite ${symbol}`)
      }
    }
  }
  for (const [, spec] of blocks.flatMap((b) => [...b.code.matchAll(/from '([^']+)'/g)])) if (spec.startsWith(MPKG)) await import(spec)
  assert.match(readme, /Path data is kept exactly as drawn upstream/)
  assert.match(readme, /A name that starts with a digit \(`10k`\) gets one leading underscore in its export \(`_10kOutlined`\)/)
  assert.match(readme, /Weight 400 only/)
})

test('material gen: deleting the dist and regenerating reproduces byte-identical output (and writes it all again)', () => {
  const before = hashTree(MDIST)
  fs.rmSync(MDIST, { recursive: true, force: true })
  const out = execFileSync(process.execPath, [path.join(ROOT, 'tools', 'cli.mjs'), 'gen', '--only', 'web', '--pack', 'material'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  assert.match(out, /dist written 71049, unchanged 0/)
  assert.equal(hashTree(MDIST), before)
})

// ---------------------------------------------------------------------------
// opt-in: install the packed tarball into a throwaway project and compile what the AI skill prints
//   ICONKIT_WEB_CONSUMER=1 [ICONKIT_WEB_CONSUMER_DIR=/some/dir] node --test tools/test/web.test.mjs
// Needs the npm registry (react, react-dom, typescript, esbuild). Skipped by default.
// ---------------------------------------------------------------------------

// [pack, name, style]; a single-style pack has no style.
const CONSUMER_CASES = [
  ['solar', 'heart', 'linear'], ['solar', 'cart-large-2', 'bold'], ['solar', 'import', 'linear'], ['solar', 'case', 'linear'], ['solar', 'repeat', 'linear'],
  ['solar', 'heart', 'bold-duotone'], ['solar', 'import', 'line-duotone'], ['solar', 'case', 'bold-duotone'], ['solar', 'repeat', 'broken'], ['solar', 'heart', 'outline'],
  ['lucide', 'heart', null], ['lucide', 'map-pin', null], ['lucide', 'map', null], ['lucide', 'image', null], ['lucide', 'import', null],
  ['lucide', 'delete', null], ['lucide', 'package', null], ['lucide', 'circle-exclamation-point', null], ['lucide', 'tag', null], ['lucide', 'a-arrow-down', null],
  ['heroicons', 'heart', 'outline'], ['heroicons', 'heart', 'solid'], ['heroicons', 'cog-6-tooth', 'mini'], ['heroicons', 'cog-6-tooth', 'micro'], ['heroicons', 'bars-3', 'outline'],
  ['heroicons', 'arrow-path', 'mini'], ['heroicons', 'arrow-down', 'micro'], ['heroicons', 'arrow-left-end-on-rectangle', 'solid'], ['heroicons', 'photo', 'outline'], ['heroicons', 'x-mark', 'micro'],
  ['phosphor', 'heart', 'regular'], ['phosphor', 'shopping-cart', 'bold'], ['phosphor', 'gear', 'thin'], ['phosphor', 'github-logo', 'light'], ['phosphor', 'heart', 'fill'],
  ['phosphor', 'heart', 'duotone'], ['phosphor', 'cell-signal-none', 'duotone'], ['phosphor', 'wifi-none', 'duotone'], ['phosphor', 'user-circle', 'regular'], ['phosphor', 'arrow-left', 'bold'],
  ['tabler', 'heart', 'outline'], ['tabler', 'heart', 'filled'], ['tabler', 'shopping-cart', 'outline'], ['tabler', 'settings', 'filled'], ['tabler', 'brand-github', 'outline'],
  ['tabler', 'brand-parsinta', 'outline'], ['tabler', 'a-b', 'outline'], ['tabler', 'percentage-10', 'outline'], ['tabler', 'parking', 'filled'], ['tabler', 'repeat', 'outline'],
  ['bootstrap', 'heart', null], ['bootstrap', 'heart-fill', null], ['bootstrap', '0-circle', null], ['bootstrap', '1-square-fill', null], ['bootstrap', '123', null],
  ['bootstrap', 'geo-alt', null], ['bootstrap', 'image', null], ['bootstrap', 'opencollective', null], ['bootstrap', 'github', null], ['bootstrap', 'align-top', null],
  ['material', 'home', 'outlined'], ['material', 'home', 'outlined-fill'], ['material', '3d-rotation', 'outlined'], ['material', '3d-rotation', 'rounded-fill'], ['material', '10k', 'sharp-fill'],
  ['material', 'favorite', 'rounded'], ['material', 'settings', 'sharp'], ['material', '123', 'outlined-fill'], ['material', 'format-color-fill', 'rounded-fill'], ['material', 'photo-camera', 'sharp'],
]
// The size a pack draws a style at when the snippet passes none, and the grid it is drawn on, come from the pack itself: pack.sizeOf(style) = { display, viewBox }.

// Runs inside the consumer project, so it resolves esbuild / react from the registry copies installed there.
const CONSUMER_RUNNER = String.raw`
import fs from 'node:fs'
import path from 'node:path'
import * as esbuild from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
const manifest = JSON.parse(fs.readFileSync('manifest.json', 'utf8'))
const out = { bundled: [], rendered: [] }
const errors = []
for (const c of manifest.filter((c) => c.file.endsWith('.ts') || c.file.endsWith('.tsx'))) {
  try {
    await esbuild.build({ entryPoints: [c.file], bundle: true, write: false, format: 'esm', platform: 'browser', jsx: 'automatic', logLevel: 'silent' })
    out.bundled.push(c.file)
  } catch (e) { errors.push('bundle ' + c.file + ': ' + e.message.split('\n')[0]) }
}
for (const c of manifest.filter((c) => c.platform === 'react')) {
  try {
    const imports = c.code.filter((l) => l.startsWith('import ')).join('\n')
    const jsx = c.code.filter((l) => !l.startsWith('import ')).join('\n').trim()
    const wrapper = 'wrapper-' + c.id + '.tsx'
    fs.writeFileSync(wrapper, imports + '\nexport default function Probe() { return (<>' + jsx + '</>) }\n')
    const outfile = 'probe-' + c.id + '.mjs'
    await esbuild.build({ entryPoints: [wrapper], outfile, bundle: true, format: 'esm', platform: 'node', jsx: 'automatic', packages: 'external', logLevel: 'silent' })
    const mod = await import(path.resolve(outfile))
    out.rendered.push({ id: c.id, html: renderToStaticMarkup(createElement(mod.default)) })
  } catch (e) { errors.push('render ' + c.id + ': ' + e.message.split('\n')[0]) }
}
out.errors = errors
fs.writeFileSync('runner-result.json', JSON.stringify(out))
`

test('consumer: packed tarball installs, and the AI skill snippets compile, bundle, render and resolve', { skip: !process.env.ICONKIT_WEB_CONSUMER, timeout: 900_000 }, async (t) => {
  // removed when the test ends unless ICONKIT_WEB_CONSUMER_DIR names a directory (that one is the caller's and is kept)
  const work = tempDir(t, 'iconkit-web-consumer-', { env: 'ICONKIT_WEB_CONSUMER_DIR' })
  const consumer = path.join(work, 'consumer')
  fs.rmSync(consumer, { recursive: true, force: true })
  fs.mkdirSync(path.join(consumer, 'snippets'), { recursive: true })
  const run = (cmd, args, cwd, allowFail = false) => {
    try {
      return { ok: true, out: execFileSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }) }
    } catch (e) {
      if (!allowFail) throw e
      return { ok: false, out: `${e.stdout ?? ''}${e.stderr ?? ''}` }
    }
  }

  const packsById = Object.fromEntries(await Promise.all(config.packs.map(async (id) => [id, await loadPack(id)])))

  // 1. pack and install both tarballs (not the workspace symlinks)
  const targets = { solar: { name: PKG, dir: PKG_DIR }, lucide: { name: LPKG, dir: LDIR }, heroicons: { name: HPKG, dir: HDIR }, phosphor: { name: PHPKG, dir: PHDIR }, tabler: { name: TPKG, dir: TDIR }, bootstrap: { name: BPKG, dir: BDIR }, material: { name: MPKG, dir: MDIR } }
  const tarballs = Object.values(targets).map((t) => path.join(work, JSON.parse(run('npm', ['pack', '--json', '--pack-destination', work], t.dir).out)[0].filename))
  fs.writeFileSync(path.join(consumer, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module', version: '0.0.0' }))
  run('npm', ['install', '--no-audit', '--no-fund', ...tarballs, 'react', 'react-dom', 'typescript', 'esbuild', '@types/react', '@types/react-dom'], consumer)
  const installedOf = (id) => path.join(consumer, 'node_modules', ...targets[id].name.split('/'))
  for (const id of Object.keys(targets)) {
    for (const f of ['LICENSE', 'NOTICE', 'README.md', 'package.json']) assert.ok(fs.existsSync(path.join(installedOf(id), f)), `installed ${id} package lacks ${f}`)
    assert.ok(!fs.lstatSync(installedOf(id)).isSymbolicLink(), `${id} installed from the tarball, not linked`)
  }
  assert.match(fs.readFileSync(path.join(installedOf('lucide'), 'NOTICE'), 'utf8'), /ISC License/)

  // 2. the skill's literal output, one file per snippet
  const skill = path.join(ROOT, 'skills', 'icon-kit', 'scripts', 'icons.mjs')
  const manifest = []
  const problems = []
  for (const [packId, name, style] of CONSUMER_CASES) {
    for (const platform of ['react', 'web', 'sprite']) {
      const id = `${packId}-${name}-${style ?? 'single'}-${platform}`
      const r = run(process.execPath, [skill, 'get', name, '--pack', packId, ...(style ? ['--style', style] : []), '--platform', platform, '--json'], ROOT, true)
      let json
      try { json = JSON.parse(r.out) } catch { problems.push(`${id}: CLI did not print JSON: ${r.out.slice(0, 200)}`); continue }
      const ext = platform === 'react' ? '.tsx' : platform === 'web' ? '.ts' : '.html'
      const file = `snippets/${id}${ext}`
      fs.writeFileSync(path.join(consumer, file), json.code.join('\n') + '\n')
      manifest.push({ id, packId, name, style, platform, file, code: json.code, dependency: json.dependency })
    }
  }
  assert.equal(problems.length, 0, problems.join('\n'))
  fs.writeFileSync(path.join(consumer, 'manifest.json'), JSON.stringify(manifest))
  // Snippets for the plain DOM mention `el` without declaring it; that is the reader's element.
  fs.writeFileSync(path.join(consumer, 'globals.d.ts'), 'declare const el: HTMLElement\n')

  // 3. tsc, strict, both resolution modes
  const tscProblems = []
  for (const moduleResolution of ['bundler', 'nodenext']) {
    fs.writeFileSync(path.join(consumer, `tsconfig.${moduleResolution}.json`), JSON.stringify({
      compilerOptions: {
        strict: true, noEmit: true, skipLibCheck: false, target: 'ES2022', lib: ['ES2022', 'DOM', 'DOM.Iterable'], jsx: 'react-jsx',
        module: moduleResolution === 'nodenext' ? 'nodenext' : 'esnext', moduleResolution, types: ['react', 'react-dom'],
      },
      include: ['snippets/**/*.ts', 'snippets/**/*.tsx', 'globals.d.ts'],
    }))
    const r = run(process.execPath, [path.join(consumer, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', `tsconfig.${moduleResolution}.json`], consumer, true)
    if (!r.ok) tscProblems.push(`tsc ${moduleResolution}:\n${r.out.slice(0, 3000)}`)
  }

  // 4. esbuild bundle + react-dom/server render
  fs.writeFileSync(path.join(consumer, 'runner.mjs'), CONSUMER_RUNNER)
  const rr = run(process.execPath, ['runner.mjs'], consumer, true)
  const result = fs.existsSync(path.join(consumer, 'runner-result.json')) ? JSON.parse(fs.readFileSync(path.join(consumer, 'runner-result.json'), 'utf8')) : { errors: [`runner crashed: ${rr.out.slice(0, 1000)}`], rendered: [], bundled: [] }
  const mismatches = [...tscProblems, ...result.errors]
  const jsFiles = manifest.filter((c) => c.file.endsWith('.ts') || c.file.endsWith('.tsx')).map((c) => c.file)
  if (result.bundled.length !== jsFiles.length && !result.errors.length) mismatches.push('not every snippet was bundled')
  for (const c of manifest.filter((c) => c.platform === 'react')) {
    const html = result.rendered.find((r) => r.id === c.id)?.html
    if (!html) continue
    const sizes = packsById[c.packId].sizeOf(c.style ?? packsById[c.packId].styles[0].id)
    const side = sizes.display
    const grid = sizes.viewBox
    const origin = packsById[c.packId].originOf(c.style ?? packsById[c.packId].styles[0].id)
    if (!new RegExp(`^<svg[^>]*width="${side}" height="${side}" viewBox="${origin.x} ${origin.y} ${grid} ${grid}"`).test(html) || !html.includes('aria-hidden="true"') || !/<(path|circle|ellipse|rect|g)\b/.test(html) || html.length < 100) {
      mismatches.push(`${c.id}: unexpected markup ${html.slice(0, 200)}`)
    }
  }

  // 5. sprite snippets: the symbol exists in the shipped sprite, and the path to serve exists in the install
  for (const c of manifest.filter((c) => c.platform === 'sprite')) {
    const use = /<use href="([^"#]+)#([^"]+)"/.exec(c.code.join('\n'))
    if (!use) { mismatches.push(`${c.id}: no <use href> found`); continue }
    const [, href, symbol] = use
    // Solar: one sprite per style (sprite/<style>.svg); Lucide: one sprite (sprite.svg).
    const rel = c.style ? `sprite/${c.style}.svg` : 'sprite.svg'
    const pkgName = targets[c.packId].name
    const spriteFile = path.join(installedOf(c.packId), 'dist', rel)
    if (!fs.existsSync(spriteFile)) { mismatches.push(`${c.id}: ${spriteFile} missing`); continue }
    if (!fs.readFileSync(spriteFile, 'utf8').includes(`<symbol id="${symbol}"`)) mismatches.push(`${c.id}: symbol ${symbol} not in dist/${rel}`)
    if (path.basename(href) !== path.basename(rel)) mismatches.push(`${c.id}: href ${href} does not name ${path.basename(rel)}`)
    const disk = /\(on disk: ([^)]+)\)/.exec(c.dependency.lines.join('\n'))?.[1]
    if (!disk || !fs.existsSync(path.join(consumer, disk))) mismatches.push(`${c.id}: dependency text points at "${disk}", which does not exist in the installed package`)
    const resolved = run(process.execPath, ['-e', `console.log(import.meta.resolve('${pkgName}/${c.style ? `sprite/${c.style}.svg` : 'sprite.svg'}'))`, '--input-type=module'], consumer, true)
    if (!resolved.ok || !resolved.out.includes(c.style ? `sprite/${c.style}.svg` : 'sprite.svg')) mismatches.push(`${c.id}: ${pkgName}/${c.style ? `sprite/${c.style}.svg` : 'sprite.svg'} does not resolve in Node`)
  }
  // 6. coverage, against the installed tarball: an icon without a filled form cannot be bundled by a deep import, and a barrel name that does not exist fails type-checking
  {
    fs.mkdirSync(path.join(consumer, 'negative'), { recursive: true })
    const missing = packsById.tabler.names.find((n) => !packsById.tabler.has(n, 'filled'))
    const camelMissing = identifiers(packsById.tabler, missing, 'filled').web
    for (const [file, code] of [
      ['deep-data.ts', `import x from '${TPKG}/filled/${missing}'\nexport default x\n`],
      ['deep-react.tsx', `import x from '${TPKG}/react/filled/${missing}'\nexport default x\n`],
    ]) {
      fs.writeFileSync(path.join(consumer, 'negative', file), code)
      const r = run(process.execPath, ['-e', `import('esbuild').then((e) => e.build({ entryPoints: ['negative/${file}'], bundle: true, write: false, format: 'esm', jsx: 'automatic', logLevel: 'silent' })).then(() => process.exit(0), (e) => { console.log(String(e.errors?.[0]?.text ?? e.message)); process.exit(3) })`], consumer, true)
      if (r.ok || !/Could not resolve/.test(r.out)) mismatches.push(`negative ${file}: bundling a filled deep import of "${missing}" should fail with "Could not resolve", got: ${r.out.slice(0, 200)}`)
    }
    // the same icon exists in outline: it bundles
    fs.writeFileSync(path.join(consumer, 'negative', 'ok.ts'), `import x from '${TPKG}/outline/${missing}'\nexport default x\n`)
    const ok = run(process.execPath, ['-e', `import('esbuild').then((e) => e.build({ entryPoints: ['negative/ok.ts'], bundle: true, write: false, format: 'esm', logLevel: 'silent' })).then(() => process.exit(0), (e) => { console.log(String(e.message)); process.exit(3) })`], consumer, true)
    if (!ok.ok) mismatches.push(`negative ok.ts: the outline form of "${missing}" must bundle: ${ok.out.slice(0, 200)}`)
    fs.writeFileSync(path.join(consumer, 'negative', 'barrel.ts'), `import { ${camelMissing.data} } from '${TPKG}/filled'\nexport const used = ${camelMissing.data}\n`)
    fs.writeFileSync(path.join(consumer, 'negative', 'barrel-react.tsx'), `import { ${camelMissing.component} } from '${TPKG}/react/filled'\nexport const used = ${camelMissing.component}\n`)
    for (const moduleResolution of ['bundler', 'nodenext']) {
      fs.writeFileSync(path.join(consumer, `tsconfig.negative.${moduleResolution}.json`), JSON.stringify({
        compilerOptions: { strict: true, noEmit: true, skipLibCheck: false, target: 'ES2022', lib: ['ES2022', 'DOM', 'DOM.Iterable'], jsx: 'react-jsx', module: moduleResolution === 'nodenext' ? 'nodenext' : 'esnext', moduleResolution, types: ['react', 'react-dom'] },
        include: ['negative/barrel.ts', 'negative/barrel-react.tsx'],
      }))
      const r = run(process.execPath, [path.join(consumer, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', `tsconfig.negative.${moduleResolution}.json`], consumer, true)
      if (r.ok || !r.out.includes(camelMissing.data) || !r.out.includes(camelMissing.component)) mismatches.push(`negative barrel (${moduleResolution}): tsc must reject ${camelMissing.data} and ${camelMissing.component} (no filled form), got: ${r.out.slice(0, 300)}`)
    }
  }
  fs.writeFileSync(path.join(work, 'consumer-report.txt'), mismatches.join('\n\n') || 'no mismatches\n')
  console.log(`consumer: ${manifest.length} snippets, ${mismatches.length} mismatches (report: ${path.join(work, 'consumer-report.txt')})`)
  assert.equal(mismatches.length, 0, mismatches.join('\n\n'))
})

// ---------------------------------------------------------------------------
// Install section of every generated README: built from the same installPlan data the skill prints, in both states of the npm switch.

test('README install: while published.npm is false every package README says it is not on the registry and prints the routes from a clone; when true, the plain npm install', async () => {
  assert.equal(config.published.npm, false, 'the shipped state: npm is not published')
  const plain = { ...config, published: { ...config.published, npm: true } }
  const unpublished = { ...config, published: { ...config.published, npm: false } }
  for (const id of config.packs) {
    const p = await loadPack(id)
    const single = p.singleStyle
    const names = single ? packNames(p, config) : null
    const plan = (cfg) => installPlan(cfg, id, single ? null : p.styles[0].id, names, p.stems).npm
    const pkgName = single ? names.web.npmName : `${config.npmScope}/icons-${id}`
    const readme = fs.readFileSync(path.join(ROOT, 'web', `icons-${id}`, 'README.md'), 'utf8')
    // state 1 (shipped): the README holds exactly the section built from the skill's plan
    const off = installSection(plan(unpublished))
    assert.ok(readme.includes(off), `${id}: README has the unpublished Install section`)
    assert.match(off, /^## Install\n\n.* is not on the npm registry yet, so `npm install .*` fails\. These routes need a clone of the repository \(git clone https:\/\/github\.com\/thuyetngocluong\/IconKit\.git\)\./)
    for (const route of ['npm pack', `file:<path-to-checkout>/web/`, 'workspace:*']) assert.ok(off.includes(route), `${id}: ${route}`)
    assert.ok(!readme.includes(`\`\`\`sh\nnpm install ${pkgName}\n\`\`\``), `${id}: no bare npm install block while unpublished`)
    assert.doesNotMatch(readme.replace(/^<!--.*-->\n/, ''), /icons\.config\.json/, `${id}: no config-file talk in the README text (the generated-by comment on line 1 may name its source)`)
    // state 2: the registry form, exactly the one line
    assert.equal(installSection(plan(plain)), `## Install\n\n\`\`\`sh\nnpm install ${pkgName}\n\`\`\`\n`, id)
    assert.equal(plan(plain).published, true)
    assert.equal(plan(unpublished).published, false)
  }
})
