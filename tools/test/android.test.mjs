// Android emitter tests. Run with `node --test tools/test/android.test.mjs`.
//
// The generated VectorDrawables and Compose sources are turned back into SVG
// and rendered next to the IR, so what is checked is the geometry that would
// reach the device, not just the file shapes.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { composeFile, kstring } from '../emit/android/compose.mjs'
import { kotlinCompiler } from '../emit/android/kotlinc.mjs'
import { androidLayout, sampleDirs } from '../emit/android/layout.mjs'
import { resolveSecondaryOverlap, shapesOverlap } from '../emit/android/overlap.mjs'
import { vectorDrawable } from '../emit/android/vector-drawable.mjs'
import { flattenShapes, shapeToPathData } from '../lib/ir.mjs'
import { fileStems, flat, identifiers, packLevelNames, packNames, pascal as pascalCase } from '../lib/naming.mjs'
import { licenseText as licenseTextOf, noticeText } from '../lib/notice.mjs'
import { ROOT, loadConfig, loadPack } from '../lib/pack.mjs'
import { irToSvg } from '../lib/svg.mjs'
import { parseXml } from '../lib/xml.mjs'
import { compareToUpstream, literalOptions, render } from './helpers/render.mjs'
import { tempDir } from './helpers/tmp.mjs'

const config = loadConfig()
const pack = await loadPack('solar') // the multi-style pack: the sections below that name Solar are about it
const lucide = await loadPack('lucide') // the single-style pack: its own section at the end
const heroicons = await loadPack('heroicons') // multi-style with one design size per style and its own identifier stems: its own section
const phosphor = await loadPack('phosphor') // multi-style, drawn on a 256 grid and shown at 24, one duotone style, fill-only: its own section
const tabler = await loadPack('tabler') // multi-style with a partial style (filled covers 1056 of 5525 icons) and one icon with a constant opacity: the last section
const bootstrap = await loadPack('bootstrap') // single-style, drawn at 16, 41 names that start with a digit, 701 outline/fill twins, one icon with a constant opacity: the section before the last
const material = await loadPack('material') // six styles, fill-only, drawn on a 960 grid whose viewBox starts at 0 -960, shown at 24, 67 names that start with a digit: the very last section
const STYLES = pack.styles.map((s) => s.id)
const cli = path.join(ROOT, 'tools', 'cli.mjs')
const gen = () => execFileSync('node', [cli, 'gen', '--only', 'android'], { cwd: ROOT, encoding: 'utf8' })

// Make sure the output on disk is current, then prove a second run is a no-op.
gen()
const second = gen()

const layouts = Object.fromEntries(STYLES.map((s) => [s, androidLayout(ROOT, config, pack, s)]))
const listDir = (dir) => fs.readdirSync(dir).sort()

test('gen is idempotent: a second run writes no file', () => {
  assert.match(second, /0 files written/)
  assert.match(second, /0 removed/)
})

test('file counts per module', () => {
  assert.equal(pack.names.length, 1692)
  for (const style of STYLES) {
    const l = layouts[style]
    assert.equal(listDir(l.drawableDir).length, pack.names.length, `${l.drawableModule} drawables`)
    assert.equal(listDir(l.composeDir).length, pack.names.length, `${l.composeModule} Kotlin files`)
  }
  const { indexDir, assetsDir } = sampleDirs(ROOT)
  // one index per style of a multi-style pack, one per single-style pack, + GalleryPacks.kt
  // per style two files (metadata + entries), GalleryPacks.kt, and the second entries file of Tabler outline
  // Material: 3,945 rows per style do not fit one class, so each of its styles has a second entries file
  assert.equal(listDir(indexDir).length, 2 * (STYLES.length + 1 + heroicons.styles.length + phosphor.styles.length + tabler.styles.length + 1 + material.styles.length) + 1 + 1 + material.styles.length)
  assert.deepEqual(listDir(assetsDir), ['bootstrap-catalog.tsv', 'heroicons-catalog.tsv', 'lucide-catalog.tsv', 'material-catalog.tsv', 'phosphor-catalog.tsv', 'solar-catalog.tsv', 'tabler-catalog.tsv'])
  assert.equal(fs.readFileSync(path.join(assetsDir, 'solar-catalog.tsv'), 'utf8').trim().split('\n').length, pack.names.length)
})

test('module names, namespaces and coordinates come from the config', () => {
  const l = layouts['bold-duotone']
  assert.equal(l.drawableModule, 'solar-drawable-bold-duotone')
  assert.equal(l.drawableNamespace, `${config.mavenGroup}.solar.boldduotone`)
  assert.equal(l.composePackage, `${config.mavenGroup}.solar.compose.boldduotone`)
  const kt = fs.readFileSync(path.join(l.composeDir, 'Heart.kt'), 'utf8')
  assert.ok(kt.includes(`package ${l.composePackage}\n`))
  // fully qualified, no imports: nothing an icon is called can shadow a type used in the body
  assert.ok(!/^import /m.test(kt))
  assert.ok(kt.includes(`val ${l.corePackage}.SolarIcons.BoldDuotone.Heart: androidx.compose.ui.graphics.vector.ImageVector`))
  const index = indexSource(sampleDirs(ROOT).indexDir, 'GallerySolarBoldDuotoneIndex.kt')
  assert.ok(index.includes(`composeCoordinate = "${config.mavenGroup}:solar-compose-bold-duotone:${config.version}"`))
  assert.ok(index.includes(`import ${l.drawableNamespace}.R\n`))
  assert.ok(index.includes('R.drawable.solar_heart_bold_duotone'))
})

test('the compose core object is generated from the pack, in the package of the Maven group', () => {
  const l = layouts.linear
  assert.equal(l.coreObject, 'SolarIcons')
  assert.equal(l.corePackage, `${config.mavenGroup}.solar.compose`)
  const core = fs.readFileSync(path.join(l.coreDir, 'SolarIcons.kt'), 'utf8')
  assert.ok(core.includes(`package ${l.corePackage}\n`))
  for (const style of STYLES) {
    const id = identifiers(pack, 'heart', style).android.composeObject.split('.')[1]
    assert.match(core, new RegExp(`object ${id}\\b`), `SolarIcons.${id} declared`)
  }
  // no hand-written copy is left anywhere in the core module
  const files = []
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.join(d, e.name))))
  walk(path.join(ROOT, 'android', l.coreModule, 'src', 'main', 'kotlin'))
  assert.deepEqual(files.map((f) => path.relative(l.coreDir, f)), ['SolarIcons.kt'])
})

test('module build scripts exist for every module and none is listed by hand in settings.gradle.kts', () => {
  const settings = fs.readFileSync(path.join(ROOT, 'android', 'settings.gradle.kts'), 'utf8')
  assert.ok(!/include\(":(solar|sun|lucide|heroicons|phosphor|tabler|bootstrap|material)-/.test(settings), 'modules are derived from the config')
  const modules = [layouts.linear.coreModule, ...STYLES.flatMap((s) => [layouts[s].drawableModule, layouts[s].composeModule])]
  for (const m of modules) {
    const script = fs.readFileSync(path.join(ROOT, 'android', m, 'build.gradle.kts'), 'utf8')
    assert.ok(script.includes('id("iconkit.library")'), m)
    assert.equal(script.includes(`project(":${layouts.linear.coreModule}")`), m.includes('-compose-') && !m.endsWith('-core'), m)
    // no Compose BOM (platform) in the published metadata, only one artifact with an explicit minimum version
    assert.ok(!/platform\(|compose\.bom/.test(script), `${m} does not depend on a platform`)
    assert.equal(script.includes('api(libs.compose.lib.ui)'), m.includes('-compose-') && !m.endsWith('-core'), m)
  }
  const sample = fs.readFileSync(path.join(ROOT, 'android', 'sample', 'build.gradle.kts'), 'utf8')
  assert.ok(!/project\(":(solar|lucide|heroicons|phosphor|tabler|bootstrap|material)-/.test(sample), 'the sample derives its module list from the config')
})

test('generated headers do not carry a product name', () => {
  const kt = fs.readFileSync(path.join(layouts.bold.composeDir, 'Heart.kt'), 'utf8')
  assert.match(kt.split('\n')[0], new RegExp(`^// Generated by tools/emit/android.mjs \\(solar ${pack.meta.source.version}, package version ${config.version}\\)`))
  assert.ok(!/iconkit/i.test(fs.readFileSync(path.join(layouts.bold.drawableDir, 'solar_heart_bold.xml'), 'utf8')))
})

test('the Gradle convention plugin derives namespaces with the same rule as naming.flat()', () => {
  const plugin = fs.readFileSync(path.join(ROOT, 'android', 'build-logic', 'src', 'main', 'kotlin', 'IconkitLibraryPlugin.kt'), 'utf8')
  assert.ok(plugin.includes('style.replace("-", "")'))
  assert.equal(flat('bold-duotone'), 'boldduotone')
  assert.ok(plugin.includes('"${config.mavenGroup}.$pack.$flatStyle"'))
  assert.ok(plugin.includes('"${config.mavenGroup}.$pack.compose"'))
  for (const style of STYLES) {
    assert.equal(layouts[style].drawableNamespace, `${config.mavenGroup}.solar.${flat(style)}`)
    assert.equal(layouts[style].composePackage, `${config.mavenGroup}.solar.compose.${flat(style)}`)
  }
})

test('every module carries the licence and the NOTICE under a path unique to the artifact', () => {
  const license = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8')
  const notice = noticeText([pack])
  const seen = new Set()
  for (const module of [layouts.linear.coreModule, ...STYLES.flatMap((s) => [layouts[s].drawableModule, layouts[s].composeModule])]) {
    const dir = layouts.linear.resourcesDir(module)
    assert.deepEqual(listDir(dir), [config.mavenGroup])
    const base = path.join(dir, config.mavenGroup, module)
    assert.equal(fs.readFileSync(path.join(base, 'LICENSE'), 'utf8'), license)
    assert.equal(fs.readFileSync(path.join(base, 'NOTICE'), 'utf8'), notice)
    assert.ok(!seen.has(base))
    seen.add(base)
  }
  assert.match(license, /MIT License/)
  assert.match(notice, /CC BY 4\.0/)
})

// Opt-in (minutes): compile the AI skill's Android snippets against the PUBLISHED artifacts of
// android/build/localRepo in a throwaway app (debug + release with R8 and resource shrinking), then
// check the app packages every artifact's LICENSE/NOTICE. Needs `cd android && ./gradlew publishLibraries`.
//   ICONKIT_ANDROID_CONSUMER=1 [ICONKIT_ANDROID_CONSUMER_DIR=/scratch/dir] node --test tools/test/android.test.mjs
test('published artifacts + skill snippets compile in a consumer app (ICONKIT_ANDROID_CONSUMER=1)', { skip: !process.env.ICONKIT_ANDROID_CONSUMER && 'set ICONKIT_ANDROID_CONSUMER=1 (takes minutes)' }, async (t) => {
  const { runConsumerCheck } = await import('../emit/android/consumer-check.mjs')
  const dir = tempDir(t, 'iconkit-consumer-', { env: 'ICONKIT_ANDROID_CONSUMER_DIR' }) // removed when the test ends unless the caller named the directory
  const r = runConsumerCheck(dir, config, path.join(dir, 'consumer-build.log'))
  assert.ok(r.ok, `consumer build failed (status ${r.status}); see ${path.join(dir, 'consumer-build.log')}\n${r.log.split('\n').filter((l) => /^e: |error:|FAILED|What went wrong/.test(l)).slice(0, 20).join('\n')}`)
  assert.equal(r.apks.length, 2)
  // a partial style: a reference to an icon the style does not have fails to compile (Compose accessor and drawable resource)
  const { runMissingCombinationCheck } = await import('../emit/android/consumer-check.mjs')
  const missing = runMissingCombinationCheck(dir, path.join(dir, 'consumer-missing.log'))
  assert.ok(missing.ok, `a reference to a missing filled icon must fail with unresolved references only:\n${missing.errors.join('\n')}`)
  for (const apk of r.apks) {
    const entries = execFileSync('unzip', ['-Z1', apk], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n')
    for (const module of [layouts.linear.drawableModule, layouts.linear.composeModule, layouts.bold.drawableModule, layouts['bold-duotone'].composeModule, 'lucide-drawable', 'lucide-compose', 'heroicons-drawable-outline', 'heroicons-compose-core', 'heroicons-compose-outline', 'heroicons-compose-micro', 'phosphor-drawable-regular', 'phosphor-drawable-duotone', 'phosphor-compose-core', 'phosphor-compose-fill', 'phosphor-compose-duotone', 'tabler-drawable-outline', 'tabler-drawable-filled', 'tabler-compose-core', 'tabler-compose-outline', 'tabler-compose-filled', 'bootstrap-drawable', 'bootstrap-compose', 'material-compose-core', ...material.styles.flatMap((x) => [`material-drawable-${x.id}`, `material-compose-${x.id}`])]) {
      for (const f of ['LICENSE', 'NOTICE']) {
        assert.ok(entries.includes(`META-INF/${config.mavenGroup}/${module}/${f}`), `${path.basename(apk)} has ${module}/${f}`)
      }
    }
  }
})

// --- VectorDrawable -> SVG -------------------------------------------------

// fillAlpha / strokeAlpha is the alpha of the single paint of a path. For a path with one paint
// that equals SVG layer opacity (Skia fills the union of the stroke outline once), which is also
// what the IR serializes, so that is what is reconstructed. resvg's stroke-opacity, by contrast,
// double-darkens self-overlapping strokes (radial-blur, star-fall-2) and would not model Android.
let bothPaints = 0 // shapes seen that are both filled and stroked (Solar has none; Lucide has 29 circles)
function alphaAttr(fillAlpha, strokeAlpha, hasFill, hasStroke) {
  if (hasFill && hasStroke) {
    // one layer opacity cannot be told apart from two paints' alphas: a pack with such shapes has no secondary layer
    assert.equal(fillAlpha ?? strokeAlpha, undefined, 'a filled and stroked shape carries no alpha')
    bothPaints += 1
    return []
  }
  const alpha = hasFill ? fillAlpha : strokeAlpha
  return alpha === undefined ? [] : [`opacity="${alpha}"`]
}

// `size`: the size the icon is shown at (android:width in dp) and the grid it is drawn on (the viewport); Solar and Lucide: 24 and 24.
function vectorDrawableToSvg(xml, size = { display: 24, viewBox: 24 }) {
  const root = parseXml(xml)
  assert.equal(root.tag, 'vector')
  assert.equal(root.attrs['android:width'], `${size.display}dp`)
  assert.equal(root.attrs['android:height'], `${size.display}dp`)
  assert.equal(root.attrs['android:viewportWidth'], String(size.viewBox))
  assert.equal(root.attrs['android:viewportHeight'], String(size.viewBox))
  let clips = 0
  const pathEl = (a) => {
    const attrs = [`d="${a['android:pathData']}"`]
    if (a['android:fillColor']) {
      assert.equal(a['android:fillColor'], '#FF000000')
      attrs.push('fill="#000"')
      if (a['android:fillType'] === 'evenOdd') attrs.push('fill-rule="evenodd"')
      else assert.equal(a['android:fillType'], undefined)
    } else attrs.push('fill="none"')
    if (a['android:strokeColor']) {
      assert.equal(a['android:strokeColor'], '#FF000000')
      attrs.push('stroke="#000"', `stroke-width="${a['android:strokeWidth']}"`)
      if (a['android:strokeLineCap']) attrs.push(`stroke-linecap="${a['android:strokeLineCap']}"`)
      if (a['android:strokeLineJoin']) attrs.push(`stroke-linejoin="${a['android:strokeLineJoin']}"`)
    }
    attrs.push(...alphaAttr(a['android:fillAlpha'], a['android:strokeAlpha'], !!a['android:fillColor'], !!a['android:strokeColor']))
    return `<path ${attrs.join(' ')}/>`
  }
  const walk = (node) => {
    if (node.tag === 'path') return pathEl(node.attrs)
    if (node.tag === 'group') {
      const clip = node.children.find((c) => c.tag === 'clip-path')
      const rest = node.children.filter((c) => c.tag !== 'clip-path').map(walk).join('')
      let out = rest
      if (clip) {
        const id = `c${clips++}`
        out = `<clipPath id="${id}"><path d="${clip.attrs['android:pathData']}"/></clipPath><g clip-path="url(#${id})">${rest}</g>`
      }
      if (node.attrs['android:translateX'] !== undefined || node.attrs['android:translateY'] !== undefined) {
        out = `<g transform="translate(${node.attrs['android:translateX'] ?? 0} ${node.attrs['android:translateY'] ?? 0})">${out}</g>`
      }
      if (node.attrs['android:rotation'] !== undefined) {
        const { 'android:rotation': r, 'android:pivotX': px, 'android:pivotY': py } = node.attrs
        out = `<g transform="rotate(${r} ${px} ${py})">${out}</g>`
      }
      return out
    }
    assert.fail(`unexpected <${node.tag}>`)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size.display}" height="${size.display}" viewBox="0 0 ${size.viewBox} ${size.viewBox}">${root.children.map(walk).join('')}</svg>`
}

// --- Compose Kotlin -> SVG --------------------------------------------------

const SOLID_BLACK = 'androidx.compose.ui.graphics.SolidColor(androidx.compose.ui.graphics.Color.Black)'

function composeToSvg(kt, size = { display: 24, viewBox: 24 }) {
  for (const key of ['defaultWidth', 'defaultHeight']) assert.ok(kt.includes(`${key} = androidx.compose.ui.unit.Dp(${size.display}f)`), `${key} is ${size.display}`)
  for (const key of ['viewportWidth', 'viewportHeight']) assert.ok(kt.includes(`${key} = ${size.viewBox}f,`), `${key} is ${size.viewBox}`)
  const body = kt.slice(kt.indexOf('.apply {') + '.apply {'.length, kt.indexOf('}.build()'))
  const lines = body.split('\n').map((l) => l.trim()).filter(Boolean)
  const pathOf = (text) => JSON.parse(/parsePathString\(("(?:[^"\\]|\\.)*")\)/.exec(text)[1])
  const floatOf = (text, key) => {
    const m = new RegExp(`${key} = (-?[0-9.e-]+)f`).exec(text)
    return m ? m[1] : undefined
  }
  let out = ''
  const stack = []
  let clips = 0
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (line.startsWith('addGroup(')) {
      if (line.includes('clipPathData')) {
        const id = `k${clips++}`
        out += `<clipPath id="${id}"><path d="${pathOf(line)}"/></clipPath><g clip-path="url(#${id})">`
      } else if (line.includes('translationX')) {
        out += `<g transform="translate(${floatOf(line, 'translationX')} ${floatOf(line, 'translationY')})">`
      } else {
        out += `<g transform="rotate(${floatOf(line, 'rotate')} ${floatOf(line, 'pivotX')} ${floatOf(line, 'pivotY')})">`
      }
      stack.push('g')
    } else if (line === 'clearGroup()') {
      stack.pop()
      out += '</g>'
    } else if (line === 'addPath(') {
      const args = []
      for (i += 1; lines[i] !== ')'; i += 1) args.push(lines[i])
      const text = args.join('\n')
      const attrs = [`d="${pathOf(text)}"`]
      if (text.includes(`fill = ${SOLID_BLACK}`)) {
        attrs.push('fill="#000"')
        if (text.includes('PathFillType.EvenOdd')) attrs.push('fill-rule="evenodd"')
      } else attrs.push('fill="none"')
      if (text.includes(`stroke = ${SOLID_BLACK}`)) {
        attrs.push('stroke="#000"', `stroke-width="${floatOf(text, 'strokeLineWidth')}"`)
        const cap = /StrokeCap\.(\w+)/.exec(text)
        const join = /StrokeJoin\.(\w+)/.exec(text)
        if (cap) attrs.push(`stroke-linecap="${cap[1].toLowerCase()}"`)
        if (join) attrs.push(`stroke-linejoin="${join[1].toLowerCase()}"`)
      }
      attrs.push(...alphaAttr(floatOf(text, 'fillAlpha'), floatOf(text, 'strokeAlpha'), text.includes('fill = androidx.compose.ui.graphics.SolidColor'), text.includes('stroke = androidx.compose.ui.graphics.SolidColor')))
      out += `<path ${attrs.join(' ')}/>`
    } else assert.fail(`unrecognised generated line: ${line}`)
  }
  assert.equal(stack.length, 0, 'every addGroup is closed')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size.display}" height="${size.display}" viewBox="0 0 ${size.viewBox} ${size.viewBox}">${out}</svg>`
}

// Duotone secondary groups are composited as one layer in the IR render but baked
// per leaf on Android. They only differ where children of one group overlap.
const TOLERANCE = 8

// Android has no circle/ellipse/rect, only path data. The reference is the IR with those
// shapes converted the same way (shapeToPathData is covered by the foundation tests), so
// both sides rasterize arc paths and nothing but the Android mapping is being compared.
const pathOnly = (ir) => {
  const convert = (shape) => {
    const { cx, cy, r, rx, ry, x, y, width, height, ...rest } = shape
    return shape.tag === 'path' ? shape : { ...rest, tag: 'path', d: shapeToPathData(shape) }
  }
  return { ...ir, nodes: ir.nodes.map((n) => (n.tag === 'g' ? { ...n, children: n.children.map(convert) } : convert(n))) }
}

// Pixels whose alpha differs by more than TOLERANCE, and the largest alpha difference seen.
function compareAlpha(a, b) {
  assert.equal(a.length, b.length)
  let count = 0
  let max = 0
  for (let i = 3; i < a.length; i += 4) {
    const d = Math.abs(a[i] - b[i])
    if (d > TOLERANCE) count += 1
    if (d > max) max = d
  }
  return { count, max }
}

function parity(reconstruct, fileFor) {
  const options = literalOptions(pack)
  const mismatches = []
  const counts = { checked: 0, secondary: 0, clipped: 0, rotated: 0 }
  for (const style of STYLES) {
    for (const name of pack.names) {
      const ir = pack.ir(name, style)
      const shapes = flattenShapes(ir)
      const { count: diff, max } = compareAlpha(render(irToSvg(pathOnly(ir), options)), render(reconstruct(fileFor(style, name))))
      counts.checked += 1
      if (shapes.some((s) => s.secondary)) counts.secondary += 1
      counts.clipped += shapes.filter((s) => s.clip).length
      counts.rotated += shapes.filter((s) => s.rotate).length
      const groupOfMany = ir.nodes.some((n) => n.tag === 'g' && n.children.length > 1)
      if (diff > 0) mismatches.push({ icon: `${style}/${name}`, diff, max, groupOfMany })
    }
  }
  mismatches.sort((a, b) => b.diff - a.diff)
  return { mismatches, counts }
}

// What is left after the overlap rewrite is anti-aliasing noise of the REFERENCE, not darker
// overlaps: the IR composites two adjacent or identical AA edges as one group layer
// (alpha 1-(1-c)^2 at an edge pixel of coverage c), a path that is painted once cannot. At 64 px
// that is at most 8 icons and never more than 32/255 per pixel. A real doubled overlap is
// 0.5 -> 0.75, i.e. 64/255 on every pixel of the overlap (see "the rewrite fixes ..." below),
// so the ceiling keeps meaning: no pixel anywhere is painted twice any more.
// Pinned: icon -> number of pixels (64 px render) that differ by more than TOLERANCE.
const AA_NOISE = {
  'bold-duotone/layers-arrow-up': 83, // two identical shapes in the group: the reference doubles their AA edge
  'bold-duotone/soundwave-circle': 32, // bars fill the holes of the disc: AA seam, no geometric overlap
  'bold-duotone/wheel': 32,
  'bold-duotone/face-scan-square': 17, // eyes fill the holes of the face: AA seam
  'bold-duotone/file-stack': 2,
  'line-duotone/like': 7,
  'line-duotone/dislike': 6,
  'line-duotone/branching-paths-up': 3,
}
const AA_NOISE_MAX_ALPHA = 32

function assertOnlyAaNoise(mismatches) {
  const bugs = mismatches.filter((m) => !m.groupOfMany)
  assert.deepEqual(bugs, [], 'icons that differ for a reason other than duotone group edges')
  console.log(`# AA-only differences vs the group-opacity reference: ${mismatches.map((m) => `${m.icon}(${m.diff} px, max ${m.max}/255)`).join(' ')}`)
  for (const m of mismatches) {
    assert.ok(m.icon in AA_NOISE, `${m.icon} differs but is not a known AA-noise icon`)
    assert.ok(m.diff <= AA_NOISE[m.icon], `${m.icon}: ${m.diff} differing pixels, pinned at ${AA_NOISE[m.icon]}`)
    assert.ok(m.max <= AA_NOISE_MAX_ALPHA, `${m.icon}: alpha differs by ${m.max}, a doubled overlap would be 64`)
  }
}

const read = (file) => fs.readFileSync(file, 'utf8')
/** One style's generated gallery index as text: Gallery<Key>Index.kt (metadata) followed by its Gallery<Key>Entries[Part<N>].kt files (the entries). */
const indexSource = (indexDir, indexFile) => {
  const key = indexFile.replace(/Index\.kt$/, '')
  return [indexFile, ...listDir(indexDir).filter((f) => new RegExp(`^${key}Entries(Part\\d+)?\\.kt$`).test(f))].map((f) => read(path.join(indexDir, f))).join('\n')
}

test('every VectorDrawable is well-formed and renders like the IR (all icons)', () => {
  const { mismatches, counts } = parity(
    vectorDrawableToSvg,
    (style, name) => read(path.join(layouts[style].drawableDir, `${identifiers(pack, name, style).android.drawable}.xml`)),
  )
  assert.equal(counts.checked, 10152)
  assert.equal(bothPaints, 0, 'no Solar shape has both fill and stroke')
  assert.equal(counts.clipped, 0, 'the IR proves the qr-code clips equal fills: no clipped shape is left in the solar pack')
  assert.equal(counts.rotated, 11)
  console.log(`# VectorDrawable parity: ${counts.checked} icons, ${mismatches.length} differ at 64px ` +
    `(${counts.secondary} duotone, ${counts.clipped} clipped shapes, ${counts.rotated} rotated shapes); worst ${JSON.stringify(mismatches.slice(0, 5))}`)
  assertOnlyAaNoise(mismatches)
})

test('every Compose file renders like the IR (all icons)', () => {
  const { mismatches, counts } = parity(
    composeToSvg,
    (style, name) => read(path.join(layouts[style].composeDir, `${identifiers(pack, name, style).android.composeName}.kt`)),
  )
  console.log(`# Compose parity: ${counts.checked} icons, ${mismatches.length} differ at 64px; worst ${JSON.stringify(mismatches.slice(0, 5))}`)
  assertOnlyAaNoise(mismatches)
})

test('special cases: qr-code is plain fill + stroke shapes, rotated ellipses are grouped, duotone is baked per leaf', () => {
  for (const style of ['linear', 'broken', 'line-duotone']) {
    const xml = read(path.join(layouts[style].drawableDir, `solar_qr_code_${style.replaceAll('-', '_')}.xml`))
    assert.ok(!xml.includes('clip-path'), `${style} qr-code has no clip-path`)
    // a stroke style may now hold fill-only shapes next to its strokes (the finder squares)
    assert.ok(xml.includes('android:fillColor'), `${style} qr-code has filled shapes`)
    assert.ok(xml.includes('android:strokeColor'), `${style} qr-code still has strokes`)
    const kt = read(path.join(layouts[style].composeDir, 'QrCode.kt'))
    assert.ok(!kt.includes('addGroup('))
    assert.ok(kt.includes('fill = androidx.compose.ui.graphics.SolidColor('))
    assert.ok(kt.includes('stroke = androidx.compose.ui.graphics.SolidColor('))
  }
  const rotated = pack.names.filter((n) => flattenShapes(pack.ir(n, 'bold-duotone')).some((s) => s.rotate) || STYLES.some((s) => flattenShapes(pack.ir(n, s)).some((x) => x.rotate)))
  assert.ok(rotated.length > 0)
  for (const style of STYLES) {
    for (const name of rotated) {
      if (!flattenShapes(pack.ir(name, style)).some((s) => s.rotate)) continue
      const xml = read(path.join(layouts[style].drawableDir, `${identifiers(pack, name, style).android.drawable}.xml`))
      assert.match(xml, /<group android:pivotX="[^"]+" android:pivotY="[^"]+" android:rotation="[^"]+">/)
    }
  }
  const duo = read(path.join(layouts['bold-duotone'].drawableDir, 'solar_planet_4_bold_duotone.xml'))
  assert.match(duo, /android:fillAlpha="0.5"/)
  assert.ok(!duo.includes('android:alpha'), 'VectorDrawable groups have no alpha')
  const stroke = read(path.join(layouts['linear'].drawableDir, 'solar_heart_linear.xml'))
  assert.ok(!stroke.includes('fillAlpha') && !stroke.includes('fillColor'))
})

test('keyword icon names produce valid identifiers and files', () => {
  const keywords = ['repeat', 'case', 'import', 'export', 'subscript']
  for (const kw of keywords) assert.ok(pack.names.includes(kw), `${kw} is an icon`)
  for (const style of STYLES) {
    for (const kw of keywords) {
      const ids = identifiers(pack, kw, style).android
      assert.match(ids.drawable, /^solar_[a-z0-9_]+$/)
      assert.ok(fs.existsSync(path.join(layouts[style].drawableDir, `${ids.drawable}.xml`)), ids.drawable)
      const kt = read(path.join(layouts[style].composeDir, `${ids.composeName}.kt`))
      assert.ok(kt.includes(`val ${layouts[style].corePackage}.${ids.composeObject}.${ids.composeName}: androidx.compose.ui.graphics.vector.ImageVector`))
      assert.match(ids.composeName, /^[A-Z][A-Za-z0-9]*$/) // capitalised, so never a Kotlin hard keyword
    }
  }
})

test('every generated name is a valid, unique Android resource and Kotlin identifier', () => {
  const seenFiles = new Set()
  for (const style of STYLES) {
    for (const name of pack.names) {
      const ids = identifiers(pack, name, style).android
      assert.match(ids.drawable, /^[a-z][a-z0-9_]*$/)
      assert.match(ids.composeName, /^[A-Z][A-Za-z0-9]*$/)
      const key = `${style}/${ids.composeName.toLowerCase()}`
      assert.ok(!seenFiles.has(key), `case-insensitive file collision ${key}`)
      seenFiles.add(key)
    }
  }
})

// --- overlap rewrite -----------------------------------------------------------

const literal = literalOptions(pack)
const OVERLAPPING = [
  'bold-duotone/layers-arrow-up',
  'bold-duotone/file-stack',
  'bold-duotone/wheel',
  'line-duotone/like',
  'line-duotone/dislike',
  'line-duotone/branching-paths-up',
  'line-duotone/branching-paths-down',
]

test('overlapping secondary groups are detected by pixels, only the known icons are rewritten, none is left unresolved', () => {
  const rewritten = []
  for (const style of STYLES) {
    for (const name of pack.names) {
      const r = resolveSecondaryOverlap(pack.ir(name, style), literal)
      assert.deepEqual(r.unresolved, [], `${style}/${name} has overlapping children that could not be merged`)
      if (r.rewritten) rewritten.push(`${style}/${name}`)
    }
  }
  assert.deepEqual(rewritten.sort(), [...OVERLAPPING].sort())
})

test('the rewrite fixes what baking opacity into every leaf gets wrong', () => {
  for (const key of OVERLAPPING) {
    const [style, name] = key.split('/')
    const ir = pack.ir(name, style)
    const reference = render(irToSvg(pathOnly(ir), literal))
    const naive = render(irToSvg(pathOnly({ ...ir, nodes: flattenShapes(ir) }), literal))
    const generated = render(vectorDrawableToSvg(read(path.join(layouts[style].drawableDir, `${identifiers(pack, name, style).android.drawable}.xml`))))
    const before = compareAlpha(reference, naive)
    const after = compareAlpha(reference, generated)
    console.log(`# ${key}: per-leaf baking ${before.count} px / max ${before.max}; generated ${after.count} px / max ${after.max}`)
    assert.ok(before.max >= 24, `${key}: per-leaf baking is darker by ${before.max}/255 where children overlap`)
    assert.ok(after.max <= AA_NOISE_MAX_ALPHA, `${key}: generated differs by ${after.max}/255`)
    assert.ok(after.count * 2 < before.count || before.count - after.count >= 2, `${key}: ${after.count} differing pixels, per-leaf baking had ${before.count}`)
  }
})

test('stroke children of one secondary group become one multi-subpath path, fills become their union', () => {
  const draw = (style, name) => parseXml(read(path.join(layouts[style].drawableDir, `${identifiers(pack, name, style).android.drawable}.xml`)))
  const like = draw('line-duotone', 'like').children.filter((c) => c.attrs['android:strokeAlpha'])
  assert.equal(like.length, 1, 'the two strokes of the like group are one path')
  assert.equal((like[0].attrs['android:pathData'].match(/M/g) ?? []).length, 2)
  const layers = draw('bold-duotone', 'layers-arrow-up').children.filter((c) => c.attrs['android:fillAlpha'])
  assert.equal(layers.length, 1, 'the two fills of the layers group are one union path')
  assert.equal(layers[0].attrs['android:fillType'], 'evenOdd')
  assert.equal(read(path.join(layouts['bold-duotone'].composeDir, 'LayersArrowUp.kt')).match(/fillAlpha = 0.5f/g).length, 1)
  // A group that does not overlap is untouched: one leaf per child.
  const soundwave = draw('bold-duotone', 'soundwave-circle').children.filter((c) => c.attrs['android:fillAlpha'])
  assert.equal(soundwave.length, 4)
})

// A synthetic IR exercises cases the solar pack does not contain.
const synthetic = (children) => ({ pack: 'solar', name: 'synthetic', style: 'x', size: 24, nodes: [{ tag: 'g', secondary: true, children }] })
const stroke = (d, extra = {}) => ({ tag: 'path', d, fill: false, stroke: true, secondary: false, ...extra })
const fill = (d, extra = {}) => ({ tag: 'path', d, fill: true, stroke: false, secondary: false, ...extra })

test('overlap rewrite: generic cases', () => {
  const baked = (ir) => render(irToSvg(pathOnly({ ...ir, nodes: flattenShapes(ir) }), literal))
  const group = (ir) => render(irToSvg(pathOnly(ir), literal))
  // two overlapping strokes with different joins that do not have corners: still one path
  let r = resolveSecondaryOverlap(synthetic([stroke('M4 12H20', { strokeLinecap: 'round' }), stroke('M12 4V20', { strokeLinecap: 'round', strokeLinejoin: 'round' })]), literal)
  assert.equal(r.rewritten, 1)
  assert.equal(r.ir.nodes[0].children.length, 1)
  assert.deepEqual(r.unresolved, [])
  // a corner whose join differs from the other stroke's must not be merged away
  r = resolveSecondaryOverlap(synthetic([stroke('M4 20V12H20', { strokeLinecap: 'round' }), stroke('M12 4V12H20V20', { strokeLinecap: 'round', strokeLinejoin: 'round' })]), literal)
  assert.equal(r.rewritten, 1)
  assert.equal(r.ir.nodes[0].children.length, 2)
  assert.equal(r.unresolved.length, 1, 'overlap that cannot be merged is reported')
  // a relative moveto starting a later path is made absolute when appended
  r = resolveSecondaryOverlap(synthetic([stroke('M4 12H20'), stroke('m12 4v16')]), literal)
  assert.match(r.ir.nodes[0].children[0].d, /M12 4v16/)
  // overlapping fills of different rules: union of a square and a ring around it is one path, rendered once
  const ringAndDisc = synthetic([fill('M2 2H22V22H2ZM6 6V18H18V6Z', { fillRule: 'evenodd' }), fill('M5 5H19V19H5Z')])
  r = resolveSecondaryOverlap(ringAndDisc, literal)
  assert.equal(r.ir.nodes[0].children.length, 1)
  assert.ok(diffPixelsMax(group(r.ir), group(ringAndDisc)) <= 32)
  assert.ok(diffPixelsMax(baked(ringAndDisc), group(ringAndDisc)) >= 60, 'the unmerged group is darker where the fills overlap')
  // touching shapes (shared edge, anti-aliasing seam only) are not an overlap and are left alone
  const touching = synthetic([fill('M2 2H12V22H2Z'), fill('M12 2H22V22H12Z')])
  assert.equal(shapesOverlap(touching.nodes[0].children, touching, literal), false)
  assert.equal(resolveSecondaryOverlap(touching, literal).rewritten, 0)
  // a fill overlapping a stroke has no exact equivalent here and is reported
  r = resolveSecondaryOverlap(synthetic([fill('M4 4H20V20H4Z'), stroke('M2 12H22')]), literal)
  assert.equal(r.unresolved.length, 1)
})

function diffPixelsMax(a, b) {
  return compareAlpha(a, b).max
}

// --- clip (a legal IR feature that the solar pack no longer uses) ----------------

const clipped = (extra = {}) => ({
  pack: 'solar',
  name: 'synthetic',
  style: 'linear',
  size: 24,
  nodes: [{ tag: 'path', d: 'M2 12H22', fill: false, stroke: true, secondary: false, strokeWidth: 3, strokeLinecap: 'round', clip: 'M2 2H22V22H2Z', ...extra }],
})
const target = (accessor) => ({
  composePackage: `${config.mavenGroup}.solar.compose.linear`,
  corePackage: `${config.mavenGroup}.solar.compose`,
  coreObject: 'SolarIcons',
  objectName: 'SolarIcons.Linear',
  accessor,
  header: 'header',
})

test('a clipped shape still becomes a clip-path group (VectorDrawable) and addGroup(clipPathData) (Compose)', () => {
  const ir = clipped()
  const xml = vectorDrawable(ir, pack, 'h')
  assert.match(xml, /<group>\n\s+<clip-path android:pathData="M2 2H22V22H2Z"\/>\n\s+<path[^>]*android:strokeColor/)
  const kt = composeFile(ir, pack, target('Clipped'))
  assert.match(kt, /addGroup\(clipPathData = androidx\.compose\.ui\.graphics\.vector\.PathParser\(\)\.parsePathString\("M2 2H22V22H2Z"\)\.toNodes\(\)\)\n\s+addPath\(/)
  assert.match(kt, /clearGroup\(\)/)
  // and both still render like the IR
  const reference = render(irToSvg(pathOnly(ir), literal))
  assert.equal(compareAlpha(reference, render(vectorDrawableToSvg(xml))).count, 0)
  assert.equal(compareAlpha(reference, render(composeToSvg(kt))).count, 0)
  // a style of kind "stroke" may hold fill-only shapes: both paints survive per shape
  const mixed = { ...ir, nodes: [...ir.nodes, { tag: 'path', d: 'M4 4H8V8H4Z', fill: true, stroke: false, secondary: false }] }
  assert.match(vectorDrawable(mixed, pack, 'h'), /android:fillColor="#FF000000"\/>/)
  assert.throws(() => vectorDrawable(clipped({ rotate: { angle: 10, cx: 1, cy: 1 } }), pack, 'h'), /rotate and clip/)
  assert.throws(() => composeFile(clipped({ rotate: { angle: 10, cx: 1, cy: 1 } }), pack, target('X')), /rotate and clip/)
})

// --- robustness of the generated Kotlin and XML to icon names and text ----------------

// The inverse of kstring: decodes exactly the escapes it may produce.
function decodeKotlinString(literal) {
  assert.ok(literal.startsWith('"') && literal.endsWith('"'))
  let out = ''
  const body = literal.slice(1, -1)
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]
    assert.ok(ch !== '"' && ch !== '$' && ch !== '\n' && ch !== '\r' || ch === undefined, `unescaped ${JSON.stringify(ch)}`)
    if (ch !== '\\') {
      assert.ok(body.charCodeAt(i) >= 0x20 && body.charCodeAt(i) <= 0x7e, `raw non-ASCII or control character U+${body.charCodeAt(i).toString(16)}`)
      out += ch
      continue
    }
    const next = body[i + 1]
    if (next === 'u') {
      out += String.fromCharCode(parseInt(body.slice(i + 2, i + 6), 16))
      i += 5
    } else {
      assert.ok('\\"$'.includes(next), `unexpected escape \\${next}`)
      out += next
      i += 1
    }
  }
  return out
}

const chars = (...codes) => String.fromCharCode(...codes)

test('kstring escapes every character that is special in a Kotlin string literal', () => {
  const samples = ['M1 2L3 4Z', 'a"b\\c$d${e}', 'tab\there\r\nnl', 'M1 2\fL3 4', chars(0, 0x1f, 0x7f, 0x80, 0xa0, 0x2028, 0x2029, 0xfeff), 'emoji ' + chars(0xd83d, 0xde00) + ' lone ' + chars(0xd800) + ' end', '\\u0041', '$name']
  let every = ''
  for (let c = 0; c < 0x3000; c += 1) every += String.fromCharCode(c)
  for (const text of [...samples, every]) {
    assert.equal(decodeKotlinString(kstring(text)), text)
    assert.ok(!new RegExp('[\\n\\r' + chars(0x2028, 0x2029) + ']').test(kstring(text)), 'single line')
  }
})

test('generated headers cannot break out of an XML or Kotlin comment', () => {
  const xml = vectorDrawable({ size: 24, nodes: [] }, pack, 'h --> <!-- x\n-- y-')
  const comment = /<!--(.*?)-->/s.exec(xml)[1]
  assert.ok(!comment.includes('--') && !comment.endsWith('-') && !comment.includes('\n'), JSON.stringify(comment))
  assert.equal(parseXml(xml).tag, 'vector')
  const kt = composeFile({ size: 24, nodes: [] }, pack, { ...target('H'), header: 'a\nval x = 1 b' })
  assert.equal(kt.split('\n').filter((l) => l.startsWith('//')).length, 1, 'the header is one comment line')
  assert.ok(kt.split('\n')[1].startsWith('package '), 'nothing but the comment precedes the package line')
})

// Names that equal an identifier used inside the generated code or a common Kotlin function (and, per pack, the
// pack's own object and style names).
const HOSTILE = ['color', 'image-vector', 'path-parser', 'solid-color', 'unit', 'dp', 'stroke-cap', 'stroke-join', 'path-fill-type', 'path-node', 'list', 'map', 'apply', 'also', 'let', 'it', 'name', 'build', 'builder', 'androidx', 'compose', 'kotlin', 'dev', 'string', 'float', 'any', 'unit-test', 'heart']

for (const hostilePack of await Promise.all(config.packs.map((id) => loadPack(id)))) {
  test(`${hostilePack.id}: icon names that equal identifiers of the generated code compile, with the real Kotlin compiler when available`, (t) => {
    const single = hostilePack.singleStyle
    const style = hostilePack.styles[0].id
    const layout = androidLayout(ROOT, config, hostilePack, style)
    const coreObject = layout.coreObject
    const dir = tempDir(t, `iconkit-hostile-${hostilePack.id}-`)
    const src = path.join(dir, 'src')
    fs.mkdirSync(src)
    const duotone = hostilePack.styles.some((st) => st.duotone) // a pack without a duotone style has no secondary layer
    const rich = [
      { tag: 'path', d: 'M1 2L3 4Z', fill: true, stroke: true, secondary: duotone, strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'bevel', fillRule: 'evenodd', rotate: { angle: -100, cx: 0.5, cy: 12 } },
      { tag: 'path', d: 'M2 12H22', fill: false, stroke: true, secondary: false, clip: 'M2 2H22V22H2Z' },
    ]
    const names = [...HOSTILE, `${hostilePack.id}-icons`, ...hostilePack.styles.map((s) => s.id)]
    const targetFor = (accessor, objectName) => ({
      composePackage: layout.composePackage,
      corePackage: layout.corePackage,
      coreObject,
      objectName,
      accessor,
      header: 'header',
    })
    for (const name of names) {
      const ids = identifiers(hostilePack, name, style).android
      const ir = { pack: hostilePack.id, name, style, size: 24, nodes: rich }
      fs.writeFileSync(path.join(src, `${ids.composeName}.kt`), composeFile(ir, hostilePack, targetFor(ids.composeName, ids.composeObject)))
    }
    const stubObject = single ? `object ${coreObject}` : `object ${coreObject} { object ${pascalCase(style)} }`
    fs.writeFileSync(path.join(src, `${coreObject}.kt`), `package ${layout.corePackage}\n${stubObject}\n`)
    const compiler = kotlinCompiler(dir)
    if (compiler.reason) return t.skip(compiler.reason)
    // the language version of the library modules (android/gradle/libs.versions.toml kotlinLibMin)
    const r = compiler.compile(src, ['-language-version', '2.2', '-api-version', '2.2'])
    assert.ok(r.ok, `kotlinc failed:\n${r.output.split('\n').filter((l) => /error:/.test(l)).slice(0, 15).join('\n')}`)
    // sanity: the harness does catch what it is meant to catch
    const owner = identifiers(hostilePack, 'x', style).android.composeObject
    fs.writeFileSync(path.join(src, 'Broken.kt'), `package ${layout.composePackage}\nval ${layout.corePackage}.${owner}.Broken: Int get() = Color\n`)
    assert.equal(compiler.compile(src, ['-language-version', '2.2']).ok, false)
  })
}

for (const eachPack of [pack, lucide, heroicons, phosphor, tabler, bootstrap]) { // (Material Symbols has none: its own section says why)
  test(`${eachPack.id}: former names never become Android identifiers or files`, () => {
    const former = [...new Set(eachPack.icons.flatMap((i) => i.formerNames))].filter((n) => !eachPack.names.includes(n))
    assert.ok(former.length > 0, 'the pack has former names to check')
    for (const style of eachPack.styles) {
      const layout = androidLayout(ROOT, config, eachPack, style.id)
      const drawables = new Set(listDir(layout.drawableDir))
      const kotlin = new Set(listDir(layout.composeDir).map((f) => f.toLowerCase()))
      const stems = fileStems(eachPack.names)
      const fileOf = (n) => `${stems.get(n) ?? identifiers(eachPack, n, style.id).android.composeName}.kt`.toLowerCase()
      for (const n of former) {
        const ids = identifiers(eachPack, n, style.id).android
        assert.ok(!drawables.has(`${ids.drawable}.xml`), `${n}: drawable in ${style.id}`)
        assert.ok(!kotlin.has(`${ids.composeName}.kt`.toLowerCase()) || eachPack.names.some((c) => fileOf(c) === `${ids.composeName}.kt`.toLowerCase()), `${n}: Kotlin file in ${style.id}`)
      }
    }
  })
}

test('a subset run (gen --pack <id> --only android) leaves the tree byte-identical, pack-wide files included', () => {
  // everything the emitter owns: the sample index and catalogs, every module's build script, licence files, generated sources
  const snapshot = () => {
    const hash = crypto.createHash('sha256')
    let files = 0
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
        if (e.name === 'build' || e.name === '.gradle') continue
        const full = path.join(dir, e.name)
        if (e.isDirectory()) walk(full)
        else if (/\.(kt|xml|tsv|kts)$/.test(e.name) || full.includes('META-INF')) {
          files += 1
          hash.update(`${path.relative(ROOT, full)}\0`).update(fs.readFileSync(full))
        }
      }
    }
    for (const dir of fs.readdirSync(path.join(ROOT, 'android'), { withFileTypes: true })) {
      if (dir.isDirectory() && /^(solar|lucide|heroicons|phosphor|tabler|bootstrap|material)-/.test(dir.name)) walk(path.join(ROOT, 'android', dir.name))
    }
    walk(path.join(ROOT, 'android', 'sample', 'src', 'gallery'))
    return { digest: hash.digest('hex'), files }
  }
  const before = snapshot()
  assert.ok(before.files > 20000)
  for (const id of config.packs) {
    const out = execFileSync('node', [cli, 'gen', '--pack', id, '--only', 'android'], { cwd: ROOT, encoding: 'utf8' })
    assert.match(out, /0 files written/, `gen --pack ${id}`)
    assert.match(out, /0 removed/, `gen --pack ${id}`)
    assert.deepEqual(snapshot(), before, `gen --pack ${id} --only android changed the tree`)
  }
})

// =============================================================================
// Lucide: a single-style pack. Two modules (lucide-drawable, lucide-compose), no core, no style anywhere.
// =============================================================================

const L = androidLayout(ROOT, config, lucide, 'regular')
const LN = packNames(lucide, config).android
const lucideStems = fileStems(lucide.names)

test('lucide: layout is two modules, no core, no style in any name', () => {
  assert.equal(L.single, true)
  assert.equal(L.drawableModule, 'lucide-drawable')
  assert.equal(L.composeModule, 'lucide-compose')
  assert.equal(L.coreModule, null)
  assert.equal(L.drawableNamespace, `${config.mavenGroup}.lucide`)
  assert.equal(L.composePackage, `${config.mavenGroup}.lucide.compose`)
  assert.equal(L.corePackage, L.composePackage)
  assert.deepEqual(LN, {
    drawableModule: 'lucide-drawable',
    composeModule: 'lucide-compose',
    drawableNamespace: `${config.mavenGroup}.lucide`,
    composePackage: `${config.mavenGroup}.lucide.compose`,
    composeObject: 'LucideIcons',
    drawablePrefix: 'lucide_',
  })
  for (const dir of fs.readdirSync(path.join(ROOT, 'android'))) {
    assert.ok(!/^lucide-.*-(regular|core)$/.test(dir), `${dir}: no style or core module for a single-style pack`)
  }
  assert.ok(!fs.existsSync(path.join(ROOT, 'android', 'lucide-compose-core')))
  const ids = identifiers(lucide, 'map-pin')
  assert.deepEqual(ids.android, { drawable: 'lucide_map_pin', composeObject: 'LucideIcons', composeName: 'MapPin' })
})

test('lucide: file counts and names', () => {
  assert.equal(lucide.names.length, 2151)
  const drawables = listDir(L.drawableDir)
  assert.equal(drawables.length, 2151)
  assert.deepEqual(drawables, lucide.names.map((n) => `${identifiers(lucide, n).android.drawable}.xml`).sort())
  const kotlin = listDir(L.composeDir)
  assert.equal(kotlin.length, 2151 + 1) // + the LucideIcons object
  assert.ok(kotlin.includes('LucideIcons.kt'))
  assert.deepEqual(
    kotlin.filter((f) => f !== 'LucideIcons.kt'),
    lucide.names.map((n) => `${lucideStems.get(n)}.kt`).sort(),
  )
  // Android resource names: lowercase, digits, underscores
  for (const d of drawables) assert.match(d, /^lucide_[a-z0-9_]+\.xml$/)
})

test('lucide: names that differ only by case get distinct file stems and JVM file classes', () => {
  assert.equal(lucideStems.get('letter-s'), 'LetterS_letter_s')
  assert.equal(lucideStems.get('letters'), 'Letters_letters')
  assert.equal(lucideStems.get('heart'), 'Heart')
  const lower = new Set(lucide.names.map((n) => lucideStems.get(n).toLowerCase()))
  assert.equal(lower.size, lucide.names.length, 'no two files collide on a case-insensitive file system')
  const classes = new Map()
  for (const f of listDir(L.composeDir).filter((x) => x !== 'LucideIcons.kt')) {
    const kt = read(path.join(L.composeDir, f))
    const jvm = /^@file:JvmName\("([^"]+)"\)$/m.exec(kt)?.[1] ?? `${f.slice(0, -3)}Kt`
    const key = jvm.toLowerCase()
    assert.ok(!classes.has(key), `${jvm} collides with ${classes.get(key)}`)
    classes.set(key, jvm)
    // the pin appears exactly where the stem is not the plain accessor
    assert.equal(kt.includes('@file:JvmName'), f.slice(0, -3) !== /val [\w.]+\.(\w+): /.exec(kt)[1], f)
    assert.ok(kt.split('\n')[1].startsWith(kt.includes('@file:JvmName') ? '@file:JvmName(' : 'package '))
  }
  assert.ok(read(path.join(L.composeDir, 'LetterS_letter_s.kt')).includes('val dev.iconkit.lucide.compose.LucideIcons.LetterS:'))
  assert.ok(read(path.join(L.composeDir, 'Letters_letters.kt')).includes('val dev.iconkit.lucide.compose.LucideIcons.Letters:'))
})

test('lucide: Compose files use the object of the same package; the object is generated', () => {
  const kt = read(path.join(L.composeDir, 'Heart.kt'))
  assert.ok(kt.includes(`package ${L.composePackage}\n`))
  assert.ok(!/^import /m.test(kt))
  assert.ok(kt.includes(`val ${L.corePackage}.LucideIcons.Heart: androidx.compose.ui.graphics.vector.ImageVector`))
  assert.ok(kt.includes('name = "LucideIcons.Heart"'))
  const core = read(path.join(L.composeDir, 'LucideIcons.kt'))
  assert.match(core, /^object LucideIcons$/m)
  assert.ok(core.includes(`package ${L.composePackage}\n`))
  // the only generated Kotlin of the module is inside generated/
  const files = []
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.join(d, e.name))))
  walk(path.join(ROOT, 'android', L.composeModule, 'src', 'main', 'kotlin'))
  assert.ok(files.every((f) => f.startsWith(L.composeDir + path.sep)))
  const header = kt.split('\n')[0]
  assert.match(header, new RegExp(`^// Generated by tools/emit/android.mjs \\(lucide ${lucide.meta.source.version}, package version ${config.version}\\)`))
})

test('lucide: build scripts, settings and plugin know about single-style packs', () => {
  const drawable = read(path.join(ROOT, 'android', 'lucide-drawable', 'build.gradle.kts'))
  const compose = read(path.join(ROOT, 'android', 'lucide-compose', 'build.gradle.kts'))
  assert.ok(drawable.includes('id("iconkit.library")'))
  assert.ok(compose.includes('id("iconkit.library")'))
  assert.ok(!/project\(/.test(compose), 'no core module to depend on')
  assert.ok(compose.includes('api(libs.compose.lib.ui)'))
  assert.ok(!/platform\(|compose\.bom/.test(compose))
  assert.ok(!drawable.includes('compose'))
  const settings = read(path.join(ROOT, 'android', 'settings.gradle.kts'))
  assert.match(settings, /if \(styles\.size == 1\) \{\s+include\(":\$pack-drawable"\)\s+include\(":\$pack-compose"\)/)
  const plugin = read(path.join(ROOT, 'android', 'build-logic', 'src', 'main', 'kotlin', 'IconkitLibraryPlugin.kt'))
  assert.ok(plugin.includes('(drawable|compose)(?:-([a-z0-9-]+))?$'))
  assert.ok(plugin.includes('singleStyle && kind == "drawable" -> "${config.mavenGroup}.$pack"'))
  assert.ok(plugin.includes('singleStyle -> "${config.mavenGroup}.$pack.compose"'))
  assert.ok(plugin.includes('additionalLicenses'))
  // the plugin and the layout agree on the single-style namespaces
  assert.equal(L.drawableNamespace, `${config.mavenGroup}.lucide`)
  assert.equal(L.composePackage, `${config.mavenGroup}.lucide.compose`)
})

test('lucide: every module carries the ISC text and the NOTICE under a path unique to the artifact', () => {
  const license = read(path.join(ROOT, 'LICENSE'))
  const notice = noticeText([lucide])
  for (const module of [L.drawableModule, L.composeModule]) {
    const dir = L.resourcesDir(module)
    assert.deepEqual(listDir(dir), [config.mavenGroup])
    const base = path.join(dir, config.mavenGroup, module)
    assert.deepEqual(listDir(base), ['LICENSE', 'NOTICE'])
    assert.equal(read(path.join(base, 'LICENSE')), license)
    assert.equal(read(path.join(base, 'NOTICE')), notice)
  }
  assert.match(notice, /ISC License/)
  assert.match(notice, /Permission to use, copy, modify, and\/or distribute this software/)
  assert.match(notice, /Cole Bemis/)
  assert.ok(!/CC BY 4\.0/.test(notice), 'no Solar artwork licence in a Lucide artifact')
  // identical to the LICENSE of the pinned source, not retyped
  const verbatim = licenseTextOf(lucide).split('\n').map((l) => (l ? `  ${l}` : l)).join('\n')
  assert.ok(notice.includes(verbatim), 'the LICENSE of lucide-static is inside the NOTICE, verbatim (indented)')
})

test('lucide: the gallery index and catalog are generated for the pack', async () => {
  const { indexDir, assetsDir } = sampleDirs(ROOT)
  const index = indexSource(indexDir, 'GalleryLucideIndex.kt')
  assert.ok(index.includes(`import ${L.drawableNamespace}.R\n`))
  assert.ok(index.includes(`import ${L.composePackage}.LucideIcons\n`))
  assert.ok(index.includes('R.drawable.lucide_map_pin'))
  assert.ok(index.includes(`composeCoordinate = "${config.mavenGroup}:lucide-compose:${config.version}"`))
  assert.ok(index.includes(`drawableCoordinate = "${config.mavenGroup}:lucide-drawable:${config.version}"`))
  assert.ok(index.includes('hasStyles = false'))
  assert.ok(index.includes('drawableSuffix = ""'))
  assert.ok(index.includes('drawablePrefix = "lucide_"'))
  assert.ok(index.includes('internal val galleryLucide: GalleryStyle'))
  const packs = read(path.join(indexDir, 'GalleryPacks.kt'))
  assert.ok(packs.includes('styles = listOf(galleryLucide)'))
  assert.match(packs, /id = "solar"[\s\S]*id = "lucide"/, 'packs in configuration order')
  const rows = read(path.join(assetsDir, 'lucide-catalog.tsv')).trim().split('\n')
  assert.equal(rows.length, 2151)
  // former names are searchable in the gallery too
  const former = lucide.icons.find((i) => i.formerNames.length)
  assert.ok(rows.find((r) => r.startsWith(`${former.name}\t`)).includes(former.formerNames[0]))
})

// Android has only path data (circles are arcs). Against the upstream SVG a handful of icons differ by anti-aliasing
// of an arc versus a <circle>; against the IR converted the same way (pathOnly) nothing may differ, so what is left
// is the rasterizer, not the Android mapping. Pinned: at most 20 icons, none with more than 16 pixels (64 px render).
const LUCIDE_AA_ICONS = 20
const LUCIDE_AA_PIXELS = 16

async function lucideParity(label, reconstruct, fileFor) {
  bothPaints = 0
  const options = literalOptions(lucide)
  const asPaths = []
  const { checked, masked, worst } = await compareToUpstream(
    lucide,
    (ir, name) => {
      const svg = reconstruct(fileFor(name))
      // same icon, IR with circles/rects as arc paths: must be identical to the reconstruction
      if (compareAlpha(render(irToSvg(pathOnly(ir), options)), render(svg)).count > 0) asPaths.push(name)
      return svg
    },
    { size: 64, tolerance: 8 },
  )
  assert.equal(checked, 2151)
  assert.equal(masked, 0)
  assert.equal(bothPaints, 29, 'the filled-and-stroked circles keep both paints')
  console.log(`# Lucide ${label} parity: ${checked} icons, ${worst.length} differ from upstream (arc vs circle anti-aliasing); worst ${JSON.stringify(worst.slice(0, 5))}`)
  assert.deepEqual(asPaths, [], 'differs from the IR with the same shapes as paths: a mapping error')
  assert.ok(worst.length <= LUCIDE_AA_ICONS, `${worst.length} icons differ from upstream`)
  for (const w of worst) assert.ok(w.diff <= LUCIDE_AA_PIXELS, `${w.icon}: ${w.diff} pixels`)
}

test('lucide: VectorDrawables render like the IR and the upstream SVG (all 2151 icons)', async () => {
  await lucideParity('VectorDrawable', vectorDrawableToSvg, (name) => read(path.join(L.drawableDir, `${identifiers(lucide, name).android.drawable}.xml`)))
})

test('lucide: Compose files render like the IR and the upstream SVG (all 2151 icons)', async () => {
  await lucideParity('Compose', composeToSvg, (name) => read(path.join(L.composeDir, `${lucideStems.get(name)}.kt`)))
})

test('lucide: stroke attributes and filled-and-stroked shapes reach both formats', () => {
  const xml = read(path.join(L.drawableDir, 'lucide_heart.xml'))
  assert.match(xml, /android:strokeWidth="2"/)
  assert.match(xml, /android:strokeLineCap="round"/)
  assert.match(xml, /android:strokeLineJoin="round"/)
  assert.ok(!xml.includes('fillColor') && !xml.includes('Alpha'))
  // a circle that is both filled and stroked (upstream fill="currentColor" on a stroke icon)
  const both = lucide.names.filter((n) => flattenShapes(lucide.ir(n, 'regular')).some((sh) => sh.fill && sh.stroke))
  assert.ok(both.length > 0)
  const name = both[0]
  const drawable = read(path.join(L.drawableDir, `${identifiers(lucide, name).android.drawable}.xml`))
  const withBoth = parseXml(drawable).children.filter((c) => c.attrs['android:fillColor'] && c.attrs['android:strokeColor'])
  assert.ok(withBoth.length > 0, `${name} has a path with both paints`)
  const kt = read(path.join(L.composeDir, `${lucideStems.get(name)}.kt`))
  assert.ok(/fill = androidx[^\n]+\n[^)]*stroke = androidx/.test(kt), `${name} Kotlin has both paints in one addPath`)
  // Compose: no group, no alpha for a pack without a secondary layer
  assert.ok(!kt.includes('Alpha'))
})

test('lucide: keyword-like names produce valid identifiers and files', () => {
  for (const kw of ['import', 'repeat', 'subscript', 'infinity', 'map', 'image', 'delete', 'package']) {
    assert.ok(lucide.names.includes(kw), `${kw} is an icon`)
    const ids = identifiers(lucide, kw).android
    assert.ok(fs.existsSync(path.join(L.drawableDir, `${ids.drawable}.xml`)), ids.drawable)
    const kt = read(path.join(L.composeDir, `${lucideStems.get(kw)}.kt`))
    assert.ok(kt.includes(`val ${L.corePackage}.LucideIcons.${ids.composeName}: androidx.compose.ui.graphics.vector.ImageVector`))
    assert.match(ids.composeName, /^[A-Z][A-Za-z0-9]*$/)
  }
})

// =============================================================================
// Heroicons: a multi-style pack whose styles are drawn and shown at different sizes
// (outline 24, solid 24, mini 20, micro 16) and whose public names come from identifier stems.
// =============================================================================

const H = Object.fromEntries(heroicons.styles.map((s) => [s.id, androidLayout(ROOT, config, heroicons, s.id)]))
const HN = packLevelNames(heroicons, config).android
const HSIZES = { outline: 24, solid: 24, mini: 20, micro: 16 }

test('heroicons: modules, namespaces and the object come from the pack id and the identifier stems', () => {
  assert.deepEqual(heroicons.styles.map((s) => s.id), ['outline', 'solid', 'mini', 'micro'])
  assert.equal(H.outline.coreModule, 'heroicons-compose-core')
  assert.equal(H.outline.coreObject, 'Heroicons')
  assert.equal(H.outline.corePackage, `${config.mavenGroup}.heroicons.compose`)
  for (const style of heroicons.styles.map((s) => s.id)) {
    assert.equal(H[style].drawableModule, `heroicons-drawable-${style}`)
    assert.equal(H[style].composeModule, `heroicons-compose-${style}`)
    assert.equal(H[style].drawableNamespace, `${config.mavenGroup}.heroicons.${style}`)
    assert.equal(H[style].composePackage, `${config.mavenGroup}.heroicons.compose.${style}`)
    const ids = identifiers(heroicons, 'arrow-path', style).android
    assert.deepEqual(ids, { drawable: `heroicons_arrow_path_${style}`, composeObject: `Heroicons.${pascalCase(style)}`, composeName: 'ArrowPath' })
  }
  assert.deepEqual(HN, {
    composeObject: 'Heroicons',
    composePackage: `${config.mavenGroup}.heroicons.compose`,
    drawablePrefix: 'heroicons_',
    drawableModules: Object.fromEntries(Object.keys(HSIZES).map((s) => [s, `heroicons-drawable-${s}`])),
    composeModules: Object.fromEntries(Object.keys(HSIZES).map((s) => [s, `heroicons-compose-${s}`])),
    composeCoreModule: 'heroicons-compose-core',
  })
})

test('heroicons: file counts, names and the core object', () => {
  assert.equal(heroicons.names.length, 316)
  for (const style of Object.keys(HSIZES)) {
    const l = H[style]
    assert.deepEqual(listDir(l.drawableDir), heroicons.names.map((n) => `${identifiers(heroicons, n, style).android.drawable}.xml`).sort(), `${style} drawables`)
    assert.deepEqual(listDir(l.composeDir), heroicons.names.map((n) => `${pascalCase(n)}.kt`).sort(), `${style} Kotlin files`)
  }
  const core = read(path.join(H.outline.coreDir, 'Heroicons.kt'))
  assert.ok(core.includes(`package ${H.outline.corePackage}\n`))
  for (const style of Object.keys(HSIZES)) assert.match(core, new RegExp(`object ${pascalCase(style)}\\b`))
  assert.deepEqual(listDir(H.outline.coreDir), ['Heroicons.kt'])
  const kt = read(path.join(H.mini.composeDir, 'Heart.kt'))
  assert.ok(kt.includes(`val ${H.mini.corePackage}.Heroicons.Mini.Heart: androidx.compose.ui.graphics.vector.ImageVector`))
  assert.ok(kt.includes('name = "Heroicons.Mini.Heart"'))
  assert.ok(!/^import /m.test(kt))
})

test('heroicons: the stems are used everywhere and HeroiconsIcons nowhere', () => {
  const offenders = []
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name !== 'build' && e.name !== '.gradle') walk(full)
      } else if (read(full).includes('HeroiconsIcons')) offenders.push(path.relative(ROOT, full))
    }
  }
  for (const dir of fs.readdirSync(path.join(ROOT, 'android'))) if (dir.startsWith('heroicons-')) walk(path.join(ROOT, 'android', dir))
  walk(sampleDirs(ROOT).indexDir)
  assert.deepEqual(offenders, [])
})

test('heroicons: the drawable size and the Compose default size are the style\'s design size, the viewport its grid', () => {
  for (const [style, side] of Object.entries(HSIZES)) {
    const sizes = new Set()
    for (const name of heroicons.names) {
      const xml = read(path.join(H[style].drawableDir, `${identifiers(heroicons, name, style).android.drawable}.xml`))
      const root = parseXml(xml).attrs
      sizes.add(`${root['android:width']} ${root['android:height']} ${root['android:viewportWidth']} ${root['android:viewportHeight']}`)
      const kt = read(path.join(H[style].composeDir, `${pascalCase(name)}.kt`))
      assert.ok(kt.includes(`defaultWidth = androidx.compose.ui.unit.Dp(${side}f)`) && kt.includes(`defaultHeight = androidx.compose.ui.unit.Dp(${side}f)`), `${style}/${name} Compose size`)
      assert.ok(kt.includes(`viewportWidth = ${side}f,`) && kt.includes(`viewportHeight = ${side}f,`), `${style}/${name} Compose viewport`)
    }
    assert.deepEqual([...sizes], [`${side}dp ${side}dp ${side} ${side}`], style)
    assert.deepEqual(heroicons.sizeOf(style), { viewBox: side, display: side })
  }
  // three distinct sizes across four styles
  assert.deepEqual([...new Set(Object.values(HSIZES))].sort((a, b) => a - b), [16, 20, 24])
})

test('heroicons: build scripts and licence files exist for every module (MIT, Tailwind Labs)', () => {
  const license = read(path.join(ROOT, 'LICENSE'))
  const notice = noticeText([heroicons])
  const modules = [H.outline.coreModule, ...Object.keys(HSIZES).flatMap((s) => [H[s].drawableModule, H[s].composeModule])]
  assert.equal(modules.length, 9)
  for (const m of modules) {
    const script = read(path.join(ROOT, 'android', m, 'build.gradle.kts'))
    assert.ok(script.includes('id("iconkit.library")'), m)
    assert.equal(script.includes(`project(":${H.outline.coreModule}")`), m.includes('-compose-') && !m.endsWith('-core'), m)
    assert.equal(script.includes('api(libs.compose.lib.ui)'), m.includes('-compose-') && !m.endsWith('-core'), m)
    const base = path.join(H.outline.resourcesDir(m), config.mavenGroup, m)
    assert.deepEqual(listDir(base), ['LICENSE', 'NOTICE'])
    assert.equal(read(path.join(base, 'LICENSE')), license)
    assert.equal(read(path.join(base, 'NOTICE')), notice)
  }
  assert.match(notice, /MIT License/)
  assert.match(notice, /Tailwind Labs, Inc\./)
  assert.ok(!/CC BY 4\.0|ISC License|Cole Bemis/.test(notice), 'only the Heroicons licence in a Heroicons artifact')
  const verbatim = licenseTextOf(heroicons).split('\n').map((l) => (l ? `  ${l}` : l)).join('\n')
  assert.ok(notice.includes(verbatim), 'the LICENSE of the pinned heroicons package is inside the NOTICE, verbatim (indented)')
})

test('heroicons: the gallery index, packs list and catalog are generated for the pack', async () => {
  const { indexDir, assetsDir } = sampleDirs(ROOT)
  for (const style of Object.keys(HSIZES)) {
    const index = indexSource(indexDir, `GalleryHeroicons${pascalCase(style)}Index.kt`)
    assert.ok(index.includes(`import ${H[style].drawableNamespace}.R\n`))
    assert.ok(index.includes(`import ${H[style].corePackage}.Heroicons\n`))
    assert.ok(index.includes(`R.drawable.heroicons_heart_${style}`))
    assert.ok(index.includes(`composeCoordinate = "${config.mavenGroup}:heroicons-compose-${style}:${config.version}"`))
    assert.ok(index.includes(`drawableCoordinate = "${config.mavenGroup}:heroicons-drawable-${style}:${config.version}"`))
    assert.ok(index.includes('hasStyles = true'))
    assert.ok(index.includes(`drawablePrefix = "heroicons_"`) && index.includes(`drawableSuffix = "_${style}"`))
    assert.ok(index.includes(`internal val galleryHeroicons${pascalCase(style)}: GalleryStyle`))
  }
  assert.ok(fs.existsSync(path.join(indexDir, 'GallerySolarOutlineIndex.kt')), 'Solar also has an outline style: the index names carry the pack')
  const packs = read(path.join(indexDir, 'GalleryPacks.kt'))
  assert.match(packs, /id = "solar"[\s\S]*id = "lucide"[\s\S]*id = "heroicons"[\s\S]*id = "phosphor"/, 'packs in configuration order')
  assert.ok(packs.includes('styles = listOf(galleryHeroiconsOutline, galleryHeroiconsSolid, galleryHeroiconsMini, galleryHeroiconsMicro)'))
  const rows = read(path.join(assetsDir, 'heroicons-catalog.tsv')).trim().split('\n')
  assert.equal(rows.length, 316)
  const former = heroicons.icons.find((i) => i.name === 'arrow-left-end-on-rectangle')
  assert.deepEqual(former.formerNames, ['arrow-left-on-rectangle', 'login'], 'the deprecated v2.0 name and the v1 name')
  assert.ok(rows.find((r) => r.startsWith('arrow-left-end-on-rectangle\t')).includes('arrow-left-on-rectangle'))
})

async function heroiconsParity(label, reconstruct, fileFor) {
  bothPaints = 0
  const options = literalOptions(heroicons)
  const asPaths = []
  const { checked, masked, worst } = await compareToUpstream(
    heroicons,
    (ir, name, style) => {
      const svg = reconstruct(fileFor(style, name), heroicons.sizeOf(style))
      assert.ok(svg.includes(`width="${HSIZES[style]}"`))
      // same icon, IR with circles/rects as arc paths: must be identical to the reconstruction
      if (compareAlpha(render(irToSvg(pathOnly(ir), options), 64), render(svg, 64)).count > 0) asPaths.push(`${style}/${name}`)
      return svg
    },
    { size: 64, tolerance: 8 },
  )
  assert.equal(checked, 316 * 4)
  assert.equal(masked, 0)
  assert.equal(bothPaints, 0)
  console.log(`# Heroicons ${label} parity: ${checked} icons, ${worst.length} differ from upstream; worst ${JSON.stringify(worst.slice(0, 5))}`)
  assert.deepEqual(asPaths, [], 'differs from the IR with the same shapes as paths: a mapping error')
  assert.ok(worst.length <= 10, `${worst.length} icons differ from upstream`) // the one <rect> of micro becomes an arc path
  for (const w of worst) assert.ok(w.diff <= 16, `${w.icon}: ${w.diff} pixels`)
}

test('heroicons: VectorDrawables render like the IR and the upstream SVG (316 x 4, each at its own size)', async () => {
  await heroiconsParity('VectorDrawable', vectorDrawableToSvg, (style, name) => read(path.join(H[style].drawableDir, `${identifiers(heroicons, name, style).android.drawable}.xml`)))
})

test('heroicons: Compose files render like the IR and the upstream SVG (316 x 4, each at its own size)', async () => {
  await heroiconsParity('Compose', composeToSvg, (style, name) => read(path.join(H[style].composeDir, `${pascalCase(name)}.kt`)))
})

test('heroicons: paint reaches both formats (outline stroke 1.5 round, solid fill with even-odd, no alpha)', () => {
  const outline = read(path.join(H.outline.drawableDir, 'heroicons_heart_outline.xml'))
  assert.match(outline, /android:strokeWidth="1.5"/)
  assert.match(outline, /android:strokeLineCap="round"/)
  assert.match(outline, /android:strokeLineJoin="round"/)
  assert.ok(!outline.includes('fillColor') && !outline.includes('Alpha'))
  const solid = read(path.join(H.solid.drawableDir, 'heroicons_archive_box_solid.xml'))
  assert.ok(solid.includes('android:fillColor') && !solid.includes('strokeColor'))
  assert.match(solid, /android:fillType="evenOdd"/)
  const kt = read(path.join(H.solid.composeDir, 'ArchiveBox.kt'))
  assert.ok(kt.includes('PathFillType.EvenOdd') && !kt.includes('Alpha') && !kt.includes('addGroup('))
  // the one <rect> of micro is an arc path, as for every pack
  assert.ok(!read(path.join(H.micro.drawableDir, 'heroicons_heart_micro.xml')).includes('<rect'))
})

test('heroicons: the sample builds against a per-pack style list that exists in the pack', () => {
  const sample = read(path.join(ROOT, 'android', 'sample', 'build.gradle.kts'))
  assert.match(sample, /"heroicons" to listOf\("outline", "solid", "mini"\)/)
  assert.match(sample, /require\(style in pack\.styles\)/)
})

// ---- the sample gallery's code snippets stay in step with the skill CLI ----------------------------------------------
// The gallery (android/sample/src/gallery) prints copy-paste snippets from hand-written Kotlin templates (Snippets.kt) and the
// generated GalleryStyle of each style. The skill CLI prints the same snippets for the same icon and style. A user can take either,
// so they must agree: this test evaluates the Kotlin templates (a fixed set of expressions, anything else fails) and compares them
// with `icons.mjs get <icon> --pack <pack> --style <style> --platform android-xml | android-view | compose`.

const GALLERY_DIR = path.join(ROOT, 'android', 'sample', 'src', 'gallery', 'kotlin', 'dev', 'iconkit', 'sample', 'gallery')
const skillCli = path.join(ROOT, 'skills', 'icon-kit', 'scripts', 'icons.mjs')

/** Kotlin trimIndent(): drop a blank first and last line, remove the common indentation. */
function trimIndent(text) {
  const lines = text.split('\n')
  if (lines[0].trim() === '') lines.shift()
  if (lines.length && lines.at(-1).trim() === '') lines.pop()
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length))
  return lines.map((l) => l.slice(indent)).join('\n')
}

/** The fields of one generated GalleryStyle(...), by name. */
function galleryStyleFields(indexSource) {
  const block = indexSource.slice(indexSource.indexOf(': GalleryStyle = GalleryStyle('), indexSource.indexOf('    count ='))
  const fields = {}
  for (const m of block.matchAll(/^ {4}(\w+) = ("(?:[^"\\]*)"|true|false|\d+),$/gm)) {
    fields[m[1]] = m[2].startsWith('"') ? m[2].slice(1, -1) : m[2] === 'true' ? true : m[2] === 'false' ? false : Number(m[2])
  }
  return fields
}

/** The snippet templates of Snippets.kt rendered for one style and icon. Only the expressions known here are allowed. */
function gallerySnippets(snippetsKt, f, name) {
  // The two private helpers the expressions below mirror: if one changes, this test has to be looked at.
  assert.ok(snippetsKt.includes("name.split('-').joinToString(\"\") { part -> part.replaceFirstChar { it.uppercase() } }.let { if (it.first().isDigit()) \"_$it\" else it }"), 'Snippets.pascal changed')
  assert.ok(snippetsKt.includes('style.packName + if (style.hasStyles) style.label.replace(" ", "") else "R"'), 'Snippets.rAlias changed')
  assert.ok(snippetsKt.includes("style.drawablePrefix + name.replace('-', '_') + style.drawableSuffix"), 'Snippets.drawableName changed')
  const pascalName = (/^\d/.test(name) ? '_' : '') + name.split('-').map((p) => p[0].toUpperCase() + p.slice(1)).join('')
  const drawable = f.drawablePrefix + name.replaceAll('-', '_') + f.drawableSuffix
  const alias = f.packName + (f.hasStyles ? f.label.replaceAll(' ', '') : 'R')
  const known = {
    'drawableName(style, name)': drawable,
    'rAlias(style)': alias,
    'pascal(name)': pascalName,
    'style.designSize': f.designSize,
    'style.drawableNamespace': f.drawableNamespace,
    'style.drawableCoordinate': f.drawableCoordinate,
    'style.corePackage': f.corePackage,
    'style.composePackage': f.composePackage,
    'style.composeCoordinate': f.composeCoordinate,
    'style.composeObject': f.composeObject,
    "style.composeObject.substringBefore('.')": f.composeObject.split('.')[0],
  }
  const out = {}
  for (const m of snippetsKt.matchAll(/fun (\w+)\(style: GalleryStyle(?:, name: String)?\) = """\n([\s\S]*?)""".trimIndent\(\)/g)) {
    const body = m[2].replace(/\$\{([^}]+)\}/g, (_, expr) => {
      assert.ok(Object.hasOwn(known, expr), `Snippets.${m[1]}: unknown expression \${${expr}}: teach the test about it`)
      return String(known[expr])
    })
    assert.ok(!/\$[a-zA-Z{]/.test(body), `Snippets.${m[1]}: an interpolation the test does not evaluate`)
    out[m[1]] = trimIndent(body)
  }
  return out
}

/** What `icons.mjs get` prints for the code (between its header line and the dependency block). */
function cliSnippet(iconName, packId, styleId, single, platform) {
  const args = [skillCli, 'get', iconName, '--pack', packId, ...(single ? [] : ['--style', styleId]), '--platform', platform]
  const text = execFileSync('node', args, { cwd: ROOT, encoding: 'utf8' })
  const start = text.indexOf('\n') + 1
  const end = text.indexOf('\n\ndependency')
  assert.ok(end > start, `${args.join(' ')}: no dependency block in the output`)
  return { code: text.slice(start, end), text }
}

test('the gallery states every style\'s design size, and its snippets match the skill CLI (all packs, all styles)', () => {
  const snippetsKt = read(path.join(GALLERY_DIR, 'Snippets.kt'))
  const { indexDir } = sampleDirs(ROOT)
  const packs = [pack, lucide, heroicons, phosphor, tabler, bootstrap, material]
  let compared = 0
  for (const p of packs) {
    const single = p.styles.length === 1
    for (const style of p.styles) {
      const key = single ? pascalCase(p.id) : `${pascalCase(p.id)}${pascalCase(style.id)}`
      const f = galleryStyleFields(read(path.join(indexDir, `Gallery${key}Index.kt`)))
      assert.equal(f.designSize, p.sizeOf(style.id).display, `${p.id}/${style.id}: GalleryStyle.designSize is the style's design size`)
      for (const iconName of new Set([p.names.includes('heart') ? 'heart' : 'favorite', p.meta.docExample ?? 'arrow-back', ...(p.id === 'bootstrap' ? ['0-circle', '1-square-fill', '123', 'heart-fill'] : []), ...(p.id === 'material' ? ['3d-rotation', '10k', '123', 'home', 'format-color-fill'] : [])])) {
        const snippets = gallerySnippets(snippetsKt, f, iconName)
        const where = `${p.id}/${style.id}/${iconName}`
        const xml = cliSnippet(iconName, p.id, style.id, single, 'android-xml')
        assert.equal(snippets.xml, xml.code, `${where}: gallery XML snippet differs from the CLI`)
        assert.ok(snippets.xml.includes(`android:layout_width="${f.designSize}dp"`) && snippets.xml.includes(`android:layout_height="${f.designSize}dp"`), `${where}: XML snippet at the design size`)
        assert.equal(snippets.view, cliSnippet(iconName, p.id, style.id, single, 'android-view').code, `${where}: gallery View snippet differs from the CLI`)
        const compose = cliSnippet(iconName, p.id, style.id, single, 'compose')
        assert.equal(snippets.compose, compose.code, `${where}: gallery Compose snippet differs from the CLI`)
        assert.ok(xml.text.includes(`implementation("${f.drawableCoordinate}")`) && compose.text.includes(`implementation("${f.composeCoordinate}")`), `${where}: Gradle coordinates`)
        assert.ok(snippets.dependencies.includes(`implementation("${f.drawableCoordinate}")`) && snippets.dependencies.includes(`implementation("${f.composeCoordinate}")`))
        compared++
      }
    }
  }
  assert.ok(compared >= 2 * (6 + 1 + 4 + 6 + 2) + 5 + 6 * 5, `${compared} snippet sets compared`)
})

test('the gallery heading does not double "icons" (Heroicons) or "symbols" (Material Symbols) and the other samples share the rule', () => {
  const model = read(path.join(GALLERY_DIR, 'GalleryModel.kt'))
  assert.ok(model.includes('if (title.endsWith("icons", ignoreCase = true) || title.endsWith("symbols", ignoreCase = true)) title else "$title icons"'))
  assert.ok(read(path.join(GALLERY_DIR, 'GalleryScreen.kt')).includes('Text(pack.heading,'))
  assert.ok(!read(path.join(GALLERY_DIR, 'GalleryScreen.kt')).includes('${pack.title} icons'))
  // the web and the Apple gallery apply the same two nouns
  assert.ok(read(path.join(ROOT, 'samples/web/src/packs.ts')).includes('/(icons|symbols)$/i.test(pack.title)'))
  assert.ok(read(path.join(ROOT, 'samples/apple/IconGallery/GalleryStyle.swift')).includes('hasSuffix("icons") || title.lowercased().hasSuffix("symbols")'))
})

// =============================================================================
// Phosphor: a multi-style, fill-only pack drawn on a 256 grid and shown at 24 dp, with one duotone style
// whose secondary layer is a flat path (opacity 0.2) painted under the primary path.
// =============================================================================

const P = Object.fromEntries(phosphor.styles.map((s) => [s.id, androidLayout(ROOT, config, phosphor, s.id)]))
const PSTYLES = ['thin', 'light', 'regular', 'bold', 'fill', 'duotone']
const PSIZE = { display: 24, viewBox: 256 }
const NO_SECONDARY = ['cell-signal-none', 'wifi-none']
const pDrawable = (style, name) => read(path.join(P[style].drawableDir, `${identifiers(phosphor, name, style).android.drawable}.xml`))
const pCompose = (style, name) => read(path.join(P[style].composeDir, `${identifiers(phosphor, name, style).android.composeName}.kt`))

test('phosphor: modules, namespaces and the object come from the pack id', () => {
  assert.deepEqual(phosphor.styles.map((s) => s.id), PSTYLES)
  assert.equal(P.regular.coreModule, 'phosphor-compose-core')
  assert.equal(P.regular.coreObject, 'PhosphorIcons')
  assert.equal(P.regular.corePackage, `${config.mavenGroup}.phosphor.compose`)
  for (const style of PSTYLES) {
    assert.equal(P[style].drawableModule, `phosphor-drawable-${style}`)
    assert.equal(P[style].composeModule, `phosphor-compose-${style}`)
    assert.equal(P[style].drawableNamespace, `${config.mavenGroup}.phosphor.${style}`)
    assert.equal(P[style].composePackage, `${config.mavenGroup}.phosphor.compose.${style}`)
    assert.deepEqual(identifiers(phosphor, 'shopping-cart', style).android, { drawable: `phosphor_shopping_cart_${style}`, composeObject: `PhosphorIcons.${pascalCase(style)}`, composeName: 'ShoppingCart' })
  }
  assert.equal(identifiers(phosphor, 'heart', 'regular').android.drawable, 'phosphor_heart_regular')
})

test('phosphor: file counts, the core object and the Compose accessor', () => {
  assert.equal(phosphor.names.length, 1512)
  for (const style of PSTYLES) {
    assert.equal(listDir(P[style].drawableDir).length, 1512, `${style} drawables`)
    assert.equal(listDir(P[style].composeDir).length, 1512, `${style} Kotlin files`)
  }
  const core = read(path.join(P.regular.coreDir, 'PhosphorIcons.kt'))
  for (const style of PSTYLES) assert.match(core, new RegExp(`object ${pascalCase(style)}\\b`))
  assert.deepEqual(listDir(P.regular.coreDir), ['PhosphorIcons.kt'])
  const kt = pCompose('regular', 'heart')
  assert.ok(kt.includes(`val ${P.regular.corePackage}.PhosphorIcons.Regular.Heart: androidx.compose.ui.graphics.vector.ImageVector`))
  assert.ok(kt.includes('name = "PhosphorIcons.Regular.Heart"'))
})

test('phosphor: the drawable and Compose size is 24 dp and the viewport is the 256 grid, in every file of every style', async () => {
  assert.deepEqual(PSTYLES.map((s) => phosphor.sizeOf(s)), PSTYLES.map(() => PSIZE))
  for (const style of PSTYLES) {
    const sizes = new Set()
    for (const name of phosphor.names) {
      const root = parseXml(pDrawable(style, name)).attrs
      sizes.add(`${root['android:width']} ${root['android:height']} ${root['android:viewportWidth']} ${root['android:viewportHeight']}`)
      const kt = pCompose(style, name)
      assert.ok(kt.includes('defaultWidth = androidx.compose.ui.unit.Dp(24f)') && kt.includes('defaultHeight = androidx.compose.ui.unit.Dp(24f)'), `${style}/${name} Compose size`)
      assert.ok(kt.includes('viewportWidth = 256f,') && kt.includes('viewportHeight = 256f,'), `${style}/${name} Compose viewport`)
    }
    assert.deepEqual([...sizes], ['24dp 24dp 256 256'], style)
  }
})

async function phosphorParity(label, reconstruct, fileFor) {
  bothPaints = 0
  const { checked, masked, worst } = await compareToUpstream(
    phosphor,
    (ir, name, style) => reconstruct(fileFor(style, name), PSIZE),
    { size: 64, tolerance: 8 },
  )
  assert.equal(checked, 1512 * 6)
  assert.equal(masked, 0)
  assert.equal(bothPaints, 0, 'no Phosphor shape has both fill and stroke')
  console.log(`# Phosphor ${label} parity vs the upstream SVG: ${checked} icons (${PSTYLES.join(', ')}), ${worst.length} differ at 64 px; worst ${JSON.stringify(worst.slice(0, 5))}`)
  assert.deepEqual(worst, [], 'every icon of every style, duotone included, renders exactly like the upstream SVG')
}

test('phosphor: VectorDrawables render like the upstream SVG (1512 x 6, duotone included)', async () => {
  await phosphorParity('VectorDrawable', vectorDrawableToSvg, pDrawable)
})

test('phosphor: Compose files render like the upstream SVG (1512 x 6, duotone included)', async () => {
  await phosphorParity('Compose', composeToSvg, pCompose)
})

test('phosphor duotone: no group overlaps, so nothing is rewritten; the 20% layer is one path painted under the primary', () => {
  const options = literalOptions(phosphor)
  let secondaryPaths = 0
  const without = []
  for (const name of phosphor.names) {
    const ir = phosphor.ir(name, 'duotone')
    assert.ok(ir.nodes.every((n) => n.tag !== 'g'), `${name}: a flat list of paths, no secondary group`)
    const r = resolveSecondaryOverlap(ir, options)
    assert.equal(r.rewritten, 0, `${name}: overlap groups rewritten`)
    assert.deepEqual(r.unresolved, [])
    const secondary = ir.nodes.filter((n) => n.secondary)
    assert.ok(secondary.length <= 1, `${name}: at most one secondary path`)
    if (secondary.length) {
      secondaryPaths += 1
      assert.equal(ir.nodes[0], secondary[0], `${name}: the secondary path is painted first, under the primary`)
      // one 20% path cannot paint over itself: its own overlap is filled once (and the SVG does the same)
      const xml = parseXml(pDrawable('duotone', name))
      assert.equal(xml.children[0].attrs['android:fillAlpha'], '0.2', `${name} first path is the 20% layer`)
      assert.equal(xml.children.filter((c) => c.attrs['android:fillAlpha']).length, 1)
    } else without.push(name)
  }
  assert.deepEqual(without, NO_SECONDARY, 'the two icons without a secondary layer are drawn opaque')
  assert.equal(secondaryPaths, 1510)
  for (const name of NO_SECONDARY) assert.ok(!pDrawable('duotone', name).includes('Alpha'), `${name} has no alpha`)
  // no other style has any alpha, group or stroke
  for (const style of ['thin', 'light', 'regular', 'bold', 'fill']) {
    for (const name of ['heart', 'shopping-cart', 'wifi-none']) {
      const xml = pDrawable(style, name)
      assert.ok(!xml.includes('Alpha') && !xml.includes('strokeColor') && !xml.includes('<group'), `${style}/${name}`)
      const kt = pCompose(style, name)
      assert.ok(!kt.includes('Alpha') && !kt.includes('stroke =') && !kt.includes('addGroup('), `${style}/${name} Kotlin`)
    }
  }
  const kt = pCompose('duotone', 'heart')
  assert.equal(kt.match(/fillAlpha = 0\.2f/g).length, 1)
  assert.ok(!kt.includes('addGroup('))
  assert.match(pDrawable('duotone', 'heart'), /android:fillAlpha="0.2"/)
})

test('phosphor: build scripts and licence files exist for every module (MIT, Phosphor Icons)', () => {
  const license = read(path.join(ROOT, 'LICENSE'))
  const notice = noticeText([phosphor])
  const modules = [P.regular.coreModule, ...PSTYLES.flatMap((s) => [P[s].drawableModule, P[s].composeModule])]
  assert.equal(modules.length, 13)
  for (const m of modules) {
    const script = read(path.join(ROOT, 'android', m, 'build.gradle.kts'))
    assert.ok(script.includes('id("iconkit.library")'), m)
    assert.equal(script.includes(`project(":${P.regular.coreModule}")`), m.includes('-compose-') && !m.endsWith('-core'), m)
    assert.equal(script.includes('api(libs.compose.lib.ui)'), m.includes('-compose-') && !m.endsWith('-core'), m)
    const base = path.join(P.regular.resourcesDir(m), config.mavenGroup, m)
    assert.deepEqual(listDir(base), ['LICENSE', 'NOTICE'])
    assert.equal(read(path.join(base, 'LICENSE')), license)
    assert.equal(read(path.join(base, 'NOTICE')), notice)
  }
  assert.match(notice, /MIT License/)
  assert.match(notice, /Phosphor Icons/)
  assert.ok(!/CC BY 4\.0|ISC License|Cole Bemis|Tailwind Labs/.test(notice), 'only the Phosphor licence in a Phosphor artifact')
  const verbatim = licenseTextOf(phosphor).split('\n').map((l) => (l ? `  ${l}` : l)).join('\n')
  assert.ok(notice.includes(verbatim), 'the LICENSE of the pinned @phosphor-icons/core package is inside the NOTICE, verbatim (indented)')
})

test('phosphor: the gallery index, packs list and catalog are generated for the pack', () => {
  const { indexDir, assetsDir } = sampleDirs(ROOT)
  for (const style of PSTYLES) {
    const index = indexSource(indexDir, `GalleryPhosphor${pascalCase(style)}Index.kt`)
    assert.ok(index.includes(`import ${P[style].drawableNamespace}.R\n`))
    assert.ok(index.includes(`import ${P[style].corePackage}.PhosphorIcons\n`))
    assert.ok(index.includes(`R.drawable.phosphor_heart_${style}`))
    assert.ok(index.includes(`composeCoordinate = "${config.mavenGroup}:phosphor-compose-${style}:${config.version}"`))
    assert.ok(index.includes(`drawableCoordinate = "${config.mavenGroup}:phosphor-drawable-${style}:${config.version}"`))
    assert.ok(index.includes('hasStyles = true') && index.includes(`duotone = ${style === 'duotone'}`))
    assert.ok(index.includes('designSize = 24,'))
    assert.ok(index.includes(`internal val galleryPhosphor${pascalCase(style)}: GalleryStyle`))
  }
  const packs = read(path.join(indexDir, 'GalleryPacks.kt'))
  assert.ok(packs.includes('styles = listOf(galleryPhosphorThin, galleryPhosphorLight, galleryPhosphorRegular, galleryPhosphorBold, galleryPhosphorFill, galleryPhosphorDuotone)'))
  const rows = read(path.join(assetsDir, 'phosphor-catalog.tsv')).trim().split('\n')
  assert.equal(rows.length, 1512)
  const renamed = phosphor.icons.find((i) => i.name === 'pulse')
  assert.ok(renamed.formerNames.includes('activity'), 'activity was renamed to pulse upstream')
  assert.ok(rows.find((r) => r.startsWith('pulse\t')).includes('activity'))
  assert.ok(!rows.some((r) => /(^|,|\t)\*(new|updated)\*/.test(r)), 'upstream *new* / *updated* markers are not search words')
})

test('phosphor: the sample names its screen styles for the pack and the hand-written screens use them', () => {
  const sample = read(path.join(ROOT, 'android', 'sample', 'build.gradle.kts'))
  assert.match(sample, /"phosphor" to listOf\("regular", "fill", "duotone"\)/)
  assert.ok(read(path.join(ROOT, 'android', 'sample', 'src', 'main', 'res', 'layout', 'activity_view.xml')).includes('@drawable/phosphor_heart_duotone'))
  assert.ok(read(path.join(ROOT, 'android', 'sample', 'src', 'minimal', 'kotlin', 'dev', 'iconkit', 'sample', 'minimal', 'MinimalActivity.kt')).includes('PhosphorIcons.Duotone.Heart'))
})


// =============================================================================
// Tabler: two styles, `outline` (5525 icons, stroke 2, round caps and joins) and `filled` (1056 icons: a partial style).
// A combination that does not exist has no drawable and no accessor, so a reference to it does not resolve.
// One icon (brand-parsinta) has an arc at constant opacity 0.5; 68 shapes are filled and stroked.
// =============================================================================

const T = Object.fromEntries(tabler.styles.map((s) => [s.id, androidLayout(ROOT, config, tabler, s.id)]))
const TSTYLES = ['outline', 'filled']
const TSIZE = { display: 24, viewBox: 24 }
const tDrawable = (style, name) => read(path.join(T[style].drawableDir, `${identifiers(tabler, name, style).android.drawable}.xml`))
const tCompose = (style, name) => read(path.join(T[style].composeDir, `${identifiers(tabler, name, style).android.composeName}.kt`))
const tMissing = tabler.names.filter((n) => !tabler.has(n, 'filled'))

test('tabler: modules, namespaces and the object come from the pack id', () => {
  assert.deepEqual(tabler.styles.map((s) => s.id), TSTYLES)
  assert.equal(T.outline.coreModule, 'tabler-compose-core')
  assert.equal(T.outline.coreObject, 'TablerIcons')
  assert.equal(T.outline.corePackage, `${config.mavenGroup}.tabler.compose`)
  for (const style of TSTYLES) {
    assert.equal(T[style].drawableModule, `tabler-drawable-${style}`)
    assert.equal(T[style].composeModule, `tabler-compose-${style}`)
    assert.equal(T[style].drawableNamespace, `${config.mavenGroup}.tabler.${style}`)
    assert.equal(T[style].composePackage, `${config.mavenGroup}.tabler.compose.${style}`)
    assert.deepEqual(identifiers(tabler, 'shopping-cart', style).android, { drawable: `tabler_shopping_cart_${style}`, composeObject: `TablerIcons.${pascalCase(style)}`, composeName: 'ShoppingCart' })
  }
})

test('tabler: file counts follow the coverage of each style, and the core object lists both styles', () => {
  assert.equal(tabler.names.length, 5525)
  assert.equal(tabler.namesIn('filled').length, 1056)
  assert.equal(listDir(T.outline.drawableDir).length, 5525, 'outline drawables')
  assert.equal(listDir(T.outline.composeDir).length, 5525, 'outline Kotlin files')
  assert.equal(listDir(T.filled.drawableDir).length, 1056, 'filled drawables')
  assert.equal(listDir(T.filled.composeDir).length, 1056, 'filled Kotlin files')
  const core = read(path.join(T.outline.coreDir, 'TablerIcons.kt'))
  for (const style of TSTYLES) assert.match(core, new RegExp(`object ${pascalCase(style)}\\b`))
  assert.deepEqual(listDir(T.outline.coreDir), ['TablerIcons.kt'])
  const kt = tCompose('outline', 'heart')
  assert.ok(kt.includes(`val ${T.outline.corePackage}.TablerIcons.Outline.Heart: androidx.compose.ui.graphics.vector.ImageVector`))
  assert.ok(kt.includes('name = "TablerIcons.Outline.Heart"'))
})

test('tabler: a missing combination has no drawable file and no Compose accessor (the reference does not resolve)', () => {
  assert.equal(tMissing.length, 5525 - 1056)
  const drawables = new Set(listDir(T.filled.drawableDir))
  const kotlin = new Set(listDir(T.filled.composeDir))
  assert.deepEqual([...drawables], tabler.namesIn('filled').map((n) => `${identifiers(tabler, n, 'filled').android.drawable}.xml`).sort())
  for (const n of tMissing) {
    assert.ok(!drawables.has(`${identifiers(tabler, n, 'filled').android.drawable}.xml`), `${n}: drawable in filled`)
    assert.ok(!kotlin.has(`${identifiers(tabler, n, 'filled').android.composeName}.kt`), `${n}: Kotlin file in filled`)
    // outline has it, with the accessor of the same name
    assert.ok(fs.existsSync(path.join(T.outline.drawableDir, `${identifiers(tabler, n, 'outline').android.drawable}.xml`)), `${n}: outline drawable`)
  }
  // no source of the filled module mentions an icon it does not have
  const text = [...kotlin].map((f) => read(path.join(T.filled.composeDir, f))).join('\n')
  assert.ok(!text.includes('TablerIcons.Filled.AB:') && !text.includes('"TablerIcons.Filled.AB"'))
  assert.ok(tabler.has('heart', 'filled') && drawables.has('tabler_heart_filled.xml') && kotlin.has('Heart.kt'))
  // the generated index of the sample knows the same: the filled index has no entry for an icon the style lacks
  const { indexDir } = sampleDirs(ROOT)
  const filledIndex = indexSource(indexDir, 'GalleryTablerFilledIndex.kt')
  assert.equal([...filledIndex.matchAll(/GalleryEntry\(/g)].length - 0, 1056 + 0, 'one entry per filled icon (the type name is not a call)')
  assert.ok(!filledIndex.includes('R.drawable.tabler_a_b_filled'))
})

test('tabler: the drawable and Compose size is 24 dp on the 24 grid, in every file of every style', () => {
  assert.deepEqual(TSTYLES.map((s) => tabler.sizeOf(s)), TSTYLES.map(() => TSIZE))
  for (const style of TSTYLES) {
    const sizes = new Set()
    for (const name of tabler.namesIn(style)) {
      const root = parseXml(tDrawable(style, name)).attrs
      sizes.add(`${root['android:width']} ${root['android:height']} ${root['android:viewportWidth']} ${root['android:viewportHeight']}`)
      const kt = tCompose(style, name)
      assert.ok(kt.includes('defaultWidth = androidx.compose.ui.unit.Dp(24f)') && kt.includes('defaultHeight = androidx.compose.ui.unit.Dp(24f)'), `${style}/${name} Compose size`)
      assert.ok(kt.includes('viewportWidth = 24f,') && kt.includes('viewportHeight = 24f,'), `${style}/${name} Compose viewport`)
    }
    assert.deepEqual([...sizes], ['24dp 24dp 24 24'], style)
  }
})

test('tabler: outline strokes are 2 wide with round caps and joins, filled has no stroke, in drawables and Compose', () => {
  for (const name of tabler.namesIn('outline')) {
    const root = parseXml(tDrawable('outline', name))
    for (const path of root.children.flatMap((c) => (c.tag === 'group' ? c.children.filter((x) => x.tag === 'path') : [c]))) {
      const a = path.attrs
      if (!a['android:strokeColor']) continue
      assert.equal(a['android:strokeWidth'], '2', `${name} stroke width`)
      assert.equal(a['android:strokeLineCap'], 'round', `${name} cap`)
      assert.equal(a['android:strokeLineJoin'], 'round', `${name} join`)
    }
    const kt = tCompose('outline', name)
    const widths = [...kt.matchAll(/strokeLineWidth = ([\d.]+)f/g)].map((m) => m[1])
    assert.ok(widths.every((w) => w === '2'), `${name} Compose width ${widths}`)
    assert.equal([...kt.matchAll(/strokeLineCap = [\w.]+Round/g)].length, widths.length, `${name} Compose caps`)
    assert.equal([...kt.matchAll(/strokeLineJoin = [\w.]+Round/g)].length, widths.length, `${name} Compose joins`)
  }
  for (const name of tabler.namesIn('filled')) {
    assert.ok(!/stroke/i.test(tDrawable('filled', name).replace(/<!--.*?-->/s, '')), `${name} drawable stroke`)
    assert.ok(!tCompose('filled', name).includes('stroke'), `${name} Compose stroke`)
  }
})

test('tabler: filled-and-stroked shapes keep both paints in both formats; the one constant opacity is carried', () => {
  let drawableBoth = 0
  let composeBoth = 0
  const alphaFiles = []
  for (const name of tabler.namesIn('outline')) {
    const xml = tDrawable('outline', name)
    for (const m of xml.matchAll(/<path\n([\s\S]*?)\/>/g)) if (m[1].includes('android:fillColor') && m[1].includes('android:strokeColor')) drawableBoth += 1
    const kt = tCompose('outline', name)
    for (const m of kt.matchAll(/addPath\(\n([\s\S]*?)\n {12}\)/g)) if (m[1].includes('fill = ') && m[1].includes('stroke = ')) composeBoth += 1
    if (/android:(fill|stroke)Alpha=/.test(xml) || /(fill|stroke)Alpha = /.test(kt)) alphaFiles.push(name)
  }
  assert.equal(drawableBoth, 68)
  assert.equal(composeBoth, 68)
  assert.deepEqual(alphaFiles, ['brand-parsinta'])
  const xml = tDrawable('outline', 'brand-parsinta')
  assert.equal([...xml.matchAll(/android:strokeAlpha="0.5"/g)].length, 1)
  assert.equal([...tCompose('outline', 'brand-parsinta').matchAll(/strokeAlpha = 0\.5f/g)].length, 1)
  for (const name of tabler.namesIn('filled')) assert.ok(!/android:(fill|stroke)Alpha=/.test(tDrawable('filled', name)) && !/(fill|stroke)Alpha = /.test(tCompose('filled', name)), name)
})

test('tabler: filled uses the even-odd fill rule where upstream does', async () => {
  assert.ok(tDrawable('filled', 'parking').includes('android:fillType="evenOdd"'))
  assert.ok(tCompose('filled', 'parking').includes('PathFillType.EvenOdd'))
})

async function tablerParity(label, reconstruct, fileFor) {
  bothPaints = 0
  const { checked, masked, worst } = await compareToUpstream(tabler, (ir, name, style) => reconstruct(fileFor(style, name), TSIZE), { size: 64, tolerance: 8 })
  assert.equal(checked, 5525 + 1056)
  assert.equal(masked, 0)
  assert.equal(bothPaints, 68, 'the filled-and-stroked shapes keep both paints')
  console.log(`# Tabler ${label} parity vs the upstream SVG: ${checked} icons (${TSTYLES.join(', ')}), ${worst.length} differ at 64 px; worst ${JSON.stringify(worst.slice(0, 5))}`)
  assert.deepEqual(worst, [], 'every icon of both styles renders exactly like the upstream SVG')
}

test('tabler: VectorDrawables render like the upstream SVG (5525 outline + 1056 filled)', async () => {
  await tablerParity('VectorDrawable', vectorDrawableToSvg, tDrawable)
})

test('tabler: Compose files render like the upstream SVG (5525 outline + 1056 filled)', async () => {
  await tablerParity('Compose', composeToSvg, tCompose)
})

test('tabler: build scripts and licence files exist for every module (MIT, Paweł Kuna)', () => {
  const license = read(path.join(ROOT, 'LICENSE'))
  const notice = noticeText([tabler])
  const modules = [T.outline.coreModule, ...TSTYLES.flatMap((s) => [T[s].drawableModule, T[s].composeModule])]
  assert.equal(modules.length, 5)
  for (const m of modules) {
    const script = read(path.join(ROOT, 'android', m, 'build.gradle.kts'))
    assert.ok(script.includes('id("iconkit.library")'), m)
    assert.equal(script.includes(`project(":${T.outline.coreModule}")`), m.includes('-compose-') && !m.endsWith('-core'), m)
    assert.equal(script.includes('api(libs.compose.lib.ui)'), m.includes('-compose-') && !m.endsWith('-core'), m)
    const base = path.join(T.outline.resourcesDir(m), config.mavenGroup, m)
    assert.deepEqual(listDir(base), ['LICENSE', 'NOTICE'])
    assert.equal(read(path.join(base, 'LICENSE')), license)
    assert.equal(read(path.join(base, 'NOTICE')), notice)
  }
  assert.match(notice, /MIT License/)
  assert.match(notice, /Tabler/)
  assert.ok(!/CC BY 4\.0|ISC License|Cole Bemis|Tailwind Labs|Phosphor Icons/.test(notice), 'only the Tabler licence in a Tabler artifact')
  const verbatim = licenseTextOf(tabler).split('\n').map((l) => (l ? `  ${l}` : l)).join('\n')
  assert.ok(notice.includes(verbatim), 'the LICENSE of the pinned @tabler/icons package is inside the NOTICE, verbatim (indented)')
})

test('tabler: the gallery index, packs list and catalog are generated for the pack', () => {
  const { indexDir, assetsDir } = sampleDirs(ROOT)
  for (const style of TSTYLES) {
    const index = indexSource(indexDir, `GalleryTabler${pascalCase(style)}Index.kt`)
    assert.ok(index.includes(`import ${T[style].drawableNamespace}.R\n`))
    assert.ok(index.includes(`import ${T[style].corePackage}.TablerIcons\n`))
    assert.ok(index.includes(`R.drawable.tabler_heart_${style}`))
    assert.ok(index.includes(`composeCoordinate = "${config.mavenGroup}:tabler-compose-${style}:${config.version}"`))
    assert.ok(index.includes(`drawableCoordinate = "${config.mavenGroup}:tabler-drawable-${style}:${config.version}"`))
    assert.ok(index.includes('hasStyles = true') && index.includes('duotone = false'))
    assert.ok(index.includes('designSize = 24,'))
    assert.ok(index.includes(`internal val galleryTabler${pascalCase(style)}: GalleryStyle`))
  }
  // 5525 entries do not fit one JVM class (constant pool limit): the index continues in extra files of the same package
  const outlineFiles = listDir(indexDir).filter((f) => /^GalleryTablerOutlineEntries(Part\d+)?\.kt$/.test(f))
  assert.deepEqual(outlineFiles, ['GalleryTablerOutlineEntries.kt', 'GalleryTablerOutlineEntriesPart1.kt'])
  assert.equal(outlineFiles.map((f) => [...read(path.join(indexDir, f)).matchAll(/^ {4}GalleryEntry\(/gm)].length).reduce((a, b) => a + b), 5525)
  assert.ok(read(path.join(indexDir, 'GalleryTablerOutlineEntries.kt')).includes('galleryTablerOutlinePart1()'))
  for (const f of listDir(indexDir).filter((f) => /^Gallery(Lucide|Solar\w*|Heroicons\w*|Phosphor\w*)(Index|Entries)/.test(f))) assert.ok(!/Part\d+\.kt$/.test(f), `${f}: a pack that fits one file stays in one file`)
  const packs = read(path.join(indexDir, 'GalleryPacks.kt'))
  assert.ok(packs.includes('styles = listOf(galleryTablerOutline, galleryTablerFilled)'))
  const rows = read(path.join(assetsDir, 'tabler-catalog.tsv')).trim().split('\n')
  assert.equal(rows.length, 5525)
  const renamed = tabler.icons.find((i) => i.name === 'code-asterisk')
  assert.ok(renamed.formerNames.includes('braces-asterix'), 'braces-asterix was renamed to code-asterisk upstream')
  assert.ok(rows.find((r) => r.startsWith('code-asterisk\t')).includes('braces-asterix'))
})

// ---- the generated gallery index is lazy -------------------------------------------------------------------------------
// A debug build pays for every class the process loads, so the gallery must build nothing for a pack or style that is not shown, and no class per icon.
// The shape that guarantees it: Gallery<Key>Index.kt holds metadata and a constant count only; the entries are in Gallery<Key>Entries[Part<N>].kt and are built
// by one function the style calls when it is first shown; an entry has no lambda (the ImageVector comes from a `when` over the position).
test('gallery index: lazy per pack and style (metadata and constant count in Index.kt, entries in separate files, no lambda per icon), and every file stays under the class-size limit', () => {
  const { indexDir } = sampleDirs(ROOT)
  const MAX_ROWS_PER_FILE = 3000
  const CHUNK = 250
  const packsConfigured = config.packs.map((id) => ({ solar: pack, lucide, heroicons, phosphor, tabler, bootstrap, material })[id])
  for (const pack of packsConfigured) {
    for (const style of pack.styles) {
      const single = pack.styles.length === 1
      const key = single ? pascalCase(pack.id) : `${pascalCase(pack.id)}${pascalCase(style.id)}`
      const rows = pack.namesIn(style.id).length
      const meta = read(path.join(indexDir, `Gallery${key}Index.kt`))
      // metadata only: nothing of an icon, nothing of the pack's R or Compose classes
      assert.ok(!meta.includes('GalleryEntry') && !meta.includes('R.drawable') && !/^import (?!dev\.iconkit\.sample\.gallery\.GalleryStyle$)/m.test(meta), `${key}: Index.kt is metadata only`)
      assert.ok(meta.includes(`    count = ${rows},`), `${key}: the count is a constant (${rows})`)
      assert.ok(meta.includes(`    entriesOf = ::gallery${key}Entries,`), `${key}: the entries are a function reference, built on first use`)
      assert.ok(!/entries = /.test(meta), `${key}: no eager entries`)
      // the entries: one or more files, no more rows per file than a class holds, no lambda per icon
      const files = listDir(indexDir).filter((f) => new RegExp(`^Gallery${key}Entries(Part\\d+)?\\.kt$`).test(f))
      assert.equal(files[0], `Gallery${key}Entries.kt`)
      assert.equal(files.length, Math.ceil(rows / MAX_ROWS_PER_FILE), `${key}: ${rows} rows in ${files.length} files`)
      let total = 0
      for (const f of files) {
        const text = read(path.join(indexDir, f))
        const n = [...text.matchAll(/^ {4}GalleryEntry\(/gm)].length
        assert.ok(n <= MAX_ROWS_PER_FILE, `${f}: ${n} rows in one class ("Class too large")`)
        total += n
        assert.ok(!/GalleryEntry\([^\n]*\{ /.test(text), `${f}: no lambda per entry`)
        assert.ok(/private val vectors = VectorSource \{ i ->/.test(text), `${f}: one VectorSource per file`)
        // the `when` over positions is split into functions that stay far below the 64 KB method limit
        for (const m of text.matchAll(/private fun (?:entries|vector)\d+\([^)]*\) = (?:listOf\(|when \(i\) \{)\n([\s\S]*?)\n(?:\)|\})\n/g)) assert.ok(m[1].split('\n').length <= CHUNK + 1, `${f}: a function has more than ${CHUNK} rows`)
        assert.ok(text.includes(`internal fun gallery${key}${f.endsWith('Entries.kt') ? 'Entries0' : `Part${f.match(/Part(\d+)/)[1]}`}(): List<GalleryEntry>`), f)
      }
      assert.equal(total, rows, `${key}: one entry per icon`)
      assert.ok(read(path.join(indexDir, `Gallery${key}Entries.kt`)).includes(`internal fun gallery${key}Entries(): List<GalleryEntry> = gallery${key}Entries0()`), `${key}: the entry point joins the files`)
    }
  }
  // nothing but the style's own Index.kt refers to the style's entries function, and the pack list builds no entries
  const packsKt = read(path.join(indexDir, 'GalleryPacks.kt'))
  assert.ok(!/Entries|GalleryEntry/.test(packsKt), 'GalleryPacks.kt lists metadata only')
  // the hand-written side: entries are lazy, the counts shown come from the constant
  const model = read(path.join(GALLERY_DIR, 'GalleryModel.kt'))
  assert.ok(model.includes('val entries: List<GalleryEntry> by lazy(entriesOf)') && model.includes('val count: Int'))
  assert.ok(!/class GalleryEntry\([^)]*\) -> /.test(model) && model.includes('fun interface VectorSource'), 'no lambda per entry')
  const screen = read(path.join(GALLERY_DIR, 'GalleryScreen.kt'))
  assert.ok(!/\.entries\.size/.test(screen), 'the UI counts come from GalleryStyle.count')
  assert.ok(screen.includes('pack.styles.maxOf { it.count }'))
})


// =============================================================================
// Bootstrap Icons: a single-style, fill-only pack drawn on a 16 grid and shown at 16 dp. 41 names start with a digit
// (the Kotlin accessor and file get one underscore: `0-circle` -> `BootstrapIcons._0Circle`, the resource stays
// `bootstrap_0_circle`); 701 icons have a `-fill` twin, which is an ordinary second icon; `opencollective` has a constant
// opacity 0.4 (the first FILLED shape with one); 387 files use the even-odd fill rule.
// =============================================================================

const B = androidLayout(ROOT, config, bootstrap, 'regular')
const bootstrapStems = fileStems(bootstrap.names)
const BSIZE = { display: 16, viewBox: 16 }
const bDrawable = (name) => read(path.join(B.drawableDir, `${identifiers(bootstrap, name).android.drawable}.xml`))
const bCompose = (name) => read(path.join(B.composeDir, `${bootstrapStems.get(name)}.kt`))
const DIGIT_NAMES = bootstrap.names.filter((n) => /^\d/.test(n))

test('bootstrap: layout is two modules, no core, no style in any name', () => {
  assert.equal(B.single, true)
  assert.equal(B.drawableModule, 'bootstrap-drawable')
  assert.equal(B.composeModule, 'bootstrap-compose')
  assert.equal(B.coreModule, null)
  assert.equal(B.drawableNamespace, `${config.mavenGroup}.bootstrap`)
  assert.equal(B.composePackage, `${config.mavenGroup}.bootstrap.compose`)
  assert.deepEqual(packNames(bootstrap, config).android, {
    drawableModule: 'bootstrap-drawable',
    composeModule: 'bootstrap-compose',
    drawableNamespace: `${config.mavenGroup}.bootstrap`,
    composePackage: `${config.mavenGroup}.bootstrap.compose`,
    composeObject: 'BootstrapIcons',
    drawablePrefix: 'bootstrap_',
  })
  for (const dir of fs.readdirSync(path.join(ROOT, 'android'))) assert.ok(!/^bootstrap-.*-(regular|core)$/.test(dir), dir)
  assert.deepEqual(identifiers(bootstrap, 'geo-alt').android, { drawable: 'bootstrap_geo_alt', composeObject: 'BootstrapIcons', composeName: 'GeoAlt' })
})

test('bootstrap: file counts, resource names and design size 16 in every file', () => {
  assert.equal(bootstrap.names.length, 2078)
  const drawables = listDir(B.drawableDir)
  assert.deepEqual(drawables, bootstrap.names.map((n) => `${identifiers(bootstrap, n).android.drawable}.xml`).sort())
  for (const d of drawables) assert.match(d, /^bootstrap_[a-z0-9_]+\.xml$/)
  const kotlin = listDir(B.composeDir)
  assert.equal(kotlin.length, 2078 + 1)
  assert.deepEqual(kotlin.filter((f) => f !== 'BootstrapIcons.kt'), bootstrap.names.map((n) => `${bootstrapStems.get(n)}.kt`).sort())
  assert.deepEqual(bootstrap.sizeOf('regular'), { viewBox: 16, display: 16 })
  for (const name of ['heart', 'heart-fill', '0-circle', '123', 'opencollective']) {
    const xml = bDrawable(name)
    assert.ok(xml.includes('android:width="16dp"') && xml.includes('android:height="16dp"') && xml.includes('android:viewportWidth="16"') && xml.includes('android:viewportHeight="16"'), name)
    const kt = bCompose(name)
    assert.ok(kt.includes('defaultWidth = androidx.compose.ui.unit.Dp(16f)') && kt.includes('viewportWidth = 16f,'), name)
  }
})

test('bootstrap: a name that starts with a digit gets one underscore in Kotlin and JVM names, none in the resource', () => {
  assert.equal(DIGIT_NAMES.length, 41)
  const ids = identifiers(bootstrap, '0-circle').android
  assert.deepEqual(ids, { drawable: 'bootstrap_0_circle', composeObject: 'BootstrapIcons', composeName: '_0Circle' })
  assert.equal(identifiers(bootstrap, '1-square-fill').android.composeName, '_1SquareFill')
  assert.equal(identifiers(bootstrap, '123').android.composeName, '_123')
  assert.equal(bootstrapStems.get('0-circle'), '_0Circle')
  const kt = bCompose('0-circle')
  assert.ok(kt.includes(`val ${B.corePackage}.BootstrapIcons._0Circle: androidx.compose.ui.graphics.vector.ImageVector`))
  assert.ok(kt.includes('name = "BootstrapIcons._0Circle"'))
  assert.ok(fs.existsSync(path.join(B.drawableDir, 'bootstrap_0_circle.xml')))
  assert.ok(bCompose('123').includes('BootstrapIcons._123:'))
  // every generated Kotlin name and file stem is a valid identifier that does not start with a digit; the JVM file class too
  const classes = new Set()
  for (const f of listDir(B.composeDir)) {
    const stem = f.slice(0, -3)
    assert.match(stem, /^[A-Za-z_][A-Za-z0-9_]*$/, f)
    const text = read(path.join(B.composeDir, f))
    const jvm = /^@file:JvmName\("([^"]+)"\)$/m.exec(text)?.[1] ?? `${stem}Kt`
    assert.match(jvm, /^[A-Za-z_][A-Za-z0-9_]*$/, f)
    assert.ok(!classes.has(jvm.toLowerCase()), `${jvm} collides`)
    classes.add(jvm.toLowerCase())
  }
  for (const d of listDir(B.drawableDir)) assert.match(d, /^[a-z]/, `${d}: an Android resource name does not start with a digit`)
})

test('bootstrap: Compose files use the object of the same package; the object is generated', () => {
  const kt = bCompose('heart')
  assert.ok(kt.includes(`package ${B.composePackage}\n`))
  assert.ok(!/^import /m.test(kt))
  assert.ok(kt.includes(`val ${B.corePackage}.BootstrapIcons.Heart: androidx.compose.ui.graphics.vector.ImageVector`))
  assert.ok(bCompose('heart-fill').includes('BootstrapIcons.HeartFill:'))
  const core = read(path.join(B.composeDir, 'BootstrapIcons.kt'))
  assert.match(core, /^object BootstrapIcons$/m)
  assert.match(kt.split('\n')[0], new RegExp(`^// Generated by tools/emit/android.mjs \\(bootstrap ${bootstrap.meta.source.version}, package version ${config.version}\\)`))
})

test('bootstrap: build scripts and licence files exist for both modules (MIT, The Bootstrap Authors)', () => {
  const drawable = read(path.join(ROOT, 'android', 'bootstrap-drawable', 'build.gradle.kts'))
  const compose = read(path.join(ROOT, 'android', 'bootstrap-compose', 'build.gradle.kts'))
  assert.ok(drawable.includes('id("iconkit.library")') && compose.includes('id("iconkit.library")'))
  assert.ok(!/project\(/.test(compose) && !drawable.includes('compose'))
  assert.ok(compose.includes('api(libs.compose.lib.ui)'))
  const license = read(path.join(ROOT, 'LICENSE'))
  const notice = noticeText([bootstrap])
  for (const module of [B.drawableModule, B.composeModule]) {
    const dir = B.resourcesDir(module)
    assert.deepEqual(listDir(dir), [config.mavenGroup])
    const base = path.join(dir, config.mavenGroup, module)
    assert.deepEqual(listDir(base), ['LICENSE', 'NOTICE'])
    assert.equal(read(path.join(base, 'LICENSE')), license)
    assert.equal(read(path.join(base, 'NOTICE')), notice)
  }
  assert.match(notice, /Bootstrap Authors/)
  assert.match(notice, /MIT License/)
  assert.ok(notice.includes(licenseTextOf(bootstrap).split('\n').map((l) => (l ? `  ${l}` : l)).join('\n')), 'the LICENSE of the pinned package is inside the NOTICE, verbatim (indented)')
})

test('bootstrap: fill-only output, a constant opacity on one icon only, even-odd where upstream has it', () => {
  const alphaFiles = []
  let evenOddDrawables = 0
  let evenOddCompose = 0
  for (const name of bootstrap.names) {
    const xml = bDrawable(name)
    const kt = bCompose(name)
    assert.ok(!/stroke/i.test(xml.replace(/<!--.*?-->/s, '')) && !kt.includes('stroke'), `${name}: no stroke`)
    assert.ok(!kt.includes('addGroup('), `${name}: no group`)
    if (/android:fillAlpha=/.test(xml) || /fillAlpha = /.test(kt)) alphaFiles.push(name)
    if (xml.includes('android:fillType="evenOdd"')) evenOddDrawables += 1
    if (kt.includes('PathFillType.EvenOdd')) evenOddCompose += 1
  }
  assert.deepEqual(alphaFiles, ['opencollective'])
  assert.equal([...bDrawable('opencollective').matchAll(/android:fillAlpha="0\.4"/g)].length, 1)
  assert.equal([...bCompose('opencollective').matchAll(/fillAlpha = 0\.4f/g)].length, 1)
  const withEvenOdd = bootstrap.names.filter((n) => bootstrap.readSvg(n, 'regular').includes('fill-rule="evenodd"'))
  assert.equal(evenOddDrawables, withEvenOdd.length)
  assert.equal(evenOddCompose, withEvenOdd.length)
  assert.ok(withEvenOdd.length > 300)
})

test('bootstrap: an outline icon and its -fill twin are two separate drawables and accessors', async () => {
  assert.equal(bootstrap.fillTwinOf('heart'), 'heart-fill')
  for (const [outline, filled] of bootstrap.twinPairs.slice(0, 50)) {
    assert.notEqual(bDrawable(outline), bDrawable(filled), `${outline} and ${filled} differ`)
    assert.ok(fs.existsSync(path.join(B.drawableDir, `${identifiers(bootstrap, filled).android.drawable}.xml`)))
  }
  assert.ok(!bootstrap.names.includes('person-lines'), 'person-lines-fill has no twin')
})

async function bootstrapParity(label, reconstruct, fileFor) {
  const options = literalOptions(bootstrap)
  const asPaths = []
  const { checked, masked, worst } = await compareToUpstream(
    bootstrap,
    (ir, name) => {
      const svg = reconstruct(fileFor(name), BSIZE)
      if (compareAlpha(render(irToSvg(pathOnly(ir), options)), render(svg)).count > 0) asPaths.push(name)
      return svg
    },
    { size: 64, tolerance: 8 },
  )
  assert.equal(checked, 2078)
  assert.equal(masked, 0)
  console.log(`# Bootstrap ${label} parity vs the upstream SVG: ${checked} icons, ${worst.length} differ at 64 px; worst ${JSON.stringify(worst.slice(0, 5))}`)
  assert.deepEqual(asPaths, [], 'differs from the IR with the same shapes as paths: a mapping error')
  assert.deepEqual(worst, [], 'every icon renders exactly like the upstream SVG')
}

test('bootstrap: VectorDrawables render like the upstream SVG (all 2078 icons)', async () => {
  await bootstrapParity('VectorDrawable', vectorDrawableToSvg, bDrawable)
})

test('bootstrap: Compose files render like the upstream SVG (all 2078 icons)', async () => {
  await bootstrapParity('Compose', composeToSvg, bCompose)
})

test('bootstrap: the gallery index and catalog are generated for the pack', () => {
  const { indexDir, assetsDir } = sampleDirs(ROOT)
  const index = indexSource(indexDir, 'GalleryBootstrapIndex.kt')
  assert.ok(index.includes(`import ${B.drawableNamespace}.R\n`))
  assert.ok(index.includes(`import ${B.composePackage}.BootstrapIcons\n`))
  assert.ok(index.includes('R.drawable.bootstrap_0_circle'))
  assert.ok(index.includes(`import ${B.composePackage}._0Circle as i_0_circle`))
  assert.ok(index.includes(`composeCoordinate = "${config.mavenGroup}:bootstrap-compose:${config.version}"`))
  assert.ok(index.includes(`drawableCoordinate = "${config.mavenGroup}:bootstrap-drawable:${config.version}"`))
  assert.ok(index.includes('hasStyles = false') && index.includes('designSize = 16,') && index.includes('drawablePrefix = "bootstrap_"'))
  assert.ok(index.includes('internal val galleryBootstrap: GalleryStyle'))
  const packs = read(path.join(indexDir, 'GalleryPacks.kt'))
  assert.ok(packs.includes('styles = listOf(galleryBootstrap)'))
  assert.match(packs, /id = "tabler"[\s\S]*id = "bootstrap"/, 'packs in configuration order')
  const rows = read(path.join(assetsDir, 'bootstrap-catalog.tsv')).trim().split('\n')
  assert.equal(rows.length, 2078)
  const former = bootstrap.icons.find((i) => i.formerNames.length)
  assert.ok(rows.find((r) => r.startsWith(`${former.name}\t`)).includes(former.formerNames[0]))
})

test('bootstrap: the hand-written sample screens use the pack, including a digit-leading icon and a -fill twin', () => {
  const sampleDir = path.join(ROOT, 'android', 'sample', 'src')
  const layout = read(path.join(sampleDir, 'main', 'res', 'layout', 'activity_view.xml'))
  for (const d of ['bootstrap_heart', 'bootstrap_heart_fill', 'bootstrap_0_circle', 'bootstrap_1_square_fill']) {
    assert.ok(layout.includes(`@drawable/${d}"`), d)
    assert.ok(fs.existsSync(path.join(B.drawableDir, `${d}.xml`)), `${d} exists`)
  }
  const minimal = read(path.join(sampleDir, 'minimal', 'kotlin', 'dev', 'iconkit', 'sample', 'minimal', 'MinimalActivity.kt'))
  assert.ok(minimal.includes('BootstrapIcons._0Circle') && minimal.includes('BootstrapIcons.HeartFill') && minimal.includes('import dev.iconkit.bootstrap.compose._0Circle'))
})

// =============================================================================
// Material Symbols: six full-coverage fill styles (outlined, outlined-fill, rounded, rounded-fill, sharp, sharp-fill) of 3,945 icons,
// drawn on a 960 grid whose viewBox starts at 0 -960 and shown at 24 dp. A VectorDrawable or ImageVector viewport starts at 0,0 and
// coordinates are never rewritten, so every path sits inside one group translated by the negated origin (translateY="960" /
// translationY = 960f). 67 names start with a digit; `format-color-fill` is the one name that ends in -fill (a style is never inferred
// from a suffix). The files have no paint attribute: the adapter reads that as "filled with the tint colour".
// =============================================================================

const MSTYLES = ['outlined', 'outlined-fill', 'rounded', 'rounded-fill', 'sharp', 'sharp-fill']
const M = Object.fromEntries(material.styles.map((s) => [s.id, androidLayout(ROOT, config, material, s.id)]))
const MSIZE = { display: 24, viewBox: 960 }
const materialStems = fileStems(material.names)
const mDrawable = (style, name) => read(path.join(M[style].drawableDir, `${identifiers(material, name, style).android.drawable}.xml`))
const mCompose = (style, name) => read(path.join(M[style].composeDir, `${materialStems.get(name)}.kt`))
const MATERIAL_DIGITS = material.names.filter((n) => /^\d/.test(n))
const noComments = (xml) => xml.replace(/<!--.*?-->/s, '')

test('material: modules, namespaces and the object come from the pack id and the identifier stems', () => {
  assert.deepEqual(material.styles.map((s) => s.id), MSTYLES)
  assert.equal(M.outlined.coreModule, 'material-compose-core')
  assert.equal(M.outlined.coreObject, 'MaterialSymbols')
  assert.equal(M.outlined.corePackage, `${config.mavenGroup}.material.compose`)
  for (const style of MSTYLES) {
    assert.equal(M[style].drawableModule, `material-drawable-${style}`)
    assert.equal(M[style].composeModule, `material-compose-${style}`)
    assert.equal(M[style].drawableNamespace, `${config.mavenGroup}.material.${flat(style)}`)
    assert.equal(M[style].composePackage, `${config.mavenGroup}.material.compose.${flat(style)}`)
  }
  assert.deepEqual(identifiers(material, 'home', 'outlined-fill').android, { drawable: 'material_home_outlined_fill', composeObject: 'MaterialSymbols.OutlinedFill', composeName: 'Home' })
  assert.deepEqual(identifiers(material, '3d-rotation', 'outlined').android, { drawable: 'material_3d_rotation_outlined', composeObject: 'MaterialSymbols.Outlined', composeName: '_3dRotation' })
  assert.deepEqual(identifiers(material, '10k', 'sharp-fill').android, { drawable: 'material_10k_sharp_fill', composeObject: 'MaterialSymbols.SharpFill', composeName: '_10k' })
  assert.deepEqual(identifiers(material, '123', 'rounded').android, { drawable: 'material_123_rounded', composeObject: 'MaterialSymbols.Rounded', composeName: '_123' })
  assert.equal(identifiers(material, 'format-color-fill', 'sharp-fill').android.drawable, 'material_format_color_fill_sharp_fill')
  assert.equal(packLevelNames(material, config).android.composeObject, 'MaterialSymbols')
})

test('material: file counts, the core object and the Compose accessor', () => {
  assert.equal(material.names.length, 3945)
  for (const style of MSTYLES) {
    assert.equal(listDir(M[style].drawableDir).length, 3945, `${style} drawables`)
    assert.equal(listDir(M[style].composeDir).length, 3945, `${style} Kotlin files`)
  }
  const core = read(path.join(M.outlined.coreDir, 'MaterialSymbols.kt'))
  for (const style of MSTYLES) assert.match(core, new RegExp(`object ${pascalCase(style)}\\b`))
  assert.deepEqual(listDir(M.outlined.coreDir), ['MaterialSymbols.kt'])
  const kt = mCompose('outlined-fill', 'home')
  assert.ok(kt.startsWith(`// Generated by tools/emit/android.mjs (material ${material.meta.source.version}, package version ${config.version}`))
  assert.ok(kt.includes('package dev.iconkit.material.compose.outlinedfill\n'))
  assert.ok(kt.includes(`val ${M['outlined-fill'].corePackage}.MaterialSymbols.OutlinedFill.Home: androidx.compose.ui.graphics.vector.ImageVector`))
  assert.ok(kt.includes('name = "MaterialSymbols.OutlinedFill.Home"'))
  // every drawable name of the 23,670 is unique (no style is inferred from a suffix; `-fill` is a style and format-color-fill an icon)
  const all = new Set(MSTYLES.flatMap((style) => material.names.map((n) => identifiers(material, n, style).android.drawable)))
  assert.equal(all.size, 3945 * 6)
  for (const d of all) assert.match(d, /^material_[a-z0-9_]+$/)
})

test('material: a name that starts with a digit gets one underscore in Kotlin and JVM names, none in the resource', () => {
  assert.equal(MATERIAL_DIGITS.length, 67)
  for (const n of ['3d-rotation', '10k', '123', '360']) assert.ok(MATERIAL_DIGITS.includes(n), n)
  for (const name of MATERIAL_DIGITS) {
    const ids = identifiers(material, name, 'outlined').android
    assert.match(ids.composeName, /^_\d/, name)
    assert.equal(materialStems.get(name), ids.composeName, `${name}: the Kotlin file stem is the accessor (no case clash in Material)`)
    assert.match(ids.drawable, /^material_\d/, name)
    for (const style of MSTYLES) {
      assert.ok(fs.existsSync(path.join(M[style].drawableDir, `${identifiers(material, name, style).android.drawable}.xml`)), `${style}/${name} drawable`)
      assert.ok(fs.existsSync(path.join(M[style].composeDir, `${ids.composeName}.kt`)), `${style}/${name} Kotlin`)
    }
  }
  const kt = mCompose('outlined', '3d-rotation')
  assert.ok(kt.includes('val dev.iconkit.material.compose.MaterialSymbols.Outlined._3dRotation: androidx.compose.ui.graphics.vector.ImageVector'))
  assert.ok(kt.includes('private var __3dRotation:'), 'the cache field is valid and distinct')
  assert.ok(fs.existsSync(path.join(M.outlined.composeDir, '_3dRotation.kt')))
  // no resource, class or file name of the pack begins with a digit
  for (const style of MSTYLES) {
    for (const f of [...listDir(M[style].drawableDir), ...listDir(M[style].composeDir)]) assert.ok(!/^\d/.test(f), `${style}/${f}`)
  }
})

test('material: the drawable and Compose size is 24 dp, the viewport is the 960 grid and the path sits in one group translated by the negated origin, in every file of every style', () => {
  assert.deepEqual(MSTYLES.map((s) => material.sizeOf(s)), MSTYLES.map(() => ({ viewBox: 960, display: 24 })))
  assert.deepEqual(MSTYLES.map((s) => material.originOf(s)), MSTYLES.map(() => ({ x: 0, y: -960 })))
  for (const style of MSTYLES) {
    const sizes = new Set()
    for (const name of material.names) {
      const xml = mDrawable(style, name)
      const root = parseXml(xml)
      sizes.add(`${root.attrs['android:width']} ${root.attrs['android:height']} ${root.attrs['android:viewportWidth']} ${root.attrs['android:viewportHeight']}`)
      assert.equal(root.children.length, 1, `${style}/${name}: the vector holds one group`)
      const group = root.children[0]
      assert.equal(group.tag, 'group', `${style}/${name}`)
      assert.deepEqual(group.attrs, { 'android:translateX': '0', 'android:translateY': '960' }, `${style}/${name}: translated by the negated origin`)
      assert.deepEqual(group.children.map((c) => c.tag), ['path'], `${style}/${name}: one path in the group`)
      const kt = mCompose(style, name)
      assert.ok(kt.includes('defaultWidth = androidx.compose.ui.unit.Dp(24f)') && kt.includes('defaultHeight = androidx.compose.ui.unit.Dp(24f)'), `${style}/${name} Compose size`)
      assert.ok(kt.includes('viewportWidth = 960f,') && kt.includes('viewportHeight = 960f,'), `${style}/${name} Compose viewport`)
      assert.equal([...kt.matchAll(/addGroup\(translationX = 0f, translationY = 960f\)/g)].length, 1, `${style}/${name}: one translated group`)
      assert.equal([...kt.matchAll(/clearGroup\(\)/g)].length, 1, `${style}/${name}: the group is closed`)
    }
    assert.deepEqual([...sizes], ['24dp 24dp 960 960'], style)
  }
})

test('material: the group translation comes from the viewBox origin (no origin, no group; any origin is negated); coordinates are never rewritten', () => {
  const header = 'header'
  const ir = (origin) => ({ pack: 'material', name: 'x', style: 'outlined', size: 960, display: 24, ...(origin ? { origin } : {}), nodes: [{ tag: 'path', d: 'M10-20h5v5Z', fill: true, stroke: false, secondary: false }] })
  const target = { composePackage: 'p', corePackage: 'p', coreObject: 'O', objectName: 'O.S', accessor: 'X', header }
  const none = vectorDrawable(ir(null), material, header)
  assert.ok(!none.includes('<group') && none.includes('android:pathData="M10-20h5v5Z"'))
  assert.ok(!composeFile(ir(null), material, target).includes('addGroup('))
  const shifted = vectorDrawable(ir({ x: 12, y: -960 }), material, header)
  assert.ok(shifted.includes('<group android:translateX="-12" android:translateY="960">'), shifted)
  assert.ok(shifted.includes('android:pathData="M10-20h5v5Z"'), 'the path data is the source text')
  assert.ok(composeFile(ir({ x: 12, y: -960 }), material, target).includes('addGroup(translationX = -12f, translationY = 960f)'))
  // an origin of 0 0 given explicitly behaves like none
  assert.ok(!vectorDrawable(ir({ x: 0, y: 0 }), material, header).includes('<group'))
  // the group wraps clipped shapes too (the clip path is in source coordinates)
  const clipped = { ...ir(null), origin: { x: 0, y: -960 }, nodes: [{ tag: 'path', d: 'M0-960h10v10Z', fill: true, stroke: false, secondary: false, clip: 'M0-960h960v960H0Z' }] }
  const xml = parseXml(vectorDrawable(clipped, material, header))
  assert.equal(xml.children[0].tag, 'group')
  assert.deepEqual(xml.children[0].children.map((c) => c.tag), ['group'])
  assert.deepEqual(xml.children[0].children[0].children.map((c) => c.tag), ['clip-path', 'path'])
})

test('material: fill-only output with the one fill paint, no stroke, no alpha, no clip, no rotation, no second group', () => {
  const evenOdd = []
  for (const style of MSTYLES) {
    for (const name of material.names) {
      const xml = noComments(mDrawable(style, name))
      const kt = mCompose(style, name)
      // (an icon may be called sort-by-alpha: only attributes and builder arguments are looked at, never names)
      assert.ok(!/android:(stroke|fillAlpha|rotation|pivot)|<clip-path/.test(xml), `${style}/${name} drawable`)
      assert.ok(!/\b(stroke\w* =|fillAlpha =|clipPathData =|rotate =|pivotX =)/.test(kt), `${style}/${name} Compose`)
      assert.equal([...xml.matchAll(/<group\b/g)].length, 1, `${style}/${name}: one group`)
      assert.equal([...xml.matchAll(/<path\b/g)].length, 1, `${style}/${name}: one path`)
      assert.ok(xml.includes('android:fillColor="#FF000000"'), `${style}/${name}`)
      if (xml.includes('android:fillType="evenOdd"')) evenOdd.push(`${style}/${name}`)
    }
  }
  const upstream = []
  for (const style of MSTYLES) for (const name of material.names) if (material.readSvg(name, style).includes('fill-rule="evenodd"')) upstream.push(`${style}/${name}`)
  assert.deepEqual(evenOdd, upstream, 'the even-odd rule reaches the drawable exactly where upstream has it (none in the current source)')
})

test('material: the source files have no paint, so the generated paint is the tint colour: black at full alpha', async () => {
  const xml = noComments(mDrawable('outlined', 'home'))
  assert.ok(xml.includes('android:fillColor="#FF000000"') && !xml.includes('fillAlpha'))
  assert.ok(!material.readSvg('home', 'outlined').includes('fill='), 'upstream really has no fill attribute')
  assert.ok(mCompose('outlined', 'home').includes('fill = androidx.compose.ui.graphics.SolidColor(androidx.compose.ui.graphics.Color.Black)'))
})

async function materialParity(label, reconstruct, fileFor) {
  bothPaints = 0
  const asPaths = []
  const { checked, masked, worst } = await compareToUpstream(
    material,
    (ir, name, style) => reconstruct(fileFor(style, name), MSIZE),
    { size: 48, tolerance: 8 },
  )
  assert.equal(checked, 3945 * 6)
  assert.equal(masked, 0)
  assert.equal(bothPaints, 0, 'no Material shape has both fill and stroke')
  assert.deepEqual(asPaths, [])
  console.log(`# Material ${label} parity vs the upstream SVG: ${checked} icons (${MSTYLES.join(', ')}), ${worst.length} differ at 48 px; worst ${JSON.stringify(worst.slice(0, 5))}`)
  assert.deepEqual(worst, [], 'every icon of every style renders exactly like the upstream SVG (the translation puts the path where the viewBox origin does)')
}

test('material: VectorDrawables render like the upstream SVG (3945 x 6)', async () => {
  await materialParity('VectorDrawable', vectorDrawableToSvg, mDrawable)
})

test('material: Compose files render like the upstream SVG (3945 x 6)', async () => {
  await materialParity('Compose', composeToSvg, mCompose)
})

test('material: a translation that is wrong by one unit is caught by the parity render (the harness does see the origin)', () => {
  const xml = mDrawable('outlined', 'home')
  const broken = xml.replace('android:translateY="960"', 'android:translateY="959"')
  assert.notEqual(broken, xml)
  const upstream = render(material.readSvg('home', 'outlined'), 48)
  assert.equal(compareAlpha(upstream, render(vectorDrawableToSvg(xml, MSIZE), 48)).count, 0)
  assert.ok(compareAlpha(upstream, render(vectorDrawableToSvg(broken, MSIZE), 48)).count > 0)
  const noGroup = xml.replace(/<group[^>]*>/, '<group>')
  assert.ok(compareAlpha(upstream, render(vectorDrawableToSvg(noGroup, MSIZE), 48)).count > 0, 'without the translation the icon is drawn above the viewport')
})

test('material: build scripts and licence files exist for every module (Apache-2.0, Google, packaged by marella)', () => {
  const license = read(path.join(ROOT, 'LICENSE'))
  const notice = noticeText([material])
  const modules = [M.outlined.coreModule, ...MSTYLES.flatMap((s) => [M[s].drawableModule, M[s].composeModule])]
  assert.equal(modules.length, 13)
  for (const module of modules) {
    const script = read(path.join(ROOT, 'android', module, 'build.gradle.kts'))
    assert.ok(script.includes('id("iconkit.library")'), module)
    assert.equal(script.includes('api(libs.compose.lib.ui)'), module.includes('-compose-') && !module.endsWith('-core'), module)
    assert.equal(script.includes(`project(":${M.outlined.coreModule}")`), module.includes('-compose-') && !module.endsWith('-core'), module)
    const dir = M.outlined.resourcesDir(module)
    assert.deepEqual(listDir(dir), [config.mavenGroup])
    const base = path.join(dir, config.mavenGroup, module)
    assert.deepEqual(listDir(base), ['LICENSE', 'NOTICE'])
    assert.equal(read(path.join(base, 'LICENSE')), license)
    assert.equal(read(path.join(base, 'NOTICE')), notice)
  }
  assert.match(notice, /Apache License/)
  assert.match(notice, /Google/)
  assert.match(notice, /marella/)
  assert.ok(notice.includes('not the variable font'), 'the NOTICE says this is the icon set drawn as static vectors')
  assert.ok(notice.includes(licenseTextOf(material).split('\n').map((l) => (l ? `  ${l}` : l)).join('\n')), 'the LICENSE of the pinned package is inside the NOTICE, verbatim (indented)')
})

test('material: there are no former names (the package has no rename history), so none can reach an identifier', () => {
  assert.deepEqual([...new Set(material.icons.flatMap((i) => i.formerNames))], [])
  assert.match(material.meta.formerNamesNote, /no rename history/)
})

test('material: the gallery index and catalog are generated for the pack, six styles, two entries files each', () => {
  const { indexDir, assetsDir } = sampleDirs(ROOT)
  for (const style of MSTYLES) {
    const key = `Material${pascalCase(style)}`
    const index = indexSource(indexDir, `Gallery${key}Index.kt`)
    assert.ok(index.includes(`import ${M[style].drawableNamespace}.R\n`))
    assert.ok(index.includes(`import ${M[style].corePackage}.MaterialSymbols\n`))
    assert.ok(index.includes(`R.drawable.material_home_${style.replaceAll('-', '_')}`))
    assert.ok(index.includes(`import ${M[style].composePackage}._3dRotation as i_3d_rotation`))
    assert.ok(index.includes(`composeCoordinate = "${config.mavenGroup}:material-compose-${style}:${config.version}"`))
    assert.ok(index.includes(`drawableCoordinate = "${config.mavenGroup}:material-drawable-${style}:${config.version}"`))
    assert.ok(index.includes('hasStyles = true') && index.includes('duotone = false') && index.includes('designSize = 24,') && index.includes('drawablePrefix = "material_"'))
    assert.ok(index.includes(`internal val gallery${key}: GalleryStyle`))
    // 3,945 rows do not fit one JVM class: the index continues in a second file of the same package
    assert.deepEqual(listDir(indexDir).filter((f) => new RegExp(`^Gallery${key}Entries(Part\\d+)?\\.kt$`).test(f)), [`Gallery${key}Entries.kt`, `Gallery${key}EntriesPart1.kt`])
  }
  const packs = read(path.join(indexDir, 'GalleryPacks.kt'))
  assert.ok(packs.includes('styles = listOf(galleryMaterialOutlined, galleryMaterialOutlinedFill, galleryMaterialRounded, galleryMaterialRoundedFill, galleryMaterialSharp, galleryMaterialSharpFill)'))
  assert.match(packs, /id = "bootstrap"[\s\S]*id = "material"/, 'packs in configuration order')
  const rows = read(path.join(assetsDir, 'material-catalog.tsv')).trim().split('\n')
  assert.equal(rows.length, 3945)
  assert.ok(rows.find((r) => r.startsWith('3d-rotation\t')))
})

test('material: the sample builds against a per-pack style list, the View screen and the minimal flavor use outlined, outlined-fill and a digit-leading icon', () => {
  const build = read(path.join(ROOT, 'android', 'sample', 'build.gradle.kts'))
  assert.match(build, /"material" to listOf\("outlined", "outlined-fill"\)/)
  const sampleDir = path.join(ROOT, 'android', 'sample', 'src')
  const layout = read(path.join(sampleDir, 'main', 'res', 'layout', 'activity_view.xml'))
  for (const d of ['material_home_outlined', 'material_home_outlined_fill', 'material_3d_rotation_outlined']) {
    assert.ok(layout.includes(`@drawable/${d}"`), d)
    assert.ok(fs.existsSync(path.join(M[d.endsWith('_fill') ? 'outlined-fill' : 'outlined'].drawableDir, `${d}.xml`)), `${d} exists`)
  }
  assert.ok(fs.existsSync(path.join(M['outlined-fill'].drawableDir, 'material_favorite_outlined_fill.xml')))
  const minimal = read(path.join(sampleDir, 'minimal', 'kotlin', 'dev', 'iconkit', 'sample', 'minimal', 'MinimalActivity.kt'))
  assert.ok(minimal.includes('MaterialSymbols.Outlined._3dRotation') && minimal.includes('MaterialSymbols.OutlinedFill.Favorite') && minimal.includes('import dev.iconkit.material.compose.outlined._3dRotation'))
  assert.ok(!minimal.includes('material.compose.rounded') && !minimal.includes('material.compose.sharp'), 'the minimal flavor names only the styles it shows, so the rest can be shrunk')
})
