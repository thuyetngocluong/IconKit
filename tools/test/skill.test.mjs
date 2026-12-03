// Skill tests: generated catalog and CLI (skills/icon-kit) against the foundation.
// Run with: node --test tools/test/skill.test.mjs

import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import * as fsx from '../lib/fsx.mjs'
import * as ir from '../lib/ir.mjs'
import * as naming from '../lib/naming.mjs'
import { ROOT, loadConfig, loadPack } from '../lib/pack.mjs'
import * as svg from '../lib/svg.mjs'
import { consumerCommand } from './helpers/consumer.mjs'
import { tempDir, tempDirForProcess } from './helpers/tmp.mjs'

const config = loadConfig()
const packs = []
for (const id of config.packs) packs.push(await loadPack(id))
const solar = packs.find((p) => p.id === 'solar')

// Every scratch directory of this file lives under one root that is removed when the process exits (pass or fail); each helper also removes its own
// directory as soon as it is done. The slow opt-in compile checks use tempDir(t, ...) instead: their directory is removed when that test ends.
const SCRATCH = tempDirForProcess('iconkit-skill-')
let scratchCount = 0
const scratch = (prefix) => {
  const dir = path.join(SCRATCH, `${prefix}${scratchCount++}`)
  fs.mkdirSync(dir)
  return dir
}

const SKILL = path.join(ROOT, 'skills', config.skillName)
const CLI = path.join(SKILL, 'scripts', 'icons.mjs')
const lib = await import(pathToFileURL(CLI).href)

/**
 * The opt-in Swift consumer tests compile what the skill prints. The printed SwiftPM dependency is the Git URL
 * (.package(url: "https://github.com/<owner>/IconKit", from: "0.1.0"), .product(name: "<Product>", package: "IconKit")), which cannot be
 * resolved before the repository is pushed and tagged. The harness therefore substitutes ONLY the dependency source: the .package(url:..., from:...)
 * line becomes a path dependency on this checkout, and the package name in each .product(...) follows it (SwiftPM names a path dependency after
 * its folder). Every other line (imports, expressions, product names) stays exactly what the skill prints. The printed form is asserted here.
 */
const SWIFT_PLATFORMS = ['swiftui', 'uikit', 'appkit']
const SWIFT_SOURCE = (() => {
  const dependency = JSON.parse(spawnSync(process.execPath, [CLI, 'get', 'heart', '--pack', 'solar', '--style', 'linear', '--platform', 'swiftui', '--json'], { encoding: 'utf8' }).stdout).dependency
  assert.match(dependency.lines[0], new RegExp(`^\\.package\\(url: "${config.project.repository.replace(/[./]/g, '\\$&')}", from: "${config.version}"\\)`), 'the skill prints the Git URL form')
  assert.match(dependency.lines[1], /^\.product\(name: "SolarIconsLinear", package: "IconKit"\)/)
  return { dependency: `.package(path: ${JSON.stringify(ROOT)})`, packageName: path.basename(ROOT) }
})()

// Most of this file tests the Solar pack through the CLI that now holds two packs, so `run` scopes a command to Solar unless it
// names a pack itself or is pack-less by nature. `runAll` is the unscoped form for the multi-pack tests.
const SOLAR_ONLY = (args) => (args.length === 0 || args.includes('--pack') || args.includes('--help') || ['packs', 'help', '-h'].includes(args[0]) ? args : [...args, '--pack', 'solar'])
const runAll = (args, { cli = CLI, cwd = SCRATCH } = {}) => {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', cwd, maxBuffer: 1 << 28 })
  return { code: r.status, out: r.stdout, err: r.stderr }
}
const run = (args, options = {}) => runAll(options.all ? args : SOLAR_ONLY(args), options)
const solarSearch = (q, options = {}) => lib.search(q, { pack: 'solar', ...options })
const solarSearchWc = (q, options = {}) => lib.searchWithConfidence(q, { pack: 'solar', ...options })

/**
 * tools/lib/fsx.mjs refuses to sync anything outside the repository's generated directories, which is
 * right for the real run. Tests that generate into a temp directory use this stand-in with the same shape.
 */
const tmpFsx = {
  ...fsx,
  syncDir(dir, files) {
    let written = 0
    for (const [rel, content] of files) if (fsx.writeIfChanged(path.join(dir, rel), content)) written += 1
    return { written, unchanged: 0, removed: 0, removedPaths: [] }
  },
}
/** The committed glossary files of the given packs only (the loader rejects a file whose pack is not configured). */
function glossaryOf(ids) {
  const dir = scratch('skill-glossary-subset-')
  const src = path.join(ROOT, 'tools', 'emit', 'skill', 'glossary')
  for (const f of fs.readdirSync(src)) if (ids.some((id) => f.startsWith(`${id}.`))) fs.copyFileSync(path.join(src, f), path.join(dir, f))
  return dir
}
const emitModule = await import(pathToFileURL(path.join(ROOT, 'tools', 'emit', 'skill.mjs')).href)
/** Generate the skill into a fresh temp root. Returns {dir, cli, cleanup}. */
async function genSkill({ cfg = config, glossaryDir, preferredDir, only = [solar] } = {}) {
  const tmp = scratch('skill-gen-')
  await emitModule.emit({ root: tmp, config: cfg, packs: only, naming, ir, svg, fsx: tmpFsx, log: () => {}, glossaryDir, preferredDir })
  const dir = path.join(tmp, 'skills', cfg.skillName)
  return { dir, cli: path.join(dir, 'scripts', 'icons.mjs'), cleanup: () => fs.rmSync(tmp, { recursive: true, force: true }) }
}

// ---------------------------------------------------------------- generation

test('gen: re-running writes 0 files and the directory is reproducible', () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'cli.mjs'), 'gen', '--only', 'skill'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /\(0 written, \d+ unchanged, 0 removed\)/)
})

test('gen: emitter is driven by config (scope, group, version) and not by constants', async () => {
  const altConfig = { ...config, npmScope: '@acme', mavenGroup: 'org.acme', skillName: 'acme-icons', version: '9.8.7' }
  const gen = await genSkill({ cfg: altConfig })
  const dir = gen.dir
  const all = ['SKILL.md', 'scripts/icons.mjs', ...fs.readdirSync(path.join(dir, 'references')).map((f) => `references/${f}`)]
  let sawScope = 0
  for (const f of all) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8')
    assert.ok(!text.includes('@iconkit') && !text.includes('dev.iconkit'), `${f} leaks default config`)
    if (text.includes('@acme') || text.includes('org.acme')) sawScope += 1
  }
  assert.ok(sawScope >= 4, 'scope/group appear in the generated docs')
  assert.match(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'), /^---\nname: acme-icons\n/)
  const r = run(['get', 'heart', '--style', 'bold', '--platform', 'compose'], { cli: gen.cli })
  assert.match(r.out, /org\.acme:solar-compose-bold:9\.8\.7/)
  assert.match(run(['get', 'heart', '--style', 'bold', '--platform', 'react'], { cli: gen.cli }).out, /acme-icons-solar-9\.8\.7\.tgz/)
  gen.cleanup()
})

/** The shipped config with its per-channel switches and Git URL replaced (the skill is generated from whatever config it is given). */
const cfgWith = (published, repository = config.project.repository) => ({ ...config, published, project: { ...config.project, repository } })
const ALL = { swift: true, npm: true, maven: true }
const NONE = { swift: false, npm: false, maven: false }

test('gen: "published" selects the plain install form per channel; a false channel prints the route from a clone and says it is not published', async () => {
  const gen = async (cfg) => {
    const g = await genSkill({ cfg })
    const read = (f) => fs.readFileSync(path.join(g.dir, f), 'utf8')
    const get = (platform) => run(['get', 'heart', '--style', 'linear', '--platform', platform], { cli: g.cli }).out
    const json = (platform) => JSON.parse(run(['get', 'heart', '--style', 'linear', '--platform', platform, '--json'], { cli: g.cli }).out).dependency
    const out = { skill: read('SKILL.md'), ios: read('references/ios.md'), android: read('references/android.md'), web: read('references/web.md'), get, json }
    out.cleanup = g.cleanup
    return out
  }
  // every channel live, Git URL taken from project.repository (the repository name is the SwiftPM package name)
  const set = await gen(cfgWith(ALL, 'https://github.com/acme/solar-kit'))
  assert.match(set.skill, /npx skills add acme\/solar-kit --skill icon-kit\n/)
  assert.match(set.ios, /\.package\(url: "https:\/\/github\.com\/acme\/solar-kit", from: "0\.1\.0"\),/)
  assert.match(set.ios, /package: "solar-kit"/)
  assert.match(set.get('swiftui'), /\.package\(url: "https:\/\/github\.com\/acme\/solar-kit", from: "0\.1\.0"\)\n/)
  assert.match(set.get('swiftui'), /package: "solar-kit"\)/)
  assert.deepEqual(set.json('swiftui').published, true)
  assert.equal(set.json('swiftui').note, undefined)
  assert.deepEqual(set.json('react').lines, ['npm install @iconkit/icons-solar'])
  assert.equal(set.json('react').published, true)
  assert.match(set.json('compose').lines.join('\n'), /^implementation\("dev\.iconkit:solar-compose-linear:0\.1\.0"\)$/)
  assert.match(set.web, /npm install @iconkit\/icons-solar\n/)
  for (const t of [set.skill, set.ios, set.android, set.web, set.get('swiftui'), set.get('compose'), set.get('react')]) {
    assert.ok(!/NOT PUBLISHED|<owner>|PLACEHOLDER|<path-to-checkout>|git clone/.test(t), 'no local-route text once every channel is live')
  }
  assert.ok(!/Not live yet/.test(set.skill))
  set.cleanup()

  // no channel live: every dependency says so, names a clone, and never mentions the config file
  const none = await gen(cfgWith(NONE))
  for (const platform of ['swiftui', 'uikit', 'appkit', 'android-xml', 'android-view', 'compose', 'react', 'web', 'sprite']) {
    const d = none.json(platform)
    assert.equal(d.published, false, platform)
    assert.match(d.note, /^NOT PUBLISHED/, platform)
    assert.match(d.note, /clone of the repository/, `${platform}: the note says the route needs a clone`)
    assert.ok(!/<owner>|PLACEHOLDER|icons\.config\.json|"repository"/.test(JSON.stringify(d)), `${platform}: no config-file talk in user-facing text`)
    assert.match(none.get(platform), /NOT PUBLISHED/, `${platform}: the human output says so too`)
  }
  const swift = none.json('swiftui').lines
  assert.match(swift[0], /^\.package\(path: "<path-to-checkout>"\)/)
  assert.match(swift[1], /^\.product\(name: "SolarIconsLinear", package: "<checkout-folder-name>"\)/)
  assert.match(none.json('swiftui').note, /git clone https:\/\/github\.com\/thuyetngocluong\/IconKit\.git/)
  const gradle = none.json('compose').lines.join('\n')
  assert.match(gradle, /git clone https:\/\/github\.com\/thuyetngocluong\/IconKit\.git/)
  assert.match(gradle, /node tools\/cli\.mjs gen --only android && cd android && \.\/gradlew publishLibraries/)
  assert.match(gradle, /maven \{ url = uri\("<path-to-checkout>\/android\/build\/localRepo"\) \}/)
  assert.match(gradle, /implementation\("dev\.iconkit:solar-compose-linear:0\.1\.0"\)/)
  const npm = none.json('react').lines.join('\n')
  assert.match(npm, /git clone https:\/\/github\.com\/thuyetngocluong\/IconKit\.git/)
  assert.match(npm, /gen --only web && cd web\/icons-solar && npm pack/)
  assert.match(npm, /iconkit-icons-solar-0\.1\.0\.tgz/)
  assert.match(npm, /"@iconkit\/icons-solar": "file:<path-to-checkout>\/web\/icons-solar"/)
  assert.match(none.json('sprite').lines.join('\n'), /node_modules\/@iconkit\/icons-solar\/dist\/sprite\/linear\.svg/)
  assert.match(none.skill, /Not live yet: SwiftPM \(the Git URL\), npm, Maven \/ Gradle/)
  assert.match(none.skill, /copy this folder into the project's \.claude\/skills/)
  for (const t of [none.ios, none.android, none.web]) assert.match(t, /NOT PUBLISHED/)
  assert.match(none.ios, /\.package\(path: "<path-to-checkout>"\),/)
  none.cleanup()

  // the channels are independent: Swift live while npm and Maven are not (the shipped state), and the reverse
  const shipped = await gen(cfgWith({ swift: true, npm: false, maven: false }))
  assert.equal(shipped.json('swiftui').published, true)
  assert.match(shipped.json('swiftui').lines[0], /^\.package\(url: "https:\/\/github\.com\/thuyetngocluong\/IconKit", from: "0\.1\.0"\)$/)
  assert.match(shipped.json('swiftui').lines[1], /^\.product\(name: "SolarIconsLinear", package: "IconKit"\)/)
  assert.equal(shipped.json('react').published, false)
  assert.equal(shipped.json('compose').published, false)
  assert.equal(shipped.json('sprite').published, false)
  assert.match(shipped.skill, /npx skills add thuyetngocluong\/IconKit --skill icon-kit\n/)
  assert.match(shipped.skill, /Not live yet: npm, Maven \/ Gradle\./)
  shipped.cleanup()
  const reverse = await gen(cfgWith({ swift: false, npm: true, maven: true }))
  assert.equal(reverse.json('swiftui').published, false)
  assert.match(reverse.json('swiftui').lines[0], /^\.package\(path: /)
  assert.deepEqual(reverse.json('react').lines, ['npm install @iconkit/icons-solar'])
  assert.match(reverse.json('compose').lines.join('\n'), /^implementation\(/)
  assert.match(reverse.skill, /Not live yet: SwiftPM \(the Git URL\)\./)
  assert.match(reverse.skill, /copy this folder into the project's \.claude\/skills/)
  reverse.cleanup()
})

test('install: no user-facing text of the skill names icons.config.json, and the shipped state is Swift live, npm and Maven not', () => {
  assert.deepEqual(config.published, { swift: true, npm: false, maven: false })
  // the generated header comments and every printed note say "clone of the repository", not "icons.config.json"
  for (const f of ['SKILL.md', 'references/ios.md', 'references/android.md', 'references/web.md', 'references/styles.md', 'references/attribution.md', 'scripts/icons.mjs']) {
    assert.doesNotMatch(fs.readFileSync(path.join(SKILL, f), 'utf8'), /icons\.config\.json/, f)
  }
  const swift = JSON.parse(run(['get', 'heart', '--style', 'linear', '--platform', 'swiftui', '--json']).out).dependency
  assert.deepEqual(swift.lines, ['.package(url: "https://github.com/thuyetngocluong/IconKit", from: "0.1.0")', '.product(name: "SolarIconsLinear", package: "IconKit")   // in the app target\'s dependencies'])
  assert.equal(swift.published, true)
  for (const platform of ['react', 'compose']) {
    const d = JSON.parse(run(['get', 'heart', '--style', 'linear', '--platform', platform, '--json']).out).dependency
    assert.equal(d.published, false, platform)
    assert.match(d.lines.join('\n'), /git clone https:\/\/github\.com\/thuyetngocluong\/IconKit\.git/, platform)
  }
})

test('gen: the local-route commands are the ones the repository really has (Package.swift, publishLibraries, npm pack file name)', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'Package.swift')), 'SwiftPM local path points at the folder that holds Package.swift')
  assert.match(fs.readFileSync(path.join(ROOT, 'android', 'build.gradle.kts'), 'utf8'), /register\("publishLibraries"\)[\s\S]*android\/build\/localRepo/)
  assert.match(fs.readFileSync(path.join(ROOT, 'android', 'build-logic', 'src', 'main', 'kotlin', 'IconkitLibraryPlugin.kt'), 'utf8'), /name = "localRepo"/)
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'web', 'icons-solar', 'package.json'), 'utf8'))
  assert.equal(pkg.name, `${config.npmScope}/icons-solar`)
  // `npm pack` names the tarball <scope without @>-<name>-<version>.tgz
  assert.equal(`${pkg.name.replace(/^@/, '').replace('/', '-')}-${pkg.version}.tgz`, 'iconkit-icons-solar-0.1.0.tgz')
  const install = JSON.parse(run(['get', 'heart', '--style', 'bold', '--platform', 'react', '--json']).out).dependency.lines.join('\n')
  assert.ok(install.includes(`${pkg.name.replace(/^@/, '').replace('/', '-')}-${pkg.version}.tgz`))
})

test('references: accessibility forms match the Swift source, and SKILL.md says when to use which', () => {
  const swift = fs.readFileSync(path.join(ROOT, 'apple', 'Sources', 'SolarIconsCore', 'SolarIconStyle.swift'), 'utf8')
  const core = fs.readFileSync(path.join(ROOT, 'apple', 'Sources', 'SolarIconsCore', 'SolarIcon.swift'), 'utf8')
  // the real signatures
  assert.match(swift, /public init\(solar icon: SolarIcon, _ style: SolarIconStyle\)/)
  assert.match(swift, /public init\(solar icon: SolarIcon, _ style: SolarIconStyle, label: Text\)/)
  assert.match(swift, /public init\(decorativeSolar icon: SolarIcon, _ style: SolarIconStyle\)/)
  assert.match(core, /public var accessibilityLabel: String/)
  const ios = fs.readFileSync(path.join(SKILL, 'references', 'ios.md'), 'utf8')
  for (const form of [
    'init(solar: SolarIcon, _ style: SolarIconStyle)',
    'init(solar: SolarIcon, _ style: SolarIconStyle, label: Text)',
    'init(decorativeSolar: SolarIcon, _ style: SolarIconStyle)',
    'var accessibilityLabel: String',
    'Image(decorativeSolar: .heart, .linear)',
    'Image(solar: .heart, .linear, label: Text("Favorite"))',
    'SolarIcon.heart.accessibilityLabel',
  ]) assert.ok(ios.includes(form), `ios.md documents ${form}`)
  const skill = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8')
  const line = skill.split('\n').filter((l) => l.startsWith('- Accessibility:'))
  assert.equal(line.length, 1, 'one line')
  for (const w of ['next to visible text', 'decorative', 'icon-only', 'Image(decorativeSolar:)', 'contentDescription = null', 'accessibilityLabel']) assert.ok(line[0].includes(w), w)
  assert.match(fs.readFileSync(path.join(SKILL, 'references', 'android.md'), 'utf8'), /`contentDescription = null` \/ `@null` only when the icon is decorative/)
  assert.match(run(['get', 'heart', '--style', 'linear', '--platform', 'swiftui']).out, /note: accessibility: next to visible text use Image\(decorativeSolar: \.\.\.\)/)
})

test('get web snippet compiles on its own: it appends to document.body, not an undefined el', () => {
  for (const p of ['web']) {
    const out = run(['get', 'heart', '--style', 'linear', '--platform', p]).out
    assert.match(out, /document\.body\.append\(toElement\(heartLinear, \{ size: 24 \}\)\)/)
    assert.ok(!/\bel\./.test(out), 'no undefined variable')
  }
  assert.ok(!/\bel\.append/.test(fs.readFileSync(path.join(SKILL, 'references', 'web.md'), 'utf8')))
})

test('styles: names the channels that are not live yet, like get; rows carry the per-channel switches', async () => {
  // the shipped state: Swift live, npm and Maven not
  assert.deepEqual(config.published, { swift: true, npm: false, maven: false }, 'this test describes the shipped state; update it when a channel goes live')
  const text = run(['styles']).out
  assert.match(text, /NOT PUBLISHED: the npm, Maven \/ Gradle coordinates do not resolve yet/)
  assert.doesNotMatch(text, /the SwiftPM,/)
  assert.ok(text.trimEnd().split('\n').pop().startsWith('NOT PUBLISHED'))
  const rows = JSON.parse(run(['styles', '--json']).out)
  assert.ok(rows.every((r) => JSON.stringify(r.published) === '{"swift":true,"npm":false,"maven":false}'))
  assert.equal(JSON.parse(run(['get', 'heart', '--style', 'linear', '--platform', 'swiftui', '--json']).out).dependency.published, true)
  assert.equal(JSON.parse(run(['get', 'heart', '--style', 'linear', '--platform', 'react', '--json']).out).dependency.published, false)
  // with every channel live the note is gone and rows say published; with none, all three are named
  const live = await genSkill({ cfg: cfgWith(ALL) })
  assert.ok(!/NOT PUBLISHED/.test(run(['styles'], { cli: live.cli }).out))
  assert.ok(JSON.parse(run(['styles', '--json'], { cli: live.cli }).out).every((r) => r.published.swift && r.published.npm && r.published.maven))
  live.cleanup()
  const none = await genSkill({ cfg: cfgWith(NONE) })
  assert.match(run(['styles'], { cli: none.cli }).out, /NOT PUBLISHED: the SwiftPM, npm, Maven \/ Gradle coordinates do not resolve yet/)
  none.cleanup()
})

test('gen: Swift keyword icon names come from tools/lib/naming.mjs (SWIFT_KEYWORDS)', () => {
  const ios = fs.readFileSync(path.join(SKILL, 'references', 'ios.md'), 'utf8')
  const expected = solar.names.filter((n) => naming.SWIFT_KEYWORDS.has(naming.camel(n)))
  assert.ok(['import', 'case', 'repeat'].every((k) => expected.includes(k)))
  const line = ios.match(/Keyword-like names in this library: ([^\n]+)\./)[1]
  assert.deepEqual([...line.matchAll(/`([^`]+)`/g)].map((m) => m[1]), expected)
})

test('skill layout: every promised file exists and SKILL.md frontmatter is valid', () => {
  for (const f of ['SKILL.md', 'scripts/icons.mjs', 'catalog/solar.json', 'references/ios.md', 'references/android.md', 'references/web.md', 'references/styles.md', 'references/attribution.md']) {
    assert.ok(fs.existsSync(path.join(SKILL, f)), f)
  }
  const md = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8')
  // "license" is an optional front-matter field of the Agent Skills specification; the description stays as it was (1,014 of 1,024 characters).
  const fm = md.match(/^---\nname: (.+)\ndescription: (".*")\nlicense: (".*")\n---\n/)
  assert.ok(fm, 'frontmatter with name + double-quoted single-line description + license (valid YAML)')
  assert.equal(JSON.parse(fm[3]), "MIT (see LICENSE). Icon artwork is under each pack's own licence (see NOTICE).")
  assert.equal(fm[1], config.skillName)
  const desc = JSON.parse(fm[2])
  assert.ok(desc.length > 150 && desc.length <= 1024, `description length ${desc.length}`)
  // The description is what makes the agent load the skill: it must name the phrases from the brief, all three platform families, and what it is NOT for.
  for (const phrase of ['add an icon', 'which icon should I use', 'thêm icon', 'đổi icon']) assert.ok(desc.includes(phrase), `description lacks trigger phrase "${phrase}"`)
  for (const platform of ['iOS', 'Android', 'web', 'SwiftUI', 'Compose', 'React']) assert.ok(desc.includes(platform), `description lacks ${platform}`)
  assert.match(desc, /Not for .*launcher icons.*favicons/)
  assert.match(desc, /no icon fits/)
  assert.ok(md.split('\n').length < 200, 'SKILL.md stays short; detail lives in references/')
  for (const ref of md.matchAll(/references\/[a-z]+\.md/g)) assert.ok(fs.existsSync(path.join(SKILL, ref[0])), ref[0])
})

test('skill folder carries a copy of the root LICENSE (the folder is installed on its own and its NOTICE says "see LICENSE")', async () => {
  const rootLicense = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8')
  assert.equal(fs.readFileSync(path.join(SKILL, 'LICENSE'), 'utf8'), rootLicense, 'skills/<name>/LICENSE equals the root LICENSE')
  assert.match(rootLicense, /^Copyright \(c\) 2026 Zoro4rk and the IconKit contributors$/m)
  assert.match(fs.readFileSync(path.join(SKILL, 'NOTICE'), 'utf8'), /\(see LICENSE\)/)
  // the emitter writes it (and so would remove a stale one: it is one of the files it syncs), also into a fresh directory
  const g = await genSkill()
  assert.equal(fs.readFileSync(path.join(g.dir, 'LICENSE'), 'utf8'), rootLicense)
  g.cleanup()
  // the committed description is unchanged by the licence field
  assert.equal(JSON.parse(fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8').match(/^description: (".*")$/m)[1]).length, 1014)
})

test('skill is self-contained: imports only node builtins, runs from a copy outside the repo', () => {
  const src = fs.readFileSync(CLI, 'utf8')
  for (const m of src.matchAll(/^import .* from '([^']+)'/gm)) assert.match(m[1], /^node:/, `non-builtin import ${m[1]}`)
  const tmp = scratch('skill-copy-')
  const copy = path.join(tmp, 'some', 'where', config.skillName)
  fs.cpSync(SKILL, copy, { recursive: true })
  const r = run(['search', 'giỏ hàng', '--json'], { cli: path.join(copy, 'scripts', 'icons.mjs'), cwd: tmp })
  assert.equal(r.code, 0, r.err)
  assert.ok(JSON.parse(r.out).results.length > 0)
  assert.equal(run(['verify', 'heart'], { cli: path.join(copy, 'scripts', 'icons.mjs'), cwd: tmp }).code, 0)
  fs.rmSync(tmp, { recursive: true, force: true })
})

// ------------------------------------------------------------------- catalog

test('catalog: matches the pack (names, categories, tags, aliases, former names, styles)', () => {
  const cat = JSON.parse(fs.readFileSync(path.join(SKILL, 'catalog', 'solar.json'), 'utf8'))
  assert.equal(cat.count, solar.icons.length)
  assert.deepEqual(cat.styles, solar.styles)
  assert.equal(cat.icons.length, solar.icons.length)
  const loaded = lib.loadPacks().find((p) => p.id === 'solar')
  for (const [i, icon] of solar.icons.entries()) {
    const got = loaded.icons[i]
    assert.deepEqual(
      { name: got.name, category: got.category, tags: got.tags, aliases: got.aliases, useCases: got.useCases, formerNames: got.formerNames },
      { name: icon.name, category: icon.category, tags: icon.tags, aliases: icon.aliases, useCases: icon.useCases, formerNames: icon.formerNames },
    )
  }
  assert.deepEqual(Object.keys(cat.categories).sort(), solar.categories)
  assert.match(cat.license.notice, /480 Design.*CC BY 4\.0/)
})

test('naming: CLI identifiers equal tools/lib/naming.mjs for every icon x style', () => {
  let n = 0
  for (const name of solar.names) {
    for (const style of solar.styles) {
      assert.deepEqual(lib.identifiers(solar, name, style.id), naming.identifiers(solar, name, style.id), `${name}/${style.id}`)
      n += 1
    }
  }
  assert.equal(n, 10152)
  // the CLI carries private ports of the helpers it uses: they must not drift
  for (const f of ['camel', 'pascal', 'snake', 'flat']) {
    for (const x of [...solar.names, ...solar.styles.map((st) => st.id)]) assert.equal(lib[f](x), naming[f](x), `${f}(${x})`)
  }
})

// ------------------------------------------------------------------- snippets

const snip = (name, style, platform) => lib.snippet(lib.loadPacks().find((p) => p.id === 'solar'), name, style, platform)
const text = (s) => s.code.join('\n')

test('get: every platform for a normal name matches DESIGN.md', () => {
  assert.equal(text(snip('heart', 'linear', 'swiftui')), 'import SolarIconsLinear\nImage(solar: .heart, .linear)')
  assert.equal(text(snip('heart', 'linear', 'uikit')), 'import UIKit\nimport SolarIconsLinear\nUIImage.solar(.heart, .linear)')
  assert.equal(text(snip('heart', 'linear', 'appkit')), 'import AppKit\nimport SolarIconsLinear\nNSImage.solar(.heart, .linear)')
  assert.equal(
    text(snip('heart', 'bold', 'android-xml')),
    '<ImageView\n    android:layout_width="24dp"\n    android:layout_height="24dp"\n    android:src="@drawable/solar_heart_bold"\n    app:tint="?attr/colorOnSurface" />',
  )
  assert.equal(
    text(snip('heart', 'bold', 'android-view')),
    'import dev.iconkit.solar.bold.R as SolarBold\n\nimageView.setImageResource(SolarBold.drawable.solar_heart_bold)',
  )
  const compose = text(snip('heart', 'bold', 'compose'))
  assert.match(compose, /^import dev\.iconkit\.solar\.compose\.SolarIcons\nimport dev\.iconkit\.solar\.compose\.bold\.Heart\n/)
  assert.match(compose, /imageVector = SolarIcons\.Bold\.Heart,/)
  assert.equal(text(snip('heart', 'bold', 'react')), "import { HeartBold } from '@iconkit/icons-solar/react/bold'\n\n<HeartBold />")
  assert.equal(
    text(snip('heart', 'bold', 'web')),
    "import heartBold from '@iconkit/icons-solar/bold/heart'\nimport { toElement } from '@iconkit/icons-solar'\n\ndocument.body.append(toElement(heartBold, { size: 24 }))",
  )
  assert.match(text(snip('heart', 'bold', 'sprite')), /<use href="\/sprite\/bold\.svg#solar-heart-bold" \/>/)
  assert.equal(snip('heart', 'bold', 'swiftui').dependency.lines.at(-1).split('   //')[0], '.product(name: "SolarIconsBold", package: "IconKit")') // the Git URL form (published.swift is true): the package is named after the repository
  assert.equal(snip('heart', 'bold', 'compose').dependency.lines.at(-1), 'implementation("dev.iconkit:solar-compose-bold:0.1.0")')
  assert.equal(snip('heart', 'bold', 'android-xml').dependency.lines.at(-1), 'implementation("dev.iconkit:solar-drawable-bold:0.1.0")')
  assert.ok(snip('heart', 'bold', 'react').dependency.lines.join('\n').includes('npm pack'), 'unpublished: the npm line is the local route, not a bare npm install')
})

test('get: digit name cart-large-2 (the DESIGN.md example) on every platform', () => {
  const cli = run(['get', 'cart-large-2', '--style', 'bold', '--platform', 'swiftui'])
  assert.equal(cli.code, 0)
  assert.equal(cli.out.split('\n').slice(0, 3).join('\n'), 'cart-large-2 · shopping · bold\nimport SolarIconsBold\nImage(solar: .cartLarge2, .bold)')
  assert.match(text(snip('cart-large-2', 'bold', 'android-xml')), /@drawable\/solar_cart_large_2_bold/)
  assert.match(text(snip('cart-large-2', 'bold', 'android-view')), /SolarBold\.drawable\.solar_cart_large_2_bold/)
  assert.match(text(snip('cart-large-2', 'bold', 'compose')), /import dev\.iconkit\.solar\.compose\.bold\.CartLarge2\n/)
  assert.match(text(snip('cart-large-2', 'bold', 'compose')), /SolarIcons\.Bold\.CartLarge2,/)
  assert.match(text(snip('cart-large-2', 'bold', 'react')), /import \{ CartLarge2Bold \} from '@iconkit\/icons-solar\/react\/bold'/)
  assert.match(text(snip('cart-large-2', 'bold', 'web')), /import cartLarge2Bold from '@iconkit\/icons-solar\/bold\/cart-large-2'/)
  assert.match(text(snip('cart-large-2', 'linear', 'sprite')), /#solar-cart-large-2-linear/)
  assert.match(text(snip('cart-large-2', 'bold-duotone', 'swiftui')), /Image\(solar: \.cartLarge2, \.boldDuotone\)/)
})

test('get: keyword names (import, case, repeat) keep their identifiers on every platform', () => {
  for (const name of ['import', 'case', 'repeat', 'export', 'subscript']) {
    assert.ok(solar.names.includes(name), `${name} exists in the pack`)
    const swift = text(snip(name, 'bold-duotone', 'swiftui'))
    assert.ok(swift.includes(`Image(solar: .${name}, .boldDuotone)`), swift)
    const Pascal = naming.pascal(name)
    assert.ok(text(snip(name, 'bold-duotone', 'react')).includes(`{ ${Pascal}BoldDuotone }`))
    assert.ok(text(snip(name, 'bold-duotone', 'web')).includes(`import ${name}BoldDuotone from '@iconkit/icons-solar/bold-duotone/${name}'`))
    assert.ok(text(snip(name, 'bold-duotone', 'compose')).includes(`import dev.iconkit.solar.compose.boldduotone.${Pascal}\n`))
    assert.ok(text(snip(name, 'bold-duotone', 'compose')).includes(`SolarIcons.BoldDuotone.${Pascal},`))
    assert.ok(text(snip(name, 'bold-duotone', 'android-xml')).includes(`@drawable/solar_${name}_bold_duotone`))
    assert.ok(text(snip(name, 'bold-duotone', 'sprite')).includes(`#solar-${name}-bold-duotone`))
  }
})

test('get: notes warn about native limits for duotone / stroke styles only', () => {
  assert.ok(snip('heart', 'bold-duotone', 'swiftui').notes.some((n) => /single-tint/.test(n)))
  assert.ok(snip('heart', 'linear', 'compose').notes.some((n) => /stroke width is fixed/.test(n)))
  assert.ok(!snip('heart', 'bold', 'swiftui').notes.some((n) => /single-tint|stroke width/.test(n)), 'filled single-tint style has no native-limit note')
  assert.ok(snip('heart', 'bold', 'swiftui').notes.some((n) => /import SwiftUI/.test(n)), 'the swiftui snippet has no import SwiftUI line: say so')
  assert.ok(snip('heart', 'linear', 'react').notes.some((n) => /strokeWidth/.test(n)))
})

test('get: --json shape and error handling', () => {
  const r = run(['get', 'heart', '--style', 'bold', '--platform', 'compose', '--json'])
  assert.equal(r.code, 0)
  const j = JSON.parse(r.out)
  assert.deepEqual(Object.keys(j).sort(), ['alternatives', 'category', 'code', 'dependency', 'name', 'notes', 'pack', 'platform', 'ref', 'style'])
  for (const k of ['tool', 'lines', 'published']) assert.ok(k in j.dependency, `dependency.${k}`)
  assert.ok(Object.keys(j.dependency).every((k) => ['tool', 'lines', 'published', 'note'].includes(k)), 'note is optional: only while unpublished')
  assert.equal(j.name, 'heart')
  assert.equal(run(['get', 'foo-bar', '--style', 'bold', '--platform', 'compose']).code, 1)
  assert.match(run(['get', 'foo-bar', '--style', 'bold', '--platform', 'compose']).err, /no icon named "foo-bar"/)
  assert.equal(run(['get', 'heart', '--style', 'bold']).code, 2)
  assert.equal(run(['get', 'heart', '--platform', 'compose']).code, 2)
})

test('errors: unknown style / platform / pack / category / option / command exit 2 with a clear message', () => {
  for (const [args, re] of [
    [['get', 'heart', '--style', 'neon', '--platform', 'react'], /unknown style "neon"\. Styles: bold,/],
    [['get', 'heart', '--style', 'bold', '--platform', 'flutter'], /unknown platform "flutter"\. Platforms: swiftui,/],
    [['search', 'heart', '--pack', 'nopack'], new RegExp(`unknown pack "nopack"\\. Packs: ${[...config.packs].sort().join(', ')}`)],
    [['list', '--category', 'nope'], /unknown category "nope"\. Categories:/],
    [['search', 'heart', '--bogus'], /unknown option --bogus/],
    [['frobnicate'], /unknown command "frobnicate"/],
    [['search'], /search needs a query/],
    [['search', 'heart', '--limit', 'abc'], /--limit/],
  ]) {
    const r = run(args)
    assert.equal(r.code, 2, args.join(' '))
    assert.match(r.err, re)
  }
})

// ---------------------------------------------------- --json always means JSON

/** Run with --json and require exactly one JSON object on stdout, nothing on stderr. */
function runJsonError(args, exit) {
  const r = run([...args, '--json'])
  assert.equal(r.code, exit, `${args.join(' ')}: exit code`)
  assert.equal(r.err, '', `${args.join(' ')}: nothing on stderr`)
  const j = JSON.parse(r.out)
  assert.equal(j.ok, false)
  assert.deepEqual(Object.keys(j.error).sort(), ['code', 'message', 'suggestions'])
  assert.equal(typeof j.error.message, 'string')
  assert.ok(Array.isArray(j.error.suggestions))
  return j.error
}

test('--json errors: the six cases from the review print one JSON object and keep their exit codes', () => {
  let e = runJsonError(['get', 'nope-nope', '--style', 'bold', '--platform', 'swiftui'], 1)
  assert.equal(e.code, 'not_found')
  assert.match(e.message, /no icon named "nope-nope"/)
  e = runJsonError(['info', 'nope'], 1)
  assert.equal(e.code, 'not_found')
  e = runJsonError(['list', '--category', 'nope'], 2)
  assert.equal(e.code, 'unknown_category')
  assert.ok(e.suggestions.includes('shopping'))
  e = runJsonError(['get', 'heart'], 2)
  assert.equal(e.code, 'missing_option')
  assert.ok(e.suggestions.includes('bold'))
  e = runJsonError(['verify'], 2)
  assert.equal(e.code, 'missing_argument')
  e = runJsonError(['search'], 2)
  assert.equal(e.code, 'missing_argument')
})

test('--json errors: every other failure path is JSON too (parse errors, values, arity, renamed names, no command)', () => {
  assert.equal(runJsonError(['search', 'heart', '--bogus'], 2).code, 'unknown_option')
  assert.equal(runJsonError(['search', 'heart', '--limit'], 2).code, 'missing_value')
  assert.equal(runJsonError(['search', 'heart', '--limit', 'abc'], 2).code, 'invalid_value')
  assert.equal(runJsonError(['frobnicate'], 2).code, 'unknown_command')
  assert.equal(runJsonError(['get', 'heart', '--style', 'neon', '--platform', 'react'], 2).code, 'unknown_style')
  assert.equal(runJsonError(['get', 'heart', '--style', 'bold', '--platform', 'flutter'], 2).code, 'unknown_platform')
  assert.equal(runJsonError(['search', 'heart', '--pack', 'nopack'], 2).code, 'unknown_pack')
  assert.equal(runJsonError(['get', 'heart', 'cart', '--style', 'bold', '--platform', 'react'], 2).code, 'unexpected_argument')
  assert.equal(runJsonError([], 2).code, 'missing_command')
  // a name that was renamed upstream: exit 1, the current name is the suggestion
  const former = solar.icons.find((i) => i.formerNames.some((n) => !solar.names.includes(n)))
  const old = former.formerNames.find((n) => !solar.names.includes(n))
  const e = runJsonError(['get', old, '--style', 'bold', '--platform', 'react'], 1)
  assert.equal(e.code, 'renamed')
  assert.ok(e.suggestions.includes(former.name))
  assert.equal(runJsonError(['info', old], 1).code, 'renamed')
  // near-miss names come with suggestions, from get and info alike
  for (const args of [['get', 'hart', '--style', 'bold', '--platform', 'react'], ['info', 'hart']]) {
    assert.ok(runJsonError(args, 1).suggestions.includes('heart'), args.join(' '))
  }
  // the same failure without --json stays on stderr as text
  const text = run(['get', 'hart', '--style', 'bold', '--platform', 'react'])
  assert.equal(text.code, 1)
  assert.equal(text.out, '')
  assert.match(text.err, /no icon named "hart"\. Did you mean: .*heart/)
})

test('--json: success shapes are unchanged; no-confident-match search and a missing verify name are results, not errors', () => {
  const s = run(['search', 'zzzqqq', '--json'])
  assert.equal(s.code, 0, 'search that ran and answered exits 0: the confidence fields carry the signal')
  const sj = JSON.parse(s.out)
  assert.equal(sj.confident, false)
  assert.ok(!('error' in sj))
  const v = run(['verify', 'heart', 'nope-nope', '--json'])
  assert.equal(v.code, 1)
  assert.equal(JSON.parse(v.out).ok, false)
  assert.equal(JSON.parse(v.out).results[1].status, 'missing')
  assert.ok('results' in JSON.parse(v.out))
  const help = run(['--help'])
  assert.equal(help.code, 0)
  assert.match(help.out, /error\s+\{ok:false, error:\{code, message, suggestions:\[\]\}\}/)
  assert.match(fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8'), /\{ok:false,error:\{code,message,suggestions\[\]\}\}/)
})

test('CLI strictness: unexpected extra positional arguments exit 2; info suggests like get', () => {
  for (const args of [
    ['get', 'heart', 'cart', '--style', 'bold', '--platform', 'swiftui'],
    ['info', 'heart', 'cart'],
    ['styles', 'extra'],
    ['categories', 'extra'],
    ['list', 'extra'],
    ['attribution', 'extra'],
  ]) {
    const r = run(args)
    assert.equal(r.code, 2, args.join(' '))
    assert.equal(r.out, '', 'nothing is printed for the first argument')
    assert.match(r.err, /takes .*, got \d/, args.join(' '))
  }
  assert.equal(run(['verify', 'heart', 'cart']).code, 0, 'verify takes several names')
  assert.equal(run(['search', 'shopping', 'cart']).code, 0, 'search joins its words')
  const info = run(['info', 'hart'])
  assert.equal(info.code, 1)
  assert.match(info.err, /Did you mean: .*heart/)
  assert.match(run(['info', 'zzzz-nothing']).err, /Did you mean: \(nothing close; try search\)/)
})

test('gen: "$&" and "$\'" in a template value stay literal (replacer functions, not replacement strings)', () => {
  assert.equal(emitModule.fillTokens('a __X__ b __X__', { X: "$& $' $` $1 $$" }), "a $& $' $` $1 $$ b $& $' $` $1 $$")
  assert.throws(() => emitModule.fillTokens('__NOPE__', {}), /unknown token __NOPE__/)
  assert.equal(emitModule.render('{{a}}', { a: "$&$'" }, 't'), "$&$'")
  // the generated CLI contains every token replaced exactly once and no leftover placeholder
  const src = fs.readFileSync(CLI, 'utf8')
  assert.ok(!/__[A-Z][A-Z_]*__/.test(src), 'no unreplaced __TOKEN__ in the generated CLI')
})

test('attribution: the skill uses tools/lib/notice.mjs, so its text equals what the packages ship', async () => {
  const notice = await import(pathToFileURL(path.join(ROOT, 'tools', 'lib', 'notice.mjs')).href)
  const rows = JSON.parse(run(['attribution', '--json']).out)
  assert.equal(rows[0].notice, notice.attributionLine(solar))
  assert.equal(fs.readFileSync(path.join(SKILL, 'NOTICE'), 'utf8'), notice.noticeText(packs))
  assert.ok(fs.readFileSync(path.join(SKILL, 'references', 'attribution.md'), 'utf8').includes(notice.attributionLine(solar)))
  const cat = JSON.parse(fs.readFileSync(path.join(SKILL, 'catalog', 'solar.json'), 'utf8'))
  assert.equal(cat.license.notice, notice.attributionLine(solar))
  assert.match(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill.mjs'), 'utf8'), /from '\.\.\/lib\/notice\.mjs'/)
  assert.ok(!/const LICENSES\b/.test(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill.mjs'), 'utf8')), 'no private licence table')
})

// -------------------------------------------------------------------- verify

test('verify: exit codes, suggestions, former names, aliases', () => {
  assert.equal(run(['verify', 'heart', 'cart-large-2']).code, 0)
  const bad = run(['verify', 'heart', 'cart-larg-2', 'foo-bar'])
  assert.equal(bad.code, 1)
  assert.match(bad.out, /ok\s+heart/)
  assert.match(bad.out, /MISSING\s+cart-larg-2\s+did you mean: cart-large-2/)
  assert.match(bad.out, /MISSING\s+foo-bar/)
  // identifiers in other spellings point to the canonical name
  assert.match(run(['verify', 'CartLarge2']).out, /did you mean: cart-large-2/)
  assert.match(run(['verify', 'cart_large_2']).out, /did you mean: cart-large-2/)

  const former = solar.icons.find((i) => i.formerNames.length)
  const old = former.formerNames[0]
  const r = run(['verify', old])
  assert.equal(r.code, 1)
  assert.match(r.out, new RegExp(`renamed\\s+${old} -> ${former.name}`))
  const j = JSON.parse(run(['verify', old, 'heart', '--json']).out)
  assert.equal(j.ok, false)
  assert.deepEqual(j.results.map((x) => x.status), ['renamed', 'ok'])
  assert.equal(j.results[0].name, former.name)
  assert.equal(run(['get', old, '--style', 'bold', '--platform', 'react']).code, 1)
  assert.match(run(['get', old, '--style', 'bold', '--platform', 'react']).err, new RegExp(`use "${former.name}"`))
})

test('verify: every former name and alias in the pack maps to its current icon', () => {
  const p = lib.loadPacks().find((p) => p.id === 'solar')
  let n = 0
  for (const icon of solar.icons) {
    for (const old of [...icon.formerNames, ...icon.aliases]) {
      const v = lib.verifyName(old, [p])
      // a former upstream name is "renamed"; a name only ever an alias is "alias" (an alias that is also another icon's former name stays "renamed")
      assert.equal(v.status, p.renamed.get(old).every((x) => x.kind === 'alias') ? 'alias' : 'renamed', old)
      assert.ok(v.suggestions.includes(icon.name), `${old} -> ${icon.name}`)
      n += 1
    }
  }
  assert.ok(n >= 55 + 100)
})

// ----------------------------------------------------------------- other cmds

test('list / categories / styles / info / attribution', () => {
  const list = run(['list', '--category', 'shopping'])
  assert.equal(list.code, 0)
  assert.ok(list.out.split('\n').includes('cart-large-2'))
  assert.equal(JSON.parse(run(['list', '--json']).out).length, solar.names.length)
  const cats = JSON.parse(run(['categories', '--json']).out)
  assert.equal(cats.length, solar.categories.length)
  assert.equal(cats.reduce((s, c) => s + c.count, 0), solar.names.length)
  const styles = JSON.parse(run(['styles', '--json']).out)
  assert.deepEqual(styles.map((s) => s.id), solar.styles.map((s) => s.id))
  assert.equal(styles[1].swiftpm, 'SolarIconsBoldDuotone')
  assert.equal(styles[0].gradleCompose, 'dev.iconkit:solar-compose-bold:0.1.0')
  assert.match(run(['styles']).out, /bold-duotone\s+filled duotone/)
  const info = JSON.parse(run(['info', 'cart-large-2', '--style', 'bold', '--json']).out)
  assert.equal(info.category, 'shopping')
  assert.equal(info.identifiers.swiftui, 'Image(solar: .cartLarge2, .bold)')
  assert.equal(info.identifiers.drawable, 'solar_cart_large_2_bold')
  assert.match(run(['info', 'heart']).out, /Image\(solar: \.heart, \.<style>\)/)
  assert.match(run(['attribution']).out, /Icons: Solar Icon Set by 480 Design, licensed under CC BY 4\.0 \(https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/\)\./)
  assert.equal(run(['info', 'nope-nope']).code, 1)
})

test('search: --json shape, usage with --platform + --style, filters', () => {
  const r = run(['search', 'shopping cart', '--json', '--limit', '3', '--platform', 'swiftui', '--style', 'bold'])
  assert.equal(r.code, 0)
  const j = JSON.parse(r.out)
  assert.deepEqual(Object.keys(j), ['query', 'count', 'confident', 'confidence', 'unmatched', 'results'])
  assert.equal(j.confident, true)
  assert.match(j.confidence, /^(high|medium)$/)
  assert.equal(j.results.length, 3)
  assert.deepEqual(Object.keys(j.results[0]).sort(), ['category', 'name', 'pack', 'score', 'usage'])
  assert.match(j.results[0].usage, /^Image\(solar: \.cart/)
  const human = run(['search', 'bell'])
  assert.match(human.out, /^"bell" -> \d+ results?   \(confidence: (high|medium)\)\n\s*1\s+bell\s+notifications/)
  const cat = JSON.parse(run(['search', 'user', '--category', 'security', '--json']).out)
  assert.ok(cat.results.every((x) => x.category === 'security'))
  assert.equal(run(['search', 'zzzzqqqq']).code, 0, 'no match is an answer, not a failure')
})

test('search: says so when nothing fits (confidence signal in human and --json output)', () => {
  // the spike returned "figma" for "facebook logo" with no warning
  const j = run(['search', 'facebook logo', '--json'])
  assert.equal(j.code, 0, 'no confident match still exits 0: an agent that checks exit codes must keep the candidates')
  const o = JSON.parse(j.out)
  assert.equal(o.confident, false)
  assert.match(o.confidence, /^(low|none)$/)
  assert.deepEqual(o.unmatched, ['facebook'])
  assert.match(o.message, /No confident match for "facebook logo".*no icon in this set fits/)
  const h = run(['search', 'facebook logo'])
  assert.equal(h.code, 0)
  assert.match(h.out, /NO CONFIDENT MATCH for "facebook logo"/)
  assert.match(h.out, /unknown to this icon set: facebook/)
  // When the unmatched word is the thing asked for (a brand), the tool says the set lacks it and tells the agent to stop.
  assert.match(h.out, /this set has no such icon/)
  assert.match(h.out, /do not present a generic stand-in|rather than pick a stand-in/)
  // loosely related results are labelled, never presented as a normal answer
  const loose = run(['search', 'shopee shop'])
  if (/NO CONFIDENT/.test(loose.out)) assert.match(loose.out, /weak evidence|nothing in this icon set matches/)
  const none = run(['search', 'zalo'])
  assert.equal(none.code, 0)
  assert.match(none.out, /^NO CONFIDENT MATCH for "zalo": nothing in this icon set matches/)
  // a real match must not carry the warning
  assert.doesNotMatch(run(['search', 'giỏ hàng']).out, /NO CONFIDENT/)
  // a brand request is not answered by a generic glyph that carries the brand's word: Solar's "apple" is the fruit, "x" is a cross
  const apple = JSON.parse(run(['search', 'apple logo', '--json']).out)
  assert.equal(apple.confident, false)
  assert.equal(apple.confidence, 'low')
  assert.ok(apple.results.some((r) => r.name === 'apple'), 'the candidates stay listed')
  assert.match(apple.message, /the pack has no such logo/)
  // ...while the plain icon word still finds the fruit
  assert.equal(JSON.parse(run(['search', 'apple', '--json']).out).confident, true)
  // the skill tells the agent what to do with the signal
  const md = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8')
  assert.match(md, /NO CONFIDENT MATCH/)
  assert.match(md, /do not throw the list away/)
  assert.match(md, /always exits 0/)
  assert.match(md, /head concept/)
})

test('search: plurals, gerunds, typos, context words and number words', () => {
  assert.equal(top('hearts')[0], 'hearts')
  assert.ok(top('batteries').some((n) => n.startsWith('battery')))
  assert.ok(top('favorites').some((n) => ['heart', 'star'].includes(n)))
  assert.equal(top('icon for deleting an item')[0].startsWith('trash-bin') || top('icon for deleting an item')[0].includes('minus'), true)
  assert.equal(top('downlaod')[0], 'download')
  assert.equal(top('calender')[0], 'calendar')
  assert.equal(top('nút quay lại ở thanh điều hướng')[0], 'arrow-left')
  assert.equal(top('menu 3 chấm')[0], 'menu-dots')
  assert.equal(top('three dots vertical')[0], 'menu-dots-vertical')
  assert.equal(top('download file')[0], 'file-download')
  // diacritics disambiguate when typed: tiến (forward) vs tiền (money)
  assert.equal(top('tiến tới')[0], 'arrow-right')
  assert.notEqual(top('tiền')[0], 'arrow-right')
  assert.equal(top('đèn pin')[0], 'flashlight')
  assert.equal(top('trạm xăng')[0], 'gas-station')
})

// ------------------------------------------------------------------- apple snippets

test('apple: every swiftui/uikit/appkit snippet names a case that exists in the generated SolarIcon enum', () => {
  const swiftFile = path.join(ROOT, 'apple', 'Sources', 'SolarIconsCore', 'SolarIcon.swift')
  if (!fs.existsSync(swiftFile)) return // the apple emitter has not run (or is mid-regeneration)
  const cases = new Map() // identifier -> raw value
  for (const m of fs.readFileSync(swiftFile, 'utf8').matchAll(/^\s*case `?(\w+)`?(?: = "([^"]+)")?\s*$/gm)) cases.set(m[1], m[2] ?? m[1])
  assert.equal(cases.size, solar.names.length)
  const productRe = /^SolarIcons(Bold|BoldDuotone|Broken|LineDuotone|Linear|Outline)$/
  for (const name of solar.names) {
    for (const platform of ['swiftui', 'uikit', 'appkit']) {
      const s = snip(name, 'bold-duotone', platform)
      const id = s.ref.match(/\(\.?(?:solar: )?\.(\w+), \.(\w+)\)$/)
      assert.ok(id, `${name}/${platform}: cannot parse ${s.ref}`)
      assert.equal(cases.get(id[1]), name, `${name}/${platform}: .${id[1]} is not a SolarIcon case with that raw value`)
      assert.equal(id[2], 'boldDuotone')
      assert.match(s.code.find((l) => l.startsWith('import SolarIcons')).slice(7), productRe)
    }
  }
})

// Compiles the printed Apple snippets for real. Slow (a few minutes), macOS + Xcode only:
//   ICONKIT_SWIFT=1 node --test tools/test/skill.test.mjs
test('apple: printed snippets compile in a throwaway consumer package (macOS swift build, iOS Simulator xcodebuild)', { skip: !process.env.ICONKIT_SWIFT && 'set ICONKIT_SWIFT=1 (needs macOS + Xcode)' }, (t) => {
  const cases = [['heart', 'linear'], ['cart-large-2', 'bold'], ['import', 'linear'], ['case', 'linear'], ['repeat', 'linear'], ['heart', 'bold-duotone'], ['case', 'bold-duotone'], ['import', 'line-duotone'], ['subscript', 'linear']]
  const build = (platforms, command) => {
    const dir = tempDir(t, 'iconkit-consumer-')
    const src = path.join(dir, 'Sources', 'Consumer')
    fs.mkdirSync(src, { recursive: true })
    const products = new Set()
    for (const platform of platforms) {
      for (const [name, style] of cases) {
        const j = JSON.parse(run(['get', name, '--style', style, '--platform', platform, '--json']).out)
        for (const l of j.dependency.lines) { const m = l.match(/\.product\(name: "([^"]+)"/); if (m) products.add(m[1]) }
        const expr = j.code.filter((l) => !l.startsWith('import ') && l.trim()).join('\n')
        const imports = j.code.filter((l) => l.startsWith('import ')).join('\n')
        const fn = `use_${platform}_${naming.camel(name)}_${naming.camel(style)}`
        // the swiftui snippet is meant to sit in a file that already imports SwiftUI
        const body = platform === 'swiftui' ? `import SwiftUI\n@MainActor func ${fn}() -> some View {\n    ${expr}\n}` : `@MainActor func ${fn}() {\n    let _ = ${expr}\n}`
        fs.writeFileSync(path.join(src, `${platform}_${fn}.swift`), `${imports}\n${body}\n`)
      }
    }
    // the accessibility forms references/ios.md documents (SwiftUI everywhere; UIKit/AppKit label via SolarIcon)
    fs.writeFileSync(path.join(src, 'a11y.swift'), `import SwiftUI
import SolarIconsLinear
@MainActor func a11y() -> some View {
    VStack {
        Image(solar: .heart, .linear)
        Image(solar: .cartLarge2, .linear, label: Text("Cart"))
        Image(decorativeSolar: .heart, .linear)
        Label("Favorites", solar: .heart, .linear)
        Text(SolarIcon.heart.accessibilityLabel)
    }
}
`)
    fs.writeFileSync(path.join(dir, 'Package.swift'), `// swift-tools-version: 5.9
import PackageDescription
let package = Package(
    name: "Consumer",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [.library(name: "Consumer", targets: ["Consumer"])],
    dependencies: [${SWIFT_SOURCE.dependency}],
    targets: [.target(name: "Consumer", dependencies: [${[...products].map((p) => `.product(name: "${p}", package: ${JSON.stringify(SWIFT_SOURCE.packageName)})`).join(', ')}])]
)
`)
    const cmd = consumerCommand(command, dir) // build products stay inside dir, which tempDir removes
    const r = spawnSync(cmd[0], cmd.slice(1), { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 })
    return r
  }
  const mac = build(['swiftui', 'appkit'], ['swift', 'build'])
  assert.equal(mac.status, 0, (mac.stdout + mac.stderr).split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
  const ios = build(['swiftui', 'uikit'], ['xcodebuild', '-scheme', 'Consumer', '-destination', 'generic/platform=iOS Simulator', 'build'])
  assert.equal(ios.status, 0, (ios.stdout + ios.stderr).split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
})

// ------------------------------------------------------------------- tabler (a style that has only part of the icons)

const tabler = packs.find((p) => p.id === 'tabler')
const TJ = (args) => JSON.parse(run([...args, '--pack', 'tabler', '--json']).out)

test('tabler: get prints the snippet of every platform for outline and for an icon that has filled, in the shape of the interface', () => {
  const expectations = {
    outline: { swiftui: 'Image(tabler: .heart, .outline)', uikit: 'UIImage.tabler(.heart, .outline)', appkit: 'NSImage.tabler(.heart, .outline)', 'android-xml': '@drawable/tabler_heart_outline', 'android-view': 'TablerOutline.drawable.tabler_heart_outline', compose: 'TablerIcons.Outline.Heart', react: '<HeartOutline />', web: 'heartOutline', sprite: '#tabler-heart-outline' },
    filled: { swiftui: 'Image(tabler: .heart, .filled)', uikit: 'UIImage.tabler(.heart, .filled)', appkit: 'NSImage.tabler(.heart, .filled)', 'android-xml': '@drawable/tabler_heart_filled', 'android-view': 'TablerFilled.drawable.tabler_heart_filled', compose: 'TablerIcons.Filled.Heart', react: '<HeartFilled />', web: 'heartFilled', sprite: '#tabler-heart-filled' },
  }
  for (const [style, byPlatform] of Object.entries(expectations)) {
    for (const [platform, ref] of Object.entries(byPlatform)) {
      const r = run(['get', 'heart', '--pack', 'tabler', '--style', style, '--platform', platform, '--json'])
      assert.equal(r.code, 0, `${style}/${platform}: ${r.out}${r.err}`)
      const j = JSON.parse(r.out)
      assert.equal(j.ref, ref, `${style}/${platform}`)
      assert.equal(j.style, style)
      assert.ok(j.code.length > 0 && j.dependency.lines.length > 0)
    }
  }
  const swiftFilled = TJ(['get', 'heart', '--style', 'filled', '--platform', 'swiftui'])
  assert.deepEqual(swiftFilled.code, ['import TablerIconsFilled', 'Image(tabler: .heart, .filled)'])
  assert.ok(swiftFilled.notes.some((n) => /TablerFilledIcon/.test(n) && /does not compile/.test(n)), 'the Swift note names the partial style enum')
  assert.match(TJ(['get', 'heart', '--style', 'filled', '--platform', 'react']).code.join('\n'), /from '@iconkit\/icons-tabler\/react\/filled'/)
  assert.match(TJ(['get', 'heart', '--style', 'filled', '--platform', 'sprite']).code.join('\n'), /sprite\/filled\.svg#tabler-heart-filled/)
  // strokeWidth only on outline
  assert.ok(TJ(['get', 'heart', '--style', 'outline', '--platform', 'react']).notes.some((n) => /strokeWidth prop applies/.test(n)))
  assert.ok(!TJ(['get', 'heart', '--style', 'filled', '--platform', 'react']).notes.some((n) => /strokeWidth/.test(n)))
})

test('tabler: an icon without a filled form is refused with a clear error naming the styles it has (text and --json), outline still works', () => {
  assert.equal(tabler.has('a-b', 'filled'), false)
  for (const platform of ['swiftui', 'uikit', 'appkit', 'android-xml', 'android-view', 'compose', 'react', 'web', 'sprite']) {
    const r = run(['get', 'a-b', '--pack', 'tabler', '--style', 'filled', '--platform', platform])
    assert.equal(r.code, 1, platform)
    assert.match(r.err, /"a-b" has no "filled" style in pack "tabler" \(1056 of 5525 icons have it\)\. Styles it has: outline\./)
    assert.equal(r.out, '', 'nothing is printed on stdout')
    const j = JSON.parse(run(['get', 'a-b', '--pack', 'tabler', '--style', 'filled', '--platform', platform, '--json']).out)
    assert.deepEqual(j.error.code, 'style_unavailable')
    assert.deepEqual(j.error.suggestions, ['outline'])
    assert.equal(run(['get', 'a-b', '--pack', 'tabler', '--style', 'outline', '--platform', platform]).code, 0, platform)
  }
  const info = run(['info', 'a-b', '--pack', 'tabler', '--style', 'filled', '--json'])
  assert.equal(info.code, 1)
  assert.equal(JSON.parse(info.out).error.code, 'style_unavailable')
})

test('tabler: info lists the styles of an icon, search says which styles a hit has when not all, and --style filled returns only icons that have it', () => {
  assert.deepEqual(TJ(['info', 'heart']).styles, ['outline', 'filled'])
  assert.deepEqual(TJ(['info', 'a-b']).styles, ['outline'])
  assert.match(run(['info', 'a-b', '--pack', 'tabler']).out, /styles: outline \(no filled form\)/)
  assert.match(run(['info', 'heart', '--pack', 'tabler']).out, /styles: outline, filled\n/)
  // a hit without --style: the styles it has, only when it is not all of them
  const abacus = TJ(['search', 'abacus']).results.find((r) => r.name === 'abacus')
  assert.deepEqual(abacus.styles, ['outline'])
  assert.equal(TJ(['search', 'heart']).results.find((r) => r.name === 'heart').styles, undefined)
  assert.match(run(['search', 'abacus', '--pack', 'tabler']).out, /abacus .*\(outline only\)/)
  // --style filled: every result has a filled form, and the first pick that has it is still first
  const filled = new Set(tabler.namesIn('filled'))
  for (const q of ['heart', 'settings', 'home', 'user', 'abacus', 'notification', 'trash', 'tìm kiếm', 'cài đặt']) {
    const r = TJ(['search', q, '--style', 'filled', '--limit', '20'])
    // (round 7: an icon without the form is never a quiet substitute, but it can be the FIRST row, marked hasStyle:false, when it is the best answer of the words; every other row has the form)
    assert.ok(r.results.every((x, i) => filled.has(x.name) || (i === 0 && x.hasStyle === false)), `${q}: ${r.results.map((x) => x.name).filter((n) => !filled.has(n))} have no filled form and are not marked`)
  }
  assert.equal(TJ(['search', 'heart', '--style', 'filled']).results[0].name, 'heart')
  assert.equal(TJ(['search', 'abacus', '--style', 'filled']).confident, false, 'abacus has no filled form: not a confident answer')
  assert.equal(TJ(['search', 'abacus', '--style', 'filled']).results[0].hasStyle, false)
  // list: 1056 with --style filled, 5525 without
  assert.equal(TJ(['list', '--style', 'filled']).length, 1056)
  assert.equal(TJ(['list']).length, 5525)
  assert.equal(TJ(['list', '--style', 'outline']).length, 5525)
  assert.ok(TJ(['list', '--style', 'filled']).every((r) => filled.has(r.name)))
  // styles and packs say the style is partial
  const styles = TJ(['styles'])
  assert.deepEqual(styles.map((r) => [r.id, r.coverage, r.icons, r.of]), [['outline', undefined, undefined, undefined], ['filled', 'partial', 1056, 5525]])
  assert.deepEqual(TJ(['packs'])[0].partialStyles, { filled: 1056 })
  assert.match(run(['styles', '--pack', 'tabler']).out, /only 1056 of 5525 icons have it/)
  assert.match(run(['packs', '--pack', 'tabler']).out, /partial styles: filled has only 1056 of the 5525 icons/)
})

// ---------------------------------------------------------------- start-up cost
// The skill folder is what people copy into their projects, so it holds the catalogs and the scripts and nothing derived from them (no precomputed search indexes):
// start-up is kept low by loading and indexing only what a command needs.
test('skill folder: it holds the catalogs and no derived search data, and a search with --pack reads and indexes only that pack\'s catalog', () => {
  assert.deepEqual(fs.readdirSync(path.join(SKILL, 'catalog')).sort(), config.packs.map((id) => `${id}.json`).sort(), 'one catalog file per pack, nothing else')
  assert.deepEqual(lib.loadPacks(path.join(SKILL, 'catalog'), 'tabler').map((p) => p.id), ['tabler'])
  assert.deepEqual(lib.loadPacks().map((p) => p.id), config.packs.slice().sort())
  // a copy whose other catalogs are unreadable still answers a search for one pack (only that catalog is read), and says so for a pack that is damaged
  const dir = scratch('skill-lazy-')
  const copy = path.join(dir, config.skillName)
  fs.cpSync(SKILL, copy, { recursive: true })
  const copyCli = path.join(copy, 'scripts', 'icons.mjs')
  const q = (pack) => JSON.parse(run(['search', 'settings', '--pack', pack, '--json'], { cli: copyCli, cwd: dir }).out)
  const want = Object.fromEntries(config.packs.map((id) => [id, q(id).results.map((r) => r.name)]))
  for (const id of config.packs) fs.writeFileSync(path.join(copy, 'catalog', `${id}.json`), id === 'tabler' ? fs.readFileSync(path.join(SKILL, 'catalog', 'tabler.json')) : '{ not json')
  assert.deepEqual(q('tabler').results.map((r) => r.name), want.tabler, 'tabler answers with every other catalog damaged')
  assert.notEqual(runAll(['search', 'settings', '--json'], { cli: copyCli, cwd: dir }).code, 0, 'without --pack every catalog is read, so a damaged one is seen')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('skill folder: a search builds the index of the searched pack only, and a throwaway skill holds just its own catalog', async () => {
  const mod = await import(`${pathToFileURL(CLI).href}?v=${Math.random()}`) // a fresh copy of the engine: nothing indexed yet
  const only = mod.loadPacks(path.join(SKILL, 'catalog'), 'solar')
  assert.equal(only.length, 1)
  assert.equal(mod.searchWithConfidence('settings', { packs: only, pack: 'solar' }).results[0].pack, 'solar')
  assert.ok(only[0].index, 'the searched pack is indexed')
  assert.ok(mod.loadPacks().filter((p) => p.id !== 'solar').every((p) => !p.index), 'no other pack was indexed')
  const gen = await genSkill()
  assert.deepEqual(fs.readdirSync(path.join(gen.dir, 'catalog')).sort(), ['solar.json'])
  assert.equal(run(['search', 'heart', '--json'], { cli: gen.cli }).code, 0)
  gen.cleanup()
})

test('search: a former name that is also the first word of a family of icons does not put the renamed icon above its siblings (tabler ball, lucide columns), and verify still reports the rename', () => {
  const ball = TJ(['search', 'ball', '--limit', '12'])
  const names = ball.results.map((r) => r.name)
  for (const n of ['ball-baseball', 'ball-basketball', 'ball-bowling', 'ball-football', 'ball-tennis', 'ball-volleyball']) assert.ok(names.includes(n), `ball finds ${n}`)
  assert.notEqual(names[0], 'ball-basketball', 'the rename (ball -> ball-basketball) is not a reason to rank basketball first')
  assert.match(run(['verify', 'ball', '--pack', 'tabler']).out, /renamed {2}ball -> ball-basketball/)
  // the same word in another pack: the renamed icon is found, in the order of its siblings
  const columns = JSON.parse(run(['search', 'columns', '--pack', 'lucide', '--json', '--limit', '8']).out).results.map((r) => r.name)
  assert.ok(columns.includes('columns-2') && columns.length >= 3)
  assert.match(run(['verify', 'columns', '--pack', 'lucide']).out, /renamed {2}columns -> columns-2/)
  // a former name that is not a word of the new name keeps its bonus (stars -> sparkles)
  assert.ok(JSON.parse(run(['search', 'stars', '--pack', 'lucide', '--json']).out).results.some((r) => r.name === 'sparkles'))
})

test('tabler: get prints the selected / active toggle of every platform for an icon that has filled, and says there is none for an icon that has not', () => {
  const notesOf = (name, style, platform) => TJ(['get', name, '--style', style, '--platform', platform]).notes
  for (const style of ['outline', 'filled']) {
    const swift = notesOf('heart', style, 'swiftui').join('\n')
    assert.match(swift, /selected \/ active toggle \(outline when off, filled when on\): Image\(tabler: \.heart, filled: isSelected\)\./)
    assert.match(swift, /Image\(tabler: \.\.\., filled: isSelected, label: Text\("\.\.\."\)\), Image\(decorativeTabler: \.\.\., filled: isSelected\) and Label\("\.\.\.", tabler: \.\.\., filled: isSelected\)/)
    assert.match(swift, /do not write Image\(tabler: \.heart, isSelected \? \.filled : \.outline\): the two styles belong to two icon enums \(TablerIcon, TablerFilledIcon\), so the ternary has no single type/)
    assert.match(notesOf('heart', style, 'uikit').join('\n'), /UIImage\.tabler\(\.heart, filled: isSelected\)/)
    assert.match(notesOf('heart', style, 'appkit').join('\n'), /NSImage\.tabler\(\.heart, filled: isSelected\)/)
    assert.match(notesOf('heart', style, 'compose').join('\n'), /if \(selected\) TablerIcons\.Filled\.Heart else TablerIcons\.Outline\.Heart/)
    assert.match(notesOf('heart', style, 'android-xml').join('\n'), /<selector>.*android:state_selected="true" android:drawable="@drawable\/tabler_heart_filled".*@drawable\/tabler_heart_outline/)
    assert.match(notesOf('heart', style, 'android-view').join('\n'), /if \(selected\) TablerFilled\.drawable\.tabler_heart_filled else TablerOutline\.drawable\.tabler_heart_outline/)
    assert.match(notesOf('heart', style, 'react').join('\n'), /\{selected \? <HeartFilled \/> : <HeartOutline \/>\}/)
    assert.match(notesOf('heart', style, 'web').join('\n'), /toElement\(selected \? heartFilled : heartOutline, \{ size \}\)/)
    assert.match(notesOf('heart', style, 'sprite').join('\n'), /selected \? '\/sprite\/filled\.svg#tabler-heart-filled' : '\/sprite\/outline\.svg#tabler-heart-outline'/)
  }
  // an icon without a filled form: no toggle on any platform; keep outline and change colour, never another icon
  for (const platform of ['swiftui', 'uikit', 'appkit', 'android-xml', 'android-view', 'compose', 'react', 'web', 'sprite']) {
    const notes = notesOf('a-b', 'outline', platform).join('\n')
    assert.match(notes, /a-b has no filled form, so there is no outline\/filled toggle for it on any platform: keep outline in both states and show the selected state with colour/, platform)
    assert.match(notes, /Do not swap in another icon/, platform)
    assert.ok(!/filled: isSelected|if \(selected\)|selected \?/.test(notes), `${platform}: no toggle code for an icon without a filled form`)
  }
  // the other packs have no such notes (their styles all cover every icon)
  assert.ok(!run(['get', 'heart', '--pack', 'phosphor', '--style', 'fill', '--platform', 'swiftui']).out.includes('isSelected'))
})

test('tabler: info for an icon that has only some styles prints the concrete references of the styles it has, never a <Style> placeholder', () => {
  const only = run(['info', 'a-b', '--pack', 'tabler']).out
  assert.match(only, /^swiftui {2}Image\(tabler: \.aB, \.outline\)$/m)
  assert.match(only, /^drawable tabler_a_b_outline$/m)
  assert.match(only, /^compose {2}TablerIcons\.Outline\.AB$/m)
  assert.match(only, /^react {4}ABOutline$/m)
  assert.match(only, /^webData {2}aBOutline$/m)
  assert.match(only, /^sprite {3}tabler-a-b-outline$/m)
  assert.ok(!/<style|<Style|<style_snake_case>/.test(only), 'no placeholder for an icon that has one style')
  assert.deepEqual(TJ(['info', 'a-b']).identifiers, { swiftui: 'Image(tabler: .aB, .outline)', drawable: 'tabler_a_b_outline', compose: 'TablerIcons.Outline.AB', react: 'ABOutline', webData: 'aBOutline', sprite: 'tabler-a-b-outline' })
  // an icon that has every style keeps the pattern; a pack whose styles all cover every icon is unchanged
  assert.match(run(['info', 'heart', '--pack', 'tabler']).out, /^swiftui {2}Image\(tabler: \.heart, \.<style>\)$/m)
  assert.match(run(['info', 'heart', '--pack', 'phosphor']).out, /<style>/)
})

test('search: a style id typed as a word is read as --style with a printed note (tabler and phosphor), not as a search term', () => {
  const filled = new Set(tabler.namesIn('filled'))
  for (const [q, first] of [['user filled', 'user'], ['settings filled', 'settings'], ['heart filled', 'heart'], ['filled heart', 'heart']]) {
    const r = TJ(['search', q, '--limit', '20'])
    assert.equal(r.results[0].name, first, q)
    assert.ok(r.results.every((x) => filled.has(x.name)), `${q}: only icons that have a filled form`)
    assert.ok(!r.results.some((x) => /bucket|droplet/.test(x.name)), `${q}: "filled" is not paint`)
    assert.equal(r.styleRead.style, 'filled')
    assert.ok(r.notes.some((n) => n.code === 'style_read' && /read "filled" as --style filled/.test(n.text)), q)
    assert.equal(r.confidence, 'high', q)
  }
  assert.match(run(['search', 'user filled', '--pack', 'tabler']).out, /note: read "filled" as --style filled, not as a search word \(searched "user"/)
  // without --pack the look word is read for every pack in its own way (Tabler `filled`, Heroicons `solid`, Phosphor `fill`, Solar `bold`, Bootstrap the -fill twin); only Lucide, which has no filled form, is left out
  const all = JSON.parse(run(['search', 'settings filled', '--json'], { all: true }).out)
  assert.deepEqual(Object.keys(all.lookRead.byPack).sort(), ['bootstrap', 'heroicons', 'material', 'phosphor', 'solar', 'tabler'])
  assert.deepEqual(all.lookRead.leftOut, ['lucide'])
  assert.ok(all.results.every((r) => r.pack !== 'lucide') && all.results.some((r) => r.pack === 'tabler'))
  assert.match(all.notes.find((n) => n.code === 'look_read').text, /--style filled in tabler.*Left out, they have no filled form: lucide/)
  // the platform usage uses the style that was read
  assert.match(run(['search', 'user filled', '--pack', 'tabler', '--platform', 'swiftui']).out, /Image\(tabler: \.user, \.filled\)/)
  // the top icon has no filled form: said the way --style says it, with what to do
  const gap = run(['search', 'abacus filled', '--pack', 'tabler'])
  assert.match(gap.out, /^NO FILLED ICON for "abacus filled": the icon exists, but not in the filled style\./)
  assert.match(gap.out, /"abacus" has no filled form \(styles it has: outline\)\. Keep outline in both states and show the selected state with colour; never substitute another icon\./)
  const gj = JSON.parse(run(['search', 'abacus filled', '--pack', 'tabler', '--json']).out)
  assert.equal(gj.confident, false)
  assert.deepEqual(gj.styleGap, { name: 'abacus', pack: 'tabler', style: 'filled', has: ['outline'] })
  assert.deepEqual(gj.unmatched, [], 'abacus is not an unknown word')
  assert.deepEqual(TJ(['search', 'abacus', '--style', 'filled']).styleGap?.name, 'abacus', 'an explicit --style says the same')
  // phosphor: its style id "fill" is not a word of any icon name, so "settings fill" is a style; "regular", "thin" too
  for (const [q, first, style] of [['settings fill', 'gear', 'fill'], ['heart fill', 'heart', 'fill'], ['heart duotone', 'heart', 'duotone'], ['bell thin', 'bell', 'thin']]) {
    const r = JSON.parse(run(['search', q, '--pack', 'phosphor', '--json']).out)
    assert.equal(r.results[0].name, first, q)
    assert.equal(r.styleRead.style, style, q)
    assert.ok(r.notes.some((n) => n.code === 'style_read'), q)
    assert.equal(r.confidence, 'high', q)
  }
  // solar: a two-word style id ("bold duotone")
  assert.equal(JSON.parse(run(['search', 'heart bold duotone', '--pack', 'solar', '--json']).out).styleRead.style, 'bold-duotone')
  // an explicit --style is never overridden, a lone style word is a search word, and a style id that is also an icon's word stays a word
  assert.equal(TJ(['search', 'user filled', '--style', 'outline']).styleRead, undefined)
  assert.equal(TJ(['search', 'filled']).styleRead, undefined)
  for (const [q, pack] of [['text bold', 'solar'], ['light mode', 'phosphor'], ['bold', 'phosphor']]) {
    assert.equal(JSON.parse(run(['search', q, '--pack', pack, '--json']).out).styleRead, undefined, q)
  }
  assert.equal(JSON.parse(run(['search', 'text bold', '--pack', 'solar', '--json']).out).results[0].name, 'text-bold')
  assert.equal(JSON.parse(run(['search', 'light mode', '--pack', 'phosphor', '--json']).out).results[0].name, 'sun')
  // SKILL.md tells the agent to pass styles with --style
  assert.match(fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8'), /\*\*Pass a style with `--style <s>`, never as a search word\*\*/)
})

test('references: the iOS reference shows the style toggle, says why a ternary on the style argument does not compile, and spells the missing icon in Swift', () => {
  const ios = fs.readFileSync(path.join(SKILL, 'references', 'ios.md'), 'utf8')
  assert.match(ios, /### Toggle between outline and filled \(selected \/ active state\)/)
  assert.match(ios, /Image\(tabler: \.heart, filled: isSelected\)/)
  assert.match(ios, /\*\*A ternary on the style argument does not compile\*\*: `Image\(tabler: \.heart, isSelected \? \.filled : \.outline\)` fails with "failed to produce diagnostic for expression"/)
  assert.match(ios, /`\.filled` is a member of `TablerFilledIconStyle` and `\.outline` of `TablerIconStyle`, each going with its own icon enum/)
  assert.ok(!/\.a-b/.test(ios), 'a kebab name is not a Swift member: the example is .aB')
  assert.match(ios, /`Image\(tabler: \.aB, \.filled\)` does not compile/)
  assert.ok(!ios.includes("Type 'TablerIconStyle' has no member 'filled'"), 'the real error without the filled product is "reference to member"')
  assert.match(ios, /`reference to member 'filled' cannot be resolved without a contextual type`/)
  // the other packs' selected-state pair: one icon enum, so the ternary compiles; the wording is the same in every reference
  for (const [label, a, b] of [['solar', 'linear', 'bold'], ['heroicon', 'outline', 'solid'], ['phosphor', 'regular', 'fill']]) {
    assert.ok(ios.includes(`**Selected / active state** (\`${a}\` unselected, \`${b}\` selected): both styles share one icon enum, so a ternary on the style argument compiles: \`Image(${label}: .heart, isSelected ? .${b} : .${a})\``), label)
  }
  const android = fs.readFileSync(path.join(SKILL, 'references', 'android.md'), 'utf8')
  const web = fs.readFileSync(path.join(SKILL, 'references', 'web.md'), 'utf8')
  for (const [a, b] of [['linear', 'bold'], ['outline', 'solid'], ['regular', 'fill'], ['outline', 'filled']]) {
    assert.ok(android.includes(`**Selected / active state** (\`${a}\` unselected, \`${b}\` selected): a plain if/else`), `android ${a}/${b}`)
    assert.ok(web.includes(`**Selected / active state** (\`${a}\` unselected, \`${b}\` selected): a plain if/else`), `web ${a}/${b}`)
  }
  assert.match(android, /selected \/ active state\)\n\nA plain if\/else between the two references[^]*<selector>[^]*never substitute another icon/)
  assert.match(web, /\{selected \? <HeartFilled \/> : <HeartOutline \/>\}[^]*keep `outline` in both states and change the colour or `strokeWidth`; never substitute another icon/)
})

test('tabler: the other packs\' catalogs are unchanged in shape (no partial map, no per-icon styles) and their output has no coverage fields', () => {
  for (const id of ['solar', 'lucide', 'heroicons', 'phosphor']) {
    const head = fs.readFileSync(path.join(SKILL, 'catalog', `${id}.json`), 'utf8').slice(0, 4000)
    assert.ok(!head.includes('"partial"'), id)
    assert.ok(!head.includes('"coverage"'), id)
    assert.equal(JSON.parse(run(['packs', '--pack', id, '--json']).out)[0].partialStyles, undefined, id)
  }
  assert.ok(!run(['styles', '--pack', 'solar']).out.includes('only '))
  assert.equal(JSON.parse(run(['search', 'heart', '--pack', 'solar', '--json']).out).results.every((r) => r.styles === undefined), true)
})

test('tabler: brand-* logos are found by brand requests ("github logo", "logo facebook", Vietnamese), carry the trademark note, and the misleading names have their note', () => {
  for (const [q, name] of [['github logo', 'brand-github'], ['logo facebook', 'brand-facebook'], ['logo của spotify', 'brand-spotify'], ['thương hiệu youtube', 'brand-youtube'], ['x logo', 'brand-x'], ['logo tiktok', 'brand-tiktok']]) {
    const r = TJ(['search', q])
    assert.equal(r.results[0].name, name, q)
    assert.equal(r.confidence, 'high', q)
    assert.ok(r.notes.some((n) => n.code === 'brand' && /trademark/.test(n.text)), `${q}: trademark note`)
  }
  assert.equal(TJ(['packs'])[0].brandLogos, 378)
  assert.equal(TJ(['list', '--category', 'brands']).length, 378)
  assert.equal(TJ(['search', 'zalo logo']).confident, false)
  // the drawing of these names is not their usual meaning: the usual icon comes first, the named one carries the note
  for (const [name, use] of [['notification', 'bell'], ['dashboard', 'layout-dashboard'], ['location', 'map-pin'], ['window', 'app-window'], ['badge', 'rosette-discount-check']]) {
    const r = TJ(['search', name, '--limit', '4'])
    assert.equal(r.results[0].name, use, name)
    assert.ok(r.results.find((x) => x.name === name)?.note, `${name} carries a note`)
    assert.ok(TJ(['info', name]).misleading, `${name}: info says it is misleading`)
  }
  // generic words among the former names do not outrank the icon of that word
  assert.equal(TJ(['search', 'grid']).results[0].name, 'layout-grid', '"grid" is a former name of layout-grid-add: the pack\'s own pick comes first')
  // (the other single-word former names, ball -> ball-basketball, sunshine -> sunrise, ground -> circuit-ground, are documented upstream renames of the only icon that carries the word; see the report)
})

// Tabler's `filled` style has only part of the icons: the skill prints the snippet for an icon that has it, refuses one that has not, and the printed text compiles against the real products.
// ICONKIT_SWIFT=1 node --test tools/test/skill.test.mjs
test('tabler apple: printed snippets for outline and filled compile; the same snippet with `.filled` on an icon without it does not', { skip: !process.env.ICONKIT_SWIFT && 'set ICONKIT_SWIFT=1 (needs macOS + Xcode)' }, (t) => {
  const cases = [['heart', 'outline'], ['heart', 'filled'], ['settings', 'filled'], ['a-b', 'outline'], ['brand-github', 'outline'], ['repeat', 'outline']]
  const make = (extra, platforms, command) => {
    const dir = tempDir(t, 'iconkit-tabler-snippets-')
    const src = path.join(dir, 'Sources', 'Consumer')
    fs.mkdirSync(src, { recursive: true })
    const products = new Set()
    for (const platform of platforms) {
      for (const [name, style] of cases) {
        const j = JSON.parse(run(['get', name, '--pack', 'tabler', '--style', style, '--platform', platform, '--json']).out)
        for (const l of j.dependency.lines) { const m = l.match(/\.product\(name: "([^"]+)"/); if (m) products.add(m[1]) }
        const expr = j.code.filter((l) => !l.startsWith('import ') && l.trim()).join('\n')
        const imports = j.code.filter((l) => l.startsWith('import ')).join('\n')
        const fn = `use_${platform}_${naming.camel(name)}_${naming.camel(style)}`
        const body = platform === 'swiftui' ? `import SwiftUI\n@MainActor func ${fn}() -> some View {\n    ${expr}\n}` : `@MainActor func ${fn}() {\n    let _ = ${expr}\n}`
        fs.writeFileSync(path.join(src, `${platform}_${fn}.swift`), `${imports}\n${body}\n`)
      }
    }
    if (extra) fs.writeFileSync(path.join(src, 'extra.swift'), extra)
    fs.writeFileSync(path.join(dir, 'Package.swift'), `// swift-tools-version: 5.9
import PackageDescription
let package = Package(
    name: "Consumer",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [.library(name: "Consumer", targets: ["Consumer"])],
    dependencies: [${SWIFT_SOURCE.dependency}],
    targets: [.target(name: "Consumer", dependencies: [${[...products].map((p) => `.product(name: "${p}", package: ${JSON.stringify(SWIFT_SOURCE.packageName)})`).join(', ')}])]
)
`)
    const cmd = consumerCommand(command, dir)
    return spawnSync(cmd[0], cmd.slice(1), { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 })
  }
  const errors = (r) => (r.stdout + r.stderr).split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n')
  const mac = make(null, ['swiftui', 'appkit'], ['swift', 'build'])
  assert.equal(mac.status, 0, errors(mac))
  const ios = make(null, ['swiftui', 'uikit'], ['xcodebuild', '-scheme', 'Consumer', '-destination', 'generic/platform=iOS Simulator', 'build'])
  assert.equal(ios.status, 0, errors(ios))
  // the printed outline snippet of an icon without a filled form, with the style swapped: the compiler refuses it (the CLI never prints it)
  const printed = JSON.parse(run(['get', 'a-b', '--pack', 'tabler', '--style', 'outline', '--platform', 'swiftui', '--json']).out).code.find((l) => l.startsWith('Image('))
  assert.match(printed, /\.outline\)$/)
  const bad = make(`import SwiftUI\nimport TablerIconsOutline\nimport TablerIconsFilled\n@MainActor func bad() -> some View {\n    ${printed.replace('.outline)', '.filled)')}\n}\n`, ['swiftui'], ['swift', 'build'])
  assert.notEqual(bad.status, 0, 'an icon without a filled version must not compile')
  console.log('tabler swift diagnostic:', (bad.stdout + bad.stderr).split('\n').filter((l) => /error:/.test(l)).slice(0, 2).join(' | '))
  // the toggle the note prints compiles (SwiftUI, UIKit and AppKit forms taken from the printed notes); the ternary the note warns about does not
  const note = (platform) => JSON.parse(run(['get', 'heart', '--pack', 'tabler', '--style', 'outline', '--platform', platform, '--json']).out).notes.join('\n')
  const swiftToggle = note('swiftui').match(/: (Image\(tabler: \.heart, filled: isSelected\))\./)[1]
  const uiToggle = note('uikit').match(/(UIImage\.tabler\(\.heart, filled: isSelected\))/)[1]
  const nsToggle = note('appkit').match(/(NSImage\.tabler\(\.heart, filled: isSelected\))/)[1]
  const good = make(`import SwiftUI\nimport TablerIconsFilled\n@MainActor func toggle(isSelected: Bool) -> some View {\n    ${swiftToggle}\n}\n@MainActor func toggleNS(isSelected: Bool) -> NSImage {\n    ${nsToggle}\n}\n`, ['swiftui', 'appkit'], ['swift', 'build'])
  assert.equal(good.status, 0, errors(good))
  const goodIos = make(`import SwiftUI\nimport UIKit\nimport TablerIconsFilled\n@MainActor func toggle(isSelected: Bool) -> some View {\n    ${swiftToggle}\n}\nfunc toggleUI(isSelected: Bool) -> UIImage {\n    ${uiToggle}\n}\n`, ['swiftui', 'uikit'], ['xcodebuild', '-scheme', 'Consumer', '-destination', 'generic/platform=iOS Simulator', 'build'])
  assert.equal(goodIos.status, 0, errors(goodIos))
  const ternary = make(`import SwiftUI\nimport TablerIconsOutline\nimport TablerIconsFilled\n@MainActor func ternary(isSelected: Bool) -> some View {\n    Image(tabler: .heart, isSelected ? .filled : .outline)\n}\n`, ['swiftui'], ['swift', 'build'])
  assert.notEqual(ternary.status, 0, 'a ternary on the style argument must not compile (two icon enums), which is why the note says so')
  // the toggle with an icon that has no filled form is refused with a readable message
  const noFilled = make(`import SwiftUI\nimport TablerIconsFilled\n@MainActor func none(isSelected: Bool) -> some View {\n    Image(tabler: .aB, filled: isSelected)\n}\n`, ['swiftui'], ['swift', 'build'])
  assert.notEqual(noFilled.status, 0)
  assert.match(noFilled.stdout + noFilled.stderr, /This icon is not in TablerFilledIcon, so it has no filled version/)
})

// ----------------------------------------------------------------- glossary

/** A throwaway glossary (made-up phrases for the test, not the Vietnamese glossary). */
function tmpGlossary(files) {
  const dir = scratch('skill-glossary-')
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), typeof content === 'string' ? content : JSON.stringify(content))
  return dir
}
const GLOSSARY = {
  'solar.vi.json': { bell: ['lọ lem', 'chuông xyzuniq'], 'cart-large-2': ['xe thồ nhỏ'], heart: ['giỏ hàng'] },
  'solar.fr.json': { bell: ['cloche'] },
  'solar.ja.json': { bell: ['ベル'] },
  'README.md': '# not a glossary file',
}

test('glossary: phrases land in the catalog and info shows them', async () => {
  const dir = tmpGlossary(GLOSSARY)
  const gen = await genSkill({ glossaryDir: dir })
  const cat = JSON.parse(fs.readFileSync(path.join(gen.dir, 'catalog', 'solar.json'), 'utf8'))
  const row = (n) => cat.icons.find((r) => r[0] === n)
  assert.deepEqual(row('bell')[6], { fr: ['cloche'], ja: ['ベル'], vi: ['lọ lem', 'chuông xyzuniq'] })
  assert.deepEqual(row('heart').slice(5), [solar.icons.find((i) => i.name === 'heart').formerNames, { vi: ['giỏ hàng'] }])
  assert.ok(row('home').length <= 6, 'an icon without glossary has no 7th element')
  const info = run(['info', 'bell'], { cli: gen.cli }).out
  assert.match(info, /glossary \(vi\): lọ lem, chuông xyzuniq/)
  assert.match(info, /glossary \(fr\): cloche/)
  const j = JSON.parse(run(['info', 'bell', '--json'], { cli: gen.cli }).out)
  assert.deepEqual(j.glossary, { fr: ['cloche'], ja: ['ベル'], vi: ['lọ lem', 'chuông xyzuniq'] })
  assert.deepEqual(JSON.parse(run(['info', 'home', '--json'], { cli: gen.cli }).out).glossary, {})
  gen.cleanup()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('glossary: phrases are first-class search terms, with and without diacritics, in every language', async () => {
  const dir = tmpGlossary(GLOSSARY)
  const gen = await genSkill({ glossaryDir: dir })
  const g = (q, extra = []) => {
    const r = run(['search', q, '--json', '--limit', '5', ...extra], { cli: gen.cli })
    return JSON.parse(r.out)
  }
  for (const q of ['lọ lem', 'lo lem', 'LỌ LEM', 'Lo  Lem', 'cloche', 'ベル', 'chuông xyzuniq', 'chuong xyzuniq']) {
    const res = g(q)
    assert.equal(res.results[0].name, 'bell', q)
    assert.equal(res.confidence, 'high', `${q}: a whole phrase is as good as an alias, and its words are known words`)
    assert.deepEqual(res.unmatched, [], q)
  }
  // one word of a phrase: found, confident, but not "high" (it is a partial hit, like a tag)
  const word = g('xyzuniq')
  assert.equal(word.results[0].name, 'bell')
  assert.equal(word.confident, true)
  assert.deepEqual(word.unmatched, [])
  assert.equal(g('xe tho nho').results[0].name, 'cart-large-2')
  // one word of a phrase counts like a tag, a bit better
  assert.ok(g('lem').results.slice(0, 3).some((r) => r.name === 'bell'))
  // exact diacritics > none > different diacritics (a different word that strips to the same letters)
  const score = (q) => g(q).results.find((r) => r.name === 'bell').score
  assert.ok(score('lọ lem') > score('lo lem'), 'same diacritics beat none')
  assert.ok(score('lo lem') > score('lỏ lem'), 'none beat different diacritics')
  assert.equal(g('lỏ lem').results.some((r) => r.name === 'bell'), true, 'different diacritics still find it')
  // partial coverage: icons without phrases behave exactly as before
  const noGloss = await genSkill({ glossaryDir: path.join(SCRATCH, 'no-such-glossary-dir') }) // the committed skill now carries the real Vietnamese glossary
  const plain = (q) => JSON.parse(run(['search', q, '--json', '--limit', '5'], { cli: noGloss.cli }).out).results.map((r) => r.name)
  for (const q of ['trash', 'settings', 'shopping cart', 'mũi tên trái']) {
    assert.deepEqual(g(q).results.map((r) => r.name), plain(q), q)
  }
  // glossary and the intent table work side by side: "giỏ hàng" is a glossary phrase of heart here and a synonym of the cart icons
  const both = g('giỏ hàng').results.map((r) => r.name)
  assert.ok(both.includes('heart'), both.join())
  assert.ok(both.some((n) => n.startsWith('cart')), both.join())
  assert.equal(g('giỏ hàng', ['--pack', 'solar']).results[0].name !== undefined, true)
  gen.cleanup()
  noGloss.cleanup()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('glossary: missing directory, empty directory and an empty file all generate the same catalog as no glossary', async () => {
  const none = await genSkill({ glossaryDir: path.join(SCRATCH, 'no-such-glossary-dir') })
  const empty = tmpGlossary({})
  const emptyGen = await genSkill({ glossaryDir: empty })
  const emptyFile = tmpGlossary({ 'solar.vi.json': {} })
  const emptyFileGen = await genSkill({ glossaryDir: emptyFile })
  const read = (g) => fs.readFileSync(path.join(g.dir, 'catalog', 'solar.json'), 'utf8')
  assert.equal(read(none), read(emptyGen))
  assert.equal(read(none), read(emptyFileGen))
  const realDir = path.join(ROOT, 'tools', 'emit', 'skill', 'glossary')
  if (!fs.readdirSync(realDir).some((f) => f.endsWith('.json'))) {
    assert.equal(read(none), fs.readFileSync(path.join(SKILL, 'catalog', 'solar.json'), 'utf8'), 'no glossary files yet: the committed catalog is the plain one')
  }
  for (const g of [none, emptyGen, emptyFileGen]) g.cleanup()
  for (const d of [empty, emptyFile]) fs.rmSync(d, { recursive: true, force: true })
})

test('glossary: bad input fails generation with a message that names the file and the problem', async () => {
  const bad = async (files) => {
    const dir = tmpGlossary(files)
    try {
      await genSkill({ glossaryDir: dir })
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
  await assert.rejects(bad({ 'solar.vi.json': { 'gio-hang': ['giỏ hàng'] } }), /glossary\/solar\.vi\.json: "gio-hang" is not an icon name in pack "solar"/)
  await assert.rejects(bad({ 'solar.vi.json': { 'cart-larg': ['x'] } }), /did you mean: .*cart-large/)
  await assert.rejects(bad({ 'solar.vi.json': { Heart: ['x'] } }), /"Heart" is not an icon name/)
  await assert.rejects(bad({ 'nosuchpack.vi.json': { heart: ['x'] } }), /"nosuchpack" is not a configured pack/)
  // a file of a configured pack that is not part of this run (a Solar-only emit) is skipped, not an error
  await bad({ 'lucide.vi.json': { heart: ['x'] } })
  await assert.rejects(bad({ 'vi.json': {} }), /file name must be <pack>\.<lang>\.json/)
  await assert.rejects(bad({ 'solar.vi.json': '{nope' }), /not valid JSON/)
  await assert.rejects(bad({ 'solar.vi.json': [] }), /must be an object/)
  await assert.rejects(bad({ 'solar.vi.json': { heart: 'tim' } }), /"heart" must be an array of strings/)
  await assert.rejects(bad({ 'solar.vi.json': { heart: ['  '] } }), /empty phrase/)
  await assert.rejects(bad({ 'solar.vi.json': { heart: ['một hai ba bốn năm sáu bảy'] } }), /more than 6 words/)
})

test('glossary: README documents the format and the matching rules; the real glossary dir only holds files the loader accepts', () => {
  const dir = path.join(ROOT, 'tools', 'emit', 'skill', 'glossary')
  const readme = fs.readFileSync(path.join(dir, 'README.md'), 'utf8')
  for (const must of ['<pack>.<lang>.json', 'diacritics', 'fails generation', 'info']) assert.ok(readme.includes(must), `README mentions ${must}`)
  assert.ok(readme.split('\n').length < 60, 'tiny README')
  for (const f of fs.readdirSync(dir)) assert.ok(f === 'README.md' || /^[a-z0-9]+\.[a-z-]+\.json$/i.test(f), f)
})

const GLOSSARY_DIR = path.join(ROOT, 'tools', 'emit', 'skill', 'glossary')
/** Packs that have a committed Vietnamese glossary (the Lucide one is added separately: this test runs for it once it exists). */
const packsWithGlossary = () => packs.filter((p) => fs.existsSync(path.join(GLOSSARY_DIR, `${p.id}.vi.json`)))

test('glossary: every committed Vietnamese glossary covers every icon of its pack and obeys the format', () => {
  assert.ok(packsWithGlossary().some((p) => p.id === 'solar'))
  for (const pack of packsWithGlossary()) {
    const file = path.join(GLOSSARY_DIR, `${pack.id}.vi.json`)
    const text = fs.readFileSync(file, 'utf8')
    const data = JSON.parse(text)
    const names = pack.names
    // (the order is the file's: JSON.parse puts an integer-like key such as Bootstrap's `123` first, so the keys are read from the lines, one icon per line)
    const lines = text.trimEnd().split('\n')
    const fileKeys = lines.slice(1, -1).map((l) => JSON.parse(`{${l.replace(/,$/, '')}}`)).map((o) => Object.keys(o)[0])
    assert.deepEqual(fileKeys, [...names].sort(), `${pack.id}: one key per icon, sorted, no extras`)
    assert.deepEqual(Object.keys(data).sort(), [...names].sort(), `${pack.id}: no duplicate key`)
    assert.equal(lines.length, names.length + 2, `${pack.id}: one icon per line, so diffs stay reviewable`)
    const problems = []
    const OLD_TONE = /o[àáảãạèéẻẽẹ](?![\p{L}])|(?<!q)u[ỳýỷỹỵ](?![\p{L}])/u
    for (const [name, phrases] of Object.entries(data)) {
      if (!Array.isArray(phrases) || phrases.length < 2) problems.push(`${pack.id}/${name}: needs at least 2 phrases`)
      const seen = new Set()
      for (const p of phrases) {
        if (typeof p !== 'string' || p !== p.trim().replace(/\s+/g, ' ')) problems.push(`${pack.id}/${name}: "${p}" is not trimmed`)
        else if (p !== p.toLowerCase()) problems.push(`${pack.id}/${name}: "${p}" is not lower case`)
        else if (p !== p.normalize('NFC')) problems.push(`${pack.id}/${name}: "${p}" is not NFC`)
        const n = lib.normalize(String(p))
        if (!n) problems.push(`${pack.id}/${name}: empty phrase`)
        if (n.split(' ').length > 6) problems.push(`${pack.id}/${name}: "${p}" is longer than 6 words`)
        if (OLD_TONE.test(p)) problems.push(`${pack.id}/${name}: "${p}" uses the old tone placement (write xóa, hủy, hòa, khỏe)`)
        if (seen.has(p)) problems.push(`${pack.id}/${name}: "${p}" twice`)
        seen.add(p)
      }
    }
    assert.deepEqual(problems, [])
    // a phrase that sits on very many icons is a family name at most ("người dùng", "thư viện ảnh"), never a generic word
    const count = new Map()
    for (const phrases of Object.values(data)) for (const p of new Set(phrases.map((x) => lib.normalize(x)))) count.set(p, (count.get(p) ?? 0) + 1)
    assert.deepEqual([...count].filter(([, c]) => c > 20), [], `${pack.id}: phrases on more than 20 icons`)
  }
})

test('glossary: the committed catalogs carry exactly the glossary files, and old and new tone placement are one spelling', () => {
  for (const pack of packsWithGlossary()) {
    const data = JSON.parse(fs.readFileSync(path.join(GLOSSARY_DIR, `${pack.id}.vi.json`), 'utf8'))
    const cat = JSON.parse(fs.readFileSync(path.join(SKILL, 'catalog', `${pack.id}.json`), 'utf8'))
    for (const row of cat.icons) assert.deepEqual(row[6]?.vi, data[row[0]], `${pack.id}/${row[0]}`)
  }
  const names = (q) => solarSearch(q, { limit: 5 }).map((r) => r.name)
  assert.deepEqual(names('xoá'), names('xóa'))
  assert.deepEqual(names('huỷ liên kết'), names('hủy liên kết'))
  assert.equal(solarSearch('xóa', { limit: 1 })[0].meta.ev, solarSearch('xoá', { limit: 1 })[0].meta.ev)
})

// ------------------------------------------------------------ search quality

const top = (q, n = 5) => solarSearch(q, { limit: n }).map((r) => r.name)

test('search: known failures of the spike are fixed', () => {
  // Vietnamese d-bar and synonym keys stored without diacritics
  assert.equal(lib.normalize('Đóng ĐẶT đã'), 'dong dat da')
  assert.deepEqual(top('đóng'), top('dong'))
  assert.deepEqual(top('cài đặt'), top('cai dat'))
  // literal single-word icon beats compounds that contain a synonym
  assert.equal(top('settings gear')[0], 'settings')
  assert.equal(top('cài đặt')[0], 'settings')
  assert.equal(top('settings')[0], 'settings')
  // "close" / "dong" find the close icons first
  assert.equal(top('close')[0], 'close')
  assert.ok(top('đóng').includes('close'))
  // a bare one-letter token must not match every "-x" suffix
  const x = solarSearch('x', { limit: 20 })
  assert.ok(x.length <= 3 && x[0].name === 'close', `x -> ${x.map((r) => r.name)}`)
  assert.ok(x.every((r) => !r.name.endsWith('-x')))
  // plain icon beats decorated variants
  assert.equal(top('bell')[0], 'bell')
  assert.equal(top('heart')[0], 'heart')
  assert.equal(top('home')[0], 'home')
  assert.equal(top('logout')[0], 'logout')
  assert.equal(top('cart')[0], 'cart')
  // exact kebab / glued name
  assert.equal(top('cart-large-2')[0], 'cart-large-2')
  assert.equal(top('cartlarge2')[0], 'cart-large-2')
  assert.equal(top('cart large 2')[0], 'cart-large-2')
  // small typo
  assert.ok(top('notificaton').some((n) => n.startsWith('notification') || n === 'bell'))
})

test('search: a phrase that spells an icon beats icons that merely share its words; a lone shared word is never "high"', () => {
  // review finding: "pie chart report" ranked file-chart above pie-chart
  assert.equal(top('pie chart report')[0], 'pie-chart')
  assert.equal(top('pie chart')[0], 'pie-chart')
  assert.equal(top('report pie chart')[0], 'pie-chart')
  // the rule is general, not a special case: a compound query still prefers the one icon that covers both words
  assert.equal(top('download file')[0], 'file-download')
  // "settings" is a functional word (a screen name, not a picture) once the query has other content: "arrow left" is the content
  // (the result changed from `settings` to `arrow-left` when functional words were down-weighted; alone, "settings" is still settings)
  assert.equal(top('arrow left settings')[0], 'arrow-left')
  assert.equal(top('settings')[0], 'settings')
  // review: "grab" (a ride-hailing brand) answered "high" because hand-grab shares one word
  for (const q of ['grab', 'telegram']) {
    const r = solarSearchWc(q)
    assert.notEqual(r.confidence, 'high', `${q}: only a shared word or a tag backs the top result`)
  }
  // whole-name singles keep their high confidence
  for (const q of ['heart', 'cart', 'trash', 'bell']) assert.equal(solarSearchWc(q).confidence, 'high', q)
})

// [query, acceptable icon names (any one in the top 5)]
const EVAL = [
  // English, app-developer intents
  ['settings gear', ['settings']],
  ['shopping cart', ['cart', 'cart-large', 'cart-large-2', 'cart-2']],
  ['add to cart', ['cart-plus']],
  ['notification bell', ['bell', 'notification-unread']],
  ['logout button', ['logout', 'logout-2', 'logout-3']],
  ['sign in', ['login', 'login-2', 'login-3']],
  ['close dialog', ['close', 'close-circle']],
  ['delete item', ['trash-bin-minimalistic', 'trash-bin-2', 'trash-bin-trash']],
  ['search field', ['magnifier']],
  ['favorite', ['heart', 'star']],
  ['share', ['share', 'square-share-line']],
  ['download file', ['download', 'file-download', 'download-minimalistic']],
  ['upload photo', ['upload', 'upload-minimalistic', 'gallery-send']],
  ['back arrow', ['arrow-left', 'alt-arrow-left']],
  ['edit profile', ['pen', 'pen-new-square', 'user-pen']],
  ['user avatar', ['user-circle', 'user', 'user-rounded']],
  ['lock password', ['lock-password', 'lock', 'password']],
  ['show password', ['eye']],
  ['hide password', ['eye-closed', 'eye-off']],
  ['calendar picker', ['calendar', 'calendar-date']],
  ['credit card payment', ['card', 'card-2']],
  ['map pin location', ['map-point', 'point-on-map']],
  ['phone call', ['phone', 'phone-calling']],
  ['send message', ['plane', 'send-square', 'chat-round', 'chat-square']],
  ['email', ['letter', 'letter-opened']],
  ['camera', ['camera']],
  ['refresh data', ['refresh', 'restart']],
  ['filter list', ['filter']],
  ['sort order', ['sort', 'sort-vertical']],
  ['dark mode', ['moon', 'moon-stars']],
  ['wifi', ['wi-fi']],
  ['bluetooth', ['bluetooth']],
  ['home tab', ['home', 'home-2', 'home-angle']],
  ['hamburger menu', ['hamburger-menu']],
  ['more options three dots', ['menu-dots', 'menu-dots-vertical']],
  ['info', ['info-circle', 'info-square']],
  ['warning', ['danger-triangle', 'danger-circle']],
  ['help', ['question-circle', 'help']],
  ['copy', ['copy']],
  ['link', ['link', 'link-round']],
  ['attach file', ['paperclip']],
  ['play video', ['play', 'play-circle']],
  ['microphone', ['microphone', 'microphone-2']],
  ['volume mute', ['volume-off', 'muted']],
  ['bookmark', ['bookmark']],
  ['star rating', ['star', 'star-half']],
  ['gift', ['gift']],
  ['trophy', ['cup-star', 'cup']],
  ['qr code', ['qr-code']],
  ['fingerprint', ['fingerprint']],
  ['wallet', ['wallet', 'wallet-2']],
  ['calculator', ['calculator']],
  ['chart analytics', ['chart', 'graph-up', 'pie-chart', 'chart-2']],
  ['language translation', ['translation', 'translate', 'globe']],
  ['dashboard', ['widget', 'chart-square', 'pie-chart']],
  ['undo', ['undo-left', 'undo-left-round']],
  ['zoom in', ['magnifier-zoom-in']],
  ['power button', ['power']],
  ['fullscreen', ['full-screen']],
  ['lightbulb idea', ['lightbulb']],
  ['trending up', ['graph-up', 'course-up']],
  ['bug report', ['bug']],
  ['gps location services', ['gps', 'map-point']],
  ['security shield', ['shield', 'shield-check']],
  ['document', ['document', 'document-text']],
  ['folder', ['folder']],
  ['cloud upload', ['cloud-upload']],
  ['toggle switch', ['toggle-left', 'toggle-right']],
  ['slider adjust', ['slider-horizontal', 'tuning']],
  // Vietnamese, with and without diacritics
  ['cài đặt', ['settings']],
  ['cai dat', ['settings']],
  ['giỏ hàng', ['cart', 'cart-large', 'cart-large-2', 'cart-2']],
  ['gio hang', ['cart', 'cart-large', 'cart-large-2', 'cart-2']],
  ['thêm vào giỏ hàng', ['cart-plus']],
  ['chuông thông báo', ['bell', 'notification-unread']],
  ['thong bao', ['bell', 'notification-unread']],
  ['đăng xuất', ['logout', 'logout-2', 'logout-3']],
  ['dang nhap', ['login', 'login-2', 'login-3']],
  ['đóng', ['close', 'close-circle']],
  ['xóa', ['trash-bin-minimalistic', 'trash-bin-2', 'trash-bin-trash']],
  ['tìm kiếm', ['magnifier']],
  ['yêu thích', ['heart', 'star']],
  ['chia sẻ', ['share', 'square-share-line']],
  ['tải xuống', ['download', 'download-minimalistic']],
  ['tài khoản', ['user-circle', 'user', 'user-rounded']],
  ['hồ sơ cá nhân', ['user-circle', 'user', 'user-rounded']],
  ['mật khẩu', ['lock-password', 'password']],
  ['ẩn mật khẩu', ['eye-closed', 'eye-off']],
  ['hiện mật khẩu', ['eye']],
  ['lịch', ['calendar', 'calendar-date']],
  ['thẻ tín dụng', ['card', 'card-2']],
  ['vị trí', ['map-point', 'point-on-map']],
  ['gọi điện', ['phone', 'phone-calling']],
  ['tin nhắn', ['chat-round', 'chat-square', 'chat-round-dots', 'letter']],
  ['máy ảnh', ['camera']],
  ['làm mới', ['refresh', 'restart']],
  ['bộ lọc', ['filter']],
  ['sắp xếp', ['sort', 'sort-vertical']],
  ['chế độ tối', ['moon', 'moon-stars']],
  ['trang chủ', ['home', 'home-2']],
  ['quay lại', ['arrow-left', 'alt-arrow-left']],
  ['thông tin', ['info-circle', 'info-square']],
  ['cảnh báo', ['danger-triangle', 'danger-circle']],
  ['đính kèm tệp', ['paperclip']],
  ['âm lượng', ['volume-loud', 'volume']],
  ['tắt tiếng', ['volume-off', 'muted']],
  ['ví tiền', ['wallet', 'wallet-2']],
  ['ngôn ngữ', ['translation', 'globe', 'translate']],
  ['thống kê', ['chart', 'graph-up', 'pie-chart']],
  ['ghi chú', ['notes', 'notebook']],
  ['thư mục', ['folder']],
  ['đánh giá sao', ['star', 'star-half']],
  ['mã giảm giá', ['ticket-sale', 'sale', 'ticket']],
  ['giao hàng', ['delivery', 'truck']],
  ['sao chép', ['copy']],
  ['bật tắt nguồn', ['power']],
  ['thêm bạn bè', ['user-plus']],
  ['tải lên', ['upload', 'upload-minimalistic']],
  ['ngân hàng', ['bank']],
  ['hộp thư', ['inbox', 'letter']],
  ['đổi ngôn ngữ', ['translation', 'globe', 'translate']],
]

test('search: eval set (>= 60 queries, >= 25 Vietnamese) reaches a 90% top-5 pass rate', () => {
  const isVi = (q) => /[^\x00-\x7f]/.test(q) || /^(cai dat|gio hang|thong bao|dang nhap)$/.test(q)
  assert.ok(EVAL.length >= 60)
  assert.ok(EVAL.filter(([q]) => isVi(q)).length >= 25)
  for (const [, names] of EVAL) for (const n of names) assert.ok(solar.names.includes(n), `eval expects unknown icon ${n}`)
  const failures = []
  for (const [q, want] of EVAL) {
    const got = top(q, 5)
    if (!want.some((w) => got.includes(w))) failures.push(`${q}  expected one of [${want}]  got [${got}]`)
  }
  const rate = (EVAL.length - failures.length) / EVAL.length
  console.log(`eval: ${EVAL.length - failures.length}/${EVAL.length} passed (${(rate * 100).toFixed(1)}%), vietnamese ${EVAL.filter(([q]) => isVi(q)).length}`)
  for (const f of failures) console.log(`  FAIL ${f}`)
  const viFail = failures.filter((f) => isVi(f.split('  expected')[0])).length
  console.log(`  failures: ${failures.length} (${viFail} vietnamese)`)
  assert.ok(rate >= 0.9, `pass rate ${(rate * 100).toFixed(1)}% < 90%`)
})


// A second set written BEFORE looking at the synonym table's coverage. It first scored 47/58 (81%);
// the gaps it exposed (Vietnamese "bong den", "banh rang", direction words, ...) were then added to
// the table, so today's pass rate on it is tuned, not blind. Kept as a regression guard.
const EVAL2 = [
['trash can',['trash-bin-minimalistic','trash-bin-2','trash-bin-trash']],['pencil',['pen','pen-2']],['magnifying glass',['magnifier']],['person',['user','user-rounded']],
['padlock',['lock','lock-keyhole']],['thumbs up',['like']],['paper plane',['plane','plane-2']],['envelope',['letter','letter-opened']],['alarm clock',['alarm']],
['stopwatch',['stopwatch']],['torch',['flashlight','flashlight-on']],['microphone off',['microphone-off','microphone-2-off']],['airplane mode',['airplane']],['battery low',['battery-low']],
['no wifi',['wi-fi-off','wi-fi-none']],['plus button',['add','add-circle']],['checkmark',['check','check-circle']],['exclamation',['exclamation-mark']],['question mark',['question-mark','question-circle']],
['arrow up',['arrow-up','alt-arrow-up']],['chevron right',['alt-arrow-right']],['drag handle',['grip','grip-vertical']],['price tag',['tag-price','tag']],['rocket launch',['rocket','rocket-2']],
['color picker',['palette','pipette']],['ruler',['ruler']],['cut',['scissors']],['usb cable',['usb']],['headphones',['headphones-round','headphones-square']],['barcode scanner',['barcode-scan','scanner','barcode']],
['face recognition',['face-scan-circle','face-scan-square']],['sticky note',['notes','notes-minimalistic','clipboard-text']],['pdf document',['file-text','document-text','document']],['video call',['videocamera','chat-round-video']],
['bóng đèn',['lightbulb']],['bánh răng',['settings']],['trái tim',['heart']],['ngôi sao',['star']],['đồng hồ báo thức',['alarm']],['máy tính xách tay',['laptop']],['cặp sách',['backpack']],
['biểu tượng con mắt',['eye']],['gửi tin nhắn',['plane','send-square','chat-round']],['ảnh đại diện',['user-circle','user','user-rounded']],['xe máy',['scooter','kick-scooter']],['khóa cửa',['lock']],
['mũi tên lên',['arrow-up','alt-arrow-up']],['hình ảnh',['gallery']],['đã đọc',['check-read']],['đặt hàng',['cart-check','bag-check','bill-check']],['kiểm tra',['check','check-circle']],['địa điểm',['map-point','point-on-map']],
['nhạc',['music-note']],['phim',['clapperboard','videocamera']],['xóa tất cả',['trash-bin-minimalistic','trash-bin-2']],['tắt máy',['power']],['bật wifi',['wi-fi']],['kết nối mạng',['wi-fi','signal']],
]

test('search: second eval set (58 queries, 20 Vietnamese) keeps passing', () => {
  for (const [, names] of EVAL2) for (const n of names) assert.ok(solar.names.includes(n), `eval2 expects unknown icon ${n}`)
  const failures = EVAL2.filter(([q, want]) => !want.some((w) => top(q, 5).includes(w)))
  for (const [q, want] of failures) console.log(`  FAIL(set2) ${q} expected one of [${want}] got [${top(q, 5)}]`)
  console.log(`eval2: ${EVAL2.length - failures.length}/${EVAL2.length}`)
  assert.ok((EVAL2.length - failures.length) / EVAL2.length >= 0.9)
})

// ---------------------------------------------------------------------------------------------
// BLIND-1: 100 queries (50 EN, 50 VI) written with only the catalog open, before looking at the
// synonym table, the templates or this file; the acceptable icons were fixed from the catalog names
// BEFORE the search ran. First scored on the pre-fix engine (the first implementation):
//   EN: 45 queries with an icon in the set: top-1 40/45 (88.9%), top-5 44/45 (97.8%); 5 "nothing fits" queries, flagged 3/5
//   VI: 47 queries with an icon in the set: top-1 42/47 (89.4%), top-5 46/47 (97.9%); 3 "nothing fits" queries, flagged 2/3
//   overall: 100 queries, 87 correct as top-1 (counting a correct "no confident match"), 95 within top-5.
// The engine was then fixed against these failures (and a wider vocabulary), so TODAY's pass rate
// on this set is TUNED, not blind: it is kept as a regression guard only.
// Entry: [query, language, regex over icon names that count as right | null when the set has nothing suitable].
const BLIND1 = [
  ["back button in navigation bar", "en", "^(arrow-left|alt-arrow-left|round-alt-arrow-left|round-arrow-left|square-arrow-left|square-alt-arrow-left)$"],
  ["close dialog", "en", "^close(-circle|-square)?$"],
  ["settings gear", "en", "^settings(-minimalistic)?$"],
  ["shopping cart", "en", "^(cart|cart-large)"],
  ["delete item trash", "en", "^trash-bin"],
  ["search", "en", "magnifier"],
  ["user profile avatar", "en", "^user(-circle|-rounded)?$"],
  ["notification bell", "en", "^(bell|notification-)"],
  ["favorite heart like", "en", "^(heart|like|hearts|heart-shine|star)$"],
  ["share", "en", "^(share|share-circle|square-share-line)$"],
  ["download file", "en", "^(download|file-download|cloud-download)"],
  ["upload photo", "en", "^(upload|cloud-upload|gallery-send|gallery-plus|gallery-add)"],
  ["show hide password visibility", "en", "^eye"],
  ["play video", "en", "^(play|play-circle|video-frame-play|videocamera)"],
  ["microphone voice recording", "en", "^(microphone|record)"],
  ["send message chat", "en", "^(chat-|send-|letter|dialog)"],
  ["email envelope", "en", "^(letter|mailbox)"],
  ["phone call", "en", "^(phone|call-|incoming-call|outgoing-call)"],
  ["location pin on map", "en", "^(map-point|point-on-map|pin|gps)"],
  ["credit card payment", "en", "^(card|cardholder|wallet)"],
  ["wallet money", "en", "^(wallet|money-bag|banknote|hand-money)"],
  ["filter", "en", "^(filter|filters|tuning|slider)"],
  ["sort list", "en", "^(sort|list-arrow|round-sort)"],
  ["edit pencil", "en", "^(pen|pen-2|pen-new)"],
  ["copy to clipboard", "en", "^(copy|clipboard)"],
  ["refresh reload", "en", "^(refresh|restart)"],
  ["logout sign out", "en", "^(logout|exit)"],
  ["warning alert", "en", "^(danger|exclamation-mark|siren)"],
  ["success checkmark", "en", "^(check|check-circle|check-square|verified-check)$"],
  ["dark mode", "en", "^(moon|sun|contrast)"],
  ["more options three dots", "en", "^menu-dots"],
  ["fingerprint biometric", "en", "^(fingerprint|face-scan)"],
  ["qr code scan", "en", "^(qr-code|code-scan|scanner)"],
  ["analytics chart", "en", "^(chart|graph|pie-chart|presentation-graph|round-graph)"],
  ["facebook logo", "en", null],
  ["whatsapp", "en", null],
  ["notificaton bell", "en", "^(bell|notification-)"],
  ["shoping cart", "en", "^(cart|cart-large)"],
  ["photos", "en", "^(gallery|camera)"],
  ["favorites", "en", "^(heart|like|hearts|star|bookmark)"],
  ["apple", "en", "^apple$"],
  ["charge battery", "en", "^battery-charge"],
  ["airplane mode", "en", "^(plane|airplane)"],
  ["translate language", "en", "^(translate|translation|globe)"],
  ["graduation cap", "en", "^(square-academic-cap|diploma)"],
  ["tiktok", "en", null],
  ["dragon", "en", null],
  ["bitcoin", "en", "^bitcoin$"],
  ["truck delivery", "en", "^(truck|delivery)$"],
  ["google logo", "en", null],
  ["nút quay lại ở thanh điều hướng", "vi", "^(arrow-left|alt-arrow-left|round-alt-arrow-left|round-arrow-left|square-arrow-left|square-alt-arrow-left)$"],
  ["đóng cửa sổ", "vi", "^close(-circle|-square)?$"],
  ["cai dat", "vi", "^settings"],
  ["giỏ hàng", "vi", "^(cart|cart-large|bag)"],
  ["xóa mục", "vi", "^trash-bin"],
  ["tim kiem", "vi", "magnifier"],
  ["ảnh đại diện người dùng", "vi", "^user(-circle|-rounded)?$"],
  ["thông báo", "vi", "^(bell|notification-)"],
  ["yêu thích", "vi", "^(heart|like|hearts|heart-shine|star)$"],
  ["chia sẻ", "vi", "^(share|share-circle|square-share-line)$"],
  ["tải xuống", "vi", "^(download|file-download|cloud-download)"],
  ["tai len", "vi", "^(upload|cloud-upload)"],
  ["chụp ảnh", "vi", "^camera"],
  ["mật khẩu", "vi", "^(password|lock)"],
  ["ẩn hiện mật khẩu", "vi", "^eye"],
  ["trang chủ", "vi", "^(home|house)"],
  ["đồng hồ", "vi", "^(clock-|alarm$|stopwatch$|watch-)"],
  ["phát video", "vi", "^(play|play-circle|video-frame-play|videocamera)"],
  ["tạm dừng", "vi", "^pause"],
  ["ghi âm", "vi", "^(microphone|record)"],
  ["gửi tin nhắn", "vi", "^(chat-|send-|letter|dialog|plane)"],
  ["thư điện tử", "vi", "^(letter|mailbox)"],
  ["goi dien thoai", "vi", "^(phone|call-|incoming-call|outgoing-call)"],
  ["vị trí trên bản đồ", "vi", "^(map-point|point-on-map|pin|gps)"],
  ["thẻ tín dụng", "vi", "^(card|cardholder)"],
  ["ví tiền", "vi", "^(wallet|money-bag|banknote)"],
  ["bộ lọc", "vi", "^(filter|filters|tuning|slider)"],
  ["sắp xếp", "vi", "^(sort|list-arrow|round-sort)"],
  ["chỉnh sửa", "vi", "^(pen|pen-2|pen-new)"],
  ["sao chép", "vi", "^(copy|clipboard)"],
  ["làm mới", "vi", "^(refresh|restart)"],
  ["đăng xuất", "vi", "^(logout|exit)"],
  ["đăng nhập", "vi", "^login"],
  ["cảnh báo", "vi", "^(danger|exclamation-mark|siren)"],
  ["thành công", "vi", "^(check|check-circle|check-square|verified-check)$"],
  ["mạng wifi", "vi", "^wi-fi"],
  ["chế độ tối", "vi", "^(moon|contrast)"],
  ["đánh giá sao", "vi", "^star"],
  ["lưu dấu trang", "vi", "^bookmark"],
  ["menu 3 chấm", "vi", "^menu-dots"],
  ["vân tay", "vi", "^(fingerprint|face-scan)"],
  ["quét mã qr", "vi", "^(qr-code|code-scan|scanner)"],
  ["tai nghe", "vi", "^headphones"],
  ["ngân hàng", "vi", "^bank$"],
  ["biểu đồ thống kê", "vi", "^(chart|graph|pie-chart|presentation-graph|round-graph)"],
  ["logo zalo", "vi", null],
  ["biểu tượng momo", "vi", null],
  ["icon cho nút thêm vào giỏ hàng", "vi", "^(cart-plus|cart|cart-large|bag)"],
  ["biểu tượng thùng rác để xóa", "vi", "^trash-bin"],
  ["con rồng", "vi", null]
]

// FRESH-2: 40 queries (20 EN, 20 VI) written AFTER the BLIND-1 fixes, accepted names fixed from the
// catalog before running, scored exactly once, never tuned against before that score. First (honest)
// scores on the engine as it stood:
//   EN: 18 queries with an icon: top-1 18/18, top-5 18/18; 2 "nothing fits": flagged 2/2
//   VI: 18 queries with an icon: top-1 12/18 (66.7%), top-5 14/18 (77.8%); 2 "nothing fits": flagged 1/2
//   overall: 33/40 (82.5%) correct as top-1, 35/40 (87.5%) within top-5   <- the honest post-fix estimate
// What that first score showed: 4 top-5 misses (nhiệt kế, điểm danh, bắt đầu tập thể dục, chuyển tiền cho
// bạn bè), 2 right-icon-at-rank-2 (ghi chú nhanh, vi tri hien tai), 1 "nothing fits" query not flagged
// (ứng dụng grab: "grab" is an English word with an icon), and 3 correct matches flagged low-confidence
// (vaccination syringe, ...chuyển đổi ngôn ngữ ở góc phải, xóa tất cả thông báo). These were then fixed as
// vocabulary families / context words (body temperature, attendance, exercise, money transfer, current
// location, "tất cả", "góc phải"), so the pass rate below is TUNED too; "ứng dụng grab" still fails.
const FRESH2 = [
  ["where do I put the sign out action", "en", "^(logout|exit)"],
  ["icon for toggling dark theme in settings", "en", "^(moon|sun|contrast|toggle)"],
  ["thumbs down", "en", "^dislike$"],
  ["scan a barcode", "en", "^(barcode|scanner|code-scan)"],
  ["email inbox unread count", "en", "^(inbox|letter|notification-unread|unread)"],
  ["playlists", "en", "^playlist"],
  ["microphone muted", "en", "^(microphone.*off|muted)"],
  ["add a new folder", "en", "^(add-folder|folder-plus)$"],
  ["stopwatch timer", "en", "^(stopwatch|alarm|hourglass|clock)"],
  ["airplane tickets", "en", "^(ticket|plane|airplane)"],
  ["cloud sync status", "en", "^(cloud-sync|cloud-check|folder-sync|refresh)"],
  ["printer", "en", "^printer"],
  ["rewind 10 seconds", "en", "^rewind-10-seconds-back$"],
  ["temperature", "en", "^(thermometer|temperature)"],
  ["linkedin profile", "en", null],
  ["spotify", "en", null],
  ["scisors", "en", "^scissors"],
  ["gamepad controllers", "en", "^(gamepad|gameboy|remote-controller)"],
  ["signal strength bars", "en", "^signal"],
  ["vaccination syringe", "en", "^syringe$"],
  ["biểu tượng chuyển đổi ngôn ngữ ở góc phải", "vi", "^(translation|translate|globe)"],
  ["nút phát nhạc", "vi", "^(play|music-note)"],
  ["xóa tất cả thông báo", "vi", "^(trash-bin|notification-x|bell-x|notification)"],
  ["mở camera quét mã", "vi", "^(qr-code|code-scan|scanner|camera)"],
  ["thêm ảnh từ thư viện", "vi", "^(gallery|camera-plus)"],
  ["icon bàn phím", "vi", "^keyboard"],
  ["đặt báo thức", "vi", "^alarm"],
  ["chuyển tiền cho bạn bè", "vi", "^(card-send|card-transfer|transfer|round-transfer|square-transfer|wallet)"],
  ["kết nối bluetooth", "vi", "^bluetooth"],
  ["lấy lại mật khẩu", "vi", "^(lock-password|password|key|lock)"],
  ["đọc sách", "vi", "^book"],
  ["ghi chú nhanh", "vi", "^(notes|notebook|pen|clipboard)"],
  ["thùng rác", "vi", "^trash-bin"],
  ["nhiệt kế", "vi", "^(thermometer|temperature)"],
  ["điểm danh", "vi", "^(check|clipboard-check|calendar-check|checklist|user-check)"],
  ["bắt đầu tập thể dục", "vi", "^(dumbbell|running|treadmill|kettlebell|play)"],
  ["ứng dụng grab", "vi", null],
  ["biểu tượng viber", "vi", null],
  ["xem trước tài liệu", "vi", "^(eye|file-search|document|magnifier)"],
  ["vi tri hien tai", "vi", "^(gps|map-point|point-on-map|compass)"]
]

// FRESH-3: 20 queries (10 EN, 10 VI) written after the final vocabulary batch, accepted names fixed from the
// catalog before running, scored once. First scores:
//   EN: 8 with an icon: top-1 6/8, top-5 7/8 (miss: "snowy weather"); 2 "nothing fits": flagged 1/2
//       ("twitch logo" was typo-"repaired" to "switch" and answered with toggle icons at high confidence)
//   VI: 8 with an icon: top-1 5/8, top-5 6/8 (misses: phòng tắm, biểu tượng trái đất); 2 "nothing fits": flagged 2/2
//   overall: 20 queries, 14 correct as top-1 (counting a correct "no confident match"), 16 within top-5   <- estimate for the engine as shipped before these fixes
// Fixed afterwards (so the rates below are tuned): typos are only repaired when the first letter agrees, plus
// snow / earth / bathroom vocabulary.
const FRESH3 = [
  ["magic wand tool", "en", "^magic-wand"],
  ["report a bug", "en", "^bug"],
  ["snowy weather", "en", "^(cloud-snowfall|snowflake)"],
  ["pie chart report", "en", "^(pie-chart|chart)"],
  ["calculator", "en", "^calculator"],
  ["ruler measure", "en", "^ruler"],
  ["open padlock", "en", "^(lock-unlocked|lock-keyhole-unlocked|lock-password-unlocked)"],
  ["pill reminder", "en", "^(pill|pills|jar-of-pills|hand-pills|bell|alarm)"],
  ["pinterest", "en", null],
  ["twitch logo", "en", null],
  ["kéo thả sắp xếp lại", "vi", "^(grip|reorder|sort|move)"],
  ["mã vạch sản phẩm", "vi", "^barcode"],
  ["đèn flash", "vi", "^(flashlight|lightning|bolt)"],
  ["xe đạp", "vi", "^(bicycle|bicycling)"],
  ["phòng tắm", "vi", "^bath"],
  ["biểu tượng trái đất", "vi", "^(earth|globe)"],
  ["cài đặt âm thanh", "vi", "^(volume|speaker|soundwave|settings)"],
  ["nhắc việc cần làm", "vi", "^(checklist|clipboard|list-check|bell|notebook|alarm)"],
  ["logo gojek", "vi", null],
  ["icon tinder", "vi", null]
]

function scoreSet(set) {
  const r = { pos: 0, top1: 0, top5: 0, neg: 0, negFlagged: 0, posConfident: 0, fails: [] }
  for (const [q, , accept] of set) {
    const res = solarSearchWc(q, { limit: 5 })
    const names = res.results.map((x) => x.name)
    if (accept === null) {
      r.neg += 1
      if (!res.confident) r.negFlagged += 1
      else r.fails.push(`${q}: nothing fits but confident (${res.confidence}) -> ${names.slice(0, 3)}`)
      continue
    }
    r.pos += 1
    const re = new RegExp(accept)
    const i = names.findIndex((n) => re.test(n))
    if (i === 0) r.top1 += 1
    if (i >= 0) r.top5 += 1
    else r.fails.push(`${q}: no acceptable icon in top 5 -> ${names}`)
    if (res.confident) r.posConfident += 1
  }
  return r
}

test('search: BLIND-1 regression set (100 queries, tuned) keeps its pass rate and flags what the set lacks', () => {
  assert.equal(BLIND1.length, 100)
  assert.equal(BLIND1.filter(([, l]) => l === 'en').length, 50)
  assert.equal(BLIND1.filter(([, l]) => l === 'vi').length, 50)
  for (const lang of ['en', 'vi']) {
    const r = scoreSet(BLIND1.filter(([, l]) => l === lang))
    console.log(`blind-1 ${lang}: top1 ${r.top1}/${r.pos}, top5 ${r.top5}/${r.pos}, confident ${r.posConfident}/${r.pos}, nothing-fits flagged ${r.negFlagged}/${r.neg}`)
    for (const f of r.fails) console.log(`  FAIL ${f}`)
    assert.ok(r.top5 / r.pos >= 0.95, `${lang} top-5 ${r.top5}/${r.pos}`)
    assert.ok(r.top1 / r.pos >= 0.9, `${lang} top-1 ${r.top1}/${r.pos}`)
    assert.equal(r.negFlagged, r.neg, `${lang}: every "nothing fits" query must be flagged`)
    assert.ok(r.posConfident / r.pos >= 0.95, `${lang}: real matches must not be flagged low-confidence`)
  }
})

test('search: FRESH-2 regression set (40 queries, tuned after its first score) keeps passing', () => {
  assert.equal(FRESH2.length, 40)
  const r = scoreSet(FRESH2)
  console.log(`fresh-2: top1 ${r.top1}/${r.pos}, top5 ${r.top5}/${r.pos}, confident ${r.posConfident}/${r.pos}, nothing-fits flagged ${r.negFlagged}/${r.neg}`)
  for (const f of r.fails) console.log(`  FAIL ${f}`)
  assert.ok(r.top5 / r.pos >= 0.9)
  // "ứng dụng grab" / "<name> app" is a product name: evidence that is only a shared word of another icon is never confident
  assert.equal(r.negFlagged, r.neg)
})

test('search: FRESH-3 regression set (20 queries, tuned after its first score) keeps passing', () => {
  assert.equal(FRESH3.length, 20)
  const r = scoreSet(FRESH3)
  console.log(`fresh-3: top1 ${r.top1}/${r.pos}, top5 ${r.top5}/${r.pos}, confident ${r.posConfident}/${r.pos}, nothing-fits flagged ${r.negFlagged}/${r.neg}`)
  for (const f of r.fails) console.log(`  FAIL ${f}`)
  assert.equal(r.top5, r.pos)
  assert.equal(r.negFlagged, r.neg)
  // a brand must not be "repaired" into an unrelated icon word
  assert.equal(solarSearchWc('twitch logo').confident, false)
})

// ---------------------------------------------------------------------------------------------
// BLIND-R3: 120 queries (60 EN, 60 VI; 77 short words/phrases, 31 full sentences, 12 "nothing fits") written and scored
// by an independent evaluator who had never seen the engine, with the acceptable icons fixed beforehand and corrected
// once afterwards (key-corrected.json: icons that are right but the first key had missed).
// BLIND when first scored: 86.1% top-1 / 98.1% top-5 as keyed (93/108, 106/108); short words and phrases top-1 76/77,
// FULL SENTENCES top-1 17/31 (54.8%) with a right icon in the top 5 for 29/31; 14 answerable queries came back "no
// confident match" with a right icon in the top 5; two junk answers were reported as confident ("leaderboard", "bánh chưng").
// The engine was then tuned against exactly these failures (functional words, state variants, tie-breaks, confidence,
// vocabulary families), so TODAY's numbers on this set are TUNED, not blind, and are not an estimate of anything:
// the set is kept as a regression guard only.
// Entry: [query, language, kind, accepted icon names | null when the set has nothing suitable]
const BLIND_R3 = [
  ["thêm nút quay lại ở góc trên bên trái", "vi", "sentence", ["arrow-left","alt-arrow-left","round-alt-arrow-left","square-alt-arrow-left","round-arrow-left","square-arrow-left","arrow-left-from-line"]],
  ["icon cho mục lịch sử giao dịch", "vi", "sentence", ["history","history-2","history-3","bill-list","card-transfer","transfer-horizontal","round-transfer-horizontal","square-transfer-horizontal"]],
  ["nút xoá sản phẩm khỏi giỏ hàng", "vi", "sentence", ["trash-bin-2","trash-bin-minimalistic","trash-bin-minimalistic-2","trash-bin-trash","paper-bin","cart-x"]],
  ["biểu tượng thông báo có chấm đỏ chưa đọc", "vi", "sentence", ["notification-unread","notification-unread-lines","bell","bell-ring"]],
  ["icon để user đổi mật khẩu trong phần setting", "vi", "sentence", ["password","password-minimalistic","password-minimalistic-input","lock-password","key","key-minimalistic","key-minimalistic-2","key-square","key-square-2","key-minimalistic-square","key-minimalistic-square-2","key-minimalistic-square-3","lock","lock-keyhole","lock-keyhole-minimalistic","shield-keyhole","shield-keyhole-minimalistic"]],
  ["cần icon tải ảnh lên cho trang hồ sơ", "vi", "sentence", ["upload","upload-minimalistic","upload-square","gallery-send","gallery-plus","camera-plus","gallery-edit","user-pen","camera","gallery","camera-minimalistic"]],
  ["icon chia sẻ bài viết lên mạng xã hội", "vi", "sentence", ["share","share-circle","square-share-line"]],
  ["nút phát và tạm dừng cho trình nghe nhạc", "vi", "sentence", ["play","pause","play-circle","pause-circle"]],
  ["hiển thị vị trí cửa hàng trên bản đồ", "vi", "sentence", ["map-point","point-on-map","point-on-map-perspective","streets-map-point","map","map-point-search","map-point-favorite","shop","shop-2","shop-minimalistic"]],
  ["icon cho màn hình đăng nhập bằng vân tay", "vi", "sentence", ["fingerprint"]],
  ["them nut tim kiem tren thanh dieu huong", "vi", "sentence", ["magnifier","minimalistic-magnifier","rounded-magnifier"]],
  ["icon cho tab gio hang o thanh duoi", "vi", "sentence", ["cart","cart-2","cart-3","cart-4","cart-5","cart-large","cart-large-2","cart-large-3","cart-large-4","cart-large-minimalistic"]],
  ["nut dang xuat khoi tai khoan", "vi", "sentence", ["logout","logout-2","logout-3","exit"]],
  ["hien thi trang thai thanh toan thanh cong", "vi", "sentence", ["check-circle","verified-check","bill-check","banknote-check","check","check-square"]],
  ["icon cai dat thong bao trong ung dung", "vi", "sentence", ["bell","bell-ring","settings","settings-minimalistic"]],
  ["icon cho muc yeu thich cua toi", "vi", "sentence", ["heart","heart-angle","star","list-heart","list-heart-minimalistic","folder-favorite-star","folder-favorite-bookmark","bookmark","hearts"]],
  ["xoá", "vi", "short", ["trash-bin-2","trash-bin-minimalistic","trash-bin-minimalistic-2","trash-bin-trash","paper-bin","eraser","backspace"]],
  ["xóa", "vi", "short", ["trash-bin-2","trash-bin-minimalistic","trash-bin-minimalistic-2","trash-bin-trash","paper-bin","eraser","backspace"]],
  ["huỷ", "vi", "short", ["close","close-circle","close-square","forbidden","forbidden-circle"]],
  ["hủy đơn hàng", "vi", "short", ["cart-x","bag-x","bill-x","close-circle","close-square","clipboard-x"]],
  ["tài khoản", "vi", "short", ["user","user-circle","user-rounded","user-id"]],
  ["giỏ hàng", "vi", "short", ["cart","cart-2","cart-3","cart-4","cart-5","cart-large","cart-large-2","cart-large-3","cart-large-4","cart-large-minimalistic"]],
  ["thanh toán", "vi", "short", ["card","card-2","card-send","card-transfer","wallet","wallet-2","wallet-money","banknote","banknote-2","bill","dollar","hand-money","cash-out"]],
  ["tin nhắn", "vi", "short", ["chat-round","chat-round-dots","chat-round-line","chat-round-unread","chat-square","chat-square-dots","chat-square-line","chat-square-unread","dialog","dialog-2","letter"]],
  ["lịch", "vi", "short", ["calendar","calendar-date","calendar-minimalistic","calendar-mark","calendar-check","calendar-range"]],
  ["đồng hồ báo thức", "vi", "short", ["alarm"]],
  ["thời tiết", "vi", "short", ["cloud-sun","cloud-sun-2","sun","sun-2","cloud","clouds","water-sun","sun-fog"]],
  ["mưa", "vi", "short", ["cloud-rain","cloud-waterdrop","cloud-waterdrops","umbrella","cloud-storm"]],
  ["máy ảnh", "vi", "short", ["camera","camera-minimalistic","camera-square"]],
  ["tải xuống", "vi", "short", ["download","download-minimalistic","download-square"]],
  ["chỉnh sửa", "vi", "short", ["pen","pen-2","pen-new-round","pen-new-square"]],
  ["sao chép", "vi", "short", ["copy","clipboard-copy"]],
  ["trang chủ", "vi", "short", ["home","home-2","home-angle","home-angle-2","home-smile","home-smile-angle","house"]],
  ["cài đặt", "vi", "short", ["settings","settings-minimalistic"]],
  ["quét mã QR", "vi", "short", ["qr-code","code-scan","scanner","scanner-2","barcode-scan"]],
  ["tập gym", "vi", "short", ["dumbbell","dumbbell-large","dumbbell-large-minimalistic","dumbbell-small","dumbbells","dumbbells-2","kettlebell","biceps-flexed"]],
  ["nhịp tim", "vi", "short", ["heart-pulse","heart-pulse-2","pulse","pulse-2"]],
  ["học trực tuyến", "vi", "short", ["square-academic-cap","square-academic-cap-2","laptop","laptop-2","laptop-3","laptop-minimalistic","monitor","book","book-2","book-minimalistic"]],
  ["chuyến bay", "vi", "short", ["airplane","plane","plane-2","plane-3"]],
  ["khách sạn", "vi", "short", ["bed","buildings","buildings-2","buildings-3"]],
  ["điện thoại", "vi", "short", ["smartphone","smartphone-2","phone","phone-rounded","i-phone"]],
  ["khoá màn hình", "vi", "short", ["lock","lock-keyhole","lock-keyhole-minimalistic","lock-password","smartphone"]],
  ["đánh giá sao", "vi", "short", ["star","star-2","star-angle","star-circle","star-half","star-shine","stars-minimalistic","ranking"]],
  ["nhóm người dùng", "vi", "short", ["users-group-rounded","users-group-two-rounded"]],
  ["xoa", "vi", "short", ["trash-bin-2","trash-bin-minimalistic","trash-bin-minimalistic-2","trash-bin-trash","paper-bin","eraser","backspace"]],
  ["huy", "vi", "short", ["close","close-circle","close-square","forbidden","forbidden-circle"]],
  ["tai khoan", "vi", "short", ["user","user-circle","user-rounded","user-id"]],
  ["gio hang", "vi", "short", ["cart","cart-2","cart-3","cart-4","cart-5","cart-large","cart-large-2","cart-large-3","cart-large-4","cart-large-minimalistic"]],
  ["thanh toan", "vi", "short", ["card","card-2","card-send","card-transfer","wallet","wallet-2","wallet-money","banknote","banknote-2","bill","dollar","hand-money","cash-out"]],
  ["tìm kím", "vi", "short", ["magnifier","minimalistic-magnifier","rounded-magnifier"]],
  ["thong bao", "vi", "short", ["bell","bell-ring","notification-unread","notification-unread-lines"]],
  ["lich hen", "vi", "short", ["calendar","calendar-date","calendar-minimalistic","calendar-mark","calendar-check","calendar-range","calendar-plus","clipboard-clock"]],
  ["nhac", "vi", "short", ["music-note","music-note-2","music-note-3","music-note-4","music-notes","music-library","music-library-2","bell","alarm"]],
  ["ban do", "vi", "short", ["map","map-point","point-on-map","point-on-map-perspective","streets-map-point","streets"]],
  ["logo zalo", "vi", "none", null],
  ["logo shopee", "vi", "none", null],
  ["con trau", "vi", "none", null],
  ["bánh chưng", "vi", "none", null],
  ["non la", "vi", "none", null],
  ["con voi", "vi", "none", null],
  ["add a back button to the top left corner", "en", "sentence", ["arrow-left","alt-arrow-left","round-alt-arrow-left","square-alt-arrow-left","round-arrow-left","square-arrow-left","arrow-left-from-line"]],
  ["icon for the transaction history section", "en", "sentence", ["history","history-2","history-3","bill-list","card-transfer","transfer-horizontal","round-transfer-horizontal","square-transfer-horizontal"]],
  ["I need an icon for removing an item from the shopping cart", "en", "sentence", ["trash-bin-2","trash-bin-minimalistic","trash-bin-minimalistic-2","trash-bin-trash","paper-bin","cart-x"]],
  ["show a badge on the bell when there are unread notifications", "en", "sentence", ["notification-unread","notification-unread-lines","bell","bell-ring"]],
  ["icon for the change password option in settings", "en", "sentence", ["password","password-minimalistic","password-minimalistic-input","lock-password","key","key-minimalistic","key-minimalistic-2","key-square","key-square-2","key-minimalistic-square","key-minimalistic-square-2","key-minimalistic-square-3","lock","lock-keyhole","lock-keyhole-minimalistic","shield-keyhole","shield-keyhole-minimalistic"]],
  ["button to upload a new profile picture", "en", "sentence", ["upload","upload-minimalistic","upload-square","gallery-send","gallery-plus","camera-plus","gallery-edit","user-pen"]],
  ["share this article with friends", "en", "sentence", ["share","share-circle","square-share-line"]],
  ["toggle between light and dark mode", "en", "sentence", ["moon","sun","sun-2","contrast","moon-stars"]],
  ["show the user's current location on the map", "en", "sentence", ["gps","map-point","map-point-wave","point-on-map","point-on-map-perspective","streets-map-point","streets-navigation"]],
  ["empty state when the search returns nothing", "en", "sentence", ["magnifier-x","minimalistic-magnifier-x","rounded-magnifier-x","magnifier-slash","minimalistic-magnifier-slash","rounded-magnifier-slash","box","magnifier","minimalistic-magnifier","rounded-magnifier"]],
  ["a button that opens the filter options for the product list", "en", "sentence", ["filter","tuning","tuning-2","tuning-3","tuning-4","tuning-square","tuning-square-2"]],
  ["indicate that the file upload failed", "en", "sentence", ["file-x","file-corrupted","file-warning","cloud-x","danger","danger-circle","danger-triangle","danger-square","close-circle"]],
  ["icon for the leaderboard screen in the game", "en", "sentence", ["ranking","cup","cup-first","cup-star","medal-ribbon","medal-ribbon-star","medal-ribbons-star","medal-star","medal-star-circle","medal-star-square","crown","crown-star","crown-minimalistic","crown-line"]],
  ["let users record a voice message", "en", "sentence", ["microphone","microphone-2","microphone-3","microphone-large","record-audio-circle","soundwave","soundwave-circle","soundwave-square"]],
  ["need an icon to switch the app language", "en", "sentence", ["translate","global","globe","earth"]],
  ["delete", "en", "short", ["trash-bin-2","trash-bin-minimalistic","trash-bin-minimalistic-2","trash-bin-trash","paper-bin","eraser","backspace"]],
  ["trash can", "en", "short", ["trash-bin-2","trash-bin-minimalistic","trash-bin-minimalistic-2","trash-bin-trash","paper-bin"]],
  ["edit", "en", "short", ["pen","pen-2","pen-new-round","pen-new-square"]],
  ["settings", "en", "short", ["settings","settings-minimalistic"]],
  ["search", "en", "short", ["magnifier","minimalistic-magnifier","rounded-magnifier"]],
  ["home", "en", "short", ["home","home-2","home-angle","home-angle-2","home-smile","home-smile-angle","house"]],
  ["menu", "en", "short", ["hamburger-menu","menu-dots","menu-dots-circle","menu-dots-square","menu-dots-vertical"]],
  ["close", "en", "short", ["close","close-circle","close-square","forbidden","forbidden-circle"]],
  ["logout", "en", "short", ["logout","logout-2","logout-3","exit"]],
  ["sign in", "en", "short", ["login","login-2","login-3"]],
  ["notifications", "en", "short", ["bell","bell-ring","notification-unread","notification-unread-lines"]],
  ["shopping bags", "en", "short", ["bag","bag-2","bag-3","bag-4","bag-5"]],
  ["credit card", "en", "short", ["card","card-2","card-send","card-receive","cardholder"]],
  ["wallet", "en", "short", ["wallet","wallet-2","wallet-money"]],
  ["invoice", "en", "short", ["bill","bill-2","bill-check","bill-list","document-text","file-text"]],
  ["discount coupon", "en", "short", ["ticket-sale","sale","sale-square","tag-price","ticket","percent"]],
  ["chat", "en", "short", ["chat-round","chat-round-dots","chat-round-line","chat-square","chat-square-dots","chat-square-line","dialog","dialog-2"]],
  ["attachment", "en", "short", ["paperclip","paperclip-2","paperclip-rounded","paperclip-rounded-2"]],
  ["folder", "en", "short", ["folder","folder-2","folder-open"]],
  ["pdf file", "en", "short", ["file","file-text","document","document-2","document-text","file-type"]],
  ["calender", "en", "short", ["calendar","calendar-date","calendar-minimalistic","calendar-mark","calendar-check","calendar-range"]],
  ["notificaton", "en", "short", ["bell","bell-ring","notification-unread","notification-unread-lines"]],
  ["stopwatch", "en", "short", ["stopwatch","stopwatch-pause","stopwatch-play"]],
  ["countdown timer", "en", "short", ["stopwatch","stopwatch-pause","stopwatch-play","hourglass","hourglass-line","alarm"]],
  ["weather forecast", "en", "short", ["cloud-sun","cloud-sun-2","sun","sun-2","cloud","clouds","water-sun","sun-fog"]],
  ["snow", "en", "short", ["snowflake","cloud-snowfall","cloud-snowfall-minimalistic"]],
  ["heart rate", "en", "short", ["heart-pulse","heart-pulse-2","pulse","pulse-2"]],
  ["running", "en", "short", ["running","running-2","running-round"]],
  ["pill reminder", "en", "short", ["pill","pills","pills-2","pills-3","jar-of-pills","jar-of-pills-2","hand-pills"]],
  ["graduation", "en", "short", ["square-academic-cap","square-academic-cap-2","diploma","diploma-verified"]],
  ["bluetooth", "en", "short", ["bluetooth","bluetooth-circle","bluetooth-square","bluetooth-wave"]],
  ["battery low", "en", "short", ["battery-low","battery-low-minimalistic"]],
  ["wifi", "en", "short", ["wi-fi","wi-fi-high"]],
  ["git branch", "en", "short", ["git-branch"]],
  ["terminal", "en", "short", ["programming","file-terminal"]],
  ["bug report", "en", "short", ["bug","bug-minimalistic","magnifier-bug","minimalistic-magnifier-bug","rounded-magnifier-bug"]],
  ["database", "en", "short", ["database"]],
  ["play", "en", "short", ["play","play-circle","gamepad"]],
  ["like", "en", "short", ["like","heart"]],
  ["WhatsApp logo", "en", "none", null],
  ["Spotify icon", "en", "none", null],
  ["giraffe", "en", "none", null],
  ["saxophone", "en", "none", null],
  ["lighthouse", "en", "none", null],
  ["tractor", "en", "none", null]
]

test('search: BLIND-R3 regression set (120 queries, tuned afterwards) keeps its pass rates, short and sentence', () => {
  assert.equal(BLIND_R3.length, 120)
  const stat = (kind) => {
    const r = { n: 0, top1: 0, top5: 0, lowOnRight: 0, wrongHigh: 0, fails: [] }
    for (const [q, , k, accept] of BLIND_R3) {
      if (k !== kind) continue
      const res = solarSearchWc(q, { limit: 5 })
      const names = res.results.map((x) => x.name)
      r.n += 1
      if (accept === null) {
        if (!res.confident) r.top1 += 1
        else r.fails.push(`${q}: nothing fits but confident (${res.confidence}) -> ${names.slice(0, 3)}`)
        continue
      }
      const ok1 = names.length > 0 && accept.includes(names[0])
      if (ok1) r.top1 += 1
      else r.fails.push(`${q}: top-1 ${names[0]} not accepted`)
      if (names.some((n) => accept.includes(n))) r.top5 += 1
      if (!res.confident && ok1) r.lowOnRight += 1
      if (res.confidence === 'high' && !ok1) r.wrongHigh += 1
    }
    return r
  }
  const short = stat('short')
  const sentence = stat('sentence')
  const none = stat('none')
  for (const [name, r] of [['short', short], ['sentence', sentence], ['none', none]]) {
    console.log(`blind-r3 ${name}: ${r.n} queries, top1 ${r.top1}, top5 ${r.top5}, right-but-not-confident ${r.lowOnRight}, wrong-but-high ${r.wrongHigh}`)
    for (const f of r.fails) console.log(`  FAIL ${f}`)
  }
  // thresholds sit at what the tuned engine achieves, so a regression shows
  assert.equal([short.n, sentence.n, none.n].join(), '77,31,12')
  assert.equal(short.top1, 77, 'short words and phrases: top-1')
  assert.equal(short.top5, 77)
  assert.equal(sentence.top1, 31, 'full sentences: top-1')
  assert.equal(sentence.top5, 31)
  assert.equal(none.top1, 12, 'every "nothing fits" query is flagged')
  assert.ok(short.lowOnRight + sentence.lowOnRight <= 1, 'right answers are not reported as low confidence just because the query was a sentence')
  assert.equal(short.wrongHigh + sentence.wrongHigh, 0, 'a wrong top-1 is never "high"')
})

test('search: sentences degrade gracefully (functional words, state words, locations, ties, confidence)', () => {
  const t1 = (q) => solarSearchWc(q, { limit: 5 }).results[0].name
  // functional words ("add", "settings", "user", "list", "toggle", "screen"...) do not outrank the content of the request
  assert.equal(t1('add a back button to the top left corner'), 'arrow-left')
  assert.equal(t1('change password option in settings'), 'password')
  assert.equal(t1('product list filter'), 'filter')
  // ...but when they are the content, they are
  for (const q of ['add', 'settings', 'user', 'list']) assert.equal(t1(q), q, q)
  assert.equal(t1('add user'), 'user-plus')
  assert.equal(t1('settings gear'), 'settings')
  // a state word selects the variant when the icon family has one, and only then
  assert.equal(t1('file upload failed'), 'file-x')
  assert.equal(t1('payment success'), 'bill-check')
  assert.equal(t1('add a new camera'), 'camera-plus')
  assert.equal(t1('notifications off'), 'bell-off')
  assert.equal(t1('add a heart'), 'heart', 'there is no heart-plus: "add" must not drag in an unrelated icon')
  // the noun after "from" / "in" names a place, and what follows "for" once the thing is named is context
  assert.match(t1('remove an item from the cart'), /^trash-bin/)
  // deterministic ties: the base icon before its variants, then alphabetical
  const ties = solarSearchWc('toggle between filter and list', { limit: 8 }).results
  assert.ok(ties.findIndex((r) => r.name === 'filter') < ties.findIndex((r) => r.name === 'list'))
  assert.equal(solarSearchWc('lịch hẹn').results[0].name, 'calendar')
  // confidence: a content word the set has no concept for is reported and never confident; functional words never are "unmatched"
  const junk = solarSearchWc('icon for the zzquxlmn screen in the game')
  assert.equal(junk.confident, false)
  assert.deepEqual(junk.unmatched, ['zzquxlmn'])
  const dropped = solarSearchWc('bánh chưng')
  assert.equal(dropped.confident, false)
  assert.deepEqual(dropped.unmatched, ['chưng']) // (round 6: the word is printed as typed, with its diacritics)
  const filler = solarSearchWc('please show me a heart on the screen of the app')
  assert.deepEqual(filler.unmatched, [])
  assert.ok(filler.confident)
  // vocabulary families
  for (const [q, want] of [['mạng xã hội', 'users-group-rounded'], ['leaderboard', 'ranking'], ['dark mode', 'moon'], ['light and dark mode', 'moon'], ['language switch', 'translate'], ['empty state', 'box'], ['download failed', 'danger-circle']]) { // (a download is not a cloud operation: the generic error icon stays first, cloud-x leads only for upload / sync / backup / cloud)
    assert.equal(t1(q), want, q)
  }
})

test('search: exits 0 whenever it ran, in text and --json, with or without a confident match', () => {
  for (const q of ['giỏ hàng', 'zzzqqq', 'facebook logo', 'icon for the leaderboard screen']) {
    for (const extra of [[], ['--json']]) assert.equal(run(['search', q, ...extra]).code, 0, `${q} ${extra}`)
  }
  assert.equal(run(['verify', 'definitely-not-an-icon']).code, 1)
  assert.equal(run(['search']).code, 2)
  assert.match(run(['--help']).out, /exits 0/)
})

test('search: latency stays low (cold CLI process and warm queries)', () => {
  const t0 = performance.now()
  const r = run(['search', 'giỏ hàng', '--limit', '3'])
  const cold = performance.now() - t0
  assert.equal(r.code, 0)
  const t1 = performance.now()
  for (const [q] of EVAL) solarSearch(q, { limit: 5 })
  const perQuery = (performance.now() - t1) / EVAL.length
  console.log(`latency: cold process ${cold.toFixed(0)} ms, warm ${perQuery.toFixed(1)} ms/query over ${EVAL.length} queries`)
  assert.ok(cold < 1500, `cold ${cold}`)
  assert.ok(perQuery < 50, `warm ${perQuery}`)
})

// =============================================================================
// Lucide, and what changes when the skill holds more than one pack
// =============================================================================

const lucide = packs.find((p) => p.id === 'lucide')
const json = (args, options) => JSON.parse(runAll(args, options).out)
const getL = (name, platform, extra = []) => json(['get', name, '--pack', 'lucide', '--platform', platform, '--json', ...extra])

test('lucide catalog: matches the pack (names, categories, tags, former names, secondary categories, no style choice)', () => {
  const cat = JSON.parse(fs.readFileSync(path.join(SKILL, 'catalog', 'lucide.json'), 'utf8'))
  assert.equal(cat.pack, 'lucide')
  assert.equal(cat.count, lucide.names.length)
  assert.equal(cat.styles.length, 1)
  assert.equal(cat.strokeWidth, 2)
  assert.equal(cat.license.attribution, 'none')
  assert.equal(cat.licenseName, 'ISC')
  assert.deepEqual(Object.keys(cat.categories).sort(), lucide.categories)
  assert.equal(cat.icons.length, lucide.names.length)
  let former = 0
  cat.icons.forEach(([name, category, tags = [], aliases = [], , formerNames = [], , categories], i) => {
    const icon = lucide.icons[i]
    assert.equal(name, icon.name)
    assert.equal(category, icon.category)
    assert.deepEqual(tags, icon.tags)
    assert.deepEqual(aliases, icon.aliases)
    assert.deepEqual(formerNames, icon.formerNames)
    assert.deepEqual(categories ?? [icon.category], icon.categories)
    former += formerNames.length
  })
  assert.equal(former, 314)
})

test('lucide naming: CLI identifiers equal tools/lib/naming.mjs for every icon (single-style shape: no style anywhere)', () => {
  const cliLucide = lib.loadPacks().find((p) => p.id === 'lucide')
  assert.equal(lib.isSingle(cliLucide), true)
  for (const name of lucide.names) {
    const a = lib.identifiers(cliLucide, name)
    const b = naming.identifiers(lucide, name)
    assert.deepEqual(a, b, name)
    assert.equal(a.style, null)
    assert.ok(a.web.data.endsWith('Icon') && a.web.component.endsWith('Icon'))
  }
  assert.throws(() => lib.identifiers('lucide', 'heart'), /pass the pack/)
})

test('lucide get: the nine platforms print the settled single-style shapes', () => {
  const expect = {
    swiftui: ['import LucideIcons', 'Image(lucide: .mapPin)'],
    uikit: ['import UIKit', 'import LucideIcons', 'UIImage.lucide(.mapPin)'],
    appkit: ['import AppKit', 'import LucideIcons', 'NSImage.lucide(.mapPin)'],
    'android-xml': ['<ImageView', '    android:layout_width="24dp"', '    android:layout_height="24dp"', '    android:src="@drawable/lucide_map_pin"', '    app:tint="?attr/colorOnSurface" />'],
    'android-view': ['import dev.iconkit.lucide.R as LucideR', '', 'imageView.setImageResource(LucideR.drawable.lucide_map_pin)'],
    compose: ['import dev.iconkit.lucide.compose.LucideIcons', 'import dev.iconkit.lucide.compose.MapPin', '', 'Icon(', '    imageVector = LucideIcons.MapPin,', '    contentDescription = null,', '    tint = MaterialTheme.colorScheme.primary,', ')'],
    react: ["import { MapPinIcon } from '@iconkit/icons-lucide/react/icons'", '', '<MapPinIcon />'],
    web: ["import mapPinIcon from '@iconkit/icons-lucide/icons/map-pin'", "import { toElement } from '@iconkit/icons-lucide'", '', 'document.body.append(toElement(mapPinIcon, { size: 24 }))'],
    sprite: ['<svg width="24" height="24" style="color: currentColor">', '  <use href="/sprite.svg#lucide-map-pin" />', '</svg>'],
  }
  assert.deepEqual(Object.keys(expect), Object.keys(lib.PLATFORMS))
  for (const [platform, code] of Object.entries(expect)) {
    const j = getL('map-pin', platform)
    assert.deepEqual(j.code, code, platform)
    assert.equal(j.pack, 'lucide')
    assert.equal(j.style, null, `${platform}: no style`)
    assert.ok(j.dependency.lines.length > 0 && j.dependency.published === SWIFT_PLATFORMS.includes(platform)) // per channel: only the Swift ones are live (the Git URL)
    assert.doesNotMatch(JSON.stringify(j), /regular|<style>|--style/, `${platform}: the internal style id does not leak`)
  }
  assert.deepEqual(getL('map-pin', 'react').alternatives, ["import MapPinIcon from '@iconkit/icons-lucide/react/icons/map-pin'   // deep import, smallest bundle"])
  assert.deepEqual(getL('heart', 'android-view').alternatives, ['@drawable/lucide_heart  // from XML, no import needed'])
  // the dependency names the single-style modules
  assert.match(getL('heart', 'swiftui').dependency.lines.join('\n'), /\.product\(name: "LucideIcons"/)
  assert.match(getL('heart', 'compose').dependency.lines.join('\n'), /implementation\("dev\.iconkit:lucide-compose:0\.1\.0"\)/)
  assert.match(getL('heart', 'android-xml').dependency.lines.join('\n'), /implementation\("dev\.iconkit:lucide-drawable:0\.1\.0"\)/)
  assert.match(getL('heart', 'react').dependency.lines.join('\n'), /icons-lucide-0\.1\.0\.tgz|npm install @iconkit\/icons-lucide/)
  assert.match(getL('heart', 'sprite').dependency.lines.join('\n'), /node_modules\/@iconkit\/icons-lucide\/dist\/sprite\.svg\) at \/sprite\.svg/)
  assert.match(runAll(['get', 'heart', '--pack', 'lucide', '--platform', 'swiftui']).out, /^heart · .* · lucide\nimport LucideIcons\nImage\(lucide: \.heart\)/)
})

test('lucide get: notes carry the pack facts (stroke 2, no duotone), keyword names keep their identifiers', () => {
  assert.ok(getL('heart', 'swiftui').notes.includes('stroke width is fixed (2) on native; it cannot change at runtime.'))
  assert.ok(getL('heart', 'react').notes.includes('strokeWidth prop applies (default 2).'))
  assert.ok(!getL('heart', 'react').notes.some((n) => /duotone|secondary/.test(n)))
  assert.match(getL('heart', 'swiftui').notes.join('\n'), /Image\(decorativeLucide: \.\.\.\)/)
  for (const kw of ['import', 'repeat', 'delete', 'map', 'image', 'package']) {
    assert.ok(lucide.names.includes(kw), kw)
    const ids = naming.identifiers(lucide, kw)
    assert.equal(getL(kw, 'swiftui').code.at(-1), `Image(lucide: .${ids.swift.icon})`)
    assert.equal(getL(kw, 'react').ref, `<${ids.web.component} />`)
    assert.equal(getL(kw, 'web').ref, ids.web.data)
    assert.equal(getL(kw, 'compose').ref, `LucideIcons.${ids.android.composeName}`)
  }
  // every icon, every platform: a snippet exists and mentions neither a style nor a placeholder
  for (const name of lucide.names) {
    const ref = lib.snippet(lib.loadPacks().find((p) => p.id === 'lucide'), name, null, 'react').ref
    assert.equal(ref, `<${naming.identifiers(lucide, name).web.component} />`)
  }
})

test('lucide get: a single-style pack refuses --style, in text and in --json', () => {
  for (const style of ['regular', 'bold', 'linear']) {
    const r = runAll(['get', 'heart', '--pack', 'lucide', '--style', style, '--platform', 'swiftui'])
    assert.equal(r.code, 2)
    assert.match(r.err, /pack "lucide" has a single style: do not pass --style/)
  }
  const e = JSON.parse(runAll(['get', 'heart', '--pack', 'lucide', '--style', 'bold', '--platform', 'react', '--json']).out)
  assert.equal(e.ok, false)
  assert.equal(e.error.code, 'no_styles')
  assert.equal(runAll(['info', 'heart', '--pack', 'lucide', '--style', 'bold']).code, 2)
  assert.equal(runAll(['search', 'heart', '--pack', 'lucide', '--style', 'bold']).code, 2)
  // the other pack still needs one, and says which
  const need = JSON.parse(runAll(['get', 'heart', '--pack', 'solar', '--platform', 'react', '--json']).out)
  assert.equal(need.error.code, 'missing_option')
  assert.ok(need.error.suggestions.includes('bold'))
  // --style names a style of a pack that has styles: with no pack given and a style nobody has, the usual error
  assert.equal(JSON.parse(runAll(['search', 'heart', '--style', 'neon', '--json']).out).error.code, 'unknown_style')
})

test('packs: lists every pack with licence and the strings that reveal it in a project', () => {
  const rows = json(['packs', '--json'])
  assert.deepEqual(rows.map((r) => r.id), [...config.packs].sort())
  const l = rows.find((r) => r.id === 'lucide')
  assert.equal(l.name, 'Lucide')
  assert.equal(l.count, 2151)
  assert.equal(l.singleStyle, true)
  assert.deepEqual(l.styles, [])
  assert.deepEqual(l.license, { spdx: 'ISC', name: 'ISC', attribution: 'none', notice: 'Icons: Lucide by Lucide Icons and Contributors, licensed under ISC (credit optional).' })
  assert.deepEqual(l.detect.swift, ['import LucideIcons', 'Image(lucide:', 'Image(decorativeLucide:', 'UIImage.lucide('])
  assert.deepEqual(l.detect.android, ['lucide_', 'LucideIcons.', 'dev.iconkit.lucide'])
  assert.deepEqual(l.detect.web, ['@iconkit/icons-lucide', '.svg#lucide-'])
  const sol = rows.find((r) => r.id === 'solar')
  assert.equal(sol.count, 1692)
  assert.equal(sol.singleStyle, false)
  assert.deepEqual(sol.styles, solar.styles.map((x) => x.id))
  assert.equal(sol.license.attribution, 'required')
  assert.equal(sol.license.spdx, 'CC-BY-4.0')
  assert.ok(sol.detect.swift.includes('Image(solar:'))
  const text = runAll(['packs']).out
  assert.match(text, /lucide {2}Lucide {2}2151 icons {2}single style \(no --style\)/)
  assert.match(text, /solar {2}Solar {2}1692 icons {2}styles: bold, bold-duotone/)
  assert.match(text, /no credit required/)
  assert.match(text, /credit REQUIRED/)
  assert.equal(JSON.parse(runAll(['packs', '--pack', 'lucide', '--json']).out).length, 1)
  assert.equal(runAll(['packs', 'extra']).code, 2)
  // every signature is really what that pack's own snippets print
  for (const [packId, platform, field] of [['lucide', 'swiftui', 'swift'], ['lucide', 'compose', 'android'], ['lucide', 'react', 'web'], ['solar', 'swiftui', 'swift'], ['solar', 'react', 'web']]) {
    const style = packId === 'solar' ? ['--style', 'bold'] : []
    const j = json(['get', 'heart', '--pack', packId, '--platform', platform, '--json', ...style])
    const text = j.code.join('\n')
    const sigs = rows.find((r) => r.id === packId).detect[field]
    assert.ok(sigs.some((sig) => text.includes(sig)), `${packId}/${platform}: the snippet shows one of ${sigs}`)
  }
})

test('packs: the packs command is not scoped away by --pack solar and prints for any pack set', () => {
  assert.equal(json(['packs', '--json']).length, config.packs.length)
})

test('ambiguous names: get / info / verify refuse to guess across packs and list the candidates', () => {
  for (const args of [['get', 'heart', '--platform', 'swiftui'], ['info', 'heart'], ['verify', 'heart']]) {
    const r = runAll(args)
    assert.equal(r.code, 2, args.join(' '))
    // (Material Symbols has no icon named heart: its heart is `favorite`)
    assert.match(r.err, new RegExp(`"heart" exists in several packs \\(${config.packs.filter((id) => id !== 'material').sort().join(', ')}\\); pass --pack <id>`))
    const e = JSON.parse(runAll([...args, '--json']).out)
    assert.equal(e.ok, false)
    assert.equal(e.error.code, 'ambiguous_pack')
    assert.deepEqual(e.error.suggestions, config.packs.filter((id) => id !== 'material').sort())
  }
  // a name only one pack has needs no --pack
  assert.equal(json(['get', 'cart-large-2', '--style', 'bold', '--platform', 'react', '--json']).pack, 'solar')
  assert.equal(json(['get', 'a-arrow-down', '--platform', 'react', '--json']).pack, 'lucide')
  assert.equal(json(['info', 'a-arrow-down', '--json']).pack, 'lucide')
  assert.equal(json(['get', 'cog-6-tooth', '--style', 'micro', '--platform', 'react', '--json']).pack, 'heroicons')
  assert.equal(json(['verify', 'a-arrow-down', 'cart-large-2', 'cog-6-tooth', '--json']).results.map((x) => x.pack).join(), 'lucide,solar,heroicons')
  // --pack settles it
  assert.equal(json(['get', 'heart', '--pack', 'lucide', '--platform', 'react', '--json']).pack, 'lucide')
  assert.equal(json(['verify', 'heart', '--pack', 'solar', '--json']).results[0].pack, 'solar')
})

test('verify: Lucide former names map to the current icon (every one of the 314), with exit 1 and the new name', () => {
  const missing = []
  let checked = 0
  for (const icon of lucide.icons) {
    for (const old of icon.formerNames) {
      checked += 1
      const v = lib.verifyName(old, lib.loadPacks().filter((p) => p.id === 'lucide'))
      if (lib.loadPacks().find((p) => p.id === 'lucide').byName.has(old)) continue
      if (v.status !== 'renamed' || v.name !== icon.name) missing.push(`${old} -> ${v.status} ${v.name}`)
    }
  }
  assert.equal(checked, 314)
  assert.deepEqual(missing, [])
  const r = runAll(['verify', 'alert-circle', '--pack', 'lucide'])
  assert.equal(r.code, 1)
  assert.match(r.out, /renamed {2}alert-circle -> circle-exclamation-point {3}\(former upstream name; use the new one\)/)
  const j = JSON.parse(runAll(['verify', 'alert-circle', 'circle-alert', 'heart', '--pack', 'lucide', '--json']).out)
  assert.equal(j.ok, false)
  assert.deepEqual(j.results.map((x) => [x.status, x.name]), [['renamed', 'circle-exclamation-point'], ['renamed', 'circle-exclamation-point'], ['ok', 'heart']])
  // get on an old name is the same "renamed" error as for Solar: exit 1, the current name as the suggestion
  const e = JSON.parse(runAll(['get', 'circle-alert', '--pack', 'lucide', '--platform', 'swiftui', '--json']).out)
  assert.equal(runAll(['get', 'circle-alert', '--pack', 'lucide', '--platform', 'swiftui']).code, 1)
  assert.equal(e.error.code, 'renamed')
  assert.deepEqual(e.error.suggestions, ['circle-exclamation-point'])
  assert.equal(getL('circle-exclamation-point', 'swiftui').code[1], 'Image(lucide: .circleExclamationPoint)')
})

test('search: without --pack every pack is searched, every hit carries its pack, and no pack hides the other', () => {
  const r = json(['search', 'arrow down', '--json'])
  assert.ok(r.results.every((x) => config.packs.includes(x.pack)))
  assert.deepEqual(new Set(r.results.map((x) => x.pack)), new Set(config.packs))
  const packOnly = json(['search', 'arrow down', '--pack', 'lucide', '--json'])
  assert.ok(packOnly.results.every((x) => x.pack === 'lucide'))
  assert.equal(packOnly.results[0].name, 'arrow-down')
  // the quota is a floor for each pack, not a re-ranking: results are in score order
  for (const q of ['arrow down', 'heart', 'shopping cart', 'trash']) {
    const res = json(['search', q, '--json']).results
    assert.deepEqual(res.map((x) => x.score), [...res.map((x) => x.score)].sort((a, b) => b - a), q)
    assert.deepEqual(new Set(res.map((x) => x.pack)), new Set(config.packs), q)
  }
  // the text listing shows the pack of each hit
  assert.match(runAll(['search', 'arrow down']).out, /arrow-down +arrows {2}\[lucide\]/)
})

test('search: --platform alone prints usage for a single-style pack; --style is needed only for packs that have styles', () => {
  const alone = json(['search', 'heart', '--platform', 'swiftui', '--json']).results
  for (const row of alone) assert.equal(row.usage === undefined, packs.find((x) => x.id === row.pack).styles.length > 1, `${row.pack}/${row.name}: only a single-style pack prints usage without --style`)
  assert.ok(alone.find((x) => x.pack === 'lucide' && x.name === 'heart').usage === 'Image(lucide: .heart)')
  const bothJson = json(['search', 'heart', '--platform', 'swiftui', '--style', 'bold', '--json'])
  const both = bothJson.results
  assert.equal(both.find((x) => x.pack === 'solar' && x.name === 'heart').usage, 'Image(solar: .heart, .bold)')
  // --style asks for bold icons: the single-style pack is left out (and named as such), its usage is read with --pack lucide
  assert.equal(both.find((x) => x.pack === 'lucide'), undefined)
  assert.deepEqual(bothJson.leftOut, [{ pack: 'bootstrap', reason: 'no_styles' }, { pack: 'heroicons', reason: 'unknown_style' }, { pack: 'lucide', reason: 'no_styles' }, { pack: 'material', reason: 'unknown_style' }, { pack: 'tabler', reason: 'unknown_style' }])
  assert.match(runAll(['search', 'heart', '--platform', 'swiftui']).out, /add --style <s> to print the usage expression for the results of a pack that has styles/)
})

test('search: per-pack reading of the query (one pack\'s glossary phrase does not hide the words from another; a word one pack knows is not unmatched there)', () => {
  // "mũi tên xuống" is a Solar glossary phrase; Lucide has no glossary here and still finds arrow-down through the synonym table
  const l = json(['search', 'mũi tên xuống', '--pack', 'lucide', '--json'])
  assert.equal(l.results[0].name, 'arrow-down')
  assert.equal(json(['search', 'mũi tên xuống', '--pack', 'solar', '--json']).results[0].name, 'arrow-down')
  // a brand glyph Lucide does not have stays "no concept for" (Lucide, Solar, Heroicons), while Phosphor, which ships the logo, answers it
  for (const id of ['lucide', 'solar', 'heroicons']) {
    const tw = json(['search', 'twitch logo', '--pack', id, '--json'])
    assert.equal(tw.confident, false, id)
    assert.ok(tw.unmatched.includes('twitch'), id)
  }
  const twPhosphor = json(['search', 'twitch logo', '--pack', 'phosphor', '--json'])
  assert.equal(twPhosphor.confident, true)
  assert.equal(twPhosphor.results[0].name, 'twitch-logo')
  // across packs the reading is per pack: the pack that has the logo answers, the others do not hide it or invent it
  const tw = json(['search', 'twitch logo', '--json'])
  assert.equal(tw.confident, true)
  assert.deepEqual([tw.results[0].pack, tw.results[0].name], ['phosphor', 'twitch-logo'])
  // a brand none of the packs has is unmatched everywhere
  const zalo = json(['search', 'zalo logo', '--json'])
  assert.equal(zalo.confident, false)
  assert.ok(zalo.unmatched.includes('zalo'))
  // Lucide's own icons are found by name and by Vietnamese through the shared table
  assert.equal(json(['search', 'shopping cart', '--pack', 'lucide', '--json']).results[0].name, 'shopping-cart')
  assert.equal(json(['search', 'giỏ hàng', '--pack', 'lucide', '--json']).results[0].name, 'shopping-cart')
  // a secondary category is searchable (it was added to the tags as words)
  const multi = lucide.icons.find((i) => i.categories.length > 1)
  const word = multi.tags.find((t) => multi.categories.slice(1).some((c) => c.split('-').includes(t)))
  assert.ok(word, `${multi.name}: a secondary category word is among its tags`)
  assert.ok(json(['search', word, '--pack', 'lucide', '--category', multi.categories[1], '--limit', '500', '--json']).results.some((x) => x.name === multi.name), 'found through its secondary category')
})

test('lucide eval: a small English/Vietnamese set finds the Lucide icon in the top 5', () => {
  const EVAL_L = [
    ['shopping cart', ['shopping-cart']], ['giỏ hàng', ['shopping-cart']], ['trash', ['trash']], ['xóa', ['trash', 'x']],
    ['home', ['house']], ['trang chủ', ['house']], ['settings', ['settings']], ['cài đặt', ['settings']], ['search', ['search']],
    ['bell', ['bell']], ['thông báo', ['bell']], ['user', ['user']], ['calendar', ['calendar']], ['lock', ['lock']], ['mail', ['mail']],
    ['map pin', ['map-pin']], ['download', ['download']], ['upload', ['upload']], ['star', ['star']], ['heart', ['heart']], ['camera', ['camera']],
    ['warning', ['triangle-exclamation-point', 'circle-exclamation-point']], ['info', ['info']], ['check', ['check']], ['close', ['x']], ['menu', ['menu']], ['edit', ['pencil', 'square-pen']],
  ]
  const failures = EVAL_L.filter(([q, want]) => !want.some((w) => json(['search', q, '--pack', 'lucide', '--limit', '5', '--json']).results.some((r) => r.name === w)))
  console.log(`lucide eval: ${EVAL_L.length - failures.length}/${EVAL_L.length}${failures.map(([q, w]) => `\n  FAIL ${q} [${w}]`).join('')}`)
  for (const [, want] of EVAL_L) for (const w of want) assert.ok(lucide.names.includes(w), `eval expects unknown icon ${w}`)
  assert.ok(failures.length <= Math.floor(EVAL_L.length * 0.15), `${failures.length} failures`)
})

test('lucide glossary: a glossary file for Lucide is folded into the catalog and used by search (temporary glossary dir, the real file is added separately)', async () => {
  const dir = tmpGlossary({ 'lucide.vi.json': { 'shopping-cart': ['xe đẩy hàng', 'giỏ mua sắm'], heart: ['trái tim'] }, 'solar.vi.json': { heart: ['trái tim'] } })
  const gen = await genSkill({ only: packs, glossaryDir: dir })
  const cat = JSON.parse(fs.readFileSync(path.join(gen.dir, 'catalog', 'lucide.json'), 'utf8'))
  assert.deepEqual(cat.icons.find((r) => r[0] === 'shopping-cart')[6], { vi: ['xe đẩy hàng', 'giỏ mua sắm'] })
  const hit = JSON.parse(runAll(['search', 'xe đẩy hàng', '--pack', 'lucide', '--json'], { cli: gen.cli }).out)
  assert.equal(hit.results[0].name, 'shopping-cart')
  assert.equal(hit.confidence, 'high')
  assert.match(runAll(['info', 'shopping-cart', '--pack', 'lucide'], { cli: gen.cli }).out, /glossary \(vi\): xe đẩy hàng, giỏ mua sắm/)
  // without any glossary directory the same generation works
  const none = await genSkill({ only: packs, glossaryDir: path.join(SCRATCH, 'no-such-glossary-dir') })
  assert.ok(fs.existsSync(path.join(none.dir, 'catalog', 'lucide.json')))
  assert.ok(JSON.parse(fs.readFileSync(path.join(none.dir, 'catalog', 'lucide.json'), 'utf8')).icons.every((r) => !r[6] || Object.keys(r[6]).length === 0))
  // a glossary key that is not a Lucide icon fails generation, naming the file
  await assert.rejects(genSkill({ only: packs, glossaryDir: tmpGlossary({ 'lucide.vi.json': { 'cart-large-2': ['x'] } }) }), /glossary\/lucide\.vi\.json: "cart-large-2" is not an icon name in pack "lucide"/)
  gen.cleanup()
  none.cleanup()
})

test('lucide: list / categories / styles / info / attribution', () => {
  assert.equal(json(['list', '--pack', 'lucide', '--json']).length, 2151)
  assert.equal(json(['list', '--json']).length, packs.reduce((n, p) => n + p.names.length, 0))
  const cats = json(['categories', '--pack', 'lucide', '--json'])
  assert.equal(cats.length, lucide.categories.length)
  assert.equal(cats.reduce((n, c) => n + c.count, 0), lucide.icons.reduce((n, i) => n + i.categories.length, 0), 'an icon is counted in every category it belongs to')
  assert.ok(cats.every((c) => c.count > 0), 'no empty category (secondary memberships count)')
  const sec = lucide.icons.find((i) => i.categories.length > 1)
  assert.ok(json(['list', '--pack', 'lucide', '--category', sec.categories[1], '--json']).some((r) => r.name === sec.name), 'list --category includes secondary members')
  assert.equal(runAll(['list', '--pack', 'lucide', '--category', 'shopping']).code, 0)
  assert.equal(runAll(['list', '--pack', 'lucide', '--category', 'nope-not-a-category']).code, 2)
  const styles = json(['styles', '--pack', 'lucide', '--json'])
  assert.deepEqual(styles, [{
    pack: 'lucide', id: null, singleStyle: true, kind: 'stroke', duotone: false, size: 24, swiftpm: 'LucideIcons',
    gradleDrawable: 'dev.iconkit:lucide-drawable:0.1.0', gradleCompose: 'dev.iconkit:lucide-compose:0.1.0', npm: '@iconkit/icons-lucide/react/icons', published: { swift: true, npm: false, maven: false }, // per-channel switches
  }])
  assert.match(runAll(['styles', '--pack', 'lucide']).out, /lucide: single style \(no --style\)\s+stroked\s+swiftpm LucideIcons/)
  assert.equal(json(['styles', '--json']).length, packs.reduce((n, p) => n + p.styles.length, 0))
  const info = json(['info', 'map-pin', '--pack', 'lucide', '--json'])
  assert.equal(info.pack, 'lucide')
  assert.deepEqual(info.identifiers, { swiftui: 'Image(lucide: .mapPin)', drawable: 'lucide_map_pin', compose: 'LucideIcons.MapPin', react: 'MapPinIcon', webData: 'mapPinIcon', sprite: 'lucide-map-pin' })
  const multi = lucide.icons.find((i) => i.categories.length > 1)
  assert.deepEqual(json(['info', multi.name, '--pack', 'lucide', '--json']).categories, multi.categories)
  assert.match(runAll(['info', multi.name, '--pack', 'lucide']).out, new RegExp(`also in: ${multi.categories[1]}`))
  const withFormer = lucide.icons.find((i) => i.formerNames.length)
  assert.deepEqual(json(['info', withFormer.name, '--pack', 'lucide', '--json']).formerNames, withFormer.formerNames)
})

test('lucide attribution: no in-app credit required, says so, and points at the licence text', async () => {
  const notice = await import(pathToFileURL(path.join(ROOT, 'tools', 'lib', 'notice.mjs')).href)
  const rows = json(['attribution', '--pack', 'lucide', '--json'])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].creditRequired, false)
  assert.equal(rows[0].notice, notice.attributionLine(lucide))
  assert.equal(rows[0].license.attribution, 'none')
  const text = runAll(['attribution', '--pack', 'lucide']).out
  assert.match(text, /Lucide: no visible credit required \(credit is optional\), but the licence notice must accompany copies of the icons: list Lucide where the project keeps its open-source licence notices, as for any ISC\/MIT dependency/)
  assert.ok(text.includes(notice.attributionLine(lucide)))
  assert.match(text, /NOTICE\)/)
  const all = json(['attribution', '--json'])
  assert.deepEqual(all.map((r) => [r.pack, r.creditRequired]), [['bootstrap', false], ['heroicons', false], ['lucide', false], ['material', false], ['phosphor', false], ['solar', true], ['tabler', false]])
  assert.match(runAll(['attribution', '--pack', 'solar']).out, /Solar: credit REQUIRED in the product/)
  // the NOTICE file the skill ships carries the verbatim ISC and MIT text of the pinned Lucide source
  const file = fs.readFileSync(path.join(SKILL, 'NOTICE'), 'utf8')
  assert.equal(file, notice.noticeText(packs))
  assert.ok(notice.licenseText(lucide).split('\n').every((l) => !l.trim() || file.includes(l.trim())))
  const att = fs.readFileSync(path.join(SKILL, 'references', 'attribution.md'), 'utf8')
  assert.ok(att.includes(notice.attributionLine(lucide)) && att.includes(notice.attributionLine(solar)))
  // visible credit and licence notice are two different duties, and the text says which one Lucide has
  assert.match(att, /\*\*Visible credit: not required\.\*\*/)
  assert.match(att, /\*\*Licence notice: required\.\*\*/)
  assert.match(att, /wherever the project already keeps its open-source licence notices/)
  assert.doesNotMatch(att, /Do not add a credit to the UI just because/)
  assert.match(att, /Credit required\*\* \(visible in the product\): Solar/)
  assert.match(att, /No visible credit required\*\* .*: Lucide, Heroicons, Phosphor, Tabler, Bootstrap Icons and Material Symbols\. Their licence notice/)
})

test('SKILL.md and references: "choose the pack" comes first, and every reference is pack-generic', () => {
  const md = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8')
  const steps = [...md.matchAll(/^(\d+)\. \*\*([^*]+)\*\*/gm)].map((m) => `${m[1]} ${m[2]}`)
  assert.match(steps[0], /^1 Choose the pack/)
  assert.match(steps[1], /^2 Detect the platform/)
  assert.ok(steps.some((x) => /Read the confidence/.test(x)) && steps.some((x) => /Verify/.test(x)) && steps.some((x) => /Attribution/.test(x)))
  assert.match(md, /icons packs/)
  assert.match(md, /grep the project for the signatures/)
  assert.match(md, /Never mix packs in one UI unless the user asks/)
  for (const must of ['`lucide` (Lucide)', '`solar` (Solar)', 'ambiguous_pack', 'no_styles', 'NO CONFIDENT MATCH', 'not substituted'.replace('not substituted', 'stop: this set has no such icon')]) assert.ok(md.includes(must), must)
  // frontmatter is still valid and names the packs
  const fm = md.match(/^---\nname: (.+)\ndescription: (".*")\nlicense: ".*"\n---\n/)
  assert.ok(fm)
  assert.match(JSON.parse(fm[2]), /Solar \(`solar`\): 1692 icons, 6 styles; Lucide \(`lucide`\)|Lucide \(`lucide`\): 2151 icons, single style; Solar/)
  const ios = fs.readFileSync(path.join(SKILL, 'references', 'ios.md'), 'utf8')
  for (const form of ['import LucideIcons', 'Image(lucide: .heart)', 'Image(decorativeLucide: .mapPin)', 'Label("Favorites", lucide: .heart)', 'UIImage.lucide(.heart)', 'NSImage.lucide(.heart)', 'public enum LucideIcon: String, CaseIterable, Sendable', 'init(lucide: LucideIcon, label: Text)', 'init(decorativeLucide: LucideIcon)', 'LucideIcon.heart.accessibilityLabel', 'Image(solar: .heart, .linear)']) assert.ok(ios.includes(form), `ios.md documents ${form}`)
  const android = fs.readFileSync(path.join(SKILL, 'references', 'android.md'), 'utf8')
  for (const form of ['dev.iconkit:lucide-drawable:0.1.0', 'dev.iconkit:lucide-compose:0.1.0', '@drawable/lucide_heart', 'import dev.iconkit.lucide.R as LucideR', 'import dev.iconkit.lucide.compose.LucideIcons', 'import dev.iconkit.lucide.compose.Heart', 'LucideIcons.Heart', '@drawable/solar_heart_bold']) assert.ok(android.includes(form), `android.md documents ${form}`)
  const web = fs.readFileSync(path.join(SKILL, 'references', 'web.md'), 'utf8')
  for (const form of ['@iconkit/icons-lucide/react/icons', '@iconkit/icons-lucide/icons/heart', '/sprite.svg#lucide-heart', 'HeartIcon', 'heartIcon', '@iconkit/icons-solar/react/bold']) assert.ok(web.includes(form), `web.md documents ${form}`)
  const styles = fs.readFileSync(path.join(SKILL, 'references', 'styles.md'), 'utf8')
  assert.match(styles, /Lucide \(`lucide`, 2151 icons, single style\)/)
  assert.match(styles, /no `--style` option/)
  // the single-style sections never mention a style placeholder or the internal style id
  for (const [file, text] of [['ios', ios], ['android', android], ['web', web], ['styles', styles]]) {
    const from = text.indexOf('## Lucide')
    const next = text.indexOf('\n## ', from + 1) // the section ends at the next pack's heading, whichever pack that is
    const section = text.slice(from, next === -1 ? undefined : next)
    assert.ok(section.length > 100, `${file}: has a Lucide section`)
    assert.doesNotMatch(section, /regular|<style>|\.<Style>/, `${file}: Lucide section`)
    if (file !== 'styles') assert.doesNotMatch(section, /--style/, `${file}: Lucide section`)
  }
})

test('lucide gen: the skill generated for both packs reproduces, is driven by config, and a pack set of one still works', async () => {
  const gen = await genSkill({ only: packs })
  for (const f of ['SKILL.md', 'scripts/icons.mjs', 'catalog/lucide.json', 'catalog/solar.json', 'references/ios.md', 'references/android.md', 'references/web.md', 'references/styles.md', 'references/attribution.md', 'NOTICE']) {
    assert.equal(fs.readFileSync(path.join(gen.dir, f), 'utf8'), fs.readFileSync(path.join(SKILL, f), 'utf8'), `${f} equals the committed file (generated with the committed glossary)`)
  }
  gen.cleanup()
  // only Lucide: no Solar words leak into the generated text
  const only = await genSkill({ only: [lucide], glossaryDir: glossaryOf(['lucide']) })
  for (const f of ['SKILL.md', 'references/ios.md', 'references/android.md', 'references/web.md', 'references/styles.md', 'references/attribution.md']) {
    const text = fs.readFileSync(path.join(only.dir, f), 'utf8')
    assert.doesNotMatch(text, /Solar|solar/, `${f} (lucide only)`)
  }
  assert.equal(JSON.parse(runAll(['packs', '--json'], { cli: only.cli }).out).length, 1)
  // with one pack the pack is implicit
  assert.equal(JSON.parse(runAll(['get', 'heart', '--platform', 'react', '--json'], { cli: only.cli }).out).pack, 'lucide')
  only.cleanup()
  // only Solar: Lucide words do not leak either, and the old single-pack flow is unchanged
  const solarOnly = await genSkill({ only: [solar], glossaryDir: glossaryOf(['solar']) })
  for (const f of ['SKILL.md', 'references/ios.md', 'references/android.md', 'references/web.md', 'references/styles.md', 'references/attribution.md']) {
    assert.doesNotMatch(fs.readFileSync(path.join(solarOnly.dir, f), 'utf8'), /Lucide|lucide/, `${f} (solar only)`)
  }
  assert.equal(JSON.parse(runAll(['get', 'heart', '--style', 'bold', '--platform', 'react', '--json'], { cli: solarOnly.cli }).out).pack, 'solar')
  solarOnly.cleanup()
})

test('lucide apple: every swiftui/uikit/appkit snippet names a case that exists in the generated LucideIcon enum', () => {
  const dir = path.join(ROOT, 'apple', 'Sources', 'LucideIcons')
  const file = fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).find((f) => f.endsWith('.swift') && /enum LucideIcon\b/.test(fs.readFileSync(f, 'utf8'))) : null
  if (!file) return // the apple emitter has not produced the Lucide target (yet)
  const cases = new Map()
  for (const m of fs.readFileSync(file, 'utf8').matchAll(/^\s*case `?(\w+)`?(?: = "([^"]+)")?\s*$/gm)) cases.set(m[1], m[2] ?? m[1])
  assert.equal(cases.size, lucide.names.length)
  const cliLucide = lib.loadPacks().find((p) => p.id === 'lucide')
  for (const name of lucide.names) {
    for (const platform of ['swiftui', 'uikit', 'appkit']) {
      const ref = lib.snippet(cliLucide, name, null, platform).ref
      const id = ref.match(/\(\.?(?:lucide: )?\.(\w+)\)$/)
      assert.ok(id, `${name}/${platform}: cannot parse ${ref}`)
      assert.equal(cases.get(id[1]), name, `${name}/${platform}: .${id[1]} is not a LucideIcon case with that raw value`)
    }
  }
})

// Compiles the printed Lucide Apple snippets for real, next to the Solar ones above. Slow, macOS + Xcode only:
//   ICONKIT_SWIFT=1 node --test tools/test/skill.test.mjs
test('lucide apple: printed snippets compile in a throwaway consumer package (macOS swift build, iOS Simulator xcodebuild)', { skip: !process.env.ICONKIT_SWIFT && 'set ICONKIT_SWIFT=1 (needs macOS + Xcode)' }, (t) => {
  const names = ['heart', 'map-pin', 'import', 'repeat', 'delete', 'map', 'image', 'circle-exclamation-point', 'a-arrow-down', 'letter-s']
  const build = (platforms, command) => {
    const dir = tempDir(t, 'iconkit-consumer-lucide-')
    const src = path.join(dir, 'Sources', 'Consumer')
    fs.mkdirSync(src, { recursive: true })
    const products = new Set()
    for (const platform of platforms) {
      for (const name of names) {
        const j = getL(name, platform)
        for (const l of j.dependency.lines) { const m = l.match(/\.product\(name: "([^"]+)"/); if (m) products.add(m[1]) }
        const expr = j.code.filter((l) => !l.startsWith('import ') && l.trim()).join('\n')
        const imports = j.code.filter((l) => l.startsWith('import ')).join('\n')
        const fn = `use_${platform}_${naming.camel(name)}`
        const body = platform === 'swiftui' ? `import SwiftUI\n@MainActor func ${fn}() -> some View {\n    ${expr}\n}` : `@MainActor func ${fn}() {\n    let _ = ${expr}\n}`
        fs.writeFileSync(path.join(src, `${platform}_${fn}.swift`), `${imports}\n${body}\n`)
      }
    }
    // the accessibility forms references/ios.md documents for a single-style pack
    fs.writeFileSync(path.join(src, 'a11y.swift'), `import SwiftUI
import LucideIcons
@MainActor func a11y() -> some View {
    VStack {
        Image(lucide: .heart)
        Image(lucide: .mapPin, label: Text("Vị trí"))
        Image(decorativeLucide: .mapPin)
        Label("Favorites", lucide: .heart)
        Text(LucideIcon.heart.accessibilityLabel)
        Text(LucideIcon(rawValue: "map-pin")?.accessibilityLabel ?? "")
    }
}
`)
    fs.writeFileSync(path.join(dir, 'Package.swift'), `// swift-tools-version: 5.9
import PackageDescription
let package = Package(
    name: "Consumer",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [.library(name: "Consumer", targets: ["Consumer"])],
    dependencies: [${SWIFT_SOURCE.dependency}],
    targets: [.target(name: "Consumer", dependencies: [${[...products].map((p) => `.product(name: "${p}", package: ${JSON.stringify(SWIFT_SOURCE.packageName)})`).join(', ')}])]
)
`)
    const cmd = consumerCommand(command, dir) // build products stay inside dir, which tempDir removes
    const r = spawnSync(cmd[0], cmd.slice(1), { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 })
    return r
  }
  const mac = build(['swiftui', 'appkit'], ['swift', 'build'])
  assert.equal(mac.status, 0, (mac.stdout + mac.stderr).split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
  const ios = build(['swiftui', 'uikit'], ['xcodebuild', '-scheme', 'Consumer', '-destination', 'generic/platform=iOS Simulator', 'build'])
  assert.equal(ios.status, 0, (ios.stdout + ios.stderr).split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
})

// ------------------------------------------------- preferred icons per pack

const PREFERRED_DIR = path.join(ROOT, 'tools', 'emit', 'skill', 'preferred')
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const SYNONYMS_FILE = readJson(path.join(ROOT, 'tools', 'emit', 'skill', 'synonyms.json'))
const synonymKeys = Object.keys(SYNONYMS_FILE).filter((k) => !k.startsWith('_'))
/** A throwaway preferred/ directory. `base` keeps the committed files of the packs not overridden. */
function tmpPreferred(files, { base = true } = {}) {
  const dir = scratch('skill-preferred-')
  if (base) for (const f of fs.readdirSync(PREFERRED_DIR)) fs.copyFileSync(path.join(PREFERRED_DIR, f), path.join(dir, f))
  for (const [name, content] of Object.entries(files)) {
    if (content === null) fs.rmSync(path.join(dir, name), { force: true })
    else fs.writeFileSync(path.join(dir, name), typeof content === 'string' ? content : JSON.stringify(content))
  }
  return dir
}

test('preferred: the shared intent table is pack-neutral (no icon names in it) and every pack has a file with the same keys', () => {
  for (const [k, v] of Object.entries(SYNONYMS_FILE)) {
    if (k.startsWith('_')) continue
    assert.ok(Array.isArray(v) && v.every((t) => typeof t === 'string' && !t.startsWith('=')), `synonyms.json "${k}" holds terms only`)
  }
  const files = fs.readdirSync(PREFERRED_DIR).filter((f) => f.endsWith('.json')).sort()
  assert.deepEqual(files, packs.map((p) => `${p.id}.json`).sort(), 'one preferred file per configured pack')
  const keysOf = (f) => Object.keys(readJson(path.join(PREFERRED_DIR, f))).sort()
  const [first, ...rest] = files
  for (const f of rest) assert.deepEqual(keysOf(f), keysOf(first), `${f} has exactly the intent keys of ${first}`)
  const context = synonymKeys.filter((k) => SYNONYMS_FILE[k].length === 0 && !keysOf(first).includes(k))
  assert.ok(context.length > 0 && context.every((k) => SYNONYMS_FILE[k].length === 0), 'context phrases stay empty and out of every preferred file')
  for (const pack of packs) {
    const data = readJson(path.join(PREFERRED_DIR, `${pack.id}.json`))
    const names = new Set(pack.names)
    for (const [k, list] of Object.entries(data)) {
      assert.ok(synonymKeys.includes(k), `${pack.id}: "${k}" is a key of synonyms.json`)
      assert.ok(Array.isArray(list) && new Set(list).size === list.length && list.every((n) => names.has(n)), `${pack.id}: "${k}" lists distinct icons of the pack`)
    }
  }
  // Lucide records "no icon" explicitly (an empty list) rather than leaving the key out
  const luc = readJson(path.join(PREFERRED_DIR, 'lucide.json'))
  assert.deepEqual(Object.keys(luc).filter((k) => luc[k].length === 0).sort(), ['ho chieu', 'meditate', 'meditation', 'passport', 'thien', 'yoga', 'face mask', 'khau trang', 'submarine', 'tau ngam', 'blind person', 'no photography', 'cam chup anh', 'khong duoc chup anh'].sort())
})

test('preferred: generation fails on an unknown icon (with the nearest names), an unknown key, a missing key, a missing file and a duplicate', async () => {
  const bad = async (files, opts = {}) => {
    const dir = tmpPreferred(files, opts)
    try {
      await genSkill({ only: packs, preferredDir: dir })
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
  const luc = readJson(path.join(PREFERRED_DIR, 'lucide.json'))
  const sol = readJson(path.join(PREFERRED_DIR, 'solar.json'))
  await bad({}) // the committed files generate
  await assert.rejects(bad({ 'lucide.json': { ...luc, close: ['xx'] } }), /preferred\/lucide\.json: "close": "xx" is not an icon name in pack "lucide"/)
  await assert.rejects(bad({ 'lucide.json': { ...luc, close: ['circle-exclamation'] } }), /did you mean: .*circle-exclamation-point/)
  await assert.rejects(bad({ 'solar.json': { ...sol, close: ['x'] } }), /preferred\/solar\.json: "close": "x" is not an icon name in pack "solar"/)
  await assert.rejects(bad({ 'lucide.json': { ...luc, 'not a key': ['x'] } }), /"not a key" is not a key of synonyms\.json/)
  await assert.rejects(bad({ 'lucide.json': { ...luc, [synonymKeys.find((k) => SYNONYMS_FILE[k].length === 0 && !(k in sol))]: ['x'] } }), /preferred\/lucide\.json: .*intent key|has them|are missing|not a key|context/s)
  const { close, ...withoutClose } = luc
  await assert.rejects(bad({ 'lucide.json': withoutClose }), /preferred\/lucide\.json: 1 intent key\(s\) that bootstrap, heroicons, material, phosphor, solar, tabler has are missing .*"close"/)
  const { dismiss, ...solWithout } = sol
  await assert.rejects(bad({ 'solar.json': solWithout }), /preferred\/solar\.json: 1 intent key\(s\) that bootstrap, heroicons, lucide, material, phosphor, tabler has are missing .*"dismiss"/)
  await assert.rejects(bad({ 'lucide.json': null }), /preferred\/: no file for pack lucide while bootstrap, heroicons, material, phosphor, solar, tabler have one/)
  await assert.rejects(bad({ 'lucide.json': { ...luc, close: ['x', 'x'] } }), /"close" lists "x" twice/)
  await assert.rejects(bad({ 'lucide.json': { ...luc, close: 'x' } }), /"close" must be an array of icon names/)
  await assert.rejects(bad({ 'lucide.json': '{nope' }), /not valid JSON/)
  await assert.rejects(bad({ 'other.json': {} }), /"other" is not a configured pack/)
  // a Solar-only run (a subset) ignores the file of the configured pack it does not load, and still checks its own
  const dir = tmpPreferred({})
  const gen = await genSkill({ only: [solar], glossaryDir: glossaryOf(['solar']), preferredDir: dir })
  assert.ok(fs.existsSync(gen.cli))
  gen.cleanup()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('preferred: the icons an intent names are per pack, and a pack that names none still gets the intent\'s terms and its literal words', async () => {
  // committed data: "close" is the first Lucide icon "x", the first Solar icon "close"
  const topOf = (q, pack) => json(['search', q, '--pack', pack, '--limit', '3', '--json']).results.map((r) => r.name)
  assert.equal(topOf('close', 'lucide')[0], 'x')
  assert.equal(topOf('close', 'solar')[0], 'close')
  assert.deepEqual(json(['search', 'close', '--json', '--limit', '4']).results.slice(0, 2).map((r) => `${r.pack}:${r.name}`).sort(), ['material:close', 'solar:close']) // (the packs whose icon is named close lead; Lucide's x is the next row)
  // a pack whose list is empty for the intent (explicitly: no icon) must not rank a real name match lower than the pack ranks it with the synonym naming something else
  const luc = readJson(path.join(PREFERRED_DIR, 'lucide.json'))
  const keys = ['shopping cart', 'cart', 'close', 'heart', 'map', 'search', 'bell', 'settings']
  const empty = Object.fromEntries(Object.keys(luc).map((k) => [k, []]))
  const dir = tmpPreferred({ 'lucide.json': empty })
  const gen = await genSkill({ only: packs, preferredDir: dir })
  const rank = (cli, q, name) => json(['search', q, '--pack', 'lucide', '--limit', '50', '--json'], { cli }).results.findIndex((r) => r.name === name)
  for (const [q, name] of [['shopping cart', 'shopping-cart'], ['heart', 'heart'], ['map', 'map'], ['bell', 'bell'], ['settings', 'settings'], ['search', 'search']]) {
    assert.ok(keys.includes(q))
    assert.ok(rank(gen.cli, q, name) >= 0 && rank(gen.cli, q, name) <= 2, `${q}: ${name} is still found by name with no preferred icons (rank ${rank(gen.cli, q, name)})`)
    assert.ok(rank(gen.cli, q, name) >= rank(CLI, q, name) || rank(CLI, q, name) === 0, `${q}: naming preferred icons never ranks the real match lower`)
  }
  // the terms of the intent still apply: "cross" is a term of "close"; with no preferred icon the search still reaches x through it
  const closeNone = json(['search', 'close', '--pack', 'lucide', '--limit', '30', '--json'], { cli: gen.cli }).results.map((r) => r.name)
  assert.ok(closeNone.includes('x'), 'x is found through the terms of "close" alone')
  gen.cleanup()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('gen --pack <subset>: the skill is built from every configured pack and stays byte-identical', () => {
  const hashDir = (dir) => {
    const out = {}
    for (const f of fs.readdirSync(dir, { recursive: true }).sort()) {
      const full = path.join(dir, f)
      if (fs.statSync(full).isFile()) out[f] = fs.readFileSync(full, 'utf8')
    }
    return out
  }
  const before = hashDir(SKILL)
  assert.ok('catalog/lucide.json' in before && 'catalog/solar.json' in before)
  for (const subset of ['solar', 'lucide', 'solar,lucide']) {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'cli.mjs'), 'gen', '--pack', subset, '--only', 'skill'], { encoding: 'utf8' })
    assert.equal(r.status, 0, `--pack ${subset}: ${r.stderr}`)
    assert.match(r.stdout, /\(0 written, \d+ unchanged, 0 removed\)/, `--pack ${subset}`)
  }
  assert.deepEqual(hashDir(SKILL), before, 'the skill folder is byte-identical after subset runs')
  assert.match(before['SKILL.md'], /Lucide/)
  assert.match(before['SKILL.md'], /Solar/)
})

test('search: --style without --pack searches only the packs that have the style, and says what it left out (text and --json)', () => {
  const j = json(['search', 'heart', '--style', 'bold', '--json', '--limit', '20'])
  assert.ok(j.results.length > 0 && j.results.every((r) => ['solar', 'phosphor'].includes(r.pack)), 'no hit from a pack without a bold style')
  assert.equal(j.style, 'bold')
  assert.deepEqual(j.leftOut, [{ pack: 'bootstrap', reason: 'no_styles' }, { pack: 'heroicons', reason: 'unknown_style' }, { pack: 'lucide', reason: 'no_styles' }, { pack: 'material', reason: 'unknown_style' }, { pack: 'tabler', reason: 'unknown_style' }])
  assert.match(j.note, /--style bold: left out bootstrap \(single style, has no --style\), heroicons \(no style "bold"\), lucide \(single style, has no --style\), material \(no style "bold"\)/)
  const text = runAll(['search', 'heart', '--style', 'bold']).out
  assert.match(text, /^\(--style bold: left out bootstrap \(single style, has no --style\), heroicons \(no style "bold"\), lucide \(single style, has no --style\), material \(no style "bold"\)/)
  assert.doesNotMatch(text, /\[(lucide|heroicons|bootstrap)\]/)
  // with a pack the old rules hold: a single-style pack refuses --style, a pack with styles accepts it, and nothing is "left out"
  assert.equal(runAll(['search', 'heart', '--style', 'bold', '--pack', 'lucide']).code, 2)
  assert.equal(json(['search', 'heart', '--style', 'bold', '--pack', 'solar', '--json']).leftOut, undefined)
  assert.equal(json(['search', 'heart', '--json']).leftOut, undefined, 'no --style: both packs are searched')
  assert.ok(json(['search', 'heart', '--json', '--limit', '20']).results.some((r) => r.pack === 'lucide'))
})

test('lucide attribution: visible credit and licence notice are two separate duties, worded as the licence has them', async () => {
  const text = runAll(['attribution', '--pack', 'lucide']).out
  assert.match(text, /no visible credit required/)
  assert.match(text, /licence notice must accompany copies of the icons/)
  assert.match(text, /where the project keeps its open-source licence notices, as for any ISC\/MIT dependency/)
  assert.doesNotMatch(text, /never|no need|not needed/i)
  const md = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8')
  assert.match(md, /Lucide, Heroicons, Phosphor, Tabler, Bootstrap Icons and Material Symbols need no visible credit, but their licence text must accompany the icons/)
  // one pack of that kind keeps the singular wording
  const lucideOnly = await genSkill({ only: [lucide], glossaryDir: glossaryOf(['lucide']) })
  assert.match(fs.readFileSync(path.join(lucideOnly.dir, 'SKILL.md'), 'utf8'), /Lucide needs no visible credit, but its licence text must accompany the icons/)
  lucideOnly.cleanup()
  const solarText = runAll(['attribution', '--pack', 'solar']).out
  assert.match(solarText, /Solar: credit REQUIRED in the product/)
  assert.match(fs.readFileSync(path.join(SKILL, 'references', 'attribution.md'), 'utf8'), /using it in an app or site requires visible credit to the author/)
})

// ---------------------------------------------------------------------------
// Heroicons: four styles on three grids (24 / 24 / 20 / 16), identifier stems (Heroicon, Heroicons), eight former
// names, MIT without visible credit. Generic tests above already run for the pack; these are its specifics.
// ---------------------------------------------------------------------------

const hero = packs.find((p) => p.id === 'heroicons')
const HERO_SIZE = { outline: 24, solid: 24, mini: 20, micro: 16 }
const Pas = naming.pascal
const getH = (name, style, platform, extra = []) => json(['get', name, '--pack', 'heroicons', '--style', style, '--platform', platform, '--json', ...extra])

test('heroicons catalog: the pack, its stems, design sizes, former names and Vietnamese glossary; Solar and Lucide catalogs gain no keys', () => {
  const cat = JSON.parse(fs.readFileSync(path.join(SKILL, 'catalog', 'heroicons.json'), 'utf8'))
  assert.equal(cat.pack, 'heroicons')
  assert.equal(cat.count, 316)
  assert.equal(cat.icons.length, 316)
  assert.deepEqual(cat.styles.map((s) => s.id), ['outline', 'solid', 'mini', 'micro'])
  assert.deepEqual(cat.identifiers, { collection: 'Heroicons', icon: 'Heroicon', label: 'heroicon' })
  assert.deepEqual(cat.sizes, Object.fromEntries(Object.entries(HERO_SIZE).map(([s, n]) => [s, { viewBox: n, display: n }])))
  assert.equal(cat.license.attribution, 'none')
  assert.deepEqual(cat.icons.map((r) => r[0]), hero.names)
  const former = Object.fromEntries(cat.icons.filter((r) => r[5]?.length).map((r) => [r[0], r[5]]))
  assert.equal(Object.values(former).flat().length, 128, '8 deprecated names + 120 rows of the v1 -> v2 rename table')
  assert.deepEqual(former['arrow-down'], ['arrow-sm-down', 'arrow-small-down'])
  const notes = Object.fromEntries(cat.icons.filter((r) => r[8] && Object.keys(r[8]).length).map((r) => [r[0], r[8]]))
  assert.match(notes['arrow-down']['arrow-small-down'], /Heroicons v2\.1\.0\) replaced the \*-small icons by smaller styles: use arrow-down in the mini \(20\) style instead of outline and solid, and in the micro \(16\) style instead of mini/)
  assert.equal(Object.keys(notes['minus']).sort().join(), 'minus-sm,minus-small')
  assert.equal(notes['x-mark'].x, 'Heroicons v1 name (v2.0.0 renamed it x-mark)')
  assert.equal(cat.icons.find((r) => r[0] === 'heart')[8], undefined, 'no notes, no 9th element')
  assert.equal(cat.icons.filter((r) => r[6]?.vi?.length).length, 316, 'every icon has Vietnamese phrases')
  for (const id of ['solar', 'lucide']) {
    const other = JSON.parse(fs.readFileSync(path.join(SKILL, 'catalog', `${id}.json`), 'utf8'))
    assert.equal(other.identifiers, undefined, `${id}: default stems are not listed`)
    assert.equal(other.sizes, undefined, `${id}: one size, not listed`)
  }
})

test('heroicons: the CLI spells every identifier like tools/lib/naming.mjs (316 icons x 4 styles), with the stems of the pack', () => {
  const cliPack = lib.loadPacks().find((p) => p.id === 'heroicons')
  for (const style of hero.styles.map((s) => s.id)) {
    for (const name of hero.names) assert.deepEqual(lib.identifiers(cliPack, name, style), naming.identifiers(hero, name, style), `${name}/${style}`)
  }
  assert.deepEqual(lib.identifiers(cliPack, 'arrow-path', 'micro'), {
    name: 'arrow-path',
    style: 'micro',
    swift: { icon: 'arrowPath', style: 'micro', product: 'HeroiconsMicro' },
    android: { drawable: 'heroicons_arrow_path_micro', composeObject: 'Heroicons.Micro', composeName: 'ArrowPath' },
    web: { data: 'arrowPathMicro', component: 'ArrowPathMicro', symbol: 'heroicons-arrow-path-micro' },
  })
  for (const style of hero.styles.map((s) => s.id)) assert.equal(lib.sizeOf(cliPack, style), HERO_SIZE[style])
})

test('heroicons get: the snippet of every platform and style is in the settled shape, at the style design size', () => {
  for (const [style, size] of Object.entries(HERO_SIZE)) {
    const S = Pas(style)
    const swift = `import Heroicons${S}\nImage(heroicon: .cog6Tooth, .${style})`
    assert.equal(getH('cog-6-tooth', style, 'swiftui').code.join('\n'), swift)
    assert.equal(getH('cog-6-tooth', style, 'uikit').code.join('\n'), `import UIKit\nimport Heroicons${S}\nUIImage.heroicon(.cog6Tooth, .${style})`)
    assert.equal(getH('cog-6-tooth', style, 'appkit').code.join('\n'), `import AppKit\nimport Heroicons${S}\nNSImage.heroicon(.cog6Tooth, .${style})`)
    assert.equal(
      getH('cog-6-tooth', style, 'android-xml').code.join('\n'),
      `<ImageView\n    android:layout_width="${size}dp"\n    android:layout_height="${size}dp"\n    android:src="@drawable/heroicons_cog_6_tooth_${style}"\n    app:tint="?attr/colorOnSurface" />`,
    )
    assert.equal(
      getH('cog-6-tooth', style, 'android-view').code.join('\n'),
      `import dev.iconkit.heroicons.${style}.R as Heroicons${S}\n\nimageView.setImageResource(Heroicons${S}.drawable.heroicons_cog_6_tooth_${style})`,
    )
    assert.equal(
      getH('cog-6-tooth', style, 'compose').code.slice(0, 2).join('\n'),
      `import dev.iconkit.heroicons.compose.Heroicons\nimport dev.iconkit.heroicons.compose.${style}.Cog6Tooth`,
    )
    assert.ok(getH('cog-6-tooth', style, 'compose').code.includes(`    imageVector = Heroicons.${S}.Cog6Tooth,`))
    assert.equal(getH('cog-6-tooth', style, 'react').code[0], `import { Cog6Tooth${S} } from '@iconkit/icons-heroicons/react/${style}'`)
    assert.equal(getH('cog-6-tooth', style, 'react').code[2], `<Cog6Tooth${S} />`)
    const web = getH('cog-6-tooth', style, 'web').code
    assert.equal(web[0], `import cog6Tooth${S} from '@iconkit/icons-heroicons/${style}/cog-6-tooth'`)
    assert.equal(web[3], `document.body.append(toElement(cog6Tooth${S}, { size: ${size} }))`)
    assert.equal(
      getH('cog-6-tooth', style, 'sprite').code.join('\n'),
      `<svg width="${size}" height="${size}" style="color: currentColor">\n  <use href="/sprite/${style}.svg#heroicons-cog-6-tooth-${style}" />\n</svg>`,
    )
    // the dependency is the style's own product / artifact
    assert.ok(getH('cog-6-tooth', style, 'swiftui').dependency.lines.some((l) => l.includes(`name: "Heroicons${S}"`)))
    assert.ok(getH('cog-6-tooth', style, 'compose').dependency.lines.some((l) => l.includes(`heroicons-compose-${style}:`)))
    assert.ok(getH('cog-6-tooth', style, 'android-xml').dependency.lines.some((l) => l.includes(`heroicons-drawable-${style}:`)))
    assert.ok(getH('cog-6-tooth', style, 'react').dependency.lines.join('\n').includes('icons-heroicons'))
    // a pack with differing sizes says what the style is drawn at
    assert.ok(getH('cog-6-tooth', style, 'swiftui').notes.some((n) => n.includes(`${style} is drawn at ${size}`)), style)
  }
  // outline carries the native stroke note, the filled styles do not; web says strokeWidth applies to outline only
  assert.ok(getH('heart', 'outline', 'swiftui').notes.some((n) => /stroke width is fixed \(1\.5\)/.test(n)))
  assert.ok(!getH('heart', 'solid', 'swiftui').notes.some((n) => /stroke width/.test(n)))
  assert.ok(getH('heart', 'outline', 'react').notes.some((n) => /strokeWidth prop applies/.test(n)))
  assert.ok(!getH('heart', 'micro', 'react').notes.some((n) => /strokeWidth/.test(n)))
  assert.ok(!getH('heart', 'outline', 'react').notes.some((n) => /secondary/.test(n)), 'no duotone')
  // the stem never leaks: no HeroiconsIcon(s) anywhere in what the skill prints or ships
  for (const platform of Object.keys(lib.PLATFORMS)) assert.doesNotMatch(JSON.stringify(getH('heart', 'mini', platform)), /HeroiconsIcon/, platform)
  for (const rel of fs.readdirSync(SKILL, { recursive: true }).filter((f) => /\.(md|mjs|json)$|NOTICE$/.test(f))) {
    assert.doesNotMatch(fs.readFileSync(path.join(SKILL, rel), 'utf8'), /HeroiconsIcon/, rel)
  }
})

test('heroicons: a wrong style, a missing style and a Solar style name are errors that list the Heroicons styles', () => {
  for (const style of ['bold', 'linear', 'regular', 'neon']) {
    const r = runAll(['get', 'heart', '--pack', 'heroicons', '--style', style, '--platform', 'react'])
    assert.equal(r.code, 2, style)
    assert.match(r.err, /unknown style "[a-z]+"\. Styles: outline, solid, mini, micro/)
    const e = JSON.parse(runAll(['get', 'heart', '--pack', 'heroicons', '--style', style, '--platform', 'react', '--json']).out)
    assert.equal(e.error.code, 'unknown_style')
  }
  const missing = JSON.parse(runAll(['get', 'heart', '--pack', 'heroicons', '--platform', 'react', '--json']).out)
  assert.equal(missing.error.code, 'missing_option')
  assert.deepEqual(missing.error.suggestions, ['outline', 'solid', 'mini', 'micro'])
})

test('heroicons: the eight deprecated upstream names resolve to the current icon (verify, get, info), never to themselves, and the *-small ones carry upstream\'s style instruction', () => {
  const expected = {
    'arrow-left-on-rectangle': 'arrow-left-end-on-rectangle',
    'arrow-right-on-rectangle': 'arrow-right-start-on-rectangle',
    'arrow-small-down': 'arrow-down',
    'arrow-small-left': 'arrow-left',
    'arrow-small-right': 'arrow-right',
    'arrow-small-up': 'arrow-up',
    'minus-small': 'minus',
    'plus-small': 'plus',
  }
  const v = json(['verify', ...Object.keys(expected), '--pack', 'heroicons', '--json'])
  assert.equal(v.ok, false)
  assert.deepEqual(Object.fromEntries(v.results.map((r) => [r.input, [r.status, r.name]])), Object.fromEntries(Object.entries(expected).map(([o, n]) => [o, ['renamed', n]])))
  assert.equal(runAll(['verify', 'arrow-small-down', '--pack', 'heroicons']).code, 1)
  assert.match(runAll(['verify', 'arrow-small-down', '--pack', 'heroicons']).out, /renamed {2}arrow-small-down -> arrow-down {3}\(former upstream name; use the new one\)/)
  for (const [old, now] of Object.entries(expected)) {
    const e = json(['get', old, '--pack', 'heroicons', '--style', 'outline', '--platform', 'react', '--json'])
    assert.equal(e.error.code, 'renamed', old)
    assert.deepEqual(e.error.suggestions, [now], old)
    assert.ok(hero.names.includes(now) && !hero.names.includes(old), old)
  }
  // without --pack a former name that only Heroicons knew finds its pack
  assert.equal(json(['verify', 'arrow-small-down', '--json']).results[0].pack, 'heroicons')
  // the *-small icons were replaced by the smaller styles (v2.1.0 release notes): verify / get / info say so; the two plain renames do not
  for (const old of ['arrow-small-down', 'minus-small', 'plus-small']) {
    const r = json(['verify', old, '--pack', 'heroicons', '--json']).results[0]
    assert.match(r.note, /replaced the \*-small icons by smaller styles: use .* in the mini \(20\) style instead of outline and solid, and in the micro \(16\) style instead of mini/, old)
  }
  assert.match(runAll(['verify', 'arrow-small-down', '--pack', 'heroicons']).out, /\n {9}upstream \(Heroicons v2\.1\.0\) replaced the \*-small icons by smaller styles: use arrow-down in the mini \(20\)/)
  assert.match(json(['get', 'arrow-small-up', '--pack', 'heroicons', '--style', 'mini', '--platform', 'react', '--json']).error.message, /use "arrow-up" \(upstream \(Heroicons v2\.1\.0\) replaced the \*-small icons by smaller styles: use arrow-up in the mini \(20\) style/)
  assert.match(json(['info', 'arrow-up', '--pack', 'heroicons', '--json']).formerNotes['arrow-small-up'], /micro \(16\) style instead of mini/)
  assert.equal(json(['verify', 'arrow-left-on-rectangle', '--pack', 'heroicons', '--json']).results[0].note, undefined, 'a plain rename has no extra instruction')
  assert.doesNotMatch(runAll(['verify', 'arrow-left-on-rectangle', '--pack', 'heroicons']).out, /smaller styles/)
})

test('heroicons: the v1 names of the v2.0.0 rename table are former names (search, verify), never identifiers', () => {
  const vendored = readJson(path.join(ROOT, 'packs', 'heroicons', 'metadata.json'))
  const rows = vendored.upstream.v1Renames.rows
  assert.equal(Object.keys(rows).length, 120)
  assert.match(vendored.upstream.v1Renames.url, /^https:\/\/github\.com\/tailwindlabs\/heroicons\/releases\/tag\/v2\.0\.0$/)
  assert.match(vendored.upstream.deprecations.url, /releases\/tag\/v2\.1\.0$/)
  const resolve = (n) => vendored.upstream.deprecations.renamed[n] ?? (vendored.upstream.deprecated.includes(n) ? n.replace(/-small/, '') : n)
  const verify = json(['verify', ...Object.keys(rows), '--pack', 'heroicons', '--json'])
  for (const r of verify.results) {
    assert.equal(r.status, 'renamed', r.input)
    assert.equal(r.name, resolve(rows[r.input]), `${r.input} resolves through a deprecated v2 name to the current icon`)
    assert.ok(hero.names.includes(r.name), r.input)
  }
  for (const [old, now] of [['x', 'x-mark'], ['reply', 'arrow-uturn-left'], ['status-online', 'signal'], ['login', 'arrow-left-end-on-rectangle'], ['logout', 'arrow-right-start-on-rectangle'], ['arrow-sm-down', 'arrow-down'], ['search', 'magnifying-glass']]) {
    assert.equal(json(['verify', old, '--pack', 'heroicons', '--json']).results[0].name, now, old)
  }
  assert.ok(Object.keys(rows).every((old) => !hero.names.includes(old)), 'no v1 name is an icon of the pack')
  // search finds the current icon by the old name
  const top = (q) => json(['search', q, '--pack', 'heroicons', '--json']).results[0]?.name
  for (const [q, name] of [['annotation', 'chat-bubble-bottom-center-text'], ['switch horizontal', 'arrows-right-left'], ['status online', 'signal'], ['view boards', 'view-columns'], ['template', 'rectangle-group'], ['selector', 'chevron-up-down'], ['x', 'x-mark'], ['cog', 'cog'], ['reply', 'arrow-uturn-left']]) {
    assert.equal(top(q), name, q)
  }
})

test('heroicons search: the first picks of the intents the review found wrong or missing', () => {
  const top = (q) => json(['search', q, '--pack', 'heroicons', '--json']).results.map((r) => r.name)
  for (const q of ['save', 'lưu', 'lưu lại']) assert.equal(top(q)[0], 'arrow-down-on-square', q)
  for (const q of ['login', 'đăng nhập', 'sign in']) assert.equal(top(q)[0], 'arrow-left-end-on-rectangle', q)
  for (const q of ['phím enter', 'enter key', 'return key', 'xuống dòng']) assert.equal(top(q)[0], 'arrow-turn-down-left', q)
  for (const q of ['tax', 'thuế']) assert.equal(top(q)[0], 'receipt-percent', q)
  for (const q of ['invoice', 'hóa đơn']) assert.equal(top(q)[0], 'document-currency-dollar', q)
  assert.equal(top('chăm sóc khách hàng')[0], 'lifebuoy')
  assert.equal(top('kanban')[0], 'view-columns')
  assert.equal(top('gif')[0], 'gif')
  assert.equal(top('chuyển tiếp')[0], 'arrow-uturn-right')
  assert.equal(top('live')[0], 'signal')
  assert.equal(top('comment')[0], 'chat-bubble-left')
  assert.equal(top('line chart')[0], 'presentation-chart-line')
  // "cat" is the animal: the pack has no such icon, and "cắt" (cut) is a different word; "microscope" / "song di dong" are not drawn either
  for (const q of ['cat', 'microscope', 'song di dong']) assert.notEqual(json(['search', q, '--pack', 'heroicons', '--json']).confidence, 'high', q)
  assert.equal(top('cắt')[0], 'scissors')
  // undo is not polluted by the u-turns that are not undo, and by "undo save"
  assert.deepEqual(top('undo').slice(0, 1), ['arrow-uturn-left'])
  assert.ok(!top('undo').includes('arrow-uturn-down') && !top('undo').includes('bookmark-slash'))
})

test('heroicons search: Vietnamese and English intents find the icon, a missing thing is said to be missing', () => {
  const top1 = (q) => json(['search', q, '--pack', 'heroicons', '--json']).results[0]?.name
  for (const [q, name] of [['cài đặt', 'cog-6-tooth'], ['xóa', 'trash'], ['giỏ hàng', 'shopping-cart'], ['tìm kiếm', 'magnifying-glass'], ['đăng xuất', 'arrow-right-start-on-rectangle'], ['delete', 'trash'], ['shopping cart', 'shopping-cart'], ['download', 'arrow-down-tray'], ['menu', 'bars-3']]) {
    assert.equal(top1(q), name, q)
  }
  // without --pack the Heroicons hit sits next to the other packs' hits
  assert.ok(json(['search', 'settings', '--json']).results.some((r) => r.pack === 'heroicons' && r.name === 'cog-6-tooth'))
  for (const q of ['dinosaur', 'logo zalo', 'bluetooth']) {
    const r = json(['search', q, '--pack', 'heroicons', '--json'])
    assert.equal(r.confident, false, q)
    assert.match(r.confidence, /^(low|none)$/, q)
  }
  assert.deepEqual(json(['search', 'dinosaur', '--pack', 'heroicons', '--json']).unmatched, ['dinosaur'])
})

test('heroicons search data: every glossary entry and preferred name is real; the preferred lint shows no unreviewed pair', async () => {
  const { lintSearch } = await import(pathToFileURL(path.join(ROOT, 'tools', 'emit', 'skill', 'lint-search.mjs')).href)
  const [row] = lintSearch([hero], { configured: config.packs })
  assert.equal(row.pack, 'heroicons')
  assert.equal(row.keys, 1993) // + `man hinh` (bare "màn hình" is the monitor); before: 1992, round 8 (material r5): 1952 + the keys of this round (disabled / deactivated / vô hiệu, accessibility, blind, no photos, khoa học, dialog, account disabled, fished / fishing, calendar / timetable, seen, trả lại, no smoking, unlink, lich hen, mat trang, ba lo / va li / ti vi, cafe, not yet paid); before: round 7 (material r3): 1857 + the keys of the sweep round (done forms: downloaded / tải xong / đã tải xuống / uploaded, overdue / deadline / quá hạn, camera off / security camera off / no photography, read receipt / đã xem, việc làm, tài xế, the twin keys of assignment-return(ed) / volume-mute / bookmark-add, hail storm / hail taxi / photo album, sync complete forms, đóng cửa sổ, học trực tuyến); Material: + 3 keys (blocked, blocking, bi chan; the other packs answer them with their block list). Round 6: 1824 + 30 keys (toggle on, switch on, connected, not delivered / undelivered / chưa giao / chưa giao hàng, bật, đã bật, kích hoạt, đã kích hoạt, chưa kết nối, not connected, lựa chọn, ô lựa chọn, check box, ô đánh dấu, in stock, stocked, còn hàng, trả hàng, đổi trả, hàng hoàn trả, snowflake, username, user name, online user, user online, ổ khóa cửa); bootstrap fix rounds: 1743 + 43 keys of the interrupted round (booking, sent, paper plane, mark as done, the lưu- compounds, thẻ ...) + 38 keys of the last (the inflected forms with a key, the ô- / ổ- compounds, enabled / activated, returned / refunded / unpaid, the small data items ...); round 8: + 98 keys: the status forms (completed, finished, approved, cancelled, canceled, declined, rejected, denied, refused, expired, expire*, het han, da duyet, bi huy, ...), countdown, fee, cellular, candidate, recruit and the ordinary words of the vocabulary sweep (rename, reset, preview, connect, install, merge, assign, draft ...), horizontal rule, divider, line, hr, human resources, submit, online, explain, explanation, giai thich (1645 =) round 7: + sync fail, dong bo loi, loi dong bo, dong bo khong thanh cong (the sync failure forms every pack answers); 1641 = 1516 + battery low, import file and nhap file (word-order and "file" forms of intents the table already had), + visible, visibility, the network / connection keys and the transaction keys every pack answers, then submarine, tau ngam, tau dien ngam, checkmark, check mark, chặn (1538), then round 6: ẩn, in, successful / fails / errors / caution ..., the off-state keys (wifi, location, microphone, camera, bluetooth, video), the sense keys of ambiguous.json (report document, block user, pin message, map pin, record audio, vinyl record, text note, music note, building block), mã, mời, duyệt, dừng, chấm điểm, gắn thẻ, tạo, tạo tài khoản, create account, ngoai tuyen, bien lai, disconnected, paused (1599)
  // reviewed by hand: "cháy" (burn, fire) and "chạy" (run, play) differ in their accents; "cat" (the animal: no such icon) and "cắt" (cut) too
  // (and "dừng" (stop) against the glossary phrase "đúng" (correct) of check-circle: other accents, other word)
  assert.deepEqual(row.rows.map((r) => r.key).sort(), ['cat', 'cháy', 'dừng'])
  const preferred = readJson(path.join(ROOT, 'tools', 'emit', 'skill', 'preferred', 'heroicons.json'))
  assert.ok(preferred['cai dat'].includes('cog'), 'the plain gear is a settings icon')
  // login lineage: v1 `login` is arrow-left-on-rectangle, renamed arrow-left-end-on-rectangle in v2.1.0; the same first pick for every key of the intent
  for (const k of ['login', 'log in', 'sign in', 'signin', 'dang nhap']) assert.deepEqual(preferred[k], ['arrow-left-end-on-rectangle', 'arrow-right-end-on-rectangle'], k)
  for (const k of ['save', 'luu', 'luu lai']) assert.equal(preferred[k][0], 'arrow-down-on-square', k)
  assert.deepEqual(preferred.gif, ['gif'])
  assert.deepEqual(preferred.cat, [])
})

test('heroicons styles / packs / attribution: sizes per style, MIT without visible credit, licence text with the copies', () => {
  const styles = json(['styles', '--pack', 'heroicons', '--json'])
  assert.deepEqual(styles.map((s) => [s.id, s.kind, s.size, s.swiftpm]), [['outline', 'stroke', 24, 'HeroiconsOutline'], ['solid', 'fill', 24, 'HeroiconsSolid'], ['mini', 'fill', 20, 'HeroiconsMini'], ['micro', 'fill', 16, 'HeroiconsMicro']])
  assert.deepEqual(styles.map((s) => s.gradleCompose), ['outline', 'solid', 'mini', 'micro'].map((s) => `dev.iconkit:heroicons-compose-${s}:0.1.0`))
  const rows = json(['packs', '--pack', 'heroicons', '--json'])
  assert.deepEqual(rows[0].sizes, HERO_SIZE)
  assert.deepEqual(rows[0].detect.swift, ['import Heroicons', 'Image(heroicon:', 'Heroicon.'])
  assert.deepEqual(rows[0].detect.android, ['heroicons_', 'Heroicons.', 'dev.iconkit.heroicons'])
  assert.match(runAll(['packs', '--pack', 'heroicons']).out, /heroicons {2}Heroicons {2}316 icons {2}styles: outline \(24\), solid \(24\), mini \(20\), micro \(16\)/)
  const att = json(['attribution', '--pack', 'heroicons', '--json'])
  assert.equal(att[0].creditRequired, false)
  assert.equal(att[0].license.attribution, 'none')
  assert.equal(att[0].notice, 'Icons: Heroicons by Tailwind Labs, Inc., licensed under MIT (credit optional).')
  assert.match(runAll(['attribution', '--pack', 'heroicons']).out, /Heroicons: no visible credit required \(credit is optional\), but the licence notice must accompany copies of the icons/)
  const notice = fs.readFileSync(path.join(SKILL, 'NOTICE'), 'utf8')
  assert.match(notice, /Heroicons pack/)
  assert.match(notice, /Copyright \(c\) Tailwind Labs, Inc\./)
})

test('heroicons references: the style guidance (outline / solid / mini / micro by rendered size), the stems and the sizes are written down', () => {
  const read = (f) => fs.readFileSync(path.join(SKILL, 'references', f), 'utf8')
  const section = (text) => {
    const from = text.indexOf('## Heroicons')
    assert.ok(from >= 0, 'has a Heroicons section')
    const next = text.indexOf('\n## ', from + 1)
    return text.slice(from, next === -1 ? undefined : next)
  }
  const styles = section(read('styles.md'))
  assert.match(styles, /the rendered size picks the style/)
  for (const line of [/`outline` \(24\): primary navigation/, /`solid` \(24\)/, /`mini` \(20\): smaller elements: buttons, form elements/, /`micro` \(16\): tighter, higher-density UIs/]) assert.match(styles, line)
  assert.match(styles, /Do not scale `mini` or `micro` up/)
  assert.match(styles, /\| `mini` \| filled shapes \| one \| n\/a \(filled\) \| no \| 20 \|/)
  assert.doesNotMatch(styles, /duotone styles|bold-duotone|linear/, 'no Solar vocabulary')
  const ios = section(read('ios.md'))
  for (const form of ['`HeroiconsCore`', 'Image(heroicon: .heart, .outline)', 'Label("Favorites", heroicon: .heart, .outline)', 'UIImage.heroicon(.heart, .outline)', 'NSImage.heroicon(.heart, .outline)', 'public enum Heroicon: String, CaseIterable, Sendable', 'public struct HeroiconStyle: Sendable, Hashable', 'init(decorativeHeroicon: Heroicon, _ style: HeroiconStyle)', 'HeroiconStyle.outline, .solid', 'Heroicon(rawValue: "arrow-path")', '| `micro` | `HeroiconsMicro` | `.micro` |', 'Each style has its own design size', '`arrow-path` is `.arrowPath`']) assert.ok(ios.includes(form), `ios.md documents ${form}`)
  assert.doesNotMatch(ios, /boldDuotone|bold-duotone|Duotone styles/)
  const android = section(read('android.md'))
  for (const form of ['dev.iconkit:heroicons-drawable-micro:0.1.0', 'dev.iconkit:heroicons-compose-outline:0.1.0', '`heroicons-compose-core` holds the `Heroicons` object', '@drawable/heroicons_heart_solid', 'import dev.iconkit.heroicons.compose.Heroicons', 'import dev.iconkit.heroicons.compose.solid.Heart', 'Heroicons.Solid.Heart', '`outline` 24, `solid` 24, `mini` 20, `micro` 16']) assert.ok(android.includes(form), `android.md documents ${form}`)
  assert.match(android, /do not scale `mini` or `micro` up/)
  assert.doesNotMatch(android, /Duotone styles keep/)
  const web = section(read('web.md'))
  for (const form of ['@iconkit/icons-heroicons/react/solid', '@iconkit/icons-heroicons/sprite/micro.svg', 'HeartSolid', 'heartSolid', 'heroicons-arrow-path-solid']) assert.ok(web.includes(form), `web.md documents ${form}`)
  assert.match(web, /strokeWidth\?: number \| string {3}\/\/ only outline; default 1\.5/)
  assert.doesNotMatch(web, /secondaryColor|secondaryOpacity|duotone/)
  const skill = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8')
  assert.match(skill, /\*\*Sizes \(Heroicons\):\*\* each style has its own design size, `outline` 24, `solid` 24, `mini` 20, `micro` 16/)
  assert.match(skill, /Heroicons: `import HeroiconsOutline`, `Image\(heroicon: \.heart, \.outline\)`, `Image\(decorativeHeroicon: \.heart, \.outline\)`, `Heroicon\.heart\.accessibilityLabel`/)
})

test('heroicons gen: a skill generated for Heroicons alone carries no Solar or Lucide word, and every file reproduces', async () => {
  const only = await genSkill({ only: [hero], glossaryDir: glossaryOf(['heroicons']) })
  for (const f of ['SKILL.md', 'references/ios.md', 'references/android.md', 'references/web.md', 'references/styles.md', 'references/attribution.md']) {
    assert.doesNotMatch(fs.readFileSync(path.join(only.dir, f), 'utf8'), /Solar|solar|Lucide|lucide/, `${f} (heroicons only)`)
  }
  assert.equal(JSON.parse(runAll(['get', 'heart', '--style', 'mini', '--platform', 'react', '--json'], { cli: only.cli }).out).pack, 'heroicons', 'one pack: implicit')
  assert.equal(JSON.parse(runAll(['verify', 'plus-small', '--json'], { cli: only.cli }).out).results[0].name, 'plus')
  only.cleanup()
})

// Compiles the printed Heroicons Apple snippets for real. Slow, macOS + Xcode only:
//   ICONKIT_SWIFT=1 node --test tools/test/skill.test.mjs
test('heroicons apple: printed snippets compile in a throwaway consumer package (macOS swift build, iOS Simulator xcodebuild)', { skip: !process.env.ICONKIT_SWIFT && 'set ICONKIT_SWIFT=1 (needs macOS + Xcode)' }, (t) => {
  const cases = [['heart', 'outline'], ['heart', 'solid'], ['cog-6-tooth', 'outline'], ['cog-6-tooth', 'mini'], ['bars-3', 'micro'], ['arrow-path', 'solid'], ['x-mark', 'micro'], ['arrow-left-end-on-rectangle', 'mini'], ['bars-4', 'outline'], ['square-3-stack-3d', 'micro']]
  const build = (platforms, command) => {
    const dir = tempDir(t, 'iconkit-consumer-heroicons-')
    const src = path.join(dir, 'Sources', 'Consumer')
    fs.mkdirSync(src, { recursive: true })
    const products = new Set()
    for (const platform of platforms) {
      for (const [name, style] of cases) {
        const j = getH(name, style, platform)
        for (const l of j.dependency.lines) { const m = l.match(/\.product\(name: "([^"]+)"/); if (m) products.add(m[1]) }
        const expr = j.code.filter((l) => !l.startsWith('import ') && l.trim()).join('\n')
        const imports = j.code.filter((l) => l.startsWith('import ')).join('\n')
        const fn = `use_${platform}_${naming.camel(name)}_${naming.camel(style)}`
        const body = platform === 'swiftui' ? `import SwiftUI\n@MainActor func ${fn}() -> some View {\n    ${expr}\n}` : `@MainActor func ${fn}() {\n    let _ = ${expr}\n}`
        fs.writeFileSync(path.join(src, `${platform}_${fn}.swift`), `${imports}\n${body}\n`)
      }
    }
    // the forms references/ios.md documents, and the intrinsic size of each style (the image is its design size in points)
    fs.writeFileSync(path.join(src, 'a11y.swift'), `import SwiftUI
import HeroiconsOutline
import HeroiconsSolid
import HeroiconsMini
import HeroiconsMicro
@MainActor func a11y() -> some View {
    VStack {
        Image(heroicon: .heart, .outline)
        Image(heroicon: .heart, .solid, label: Text("Yêu thích"))
        Image(decorativeHeroicon: .bars3, .mini)
        Label("Cài đặt", heroicon: .cog6Tooth, .outline)
        Text(Heroicon.heart.accessibilityLabel)
        Text(Heroicon(rawValue: "arrow-path")?.accessibilityLabel ?? "")
    }
}
func sizes() -> [CGFloat] {
    #if canImport(UIKit)
    return [UIImage.heroicon(.heart, .outline).size.width, UIImage.heroicon(.heart, .solid).size.width, UIImage.heroicon(.heart, .mini).size.width, UIImage.heroicon(.heart, .micro).size.width]
    #else
    return [NSImage.heroicon(.heart, .outline).size.width, NSImage.heroicon(.heart, .solid).size.width, NSImage.heroicon(.heart, .mini).size.width, NSImage.heroicon(.heart, .micro).size.width]
    #endif
}
`)
    fs.writeFileSync(path.join(dir, 'Package.swift'), `// swift-tools-version: 5.9
import PackageDescription
let package = Package(
    name: "Consumer",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [.library(name: "Consumer", targets: ["Consumer"])],
    dependencies: [${SWIFT_SOURCE.dependency}],
    targets: [.target(name: "Consumer", dependencies: [${['HeroiconsOutline', 'HeroiconsSolid', 'HeroiconsMini', 'HeroiconsMicro', ...products].filter((p, i, a) => a.indexOf(p) === i).map((p) => `.product(name: "${p}", package: ${JSON.stringify(SWIFT_SOURCE.packageName)})`).join(', ')}])]
)
`)
    const cmd = consumerCommand(command, dir) // build products stay inside dir, which tempDir removes
    const r = spawnSync(cmd[0], cmd.slice(1), { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 })
    return r
  }
  const mac = build(['swiftui', 'appkit'], ['swift', 'build'])
  assert.equal(mac.status, 0, (mac.stdout + mac.stderr).split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
  const ios = build(['swiftui', 'uikit'], ['xcodebuild', '-scheme', 'Consumer', '-destination', 'generic/platform=iOS Simulator', 'build'])
  assert.equal(ios.status, 0, (ios.stdout + ios.stderr).split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
})


// ---------------------------------------------------------------------------
// Phosphor: six filled weights drawn on a 256 grid and shown at 24, no stroke width, duotone at 0.2, brand logos,
// 17 former names (and 2 aliases), MIT without visible credit. Generic tests above already run for the pack; these are its specifics.
// ---------------------------------------------------------------------------

const phos = packs.find((p) => p.id === 'phosphor')
const PH_STYLES = ['thin', 'light', 'regular', 'bold', 'fill', 'duotone']
const getP = (name, style, platform, extra = []) => json(['get', name, '--pack', 'phosphor', '--style', style, '--platform', platform, '--json', ...extra])
const searchP = (q, extra = []) => json(['search', q, '--pack', 'phosphor', '--json', ...extra])

test('phosphor catalog: the pack, six weights on a 256 grid shown at 24, 17 former names and 2 aliases, the Vietnamese glossary, brand logos; the other catalogs gain only what they had', () => {
  const cat = JSON.parse(fs.readFileSync(path.join(SKILL, 'catalog', 'phosphor.json'), 'utf8'))
  assert.equal(cat.pack, 'phosphor')
  assert.equal(cat.count, 1512)
  assert.equal(cat.icons.length, 1512)
  assert.deepEqual(cat.styles.map((s) => s.id), PH_STYLES)
  assert.deepEqual(cat.styles.map((s) => s.duotone), [false, false, false, false, false, true])
  assert.equal(cat.identifiers, undefined, 'default stems are not listed')
  assert.deepEqual(cat.sizes, Object.fromEntries(PH_STYLES.map((s) => [s, { viewBox: 256, display: 24 }])))
  assert.equal(cat.strokeWidth, undefined, 'a pack with no stroke style advertises no stroke width')
  assert.equal(cat.secondaryOpacity, 0.2)
  assert.equal(cat.brandLogos, 78)
  assert.equal(cat.license.attribution, 'none')
  assert.equal(cat.licenseName, 'MIT')
  assert.deepEqual(cat.icons.map((r) => r[0]), phos.names)
  const former = Object.fromEntries(cat.icons.filter((r) => r[5]?.length).map((r) => [r[0], r[5]]))
  assert.equal(Object.values(former).flat().length, 17, '16 documented upstream aliases + pedestrian')
  assert.deepEqual(cat.icons.filter((r) => r[3]?.length).map((r) => [r[0], r[3]]).sort(), [['asclepius', ['caduceus']], ['infinity', ['lemniscate']]], 'the two aliases no release note documents are aliases, not former names')
  assert.ok(former.person.includes('pedestrian'))
  assert.equal(cat.icons.filter((r) => r[6]?.vi?.length).length, 1512, 'every icon has Vietnamese phrases')
  for (const r of cat.icons) assert.ok(!r[2].some((t) => t.startsWith('*')), `${r[0]}: no *new* / *updated* marker in the tags`)
  assert.equal(cat.icons.filter((r) => r[1] === 'brands' || r[7]?.includes('brands')).length, 78)
  for (const id of ['solar', 'lucide', 'heroicons']) {
    const other = JSON.parse(fs.readFileSync(path.join(SKILL, 'catalog', `${id}.json`), 'utf8'))
    assert.equal(other.secondaryOpacity, undefined, `${id}: the default opacity is not listed`)
    assert.equal(other.brandLogos, undefined, `${id}: no brand logos`)
  }
})

test('phosphor: the CLI spells every identifier like tools/lib/naming.mjs (1512 icons x 6 weights), and every weight is shown at 24', () => {
  const cliPack = lib.loadPacks().find((p) => p.id === 'phosphor')
  for (const style of PH_STYLES) {
    assert.equal(lib.sizeOf(cliPack, style), 24)
    for (const name of phos.names) assert.deepEqual(lib.identifiers(cliPack, name, style), naming.identifiers(phos, name, style), `${name}/${style}`)
  }
  assert.deepEqual(lib.identifiers(cliPack, 'shopping-cart', 'duotone'), {
    name: 'shopping-cart',
    style: 'duotone',
    swift: { icon: 'shoppingCart', style: 'duotone', product: 'PhosphorIconsDuotone' },
    android: { drawable: 'phosphor_shopping_cart_duotone', composeObject: 'PhosphorIcons.Duotone', composeName: 'ShoppingCart' },
    web: { data: 'shoppingCartDuotone', component: 'ShoppingCartDuotone', symbol: 'phosphor-shopping-cart-duotone' },
  })
})

test('phosphor get: the snippet of every platform and weight is in the settled shape, at 24', () => {
  for (const style of PH_STYLES) {
    const S = Pas(style)
    assert.equal(getP('shopping-cart', style, 'swiftui').code.join('\n'), `import PhosphorIcons${S}\nImage(phosphor: .shoppingCart, .${style})`)
    assert.equal(getP('shopping-cart', style, 'uikit').code.join('\n'), `import UIKit\nimport PhosphorIcons${S}\nUIImage.phosphor(.shoppingCart, .${style})`)
    assert.equal(getP('shopping-cart', style, 'appkit').code.join('\n'), `import AppKit\nimport PhosphorIcons${S}\nNSImage.phosphor(.shoppingCart, .${style})`)
    assert.equal(
      getP('shopping-cart', style, 'android-xml').code.join('\n'),
      `<ImageView\n    android:layout_width="24dp"\n    android:layout_height="24dp"\n    android:src="@drawable/phosphor_shopping_cart_${style}"\n    app:tint="?attr/colorOnSurface" />`,
    )
    assert.equal(
      getP('shopping-cart', style, 'android-view').code.join('\n'),
      `import dev.iconkit.phosphor.${style}.R as Phosphor${S}\n\nimageView.setImageResource(Phosphor${S}.drawable.phosphor_shopping_cart_${style})`,
    )
    assert.equal(
      getP('shopping-cart', style, 'compose').code.slice(0, 2).join('\n'),
      `import dev.iconkit.phosphor.compose.PhosphorIcons\nimport dev.iconkit.phosphor.compose.${style}.ShoppingCart`,
    )
    assert.ok(getP('shopping-cart', style, 'compose').code.includes(`    imageVector = PhosphorIcons.${S}.ShoppingCart,`))
    assert.equal(getP('shopping-cart', style, 'react').code[0], `import { ShoppingCart${S} } from '@iconkit/icons-phosphor/react/${style}'`)
    assert.equal(getP('shopping-cart', style, 'react').code[2], `<ShoppingCart${S} />`)
    const web = getP('shopping-cart', style, 'web').code
    assert.equal(web[0], `import shoppingCart${S} from '@iconkit/icons-phosphor/${style}/shopping-cart'`)
    assert.equal(web[3], `document.body.append(toElement(shoppingCart${S}, { size: 24 }))`)
    assert.equal(
      getP('shopping-cart', style, 'sprite').code.join('\n'),
      `<svg width="24" height="24" style="color: currentColor">\n  <use href="/sprite/${style}.svg#phosphor-shopping-cart-${style}" />\n</svg>`,
    )
    assert.ok(getP('shopping-cart', style, 'swiftui').dependency.lines.some((l) => l.includes(`name: "PhosphorIcons${S}"`)))
    assert.ok(getP('shopping-cart', style, 'compose').dependency.lines.some((l) => l.includes(`phosphor-compose-${style}:`)))
    assert.ok(getP('shopping-cart', style, 'android-xml').dependency.lines.some((l) => l.includes(`phosphor-drawable-${style}:`)))
    assert.ok(getP('shopping-cart', style, 'react').dependency.lines.join('\n').includes('icons-phosphor'))
  }
  // the label forms of the settled interface
  assert.equal(getP('heart', 'fill', 'swiftui').code[1], 'Image(phosphor: .heart, .fill)')
  assert.ok(getP('heart', 'fill', 'swiftui').notes.some((n) => n.includes('Image(decorativePhosphor: ...')))
  // no stroke anywhere: no native stroke note, no strokeWidth note on the web; the secondary layer is 20% on native and a prop on the web
  for (const style of PH_STYLES) for (const platform of Object.keys(lib.PLATFORMS)) assert.ok(!getP('heart', style, platform).notes.some((n) => /stroke/i.test(n)), `${style}/${platform}`)
  assert.ok(getP('heart', 'duotone', 'swiftui').notes.includes('duotone is single-tint on native: the secondary layer is fixed at 20% opacity.'))
  assert.ok(getP('heart', 'duotone', 'compose').notes.some((n) => /fixed at 20% opacity/.test(n)))
  assert.ok(getP('heart', 'duotone', 'react').notes.some((n) => /secondaryColor \/ secondaryOpacity apply/.test(n)))
  assert.ok(!getP('heart', 'bold', 'react').notes.some((n) => /secondary/.test(n)))
  assert.ok(!getP('heart', 'bold', 'swiftui').notes.some((n) => /single-tint/.test(n)))
  // every weight is drawn at one size: there is no per-style size note
  assert.ok(!getP('heart', 'thin', 'swiftui').notes.some((n) => /design size/.test(n)))
  for (const platform of Object.keys(lib.PLATFORMS)) assert.doesNotMatch(JSON.stringify(getP('heart', 'bold', platform)), /PhosphorIconsIcon/, platform)
})

test('phosphor: a wrong style, a missing style and a style of another pack are errors that list the Phosphor weights', () => {
  for (const style of ['bold-duotone', 'linear', 'solid', 'neon']) {
    const r = runAll(['get', 'heart', '--pack', 'phosphor', '--style', style, '--platform', 'react'])
    assert.equal(r.code, 2, style)
    assert.match(r.err, /unknown style .*thin, light, regular, bold, fill, duotone/)
  }
  const missing = runAll(['get', 'heart', '--pack', 'phosphor', '--platform', 'react'])
  assert.equal(missing.code, 2)
  assert.match(missing.err, /--style/)
})

test('phosphor: the 17 former names resolve to the current icon (verify, get, info) and pedestrian is the v1.3.1 rename of person', () => {
  const pairs = phos.icons.flatMap((i) => i.formerNames.map((old) => [old, i.name]))
  assert.equal(pairs.length, 17)
  assert.ok(pairs.some(([old, now]) => old === 'pedestrian' && now === 'person'))
  for (const [old, now] of pairs) {
    const v = json(['verify', old, '--pack', 'phosphor', '--json'])
    assert.equal(v.results[0].status, 'renamed', old)
    assert.equal(v.results[0].name, now, old)
    const g = runAll(['get', old, '--pack', 'phosphor', '--style', 'regular', '--platform', 'react', '--json'])
    assert.equal(g.code, 1, old)
    const e = JSON.parse(g.out)
    assert.equal(e.error.code, 'renamed')
    assert.ok(e.error.suggestions.includes(now), old)
    assert.equal(runAll(['info', old, '--pack', 'phosphor', '--json']).code, 1, old)
  }
  assert.equal(searchP('pedestrian').results[0].name, 'person')
})

test('phosphor search: English and Vietnamese intents find the icon, a logo it has is answered, a logo it lacks is said to be missing', () => {
  for (const [q, first] of [['settings', 'gear'], ['cài đặt', 'gear'], ['shopping cart', 'shopping-cart'], ['giỏ hàng', 'shopping-cart'], ['search', 'magnifying-glass'], ['tìm kiếm', 'magnifying-glass'], ['delete', 'trash'], ['xóa', 'trash'], ['log out', 'sign-out'], ['đăng xuất', 'sign-out'], ['filter', 'funnel'], ['bộ lọc', 'funnel']]) {
    const r = searchP(q)
    assert.equal(r.confident, true, q)
    assert.equal(r.results[0].name, first, q)
  }
  for (const [q, logo] of [['github', 'github-logo'], ['github logo', 'github-logo'], ['spotify', 'spotify-logo'], ['youtube logo', 'youtube-logo'], ['facebook', 'facebook-logo'], ['telegram', 'telegram-logo'], ['twitch logo', 'twitch-logo']]) {
    const r = searchP(q)
    assert.equal(r.confident, true, q)
    assert.equal(r.results[0].name, logo, q)
  }
  for (const q of ['netflix', 'zalo', 'zalo logo', 'dinosaur', 'elephant']) {
    const r = searchP(q)
    assert.equal(r.confident, false, q)
    assert.ok(r.unmatched.length > 0, `${q}: names what the pack has no concept for`)
  }
  // without --pack the pack that has the logo answers; the packs that have none do not claim it
  const gh = json(['search', 'github', '--json'])
  assert.equal(gh.confident, true)
  assert.ok(['bootstrap/github', 'phosphor/github-logo', 'tabler/brand-github'].includes(`${gh.results[0].pack}/${gh.results[0].name}`), `${gh.results[0].pack}/${gh.results[0].name}`)
  assert.equal(json(['search', 'github', '--pack', 'solar', '--json']).confident, false)
  assert.equal(json(['search', 'github', '--pack', 'lucide', '--json']).confident, false)
})

/** The logo icons of a pack and the brand each one is: the icons with a `logo` name token ("stack-overflow-logo" -> "stack-overflow"). */
// a logo is an icon with a `logo` name token (Phosphor `github-logo`) or one of the `brands` category named `brand-<brand>` (Tabler `brand-github`)
const logoBrands = (pack) =>
  pack.icons
    .filter((i) => i.name.split('-').includes('logo') || i.categories.includes('brands'))
    .map((i) => ({ name: i.name, brand: i.name.split('-').filter((t, k) => t !== 'logo' && !(k === 0 && t === 'brand' && i.categories.includes('brands'))).join('-') }))
    .filter((x) => x.brand)

test('search: a brand request finds the pack\'s logo first, in both word orders, English and Vietnamese, for every logo of every pack that has logos', () => {
  const all = lib.loadPacks()
  let checked = 0
  for (const pack of all) {
    const logos = logoBrands(pack)
    const first = (brand) => logos.filter((l) => l.brand === brand).sort((a, b) => a.name.length - b.name.length)[0].name
    for (const { brand } of logos) {
      const spaced = brand.replace(/-/g, ' ')
      const want = first(brand)
      const asks = [`${spaced} logo`, `logo ${spaced}`, `${spaced} logos`, `thương hiệu ${spaced}`, `logo của ${spaced}`, `${spaced} brand`, `brand ${spaced}`]
      // "<x> icon" is a brand request unless the pack has a plain icon called <x> ("square icon" is the square)
      if (!pack.byName.has(brand)) asks.push(`${spaced} icon`, `icon ${spaced}`, `biểu tượng ${spaced}`)
      for (const q of asks) {
        const r = lib.searchWithConfidence(q, { packs: all, pack: pack.id, limit: 3 })
        assert.equal(r.results[0]?.name, want, `${pack.id}: "${q}"`)
        assert.equal(r.confidence, 'high', `${pack.id}: "${q}" is answered with normal confidence`)
        assert.deepEqual(r.unmatched, [], `${pack.id}: "${q}"`)
        checked += 1
      }
    }
  }
  assert.ok(checked >= 78 * 7, `${checked} brand requests checked`)
  // the user's examples
  for (const [q, name] of [['logo facebook', 'facebook-logo'], ['logo github', 'github-logo'], ['logo amazon', 'amazon-logo'], ['logo apple', 'apple-logo'], ['logo google', 'google-logo'], ['logo slack', 'slack-logo'], ['thương hiệu amazon', 'amazon-logo'], ['x logo', 'x-logo'], ['logo x', 'x-logo'], ['facebook logo', 'facebook-logo']]) {
    const r = searchP(q)
    assert.equal(r.confidence, 'high', q)
    assert.equal(r.results[0].name, name, q)
  }
  // a brand word that is also a plain icon: the plain icon for "<x> icon", the logo when the request says logo
  assert.equal(searchP('square icon').results[0].name, 'square')
  assert.equal(searchP('square logo').results[0].name, 'square-logo')
  assert.equal(searchP('logo square').results[0].name, 'square-logo')
  assert.equal(searchP('x icon').results[0].name, 'x')
  // without --pack the pack that has the logo ranks it first, above another pack's fruit
  for (const q of ['apple logo', 'logo apple', 'thương hiệu apple']) {
    const r = json(['search', q, '--json'])
    // (Bootstrap Icons has the Apple logo too, named `apple`)
    assert.ok(['phosphor/apple-logo', 'bootstrap/apple'].includes(`${r.results[0].pack}/${r.results[0].name}`), `${q}: ${r.results[0].pack}/${r.results[0].name}`)
    assert.equal(r.confidence, 'high', q)
  }
  // "trademark" is an icon name, not a brand word
  for (const q of ['trademark', 'trademark symbol']) assert.equal(searchP(q).results[0].name, 'trademark', q)
  assert.equal(searchP('trademark').confidence, 'high')
  assert.equal(searchP('registered trademark').results[0].name, 'trademark-registered')
})

test('search: a brand the pack has no logo for stays "not confident" in both word orders, English and Vietnamese (the packs without logos, and Phosphor for brands it lacks)', () => {
  const all = lib.loadPacks()
  for (const pack of all) {
    const brandsOfPack = new Set(logoBrands(pack).map((l) => l.brand))
    for (const brand of ['twitch', 'facebook', 'zalo', 'netflix', 'shopee', 'gojek']) {
      if (brandsOfPack.has(brand)) continue
      for (const q of [`${brand} logo`, `logo ${brand}`, `thương hiệu ${brand}`, `logo của ${brand}`, `${brand} brand`]) {
        const r = lib.searchWithConfidence(q, { packs: all, pack: pack.id })
        assert.equal(r.confident, false, `${pack.id}: "${q}"`)
      }
    }
  }
  // the pack that has twitch answers it, the ones without do not
  for (const q of ['twitch logo', 'logo twitch', 'thương hiệu twitch']) {
    assert.equal(lib.searchWithConfidence(q, { packs: all, pack: 'phosphor' }).results[0].name, 'twitch-logo', q)
    assert.equal(lib.searchWithConfidence(q, { packs: all, pack: 'tabler' }).results[0].name, 'brand-twitch', q)
    for (const id of ['solar', 'lucide', 'heroicons']) assert.equal(lib.searchWithConfidence(q, { packs: all, pack: id }).confident, false, `${id} ${q}`)
  }
  // a marker word that is an icon name of the pack is never swallowed as a brand word
  const fake = { id: 'fake', icons: [{ name: 'brand', category: 'x', categories: ['x'], tags: [], aliases: [], useCases: [], formerNames: [], glossary: {}, formerNotes: {} }], byName: new Map([['brand', {}]]), categories: {}, renamed: new Map(), styles: [], stems: {}, sizes: {}, detect: {}, secondaryOpacity: 0.5, brandLogos: 0, license: {}, index: null }
  assert.equal(lib.parseQuery('brand', [fake]).brand, false, 'a lone "brand" that names an icon of the pack is the icon')
  assert.equal(lib.parseQuery('brand', [lib.loadPacks()[0]]).brand, true, 'and a brand word of a pack without such an icon is still a marker')
})

test('search: a brand request inside a sentence ranks the pack\'s logo first, whatever else the sentence says, and the "no logo" message is for packs that really have none (audit A)', () => {
  const all = lib.loadPacks()
  const ph = (q) => lib.searchWithConfidence(q, { packs: all, pack: 'phosphor' })
  for (const [q, logo] of [
    ['linkedin logo cho trang hồ sơ', 'linkedin-logo'], ['linkedin logo for the profile page', 'linkedin-logo'], ['facebook logo for the share button', 'facebook-logo'],
    ['logo linkedin trên trang hồ sơ', 'linkedin-logo'], ['logo github trên trang hồ sơ', 'github-logo'], ['logo whatsapp cho nút chia sẻ', 'whatsapp-logo'],
    ['thương hiệu amazon cho trang thanh toán', 'amazon-logo'], ['I need the twitch logo next to the stream title', 'twitch-logo'], ['x logo for the profile page', 'x-logo'],
    ['logo của facebook', 'facebook-logo'], ['thương hiệu github', 'github-logo'], ['stack overflow logo for the footer', 'stack-overflow-logo'],
  ]) {
    const r = ph(q)
    assert.equal(r.results[0].name, logo, q)
    assert.equal(r.confidence, 'high', q)
    assert.equal(r.message, '', `${q}: the logo exists, so nothing says it does not`)
    assert.deepEqual(r.unmatched, [], q)
  }
  // a brand word with no marker is not a brand request; a marker next to an icon word of the same sentence still names the brand
  assert.equal(ph('profile page for the user').results[0].name, 'user')
  // a pack that lacks that brand says so, in the sentence form as well
  const none = lib.searchWithConfidence('zalo logo cho trang hồ sơ', { packs: all, pack: 'phosphor' })
  assert.equal(none.confident, false)
  assert.match(none.message, /(no such logo|no concept for "zalo")/)
})

test('search: a brand request answered by a pack without that logo is never confident, even when the brand word is a plain icon name (audit B)', () => {
  const all = lib.loadPacks()
  const brandless = ['solar', 'lucide', 'heroicons']
  for (const q of ['x logo', 'logo x', 'logo của x', 'thương hiệu x', 'apple logo', 'logo apple', 'thương hiệu apple', 'logo google', 'google logo', 'logo của google']) {
    for (const id of brandless) {
      const r = lib.searchWithConfidence(q, { packs: all, pack: id })
      assert.equal(r.confident, false, `${id}: "${q}"`)
      assert.ok(r.confidence === 'low' || r.confidence === 'none', `${id}: "${q}" is ${r.confidence}`)
      // the pack knows the brand's word as an icon ("x", "apple"): it says there is no such logo; it does not know the word at all: it says it has no concept for it
      assert.match(r.message, /no such logo|no concept for "(apple|google)"/, `${id}: "${q}"`)
    }
  }
  // the plain icon word, without a brand word, is unchanged: "x" is the cross, "apple" the fruit
  for (const [q, id, name] of [['x', 'lucide', 'x'], ['x', 'heroicons', 'x-mark'], ['x', 'solar', 'close'], ['apple', 'lucide', 'apple'], ['apple', 'solar', 'apple']]) {
    const r = lib.searchWithConfidence(q, { packs: all, pack: id })
    assert.equal(r.results[0].name, name, `${id}: ${q}`)
    assert.equal(r.confident, true, `${id}: ${q}`)
  }
  // without --pack the pack that has the logo answers first, and confidently
  for (const [q, name] of [['x logo', 'x-logo'], ['logo x', 'x-logo'], ['apple logo', 'apple-logo'], ['logo google', 'google-logo'], ['thương hiệu apple', 'apple-logo']]) {
    const r = lib.searchWithConfidence(q, { packs: all })
    // (Phosphor and Tabler both have these logos: either answers, with its own name)
    const tabler = `brand-${name.replace(/-logo$/, '')}`
    // (Bootstrap Icons has them too: `apple`, `google`, and `twitter-x` for the X logo)
    const bootstrap = name === 'x-logo' ? 'twitter-x' : name.replace(/-logo$/, '')
    assert.ok([`phosphor/${name}`, `tabler/${tabler}`, `bootstrap/${bootstrap}`].includes(`${r.results[0].pack}/${r.results[0].name}`), `${q}: ${r.results[0].pack}/${r.results[0].name}`)
    assert.equal(r.confidence, 'high', q)
  }
  // through the CLI: the human text says it too
  const text = runAll(['search', 'x logo', '--pack', 'lucide']).out
  assert.match(text, /NO CONFIDENT MATCH for "x logo"/)
})

test('search: the whole query typed as an icon name, with hyphens or with spaces, is that icon first with high confidence (every icon of every pack)', async () => {
  // (one process per pack, tools/test/helpers/names-find-themselves.mjs: the same lookups, in parallel)
  const results = await Promise.all(lib.loadPacks().map((pack) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'tools', 'test', 'helpers', 'names-find-themselves.mjs'), pack.id], { stdio: ['ignore', 'pipe', 'inherit'] })
    let out = ''
    child.stdout.on('data', (d) => { out += d })
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve({ pack: pack.id, ...JSON.parse(out) }) : reject(new Error(`${pack.id}: exit ${code}`))))
  })))
  let n = 0
  for (const { pack, lookups, bad } of results) {
    assert.deepEqual(bad.slice(0, 10), [], `${pack}: ${bad.length} names do not find themselves`)
    n += lookups
  }
  assert.ok(n > 10000, `${n} lookups`)
  // the examples the review found: stop words, function words and decorative words inside a name
  for (const [q, name] of [['speaker-x', 'speaker-x'], ['speaker x', 'speaker-x'], ['x-circle', 'x-circle'], ['x circle', 'x-circle'], ['upload-simple', 'upload-simple'], ['upload simple', 'upload-simple'], ['text-b', 'text-b'], ['nut', 'nut'], ['at', 'at'], ['orange', 'orange'], ['arrows-in', 'arrows-in'], ['corners-in', 'corners-in']]) assert.equal(searchP(q).results[0].name, name, q)
  assert.equal(json(['search', 'x-circle', '--pack', 'heroicons', '--json']).results[0].name, 'x-circle')
  assert.equal(json(['search', 'circle-x', '--pack', 'lucide', '--json']).results[0].name, 'circle-x')
  assert.equal(json(['search', 'at-symbol', '--pack', 'heroicons', '--json']).results[0].name, 'at-symbol')
  // a name that exists in no searched pack is read as words, as before
  assert.notEqual(searchP('x circle plus minus').results[0]?.name, 'x-circle')
})

test('verify: lemniscate and caduceus are aliases (synonyms upstream added), not renamed upstream names; both stay searchable', () => {
  const v = (n) => lib.verifyName(n, lib.loadPacks().filter((p) => p.id === 'phosphor'))
  for (const [alias, name] of [['lemniscate', 'infinity'], ['caduceus', 'asclepius']]) {
    assert.equal(v(alias).status, 'alias', alias)
    assert.equal(v(alias).via, undefined, 'an alias is not a former name')
    assert.equal(v(alias).name, name)
    assert.equal(searchP(alias).results[0].name, name, `${alias} is searchable`)
    assert.equal(searchP(alias).confidence, 'high')
  }
  assert.equal(v('activity').status, 'renamed')
  assert.equal(v('activity').via, 'former')
  assert.equal(v('folder-notch-open').via, 'former')
  const text = runAll(['verify', 'lemniscate', 'caduceus', 'activity', '--pack', 'phosphor']).out
  assert.match(text, /^alias {4}lemniscate -> infinity {3}\(alias of infinity; use infinity\)$/m)
  assert.match(text, /^alias {4}caduceus -> asclepius {3}\(alias of asclepius; use asclepius\)$/m)
  assert.match(text, /activity -> pulse\s+\(former upstream name; use the new one\)/)
  assert.doesNotMatch(text, /lemniscate[^\n]*(former upstream name|renamed)|caduceus[^\n]*(former upstream name|renamed)|^renamed {2}lemniscate/m)
  // JSON: status "alias", no "via"; exit 1 (it is not an icon name); get / info fail with the code "alias" and the current name as suggestion
  const vj = runAll(['verify', 'lemniscate', 'pulse', '--pack', 'phosphor', '--json'])
  assert.equal(vj.code, 1)
  assert.deepEqual(JSON.parse(vj.out).results.map((r) => [r.input, r.status, r.name, r.via]), [['lemniscate', 'alias', 'infinity', undefined], ['pulse', 'ok', 'pulse', undefined]])
  for (const args of [['get', 'lemniscate', '--style', 'regular', '--platform', 'swiftui'], ['info', 'lemniscate']]) {
    const e = runAll([...args, '--pack', 'phosphor', '--json'])
    assert.equal(e.code, 1, args.join(' '))
    const err = JSON.parse(e.out).error
    assert.equal(err.code, 'alias')
    assert.deepEqual(err.suggestions, ['infinity'])
    assert.match(err.message, /^"lemniscate" is an alias of "infinity", not an icon name; use "infinity"$/)
  }
  assert.match(runAll(['get', 'lemniscate', '--pack', 'phosphor', '--style', 'regular', '--platform', 'swiftui']).err, /is an alias of "infinity"/)
  // a former upstream name keeps its own wording and code
  const f = JSON.parse(runAll(['info', 'activity', '--pack', 'phosphor', '--json']).out).error
  assert.equal(f.code, 'renamed')
  assert.match(f.message, /"activity" is a former upstream name; use "pulse"/)
})

test('phosphor search: the first picks the review found weaker than an existing icon, for every key of the same intent', () => {
  const pref = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'preferred', 'phosphor.json'), 'utf8'))
  const picks = [
    [['pdf'], 'file-pdf'], [['doc'], 'file-doc'], [['zip', 'nen', 'nen tep'], 'file-zip'], [['tea', 'tra'], 'tea-bag'],
    [['hiking', 'leo nui'], 'person-simple-hike'], [['walk', 'di bo'], 'person-simple-walk'],
    [['podium', 'leaderboard', 'leader board', 'scoreboard', 'score board', 'rank', 'rankings', 'ranking', 'xep hang', 'bang xep hang', 'high score', 'top players'], 'ranking'],
    [['degree', 'diploma', 'bang cap'], 'certificate'], [['heading'], 'text-h'],
  ]
  for (const [keys, first] of picks) for (const key of keys) {
    assert.equal(pref[key][0], first, `preferred ${key}`)
    assert.equal(searchP(key).results[0].name, first, `search ${key}`)
  }
})

test('phosphor search data: every glossary entry and preferred name is real; the preferred lint never fails; the six keys the first file lacked answer with real icons', async () => {
  const lint = runAll(['lint-search', '--pack', 'phosphor'], { cli: path.join(ROOT, 'tools', 'cli.mjs') })
  assert.equal(lint.code, 0)
  const pref = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'preferred', 'phosphor.json'), 'utf8'))
  for (const [key, list] of Object.entries(pref)) for (const name of list) assert.ok(phos.names.includes(name), `${key}: ${name}`)
  for (const key of ['enter key', 'return key', 'phim enter']) assert.equal(pref[key][0], 'key-return', key)
  assert.deepEqual(pref['volume off'], ['speaker-x', 'speaker-slash'])
  assert.deepEqual(pref['user remove'], ['user-minus'])
  assert.deepEqual(pref['save as'], ['floppy-disk', 'floppy-disk-back'])
  assert.equal(searchP('enter key').results[0].name, 'key-return')
  assert.equal(searchP('phím enter').results[0].name, 'key-return')
  assert.equal(searchP('volume off').results[0].name, 'speaker-x')
  assert.equal(searchP('user remove').results[0].name, 'user-minus')
  assert.equal(searchP('save as').results[0].name, 'floppy-disk')
  // a key that is an icon name of the pack lists that icon first
  const misleadingPhosphor = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'misleading.json'), 'utf8')).phosphor ?? {}
  for (const [key, list] of Object.entries(pref)) {
    const icon = key.replaceAll(' ', '-')
    if (!phos.names.includes(icon) || !list.length) continue
    // (an icon listed in misleading.json is the one exception: its key lists the icon of the common meaning first)
    if (misleadingPhosphor[icon]) assert.ok(misleadingPhosphor[icon].use.includes(list[0]), key)
    else assert.equal(list[0], icon, key)
  }
})

test('phosphor packs / styles / attribution: one size for every weight, MIT without visible credit, brand logos named, licence text with the copies', () => {
  const rows = json(['packs', '--json'])
  const p = rows.find((r) => r.id === 'phosphor')
  assert.deepEqual(p.styles, PH_STYLES)
  assert.deepEqual(p.sizes, Object.fromEntries(PH_STYLES.map((s) => [s, 24])))
  assert.equal(p.strokeWidth, undefined)
  assert.equal(p.brandLogos, 78)
  assert.deepEqual(rows.filter((r) => r.brandLogos > 0).map((r) => r.id), ['bootstrap', 'phosphor', 'tabler'], 'only Bootstrap Icons, Phosphor and Tabler ship brand logos')
  assert.equal(p.license.attribution, 'none')
  const text = runAll(['packs']).out
  assert.match(text, /phosphor {2}Phosphor {2}1512 icons {2}styles: thin, light, regular, bold, fill, duotone/)
  assert.match(text, /brand logos: yes, 78 \(category brands: icons list --pack phosphor --category brands\)\. They are trademarks of their owners; their use is subject to the owners' brand guidelines\./)
  assert.match(text, /brand logos: none \(only generic glyphs\)/)
  assert.match(text, /brand logos: only 2 brand glyphs: figma, file-figma \(its own tags say it is that brand's logo/) // Solar's figma is a brand glyph: the claim follows the catalog, not "none" (before: one glyph, figma; file-figma is now declared in brand-words.json, as the NOTICE names it)
  const styles = runAll(['styles', '--pack', 'phosphor']).out
  assert.match(styles, /duotone/)
  assert.doesNotMatch(styles, /size 24/, 'every weight has the same size: nothing to print per style')
  const att = runAll(['attribution', '--pack', 'phosphor']).out
  assert.match(att, /Phosphor: no visible credit required \(credit is optional\), but the licence notice must accompany copies of the icons: list Phosphor where the project keeps its open-source licence notices, as for any MIT dependency/)
  assert.match(att, /Icons: Phosphor by Phosphor Icons, licensed under MIT \(credit optional\)\./)
  const notice = fs.readFileSync(path.join(SKILL, 'NOTICE'), 'utf8')
  assert.match(notice, /Copyright \(c\) 2023 Phosphor Icons/)
})

test('phosphor references: the weight guidance, the 256 grid shown at 24, no stroke width, the brand-logo trademark line', () => {
  const read = (f) => fs.readFileSync(path.join(SKILL, 'references', f), 'utf8')
  const section = (text) => {
    const from = text.indexOf('## Phosphor')
    assert.ok(from >= 0, 'has a Phosphor section')
    const next = text.indexOf('\n## ', from + 1)
    return text.slice(from, next === -1 ? undefined : next)
  }
  const styles = section(read('styles.md'))
  for (const line of [/\*\*Default for general UI:\*\* `regular`/, /`thin` or `light`/, /`bold`; `thin` and `light` break up when small/, /`fill`, paired with the outline weight/, /`duotone`, a soft second layer behind the icon at 20% opacity/, /\*\*one weight per UI\*\*/, /drawn on one 256 x 256 grid and shown at 24/, /MIT licence covers the drawing, not the trademark/]) assert.match(styles, line)
  assert.match(styles, /\| `thin` \| outline, thin line \| one \| 24 \|/)
  assert.match(styles, /\| `bold` \| outline, bold line \| one \| 24 \|/)
  assert.match(styles, /\| `fill` \| solid shapes \| one \| 24 \|/)
  assert.match(styles, /\| `duotone` \| outline plus a filled layer at 20% \| two \(secondary layer at 20% opacity\) \| 24 \|/)
  assert.match(styles, /`thin`, `light`, `regular` and `bold` are the same outline drawn with a different line thickness; `fill` is the icon as solid shapes; `duotone` is the outline plus a filled layer at 20% opacity/)
  assert.doesNotMatch(styles, /filled outline|differ only in thickness/, 'fill and duotone are not outlines that differ only in thickness')
  assert.doesNotMatch(styles, /fixed at 16|linear|bold-duotone/, 'no stroke width and no Solar vocabulary')
  const ios = section(read('ios.md'))
  for (const form of ['`PhosphorIconsCore`', 'Image(phosphor: .heart, .regular)', 'Label("Favorites", phosphor: .heart, .regular)', 'UIImage.phosphor(.heart, .regular)', 'NSImage.phosphor(.heart, .regular)', 'public enum PhosphorIcon: String, CaseIterable, Sendable', 'public struct PhosphorIconStyle: Sendable, Hashable', 'init(decorativePhosphor: PhosphorIcon, _ style: PhosphorIconStyle)', 'PhosphorIconStyle.regular, .bold', 'PhosphorIcon(rawValue: "shopping-cart")', '| `duotone` | `PhosphorIconsDuotone` | `.duotone` |', 'drawn on a 256 x 256 grid and the image is 24 pt wide', 'fixed 20% opacity', '`shopping-cart` is `.shoppingCart`']) assert.ok(ios.includes(form), `ios.md documents ${form}`)
  assert.doesNotMatch(ios, /stroke width cannot|Stroke width is fixed/)
  const android = section(read('android.md'))
  for (const form of ['dev.iconkit:phosphor-drawable-thin:0.1.0', 'dev.iconkit:phosphor-compose-duotone:0.1.0', '`phosphor-compose-core` holds the `PhosphorIcons` object', '@drawable/phosphor_heart_bold', 'import dev.iconkit.phosphor.compose.PhosphorIcons', 'import dev.iconkit.phosphor.compose.bold.Heart', 'PhosphorIcons.Bold.Heart', 'android:layout_width="24dp"', 'fixed 20% opacity']) assert.ok(android.includes(form), `android.md documents ${form}`)
  assert.doesNotMatch(android, /stroke width is fixed/)
  const web = section(read('web.md'))
  for (const form of ['@iconkit/icons-phosphor/react/bold', '@iconkit/icons-phosphor/sprite/duotone.svg', 'HeartBold', 'heartBold', 'phosphor-shopping-cart-bold', 'style="color: crimson"', 'CSS variables of this pack (no stroke width exists here)']) assert.ok(web.includes(form), `web.md documents ${form}`)
  assert.doesNotMatch(web, /strokeWidth\?|--icon-stroke-width/)
  assert.match(web, /secondaryOpacity\?: number {7}\/\/ default 0\.2/)
  assert.match(web, /Omit<SVGProps<SVGSVGElement>, 'color' \| 'strokeWidth'>/)
  const skill = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8')
  assert.match(skill, /Phosphor: `import PhosphorIconsBold`, `Image\(phosphor: \.heart, \.bold\)`, `Image\(decorativePhosphor: \.heart, \.bold\)`, `PhosphorIcon\.heart\.accessibilityLabel`/)
  assert.match(skill, /a fixed opacity \(Solar 50%, Phosphor 20%\)/)
  assert.match(skill, /Phosphor, Bootstrap Icons and Material Symbols have no stroke at all, every style is made of filled shapes/)
  assert.match(skill, /A brand request is answerable only when the chosen pack has that logo\. Packs that ship brand marks: .*Phosphor \(78 logos/)
  assert.equal(skill.match(/brand request is answerable/g).length, 1, 'the brand sentence is said once')
  assert.match(skill, /trademarks of their owners: the icon licence covers the drawing, not the trademark, and using a logo is subject to the owner's brand guidelines/)
  assert.match(skill, /\| `phosphor` \(Phosphor\) \| 1512 \| `thin`, `light`, `regular`, `bold`, `fill`, `duotone` \| MIT \| not required \| yes \(78\) \|/)
})

test('phosphor gen: a skill generated for Phosphor alone carries no other pack word, and its files reproduce', async () => {
  const only = await genSkill({ only: [phos], glossaryDir: glossaryOf(['phosphor']) })
  for (const f of ['SKILL.md', 'references/ios.md', 'references/android.md', 'references/web.md', 'references/styles.md', 'references/attribution.md']) {
    assert.doesNotMatch(fs.readFileSync(path.join(only.dir, f), 'utf8'), /Solar|solar|Lucide|lucide|Heroicons|heroicons/, `${f} (phosphor only)`)
  }
  assert.equal(JSON.parse(runAll(['get', 'heart', '--style', 'bold', '--platform', 'react', '--json'], { cli: only.cli }).out).pack, 'phosphor', 'one pack: implicit')
  assert.equal(JSON.parse(runAll(['verify', 'pedestrian', '--json'], { cli: only.cli }).out).results[0].name, 'person')
  only.cleanup()
})

// Compiles the printed Phosphor Apple snippets for real. Slow, macOS + Xcode only:
//   ICONKIT_SWIFT=1 node --test tools/test/skill.test.mjs
test('phosphor apple: printed snippets compile in a throwaway consumer package (macOS swift build, iOS Simulator xcodebuild)', { skip: !process.env.ICONKIT_SWIFT && 'set ICONKIT_SWIFT=1 (needs macOS + Xcode)' }, (t) => {
  const cases = [['heart', 'regular'], ['heart', 'fill'], ['shopping-cart', 'duotone'], ['gear', 'bold'], ['github-logo', 'light'], ['arrow-left', 'thin'], ['cell-signal-none', 'duotone'], ['wifi-none', 'regular'], ['user-circle', 'fill'], ['key-return', 'bold']]
  const build = (platforms, command) => {
    const dir = tempDir(t, 'iconkit-consumer-phosphor-')
    const src = path.join(dir, 'Sources', 'Consumer')
    fs.mkdirSync(src, { recursive: true })
    const products = new Set()
    for (const platform of platforms) {
      for (const [name, style] of cases) {
        const j = getP(name, style, platform)
        for (const l of j.dependency.lines) { const m = l.match(/\.product\(name: "([^"]+)"/); if (m) products.add(m[1]) }
        const expr = j.code.filter((l) => !l.startsWith('import ') && l.trim()).join('\n')
        const imports = j.code.filter((l) => l.startsWith('import ')).join('\n')
        const fn = `use_${platform}_${naming.camel(name)}_${naming.camel(style)}`
        const body = platform === 'swiftui' ? `import SwiftUI\n@MainActor func ${fn}() -> some View {\n    ${expr}\n}` : `@MainActor func ${fn}() {\n    let _ = ${expr}\n}`
        fs.writeFileSync(path.join(src, `${platform}_${fn}.swift`), `${imports}\n${body}\n`)
      }
    }
    // the forms references/ios.md documents, and the intrinsic size of every weight (24 pt although the artwork is drawn on 256)
    fs.writeFileSync(path.join(src, 'a11y.swift'), `import SwiftUI
import PhosphorIconsRegular
import PhosphorIconsFill
import PhosphorIconsDuotone
import PhosphorIconsBold
import PhosphorIconsLight
@MainActor func a11y() -> some View {
    VStack {
        Image(phosphor: .heart, .regular)
        Image(phosphor: .heart, .fill, label: Text("Yêu thích"))
        Image(decorativePhosphor: .shoppingCart, .duotone)
        Label("Cài đặt", phosphor: .gear, .bold)
        Text(PhosphorIcon.heart.accessibilityLabel)
        Text(PhosphorIcon(rawValue: "shopping-cart")?.accessibilityLabel ?? "")
    }
}
func sizes() -> [CGFloat] {
    #if canImport(UIKit)
    return [UIImage.phosphor(.heart, .regular).size.width, UIImage.phosphor(.heart, .light).size.width, UIImage.phosphor(.heart, .duotone).size.width]
    #else
    return [NSImage.phosphor(.heart, .regular).size.width, NSImage.phosphor(.heart, .light).size.width, NSImage.phosphor(.heart, .duotone).size.width]
    #endif
}
`)
    fs.writeFileSync(path.join(dir, 'Package.swift'), `// swift-tools-version: 5.9
import PackageDescription
let package = Package(
    name: "Consumer",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [.library(name: "Consumer", targets: ["Consumer"])],
    dependencies: [${SWIFT_SOURCE.dependency}],
    targets: [.target(name: "Consumer", dependencies: [${['PhosphorIconsRegular', 'PhosphorIconsFill', 'PhosphorIconsDuotone', 'PhosphorIconsBold', 'PhosphorIconsLight', ...products].filter((p, i, a) => a.indexOf(p) === i).map((p) => `.product(name: "${p}", package: ${JSON.stringify(SWIFT_SOURCE.packageName)})`).join(', ')}])]
)
`)
    const cmd = consumerCommand(command, dir) // build products stay inside dir, which tempDir removes
    return spawnSync(cmd[0], cmd.slice(1), { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 })
  }
  const mac = build(['swiftui', 'appkit'], ['swift', 'build'])
  assert.equal(mac.status, 0, (mac.stdout + mac.stderr).split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
  const ios = build(['swiftui', 'uikit'], ['xcodebuild', '-scheme', 'Consumer', '-destination', 'generic/platform=iOS Simulator', 'build'])
  assert.equal(ios.status, 0, (ios.stdout + ios.stderr).split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
})

// ------------------------------------------------- accent false friends and the result tail

const lucideSearchWc = (q, options = {}) => lib.searchWithConfidence(q, { pack: 'lucide', ...options })

test('search: a word typed with diacritics does not match an English name through its stripped form (accent false friends)', () => {
  // "cúp" is Vietnamese for trophy; stripped it is "cup", which Lucide's cup-soda names. Lucide's trophy spells the word with that accent.
  const cup = lucideSearchWc('cúp')
  assert.equal(cup.results[0].name, 'trophy')
  assert.ok(!cup.results.some((r) => r.name === 'cup-soda'), 'cup-soda is a coincidence, not an alternative')
  // "bàn" (table) is not "ban" (the prohibition sign): nothing in Lucide spells it that way, so the pack must not claim an exact hit
  const ban = lucideSearchWc('bàn')
  assert.notEqual(ban.confidence, 'high')
  assert.ok(!(ban.results[0]?.name === 'ban' && ban.confident), 'bàn is not confidently ban')
  assert.ok((ban.results.find((r) => r.name === 'ban')?.score ?? 0) < 1, 'the stripped form only echoes')
  // "nón lá": the false friend non-binary must not lead (the hat icons that spell "nón" in their phrases do)
  const non = lucideSearchWc('nón lá')
  assert.notEqual(non.results[0].name, 'non-binary')
  assert.ok(!non.results.some((r) => r.name === 'non-binary' && non.confident))
  // the weak match never counts as covering the query: a confident answer needs real evidence
  for (const q of ['bàn', 'bạn']) assert.equal(lucideSearchWc(q).confident, false, q)
})

test('search: the same word typed without diacritics behaves exactly as before, and an icon whose own glossary spells the word keeps it', () => {
  // no diacritics: the user may mean the English word, so the name / tag match stays strong
  const cup = lucideSearchWc('cup')
  assert.equal(cup.results[0].name, 'cup-soda')
  assert.equal(lucideSearchWc('non').results[0].name, 'non-binary')
  assert.equal(lucideSearchWc('ban').results[0].name, 'ban')
  assert.equal(lucideSearchWc('ban').confidence, 'high')
  // Solar's cup is the trophy and its glossary spells it "cúp": both spellings find it
  for (const q of ['cúp', 'cup']) assert.equal(solarSearchWc(q).results[0].name, 'cup', q)
  // a word typed with diacritics that the synonym table or the glossary knows keeps working
  assert.equal(solarSearchWc('giỏ hàng').results[0].name, solarSearchWc('gio hang').results[0].name)
  assert.equal(lucideSearchWc('chuông').results[0].name, lucideSearchWc('chuong').results[0].name)
})

test('search: loanwords the glossary or the synonym table knows are still found', () => {
  for (const pack of ['solar', 'lucide']) {
    for (const [q, accepted] of [['wifi', ['wifi', 'wi-fi', 'wi-fi-router']], ['bluetooth', ['bluetooth']], ['pin', ['pin', 'battery', 'map-pin']], ['menu', ['menu', 'hamburger-menu']], ['video', ['video', 'videocamera', 'play']], ['email', ['mail', 'letter', 'inbox', 'email']]]) {
      const r = lib.searchWithConfidence(q, { pack })
      assert.ok(r.confident, `${pack} ${q}`)
      assert.ok(r.results.slice(0, 3).some((x) => accepted.some((a) => x.name === a || x.name.startsWith(a))), `${pack} ${q}: ${r.results.slice(0, 3).map((x) => x.name)}`)
    }
  }
})

test('search: beside a confident answer, rows that only echo one shared word are not listed; a guess keeps its loosely related rows', () => {
  // "thêm mới" returned `mouth`, "trang chủ" `dessert` and `handbag`, "cà phê" `bandage` and `carrot`: one glossary word each
  assert.deepEqual(lucideSearchWc('thêm mới').results.map((r) => r.name), ['plus'])
  assert.deepEqual(lucideSearchWc('trang chủ').results.map((r) => r.name), ['house'])
  assert.deepEqual(lucideSearchWc('cà phê').results.map((r) => r.name), ['coffee'])
  for (const q of ['thêm mới', 'trang chủ', 'cà phê']) {
    const r = lucideSearchWc(q, { echoFloor: false })
    assert.ok(r.results.length > 1, `the unfiltered list has the filler (${q})`)
  }
  // a row that echoes two different words of the query stays ("cốc cà phê" for "cà phê"), and so does one that echoes a word few icons' phrases contain
  assert.ok(solarSearchWc('cà phê').results.some((r) => r.name === 'mug'))
  assert.ok(solarSearchWc('chuyến bay', { limit: 8 }).results.some((r) => r.name === 'plane'), '"bay" names a concept')
  assert.ok(solarSearchWc('quét mã QR', { limit: 8 }).results.some((r) => r.name === 'scanner'), '"quét" names a concept')
  // not confident: nothing is cut, the rows are all there is
  const guess = lucideSearchWc('bàn')
  assert.equal(guess.confident, false)
  assert.deepEqual(guess.results.map((r) => r.name), lucideSearchWc('bàn', { echoFloor: false }).results.map((r) => r.name))
})

test('search: the tail floor only removes rows that cover nothing and name nothing, and never an expected icon of the regression sets', () => {
  // every query of the BLIND-R3 set, in both packs: a row the floor removes has no hit, no strong evidence and echoes one common word
  let removed = 0
  for (const [q, , , accept] of BLIND_R3) {
    for (const pack of ['solar', 'lucide']) {
      const on = lib.searchWithConfidence(q, { pack, limit: 8 })
      const off = lib.searchWithConfidence(q, { pack, limit: 8, echoFloor: false })
      const kept = new Set(on.results.map((r) => r.name))
      assert.equal(on.confidence, off.confidence, `${pack} ${q}: confidence is read before the floor`)
      assert.equal(on.results[0]?.name, off.results[0]?.name)
      for (const r of off.results) {
        if (kept.has(r.name)) continue
        removed += 1
        assert.ok(on.confident, `${pack} ${q}: the floor only applies beside a confident answer`)
        assert.equal(r.meta.cov, 0, `${pack} ${q}: ${r.name}`)
        assert.equal(r.meta.strong, false)
        assert.ok(r.meta.echo < 2 && r.meta.echoDf > 12, `${pack} ${q}: ${r.name} echoes a rare word or two words`)
        assert.ok(r.score < off.results[0].score * 0.25)
        if (pack === 'solar' && accept) assert.ok(!accept.includes(r.name), `${pack} ${q}: ${r.name} is an expected icon`)
      }
    }
  }
  assert.ok(removed > 20, `the floor does remove filler (${removed})`)
})

test('lint-search: lists a preferred key whose stripped text is a glossary phrase of an icon outside its list, and never fails', async () => {
  const { lintSearch, formatLintSearch } = await import(pathToFileURL(path.join(ROOT, 'tools', 'emit', 'skill', 'lint-search.mjs')).href)
  const dir = scratch('lint-search-')
  const preferredDir = path.join(dir, 'preferred')
  const glossaryDir = path.join(dir, 'glossary')
  fs.mkdirSync(preferredDir)
  fs.mkdirSync(glossaryDir)
  const fake = { id: 'fake', names: ['pencil', 'milk', 'motorbike', 'scooter'] }
  fs.writeFileSync(path.join(preferredDir, 'fake.json'), JSON.stringify({ sua: ['pencil'], 'xe may': ['scooter'], 'xe dap': ['scooter'], 'da co': ['motorbike'] }))
  fs.writeFileSync(path.join(glossaryDir, 'fake.vi.json'), JSON.stringify({ milk: ['sữa'], pencil: ['bút chì', 'sửa'], motorbike: ['xe máy'], scooter: ['xe trượt'] }))
  const [result] = lintSearch([fake], { preferredDir, glossaryDir })
  assert.deepEqual(result.rows.map((r) => [r.key, r.hits.map((h) => h.icon)]), [
    ['sua', ['milk']], // pencil is in the list, so only the milk phrase is reported
    ['xe may', ['motorbike']],
  ])
  const text = formatLintSearch([result])
  assert.match(text, /== fake: 2 of 4 /)
  assert.match(text, /"xe may" -> \[scooter\]\n {4}glossary vi "xe máy" -> motorbike/)
  // The real command prints both packs and exits 0.
  const all = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'cli.mjs'), 'lint-search'], { encoding: 'utf8' })
  assert.equal(all.status, 0, all.stderr)
  assert.match(all.stdout, /== solar: \d+ of \d+ preferred keys/)
  assert.match(all.stdout, /== lucide: \d+ of \d+ preferred keys/)
})

// ---------------------------------------------------------------------------
// The pack's first pick for an intent is the answer to it; former names, synonym terms and tags never outvote it
// ---------------------------------------------------------------------------

/**
 * The one explicit exception: a key that is itself the name of an icon of the pack (as one hyphenated or one closed word, the two spellings the
 * engine reads as a name) is a request for that icon, whatever the pack prefers for the word: "document" is the document icon, not document-text.
 */
const namedIconOf = (pack, key) => {
  const kebab = key.replace(/ /g, '-')
  if (pack.byName.has(kebab)) return kebab // the whole key is an icon name (typed with hyphens or spaces): that icon, whatever the pack prefers for the word
  // the closed spelling ("check list" for checklist): read as a name only when every unit of the key spells part of one; a stop word never does, so a key made of one ("like" in a pack
  // without an icon of that name) is a plain intent. A key that IS an icon name (Solar "like") was handled above and its preferred list starts with it (lint-search flags the keys that do not)
  const spelled = lib.parseQuery(key, [pack]).units.every((u) => u.kebab)
  return spelled ? pack.icons.find((i) => i.name === kebab || i.name.replace(/-/g, '') === key.replace(/ /g, ''))?.name : undefined
}

test('search: for every pack and every intent key with a preferred list, the key finds the first preferred icon first (unless the key is an icon name)', (t) => {
  // the explicit exceptions: an icon whose name is a common intent but whose drawing is something else (misleading.json): its key finds the icon of the common meaning first
  const misleading = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'misleading.json'), 'utf8'))
  for (const pack of lib.loadPacks()) {
    const preferred = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'preferred', `${pack.id}.json`), 'utf8'))
    let covered = 0
    let named = 0
    const wrong = []
    for (const [key, list] of Object.entries(preferred)) {
      if (key.startsWith('_') || list.length === 0) continue
      covered += 1
      const exact = namedIconOf(pack, key)
      if (exact) named += 1
      // an icon named like its key is the answer, unless it is listed as misleading: then the list's first pick (one of its `use` icons) is
      const exception = exact ? misleading[pack.id]?.[exact] : undefined
      // (a misleading icon whose pack has no icon of the usual meaning, `use` empty: the icon itself is the only answer the key has)
      if (exception) assert.ok(exception.use.length ? exception.use.includes(list[0]) : list[0] === exact, `${pack.id}: "${key}" is the misleading icon "${exact}": its list must start with ${exception.use.length ? exception.use : exact}`)
      const want = exception ? list[0] : exact ?? list[0]
      const got = lib.searchWithConfidence(key, { packs: lib.loadPacks(), pack: pack.id, limit: 3 }).results[0]?.name
      if (got !== want) wrong.push(`${key}: wanted ${want}, got ${got}`)
    }
    assert.deepEqual(wrong, [], `${pack.id}: ${wrong.length} intent key(s) do not find their first pick`)
    assert.ok(covered >= 1000, `${pack.id}: the guard covers ${covered} keys`)
    t.diagnostic(`${pack.id}: ${covered} keys checked, ${named} of them are icon names`)
  }
})

test('preferred data (audit C): a key that equals an icon name of the pack lists that icon first in every pack, and lint-search flags the keys that do not', async () => {
  const { lintSearch, formatLintSearch } = await import(pathToFileURL(path.join(ROOT, 'tools', 'emit', 'skill', 'lint-search.mjs')).href)
  // the check itself: a fake pack with an icon named like a key whose list starts with another icon
  const fakeDir = scratch('lint-named-')
  const preferredDir = path.join(fakeDir, 'preferred')
  const glossaryDir = path.join(fakeDir, 'glossary')
  fs.mkdirSync(preferredDir)
  fs.mkdirSync(glossaryDir)
  fs.writeFileSync(path.join(preferredDir, 'fake.json'), JSON.stringify({ like: ['heart', 'like'], 'check list': ['list'], heart: ['heart'], 'thumbs up': ['like'], house: [] }))
  fs.writeFileSync(path.join(glossaryDir, 'fake.vi.json'), JSON.stringify({}))
  const fake = { id: 'fake', names: ['heart', 'like', 'checklist', 'house'] }
  const [res] = lintSearch([fake], { preferredDir, glossaryDir })
  assert.deepEqual(res.named, [
    { key: 'check list', icon: 'checklist', preferred: ['list'] }, // the closed spelling of the name counts
    { key: 'house', icon: 'house', preferred: [] }, // "no icon" for a key that is an icon is a contradiction
    { key: 'like', icon: 'like', preferred: ['heart', 'like'] },
  ])
  const text = formatLintSearch([res])
  assert.match(text, /== fake: 3 preferred keys equal an icon name of the pack without listing that icon first ==/)
  assert.match(text, /"like" -> \[heart, like\] {3}\(the icon "like" must come first\)/)
  // the real data: none, for all four packs (Solar "like" is [like, heart])
  const real = lintSearch(packs, { configured: config.packs })
  assert.deepEqual(real.map((r) => [r.pack, r.named.length]), config.packs.map((id) => [id, 0]))
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'preferred', 'solar.json'), 'utf8')).like, ['like', 'heart'])
  assert.equal(lib.searchWithConfidence('like', { pack: 'solar' }).results[0].name, 'like')
  const out = runAll(['lint-search'], { cli: path.join(ROOT, 'tools', 'cli.mjs') })
  assert.equal(out.code, 0)
  for (const id of config.packs) assert.match(out.out, new RegExp(`== ${id}: 0 preferred keys equal an icon name of the pack without listing that icon first ==`))
  fs.rmSync(fakeDir, { recursive: true, force: true })
})

// ---------------------------------------------------------------------------------------------
// Sentences: the frame around the word "icon" is not content; an action beats its object; a negation picks the crossed-out variant; a split Vietnamese verb is one verb.
// Every rule is general (tables in the engine), checked here on all four packs; the audits' own sentences are the cases.
// ---------------------------------------------------------------------------------------------
const topOf = (q, pack) => lib.searchWithConfidence(q, { packs: lib.loadPacks(), pack, limit: 6 })
const SENTENCES = [
  // frame words: "tìm", "give me an icon for", "what icon should I use for", "need something that represents", "thể hiện", "nút", "màn hình"
  ['tìm icon cho màn hình bản đồ, đánh dấu vị trí', { phosphor: ['map-pin'], lucide: ['map-pin'], heroicons: ['map-pin'], solar: ['map-point'], tabler: ['map-pin'], bootstrap: ['geo-alt', 'pin-map'], material: ['map', 'location-on', 'pin-drop'] }],
  ['give me an icon for toggling the password visibility', { phosphor: ['eye'], lucide: ['eye'], heroicons: ['eye'], solar: ['eye'], tabler: ['eye', 'eye-off'], bootstrap: ['eye', 'eye-slash'], material: ['visibility', 'visibility-off'] }],
  ['toggle password visibility', { phosphor: ['eye'], lucide: ['eye'], heroicons: ['eye'], solar: ['eye'], tabler: ['eye', 'eye-off'], bootstrap: ['eye', 'eye-slash'], material: ['visibility', 'visibility-off'] }],
  // the action beats its object; an icon that combines both wins
  ['what icon should I use for uploading a file to the cloud', { phosphor: ['cloud-arrow-up', 'file-arrow-up'], lucide: ['cloud-upload', 'file-up'], heroicons: ['cloud-arrow-up', 'document-arrow-up'], solar: ['cloud-upload', 'file-send'], tabler: ['file-upload', 'cloud-upload', 'cloud-up'], bootstrap: ['cloud-arrow-up', 'cloud-upload', 'file-earmark-arrow-up'], material: ['cloud-upload', 'upload-file'] }],
  ['downloading a file from the cloud', { phosphor: ['file-arrow-down', 'cloud-arrow-down'], lucide: ['cloud-download', 'file-down'], heroicons: ['cloud-arrow-down', 'document-arrow-down'], solar: ['file-download', 'cloud-download'], tabler: ['file-download', 'cloud-download', 'cloud-down', 'download'], bootstrap: ['cloud-arrow-down', 'cloud-download', 'file-arrow-down', 'file-earmark-arrow-down'], material: ['cloud-download', 'file-download', 'downloading', 'download'] }],
  ['need something that represents sending a message', { phosphor: ['paper-plane-tilt'], lucide: ['send'], heroicons: ['paper-airplane'], solar: ['plane', 'send-square'], tabler: ['send'], bootstrap: ['send'], material: ['send'] }],
  ['sending a message', { phosphor: ['paper-plane-tilt'], lucide: ['send'], heroicons: ['paper-airplane'], solar: ['plane', 'send-square'], tabler: ['send'], bootstrap: ['send'], material: ['send'] }],
  ['tôi cần icon cho nút lưu tài liệu', { phosphor: ['floppy-disk'], lucide: ['save'], heroicons: ['arrow-down-on-square'], solar: ['diskette'], tabler: ['device-floppy'], bootstrap: ['floppy', 'floppy2'], material: ['save', 'file-save'] }],
  // negation: the crossed-out variant of the thing
  ['an icon to indicate there is no internet connection', { phosphor: ['wifi-slash', 'wifi-x'], lucide: ['wifi-off'], heroicons: ['signal-slash'], solar: ['cloud-off', 'wi-fi-off'], tabler: ['wifi-off', 'cloud-off'], bootstrap: ['wifi-off', 'cloud-slash'], material: ['wifi-off', 'signal-wifi-off'] }],
  ['without sound', { phosphor: ['speaker-slash', 'speaker-x'], lucide: ['volume-off', 'volume-x'], heroicons: ['speaker-x-mark'], solar: ['volume-off'], tabler: ['volume-off'], bootstrap: ['volume-mute', 'volume-off'], material: ['volume-off'] }],
  ['không có thông báo mới', { phosphor: ['bell-slash'], lucide: ['bell-off'], heroicons: ['bell-slash'], solar: ['bell-off'], tabler: ['bell-off'], bootstrap: ['bell-slash'], material: ['notifications-off'] }],
  ['icon thể hiện không có kết nối mạng', { phosphor: ['wifi-x', 'wifi-slash'], lucide: ['wifi-off'], heroicons: ['wifi', 'signal-slash'], solar: ['wi-fi-off'], tabler: ['wifi-off'], bootstrap: ['wifi-off'], material: ['wifi-off', 'signal-wifi-off'] }],
  ['show a warning when the battery is low', { phosphor: ['battery-low'], lucide: ['battery-low'], heroicons: ['battery-0'], solar: ['battery-low'], tabler: ['battery-exclamation'], bootstrap: ['battery-low'], material: ['battery-low', 'battery-alert'] }],
  // Vietnamese verbs split around their object
  ['icon thể hiện tải tệp xuống máy', { phosphor: ['file-arrow-down', 'download'], lucide: ['file-down', 'download'], heroicons: ['document-arrow-down', 'arrow-down-tray'], solar: ['file-download', 'download'], tabler: ['file-download', 'download'], bootstrap: ['file-arrow-down', 'download', 'file-earmark-arrow-down', 'box-arrow-in-down'], material: ['download', 'file-download'] }],
  ['tải tài liệu lên đám mây', { phosphor: ['cloud-arrow-up'], lucide: ['cloud-upload'], heroicons: ['cloud-arrow-up'], solar: ['cloud-upload'], tabler: ['cloud-up', 'cloud-upload'], bootstrap: ['cloud-arrow-up', 'cloud-upload'], material: ['cloud-upload'] }],
  ['tắt thông báo đi', { phosphor: ['bell-slash'], lucide: ['bell-off'], heroicons: ['bell-slash'], solar: ['bell-off'], tabler: ['bell-off'], bootstrap: ['bell-slash'], material: ['notifications-off'] }],
  ['đăng bài viết lên trang cá nhân', { phosphor: ['upload-simple'], lucide: ['upload'], heroicons: ['arrow-up-tray'], solar: ['upload'], tabler: ['upload', 'user-up'], bootstrap: ['upload', 'person-up', 'box-arrow-up'], material: ['upload', 'publish'] }],
]

test('search sentences: frame words, action over object, negation and split Vietnamese verbs, on all four packs', () => {
  const fails = []
  for (const [q, byPack] of SENTENCES) {
    for (const pack of lib.loadPacks()) {
      const r = topOf(q, pack.id)
      if (!byPack[pack.id].includes(r.results[0]?.name)) fails.push(`${pack.id}: "${q}" -> ${r.results.slice(0, 3).map((x) => x.name)} (${r.confidence}); wanted ${byPack[pack.id]}`)
    }
  }
  assert.deepEqual(fails, [])
})

test('search sentences: a frame word is still content when it is the whole query, and a frame is never dropped down to nothing', () => {
  const search = { phosphor: 'magnifying-glass', lucide: 'search', heroicons: 'magnifying-glass', solar: 'magnifier', tabler: 'search', bootstrap: 'search', material: 'search' }
  for (const pack of lib.loadPacks()) {
    for (const q of ['tìm kiếm', 'find', 'tìm']) assert.equal(topOf(q, pack.id).results[0].name, search[pack.id], `${pack.id}: ${q}`)
    // "tìm" is the verb of a request only next to the word icon: "icon tìm" and "nút tìm" ask for the search glyph
    assert.equal(topOf('icon tìm kiếm', pack.id).results[0].name, search[pack.id])
    assert.equal(topOf('tìm kiếm bạn bè', pack.id).results[0].name === search[pack.id] || topOf('tìm kiếm bạn bè', pack.id).results.some((r) => /user|users|friend|person|group/.test(r.name)), true, `${pack.id}: tìm kiếm bạn bè`)
    // a query made only of a frame still answers (the frame stays as typed)
    assert.ok(topOf('tìm icon', pack.id).results.length > 0, `${pack.id}: tìm icon`)
  }
  // the frame words themselves are STOP / FUNC words: "button" and "screen" alone are not erased from the engine
  assert.equal(topOf('screen', 'lucide').results.length > 0, true)
  // a frame in front of a brand request does not hide it
  assert.equal(topOf('give me an icon for the github logo', 'phosphor').results[0].name, 'github-logo')
})

test('search sentences: an answer that covers only the object noun of an action, or ignores a negation, is never "high"', () => {
  for (const pack of lib.loadPacks()) {
    // the action's icon answers the sentence but not the document: not "high"
    // (unless the pack has an icon that carries both the action and the document, Material `file-save`: then it IS the answer)
    const saved = topOf('tôi cần icon cho nút lưu tài liệu', pack.id)
    assert.ok(saved.confidence !== 'high' || (/save/.test(saved.results[0].name) && /file|document|draft|article/.test(saved.results[0].name)), `${pack.id}: save the document`)
  }
  // a negation answered by the plain icon (Heroicons has no crossed-out wifi): the "without" is ignored, so never "high"; the packs that have the variant answer it with high confidence
  const plain = lib.searchWithConfidence('without wifi', { pack: 'heroicons' })
  assert.equal(plain.results[0].name, 'wifi')
  // (round 6: the plain icon of a pack that has no crossed-out variant says the opposite of the request, so the answer is "low", not "medium")
  assert.equal(plain.confidence, 'low')
  assert.equal(topOf('without wifi', 'phosphor').results[0].name, 'wifi-slash')
  assert.equal(topOf('without wifi', 'phosphor').confidence, 'high')
  assert.equal(topOf('không có thông báo mới', 'phosphor').confidence, 'high')
  // the action beats its object only inside a sentence: the short queries keep their old answers
  assert.equal(topOf('download file', 'solar').results[0].name, 'file-download')
  assert.equal(topOf('upload', 'phosphor').results[0].name, 'upload')
})

test('search sentences: split verbs and past forms (a saved post is a state, not the save control)', () => {
  const l = (q) => lib.searchWithConfidence(q, { pack: 'lucide', limit: 5 }).results.map((r) => r.name)
  assert.equal(l('tải ảnh lên trang cá nhân')[0], 'image-up')
  assert.equal(l('đánh dấu bài viết đã lưu')[0], 'bookmark')
  // "đang tải lên" is a phrase the tables know: read as typed, not as a split "tải ... lên"
  assert.equal(lib.searchWithConfidence('đang tải lên', { pack: 'lucide' }).confidence, 'high')
  // the English -ing / -ed forms of a control's verb are that verb
  for (const [q, pack, name] of [['sending a message', 'lucide', 'send'], ['deleting an item from the cart', 'phosphor', 'trash'], ['uploading a photo', 'lucide', 'image-up']]) assert.equal(lib.searchWithConfidence(q, { pack }).results[0].name, name, q)
})

test('search: a former name is no evidence against the pack\'s first pick ("edit", "train"), but still finds its icon where the pack lists nothing', () => {
  const top = (q, pack) => lib.searchWithConfidence(q, { pack }).results[0]?.name
  assert.equal(top('edit', 'lucide'), 'pencil')
  assert.equal(top('train', 'lucide'), 'train-front')
  // without a preferred list for the whole query the former name still answers: Heroicons v1 names that are no intent key
  for (const pack of lib.loadPacks()) {
    const preferred = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'preferred', `${pack.id}.json`), 'utf8'))
    for (const icon of pack.icons) {
      for (const old of icon.formerNames) {
        const key = old.replace(/-/g, ' ')
        if (preferred[key]?.length || namedIconOf(pack, key)) continue
        const r = lib.searchWithConfidence(key, { pack: pack.id, limit: 8 })
        assert.ok(r.results.some((x) => x.name === icon.name), `${pack.id}: former name "${old}" no longer finds ${icon.name}`)
      }
    }
  }
})

test('heroicons search: the v1 names that were not first now are (volume off, user remove, save as, chat, globe)', () => {
  const top = (q) => lib.searchWithConfidence(q, { pack: 'heroicons' }).results[0]?.name
  assert.equal(top('volume off'), 'speaker-x-mark')
  assert.equal(top('user remove'), 'user-minus')
  assert.equal(top('save as'), 'arrow-down-on-square-stack')
  assert.equal(top('chat'), 'chat-bubble-oval-left-ellipsis')
  assert.equal(top('globe'), 'globe-americas')
  // the same intents exist in the other packs and find their icon there too
  assert.equal(lib.searchWithConfidence('user remove', { pack: 'lucide' }).results[0].name, 'user-minus')
  assert.equal(lib.searchWithConfidence('user remove', { pack: 'solar' }).results[0].name, 'user-minus')
  assert.equal(lib.searchWithConfidence('volume off', { pack: 'solar' }).results[0].name, 'volume-off')
  assert.equal(lib.searchWithConfidence('save as', { pack: 'lucide' }).results[0].name, 'save')
})

test('search: a closed compound finds the hyphenated name and the other way round, with the confidence of a name match', () => {
  for (const [q, pack, name] of [['lightbulb', 'heroicons', 'light-bulb'], ['lightbulb', 'heroicons', 'light-bulb'], ['videocamera', 'heroicons', 'video-camera'], ['paintbrush', 'heroicons', 'paint-brush'], ['video camera', 'solar', 'videocamera'], ['check list', 'solar', 'checklist'], ['book mark', 'lucide', 'bookmark'], ['a video camera icon for calls', 'solar', 'videocamera']]) {
    const r = lib.searchWithConfidence(q, { pack })
    assert.equal(r.results[0].name, name, `${pack}: ${q}`)
    assert.deepEqual(r.unmatched, [], `${pack}: ${q} has no missing concept`)
    assert.ok(r.confident, `${pack}: ${q} is confident`)
  }
  assert.equal(lib.searchWithConfidence('lightbulb', { pack: 'heroicons' }).confidence, 'high')
  assert.equal(lib.searchWithConfidence('video camera', { pack: 'solar' }).confidence, 'high')
  // two words that are not the name of anything stay two words
  assert.deepEqual(lib.searchWithConfidence('xyzzy bulb', { pack: 'heroicons' }).unmatched, ['xyzzy'])
})

test('search: ordinary function words (Vietnamese "hoặc", "và", "để", "cho", "của", "trong", "dùng", "gì"; English "because", "just") are never missing concepts', () => {
  const base = lib.searchWithConfidence('mật khẩu', { pack: 'heroicons' })
  for (const word of ['hoặc', 'và', 'để', 'cho', 'của', 'trong', 'dùng', 'gì', 'nếu', 'because', 'just', 'very']) {
    const r = lib.searchWithConfidence(`mật khẩu ${word}`, { pack: 'heroicons' })
    assert.deepEqual(r.unmatched, [], word)
    assert.equal(r.results[0].name, base.results[0].name, word)
    assert.equal(r.confidence, base.confidence, `"${word}" does not lower the confidence`)
  }
  for (const pack of config.packs) {
    const r = lib.searchWithConfidence('icon để hiện hoặc ẩn mật khẩu', { pack })
    assert.deepEqual(r.unmatched, [], pack)
    assert.equal(r.confidence, 'high', pack)
  }
  // a stop word that a synonym key also claims is a function word when typed bare in a sentence, and the concept when typed with its diacritics or alone
  assert.notEqual(lib.parseQuery('nút gửi tin nhắn trong khung chat', [lib.loadPacks().find((p) => p.id === 'heroicons')]).units.find((u) => u.text === 'trong')?.minor, false)
  assert.ok(lib.searchWithConfidence('trong', { pack: 'heroicons' }).results.length > 0, 'alone it is still the intent')
})

test('search: a part of the query the pack lists no icon for, and the best result does not cover, makes the answer unconfident ("coffee cup" has no cup in Heroicons)', () => {
  const cup = lib.searchWithConfidence('coffee cup', { pack: 'heroicons' })
  assert.equal(cup.confident, false)
  assert.equal(cup.confidence, 'low')
  assert.deepEqual(cup.unmatched, ['coffee'])
  assert.match(cup.message, /no concept for "coffee"/)
  // the half that is covered still answers when it is asked alone; and a pack that has the thing is not affected
  assert.equal(lib.searchWithConfidence('cup', { pack: 'heroicons' }).results[0].name, 'trophy')
  assert.equal(lib.searchWithConfidence('coffee cup', { pack: 'lucide' }).confident, true)
})

test('attribution wording: the licences named in the SKILL text and in `attribution` come from the pack\'s own licence (Heroicons MIT, Lucide ISC/MIT)', async () => {
  const hero = runAll(['attribution', '--pack', 'heroicons']).out
  assert.match(hero, /as for any MIT dependency/)
  assert.doesNotMatch(hero, /ISC/)
  assert.match(runAll(['attribution', '--pack', 'lucide']).out, /as for any ISC\/MIT dependency/)
  const heroOnly = await genSkill({ only: [packs.find((p) => p.id === 'heroicons')], glossaryDir: glossaryOf(['heroicons']) })
  const md = fs.readFileSync(path.join(heroOnly.dir, 'SKILL.md'), 'utf8')
  assert.match(md, /as for any MIT dependency/)
  assert.doesNotMatch(md, /ISC/)
  heroOnly.cleanup()
  const both = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8')
  assert.match(both, /as for any ISC\/MIT(\/Apache 2\.0)? dependency/, 'Lucide and Heroicons together: both licences, once each (and Material Symbols\' Apache 2.0)')
  assert.doesNotMatch(both, /ISC\/MIT\/MIT|MIT\/ISC\/MIT/)
})

test('cli: a reader that closes the pipe early (| head) ends the command quietly, without an EPIPE stack trace', () => {
  // `list` prints thousands of lines, far more than a pipe buffer, so the writer is still writing when head exits.
  const r = spawnSync('/bin/sh', ['-c', `"${process.execPath}" "${CLI}" list --pack lucide 2>"$0" | head -n 2`, path.join(SCRATCH, `icons-epipe-${process.pid}.err`)], { encoding: 'utf8' })
  const errFile = path.join(SCRATCH, `icons-epipe-${process.pid}.err`)
  const stderr = fs.readFileSync(errFile, 'utf8')
  fs.rmSync(errFile)
  assert.equal(r.stdout.trim().split('\n').length, 2)
  assert.equal(stderr, '', `the CLI wrote to stderr:\n${stderr}`)
})

// ---------------------------------------------------------------------------------------------
// Round 5 (sentence blind evaluation, 120 queries): status heads, failure words, navigation verbs, social verbs, place words, filler words,
// brand messages, submarine, misleading icon names. Every rule is general (tables in the engine, shared vocabulary, per-pack data); the cases are the evaluation's
// own sentences, checked on every pack they apply to.
// ---------------------------------------------------------------------------------------------
const R5 = (q, pack, limit = 6) => lib.searchWithConfidence(q, { packs: lib.loadPacks(), pack, limit })
const checkTable = (label, table) => {
  const fails = []
  for (const [q, byPack] of table) {
    for (const [pack, accepted] of Object.entries(byPack)) {
      const r = R5(q, pack)
      if (!accepted.includes(r.results[0]?.name)) fails.push(`${pack}: "${q}" -> ${r.results.slice(0, 3).map((x) => x.name)} (${r.confidence}); wanted ${accepted}`)
    }
  }
  assert.deepEqual(fails, [], label)
}
const CHECK = { solar: ['check-circle', 'check'], lucide: ['circle-check', 'check'], heroicons: ['check-circle', 'check'], phosphor: ['check-circle', 'check'], tabler: ['circle-check', 'check'] }
const WARN = { solar: ['danger-triangle', 'danger-circle'], lucide: ['triangle-exclamation-point', 'circle-exclamation-point'], heroicons: ['exclamation-triangle'], phosphor: ['warning', 'warning-circle'], tabler: ['alert-triangle', 'alert-circle'] }

test('round 5 / 1: a status head (success, error, warning, info) outranks the nouns of the thing it is about, the frame noun and the subordinate clause', () => {
  checkTable('status sentences', [
    // "message" is the frame, "after the payment goes through" the circumstance: the pack's success icon, or an object variant that carries the check mark
    ['success message after the payment goes through', { solar: [...CHECK.solar, 'bill-check', 'banknote-check'], lucide: [...CHECK.lucide, 'credit-card-check', 'banknote-check'], heroicons: CHECK.heroicons, phosphor: CHECK.phosphor, tabler: ['circle-check', 'check', 'cash-banknote-check'] }],
    ['success checkmark after the order is placed', { solar: CHECK.solar, lucide: CHECK.lucide, heroicons: CHECK.heroicons, phosphor: CHECK.phosphor, tabler: ['check', 'circle-check'] }],
    ['thông báo thành công khi lưu xong', { solar: CHECK.solar, lucide: [...CHECK.lucide, 'save-check'], heroicons: CHECK.heroicons, phosphor: CHECK.phosphor, tabler: ['circle-check', 'check'] }],
    ['thông báo thanh toán thành công', { solar: [...CHECK.solar, 'bill-check', 'banknote-check'], lucide: [...CHECK.lucide, 'credit-card-check', 'banknote-check'], heroicons: CHECK.heroicons, phosphor: CHECK.phosphor, tabler: ['cash-banknote-check', 'circle-check', 'check'] }],
    // the action inside the clause ("trước khi xóa") is context: the warning is what is asked for
    ['cảnh báo trước khi xóa tài khoản', WARN],
    ['show a warning banner when the storage is almost full', WARN],
    ['warning when the form has unsaved changes', WARN],
    // "bên cạnh tiêu đề" is a place
    ['icon thông tin bên cạnh tiêu đề', { solar: ['info-circle', 'info-square'], lucide: ['info'], heroicons: ['information-circle'], phosphor: ['info'], tabler: ['info-circle'] }],
    // "message" next to a status word is the frame, not the chat bubble
    ['error message', { solar: ['danger-circle', 'danger-triangle', 'close-circle'], lucide: ['circle-exclamation-point', 'triangle-exclamation-point', 'circle-x'], heroicons: ['x-circle', 'exclamation-circle'], phosphor: ['x-circle', 'warning-circle', 'warning'], tabler: ['alert-circle', 'alert-triangle', 'circle-x'] }],
  ])
  // the intent keys the status and the social families name keep a list in every pack: the pack's first pick is the answer
  for (const pack of lib.loadPacks()) {
    const pref = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'preferred', `${pack.id}.json`), 'utf8'))
    for (const key of ['success', 'thanh cong', 'error', 'loi', 'warning', 'canh bao', 'info', 'thong tin', 'loading', 'empty', 'like', 'thich', 'follow', 'theo doi', 'comment', 'binh luan', 'reply', 'tra loi', 'bookmark', 'rate', 'danh gia', 'bao cao', 'mute']) {
      assert.ok((pref[key] ?? []).length > 0, `${pack.id}: "${key}" keeps a list (the engine's status / action tables name it)`)
    }
  }
  // the object-and-status variants of a 3-word request keep their place (existing behaviour: "file upload failed" is the file with the x)
  assert.equal(R5('file upload failed', 'solar').results[0].name, 'file-x')
  assert.equal(R5('file upload failed', 'lucide').results[0].name, 'file-x')
  // a notice alone is still the notification bell
  for (const [pack, bell] of [['solar', 'bell'], ['lucide', 'bell'], ['heroicons', 'bell'], ['phosphor', 'bell']]) assert.ok(R5('thông báo', pack).results.slice(0, 2).some((r) => r.name === bell || r.name.startsWith('bell')), `${pack}: "thông báo" stays the bell`)
  // the clause that states the thing's own state still names the icon (battery-low), a warning around it does not replace it
  assert.equal(R5('show a warning when the battery is low', 'lucide').results[0].name, 'battery-low')
})

const FAIL_NEG_TOKENS = ['off', 'slash', 'none']
const FAIL_MARK_TOKENS = ['x', 'close', 'warning', 'exclamation', 'alert', 'error', 'danger', 'corrupted', 'cross', 'fail', 'failed']
const crossedOutNoMark = (name) => { const t = name.split('-'); return t.some((x) => FAIL_NEG_TOKENS.includes(x)) && !t.some((x) => FAIL_MARK_TOKENS.includes(x)) }

test('round 5 / 2: a failure word is not a negation: the error icon or the x / alert variant, never an -off / -slash / -none icon, and never "high" through that path', () => {
  // the data: no failure intent lists a crossed-out icon (Lucide "upload failed" used to list cloud-off, which means offline)
  const synonyms = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'synonyms.json'), 'utf8'))
  const failureKey = /\b(fail|failed|fails|failure|error|errors|wrong|invalid|incorrect|denied|rejected|declined|refused|unsuccessful|loi|that bai|sai|tu choi|bi loi)\b/
  let audited = 0
  for (const pack of lib.loadPacks()) {
    const pref = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'preferred', `${pack.id}.json`), 'utf8'))
    for (const key of Object.keys(synonyms).filter((k) => !k.startsWith('_') && failureKey.test(k))) {
      audited += 1
      assert.deepEqual((pref[key] ?? []).filter(crossedOutNoMark), [], `${pack.id}: failure intent "${key}" lists a crossed-out icon`)
    }
  }
  assert.ok(audited >= 160, `${audited} failure intents audited`)
  // the evaluation's own query, on every pack
  for (const pack of lib.loadPacks()) {
    const r = R5('error state when the upload fails', pack.id)
    assert.equal(crossedOutNoMark(r.results[0].name), false, `${pack.id}: ${r.results[0].name}`)
    assert.ok(r.confidence !== 'high' || !crossedOutNoMark(r.results[0].name))
  }
  assert.equal(R5('upload failed', 'lucide').results[0].name, 'cloud-exclamation-point')
  // Solar's cloud-x is the cloud-upload drawing with a small cross (a failed cloud operation), not a weather glyph: it leads for the cloud intents (upload, sync, backup, cloud) and is never first for a download
  assert.equal(R5('upload failed', 'solar').results[0].name, 'cloud-x')
  assert.equal(R5('upload success', 'solar').results[0].name, 'cloud-check')
  for (const q of ['sync failed', 'backup failed', 'cloud error']) assert.ok(R5(q, 'solar').results.slice(0, 2).some((r) => r.name === 'cloud-x'), q)
  assert.equal(R5('download failed', 'solar').results[0].name, 'danger-circle')
  // the engine guard: whatever a failure word reaches, a crossed-out icon without an error mark never leads with "high" and is lifted out of the first place by the error icon
  const objects = ['camera', 'image', 'mail', 'bell', 'video', 'phone', 'microphone', 'keyboard', 'server', 'calendar', 'wifi', 'cloud', 'sync', 'save', 'speaker', 'globe']
  const bad = []
  for (const pack of lib.loadPacks()) {
    for (const o of objects) {
      for (const q of [`${o} failed`, `${o} error`, `${o} fails to load`, `lỗi ${o}`]) {
        const r = R5(q, pack.id)
        const top = r.results[0]?.name
        if (top && crossedOutNoMark(top) && r.confidence === 'high') bad.push(`${pack.id}: "${q}" -> ${top} (high)`)
      }
    }
  }
  assert.deepEqual(bad, [])
})

test('round 5 / 3: "open / go to / mở" followed by a destination the tables know: the destination is the answer, the verb only counts when nothing else matches', () => {
  const SETTINGS = { solar: ['settings', 'settings-minimalistic'], lucide: ['settings', 'settings-2', 'cog'], heroicons: ['cog-6-tooth', 'cog-8-tooth', 'cog'], phosphor: ['gear', 'gear-six'], tabler: ['settings', 'adjustments-horizontal'] }
  checkTable('navigation', [
    ['mở cài đặt ứng dụng', SETTINGS],
    ['go to settings', SETTINGS],
    ['open the settings page', SETTINGS],
    ['vào cài đặt', SETTINGS],
    ['mở trang cài đặt tài khoản', { solar: ['settings', 'user-cog'], lucide: ['settings', 'user-cog'], heroicons: ['cog-6-tooth', 'cog-8-tooth', 'cog'], phosphor: ['gear', 'user-gear', 'user-circle-gear'], tabler: ['settings', 'user-cog'] }],
    ['mở giỏ hàng', { solar: ['cart', 'cart-large'], lucide: ['shopping-cart'], heroicons: ['shopping-cart'], phosphor: ['shopping-cart', 'shopping-cart-simple'], tabler: ['shopping-cart'] }],
  ])
  // "cài đặt" alone is right at high on every pack, and the verb alone is still a (weak) query of its own
  for (const pack of lib.loadPacks()) {
    assert.equal(R5('cài đặt', pack.id).confidence, 'high', pack.id)
    assert.equal(R5('mở', pack.id).confident, false, `${pack.id}: "mở" alone`)
  }
  // an opened thing is still an opened thing
  assert.equal(R5('mở khóa', 'lucide').results[0].name, 'lock-open')
  assert.equal(R5('open folder', 'solar').results[0].name, 'folder')
  assert.ok(R5('mở thư mục', 'phosphor').results[0].name.startsWith('folder'))
})

test('round 5 / 4: the social verbs (like, follow, comment, reply, bookmark, rate, report, block, pin) beat the object they act on', () => {
  checkTable('social verbs', [
    ['nút thích bài viết', { solar: ['heart', 'like'], lucide: ['heart', 'thumbs-up'], heroicons: ['heart', 'hand-thumb-up'], phosphor: ['heart', 'thumbs-up'], tabler: ['heart', 'thumb-up'] }],
    ['nút thích bài viết trên mạng xã hội', { solar: ['heart', 'like'], lucide: ['heart', 'thumbs-up'], heroicons: ['heart', 'hand-thumb-up'], phosphor: ['heart', 'thumbs-up'], tabler: ['heart', 'thumb-up'] }],
    ['to like a post', { solar: ['like', 'heart'], lucide: ['heart', 'thumbs-up'], heroicons: ['heart', 'hand-thumb-up'], phosphor: ['heart', 'thumbs-up'], tabler: ['heart', 'thumb-up'] }],
    ['follow button on the profile page', { solar: ['user-plus'], lucide: ['user-plus'], heroicons: ['user-plus'], phosphor: ['user-plus'], tabler: ['user-plus'] }],
    ['bình luận bài viết', { solar: ['chat-round-line', 'chat-square'], lucide: ['message-circle-more', 'message-square'], heroicons: ['chat-bubble-left'], phosphor: ['chat-circle-dots', 'chat'], tabler: ['message-dots', 'message', 'message-circle'] }],
    ['reply to a message', { solar: ['reply'], lucide: ['reply'], heroicons: ['arrow-uturn-left'], phosphor: ['arrow-bend-up-left'], tabler: ['arrow-back-up', 'message-reply'] }],
    ['báo cáo bài viết', { solar: ['flag'], lucide: ['flag'], heroicons: ['flag'], phosphor: ['flag'], tabler: ['flag'] }],
    ['bookmark this article', { solar: ['bookmark'], lucide: ['bookmark'], heroicons: ['bookmark'], phosphor: ['bookmark'], tabler: ['bookmark'] }],
    ['chặn người dùng', { solar: ['user-block', 'forbidden-circle'], lucide: ['ban', 'user-x'], heroicons: ['no-symbol'], phosphor: ['prohibit', 'user-minus'], tabler: ['ban', 'user-x'] }],
    ['rate the product', { solar: ['star'], lucide: ['star'], heroicons: ['star'], phosphor: ['star'], tabler: ['star'] }],
    ['pin the message', { solar: ['pin'], lucide: ['pin'], phosphor: ['push-pin'], tabler: ['pin'] }],
  ])
  // a verb that is also a noun stays the noun where it is one
  for (const pack of lib.loadPacks()) {
    const names = R5('download the monthly report', pack.id).results.map((r) => r.name)
    assert.ok(/download|arrow-down/.test(names[0]), `${pack.id}: "download the monthly report" is a download (${names[0]})`)
  }
  assert.equal(R5('pie chart report', 'solar').results[0].name, 'pie-chart')
  // the English word "like" is the verb only next to a control word
  assert.ok(R5('something like a heart', 'lucide').results.slice(0, 3).some((r) => r.name === 'heart'))
})

test('round 5 / 5: the words after "on / in / trong / trên / của" are a place: they never outrank the head, never form the combined icon, and a Vietnamese diacritic slip does not swallow the phrase', () => {
  checkTable('place words', [
    ['more options menu on a list row', { solar: ['menu-dots-vertical', 'menu-dots'], lucide: ['ellipsis', 'ellipsis-vertical'], heroicons: ['ellipsis-horizontal', 'ellipsis-vertical'], phosphor: ['dots-three', 'dots-three-vertical'], tabler: ['dots', 'dots-vertical'] }],
    ['tìm kiếm trong danh sách liên hệ', { solar: ['magnifier'], lucide: ['search'], heroicons: ['magnifying-glass'], phosphor: ['magnifying-glass'], tabler: ['search'] }],
    ['icon báo mất kết nối mạng', { solar: ['wi-fi-off', 'wi-fi-x'], lucide: ['wifi-off'], heroicons: ['signal-slash', 'wifi'], phosphor: ['wifi-x', 'wifi-slash', 'globe-x', 'network-slash'], tabler: ['wifi-off', 'network-off'] }],
    ['mất kết nối mạng', { solar: ['wi-fi-off', 'wi-fi-x'], lucide: ['wifi-off'], heroicons: ['signal-slash'], phosphor: ['wifi-x', 'wifi-slash', 'globe-x', 'network-slash'], tabler: ['network-off', 'wifi-off'] }],
  ])
  // "mất" typed with diacritics is not the English "mat": no yoga-mat among the answers, and "báo mất" is not "bảo mật" (security)
  for (const pack of lib.loadPacks()) {
    for (const q of ['mất kết nối mạng', 'icon báo mất kết nối mạng']) assert.ok(!R5(q, pack.id).results.some((r) => /mat$|^mat/.test(r.name) && r.name.includes('yoga')), `${pack.id}: ${q}`)
  }
  assert.ok(!R5('icon báo mất kết nối mạng', 'solar').results.some((r) => r.name === 'shield' || r.name === 'lock'))
  // the combined icon is for the object, not for the place: searching IN the contact list is the search glyph, not mail-search
  for (const pack of ['solar', 'lucide', 'heroicons', 'phosphor']) assert.ok(!/(mail|contact|user|envelope)/.test(R5('tìm kiếm trong danh sách liên hệ', pack).results[0].name), pack)
})

test('round 5 / 6: a right answer is not flagged "no concept" because of a filler word, a modifier or a place noun; a real gap still is', () => {
  const cases = [
    ['I want a three dots button for more options on each card', ['solar', 'lucide', 'heroicons', 'phosphor']],
    ['show a warning banner when the storage is almost full', ['solar', 'lucide', 'heroicons', 'phosphor']],
    ['nút đóng ở góc trên của popup', ['solar', 'lucide', 'heroicons', 'phosphor']],
    ['icon for downloading the monthly report', ['heroicons', 'lucide', 'phosphor', 'solar']],
    ['notifications turned off indicator', ['phosphor', 'solar', 'heroicons', 'lucide']],
    ['menu điều hướng chính', ['phosphor', 'solar', 'heroicons', 'lucide']],
  ]
  const low = []
  for (const [q, packIds] of cases) for (const id of packIds) if (!R5(q, id).confident) low.push(`${id}: ${q}`)
  assert.deepEqual(low, [])
  // (round 6: an unknown word is never forgiven. "referral" and "unsaved" are not in the shared modifier lists: they are `unmatched`, the answer is not confident, and `ignored` stays empty. The words of the
  // shared lists (monthly, popup, banner, indicator, category, chính) are set aside and reported in `ignored`.)
  for (const id of ['heroicons', 'lucide', 'phosphor', 'solar']) {
    const referral = R5('copy the referral code to clipboard', id)
    assert.deepEqual(referral.ignored, [], id)
    assert.deepEqual(referral.unmatched, ['referral'], id)
    assert.equal(referral.confident, false, id)
  }
  assert.deepEqual(R5('icon for downloading the monthly report', 'solar').ignored, ['monthly'])
  const viaCli = JSON.parse(runAll(['search', 'copy the referral code to clipboard', '--pack', 'heroicons', '--json']).out)
  assert.deepEqual(viaCli.unmatched, ['referral'])
  assert.deepEqual(viaCli.ignored ?? [], [])
  // the head of the request is never forgiven: an unknown object, an unknown animal or a brand is still "no concept"
  for (const [q, ids] of [
    ['icon of a giraffe for the zoo section', ['solar', 'lucide', 'heroicons', 'phosphor']],
    ['icon of a kangaroo for the Australia section', ['solar', 'lucide', 'heroicons', 'phosphor']],
    ['a guitar icon for the music lessons category', ['heroicons']],
    ['icon of a dog for the pet profile', ['heroicons']],
    ['an icon of a sloth for the lazy mode setting', ['phosphor', 'lucide']],
    ['biểu tượng cây đàn violin', ['solar', 'heroicons']],
    ['icon con khủng long cho game', ['solar', 'heroicons']],
  ]) {
    for (const id of ids) assert.equal(R5(q, id).confident, false, `${id}: ${q}`)
  }
  // a word after "for" / "in" is context: unknown there, the head still answers
  assert.equal(R5('close button for the zoo section', 'lucide').confident, true)
  assert.equal(R5('icon of a giraffe', 'lucide').confident, false)
})

test('round 5 / 7: a brand request on a pack without logos says so plainly and names the packs that have them; a pack with logos says it lacks that brand', () => {
  for (const id of ['solar', 'lucide', 'heroicons']) {
    for (const q of ['github logo', 'logo shopee', 'thương hiệu github', 'github brand', 'the Google logo for the continue with Google button']) {
      const r = R5(q, id)
      assert.equal(r.confident, false, `${id}: ${q}`)
      // (a pack with no brand mark at all says so; Solar ships two brand glyphs, figma and file-figma, and says that instead of "no brand logos at all"; before: one glyph, figma)
      if (id === 'solar') assert.match(r.message, /the pack has no such logo: it ships 2 brand glyphs \(figma, file-figma\)/, `${id}: ${q}`)
      else assert.match(r.message, /the pack has no such logo \("\w+" ships no brand logos at all/, `${id}: ${q}`)
      assert.match(r.message, /packs with brand logos: .*phosphor \(78 brand logos\)/, `${id}: ${q}`)
      assert.doesNotMatch(r.message, /no concept for/, `${id}: ${q}: the brand marker decides the message`)
    }
  }
  // Phosphor ships logos: the brand it has is answered, the brand it lacks is "no such logo"
  assert.equal(R5('github logo', 'phosphor').results[0].name, 'github-logo')
  const lack = R5('shopee logo', 'phosphor')
  assert.match(lack.message, /the pack has no such logo: it ships 78 brand logos/)
  // the plural marker and the word "brands" are markers too
  assert.match(R5('github brands', 'lucide').message, /no brand logos at all/)
  // the CLI says it in the text form
  const text = runAll(['search', 'github logo', '--pack', 'heroicons']).out
  assert.match(text, /This is a brand request: the pack has no such logo/)
  assert.match(text, /packs with brand logos: .*phosphor/)
  // without a brand marker the bare name of a brand some pack ships is the same brand request (round 7): the same message, not "no concept for"
  assert.match(R5('github', 'heroicons').message, /the pack has no such logo/)
})

test('round 5 / 8: the unmatched list has each word once; "tàu ngầm" (submarine) is an intent every pack answers, with an explicit empty list where it has none', () => {
  for (const id of ['heroicons', 'solar']) {
    const g = R5('the Google logo for the continue with Google button', id)
    assert.deepEqual(g.unmatched, [...new Set(g.unmatched)], `${id}: unmatched has no repeats`)
    assert.deepEqual(g.unmatched, ['google'], id)
  }
  const apple = R5('logo apple cho nút đăng nhập bằng apple', 'heroicons')
  assert.deepEqual(apple.unmatched, [...new Set(apple.unmatched)])
  assert.deepEqual(JSON.parse(runAll(['search', 'github logo cho nút đăng nhập bằng github', '--pack', 'solar', '--json']).out).unmatched, ['github'])
  // submarine: shared intent, empty in every pack (no pack draws one), so nothing is confident and the underground train is not offered as the answer
  const syn = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'synonyms.json'), 'utf8'))
  for (const key of ['submarine', 'tau ngam']) assert.ok(Object.hasOwn(syn, key), key)
  for (const pack of lib.loadPacks()) {
    const pref = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'preferred', `${pack.id}.json`), 'utf8'))
    // a pack that draws one (Tabler `submarine`) answers it with that icon, confidently
    if (pack.byName.has('submarine')) {
      assert.deepEqual(pref.submarine, ['submarine'], pack.id)
      assert.deepEqual(pref['tau ngam'], ['submarine'], pack.id)
      for (const q of ['tàu ngầm', 'submarine']) assert.equal(R5(q, pack.id).results[0]?.name, 'submarine', `${pack.id}: ${q}`)
      continue
    }
    assert.deepEqual(pref.submarine, [], pack.id)
    assert.deepEqual(pref['tau ngam'], [], pack.id)
    for (const q of ['tàu ngầm', 'biểu tượng tàu ngầm', 'submarine']) {
      const r = R5(q, pack.id)
      assert.equal(r.confident, false, `${pack.id}: ${q}`)
      assert.ok(!['subway', 'train-front-tunnel', 'tram', 'tram-front'].includes(r.results[0]?.name) || r.confidence === 'low', `${pack.id}: ${q} -> ${r.results[0]?.name}`)
      assert.match(r.message, /no concept for/, `${pack.id}: ${q}`)
    }
  }
  // the underground train is still the metro icon where the pack has one
  assert.equal(R5('tàu điện ngầm', 'phosphor').results[0].name, 'subway')
  assert.equal(R5('tàu điện ngầm', 'lucide').results[0].name, 'train-front-tunnel')
  assert.equal(R5('tàu điện ngầm', 'solar').results[0].name, 'tram')
  assert.equal(R5('tàu điện ngầm', 'heroicons').confident, false)
})

test('round 5 / 9: an icon whose name is a common intent but whose drawing means something else (misleading.json) is answered by the icon of the common meaning, the named icon follows with a note', async () => {
  const table = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'misleading.json'), 'utf8'))
  const ambiguousWords = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'emit', 'skill', 'ambiguous.json'), 'utf8'))
  const { loadMisleading } = await import(pathToFileURL(path.join(ROOT, 'tools', 'emit', 'skill', 'misleading.mjs')).href)
  const real = loadMisleading(packs, path.join(ROOT, 'tools', 'emit', 'skill', 'misleading.json'), { configured: config.packs })
  assert.ok(Object.keys(real).length >= 3, 'at least three packs have an entry')
  assert.equal(real.lucide.delete.use[0], 'trash')
  // search: the common meaning first, the named icon right after, with its one-line note
  const d = lib.searchWithConfidence('delete', { packs: lib.loadPacks(), pack: 'lucide', limit: 4 })
  assert.deepEqual(d.results.slice(0, 2).map((r) => r.name), ['trash', 'delete'])
  assert.equal(d.confidence, 'high')
  assert.match(d.results[1].note, /^"delete" draws the backspace key .*For its usual meaning use trash\.$/)
  assert.equal(d.results[0].note, undefined)
  const photo = lib.searchWithConfidence('icon for deleting a photo from the gallery', { packs: lib.loadPacks(), pack: 'lucide', limit: 4 })
  assert.equal(photo.results[0].name, 'trash')
  assert.ok(photo.results.some((r) => r.name === 'delete' && r.note))
  // every entry of the file, on its own pack
  for (const [id, entries] of Object.entries(table)) {
    if (id.startsWith('_')) continue
    for (const [name, info] of Object.entries(entries)) {
      const r = lib.searchWithConfidence(name, { packs: lib.loadPacks(), pack: id, limit: 3 })
      // (an entry with no icon of the common meaning in the pack, `missing`: the named icon is first, with its note, and says the pack has none)
      if (!info.use.length) {
        assert.equal(r.results[0].name, name, `${id}/${name}`)
        assert.match(r.results[0].note, /This pack has no icon for its usual meaning/, `${id}/${name}`)
        assert.equal(r.confidence, 'high', `${id}/${name}`)
        continue
      }
      assert.equal(r.results[0].name, info.use[0], `${id}/${name}`)
      assert.equal(r.results[1].name, name, `${id}/${name} follows directly`)
      // (an entry whose name is also an ambiguous word, `pin`, is an open word: the answer says so and is never high)
      assert.equal(r.confidence, name in ambiguousWords ? 'medium' : 'high', `${id}/${name}`)
    }
  }
  // a query that names the icon of the common meaning is not a query for the misleading one: no forced second place for it
  const unreadAlone = lib.searchWithConfidence('letter-unread', { packs: lib.loadPacks(), pack: 'solar', limit: 4 })
  assert.equal(unreadAlone.results[0].name, 'letter-unread')
  assert.ok(!unreadAlone.results.some((r) => r.name === 'unread' && r.score > 900), 'unread is not lifted to second place by a query that does not name it')
  // the exact name still works everywhere else: get, info and verify; get and info print the note
  const get = runAll(['get', 'delete', '--pack', 'lucide', '--platform', 'react'])
  assert.equal(get.code, 0)
  assert.match(get.out, /note: "delete" draws the backspace key/)
  const getJson = JSON.parse(runAll(['get', 'delete', '--pack', 'lucide', '--platform', 'react', '--json']).out)
  assert.equal(getJson.name, 'delete')
  assert.ok(getJson.notes.some((n) => /backspace key/.test(n)))
  const info = runAll(['info', 'delete', '--pack', 'lucide'])
  assert.match(info.out, /^delete · text · lucide\nnote: "delete" draws the backspace key/)
  const infoJson = JSON.parse(runAll(['info', 'delete', '--pack', 'lucide', '--json']).out)
  assert.deepEqual(infoJson.misleading.use, ['trash'])
  assert.equal(runAll(['verify', 'delete', '--pack', 'lucide']).code, 0)
  // an icon that is not in the file carries no note
  assert.doesNotMatch(runAll(['get', 'trash', '--pack', 'lucide', '--platform', 'react']).out, /draws/)
  assert.equal(JSON.parse(runAll(['info', 'trash', '--pack', 'lucide', '--json']).out).misleading, undefined)
  // the loader refuses a wrong entry, naming the problem
  const bad = (entry, re) => {
    const dir = scratch('misleading-')
    const file = path.join(dir, 'misleading.json')
    fs.writeFileSync(file, JSON.stringify({ lucide: entry }))
    assert.throws(() => loadMisleading(packs, file, { configured: config.packs }), re)
  }
  const lucide = packs.find((p) => p.id === 'lucide')
  void lucide
  bad({ 'no-such-icon': { draws: 'x', use: ['trash'] } }, /"no-such-icon" is not an icon name in pack "lucide"/)
  bad({ delete: { draws: 'x', use: ['no-such-icon'] } }, /use "no-such-icon" is not an icon name/)
  bad({ delete: { draws: 'x', use: ['delete'] } }, /use lists the icon itself/)
  bad({ delete: { draws: '', use: ['trash'] } }, /"draws" must be one line/)
  bad({ delete: { draws: 'x', use: [] } }, /"use" must list/)
  const dir = scratch('misleading-')
  fs.writeFileSync(path.join(dir, 'm.json'), JSON.stringify({ nopack: {} }))
  assert.throws(() => loadMisleading(packs, path.join(dir, 'm.json'), { configured: config.packs }), /"nopack" is not a configured pack/)
})

test('round 5 / 9b: lint-search and the guard accept an exception only when it is listed: a key named like a misleading icon must list a `use` icon first, an unlisted one must list the icon itself', async () => {
  const { lintSearch, formatLintSearch } = await import(pathToFileURL(path.join(ROOT, 'tools', 'emit', 'skill', 'lint-search.mjs')).href)
  const fakeDir = scratch('lint-misleading-')
  const preferredDir = path.join(fakeDir, 'preferred')
  const glossaryDir = path.join(fakeDir, 'glossary')
  fs.mkdirSync(preferredDir)
  fs.mkdirSync(glossaryDir)
  fs.writeFileSync(path.join(glossaryDir, 'fake.vi.json'), JSON.stringify({}))
  const fake = { id: 'fake', names: ['delete', 'trash', 'cross', 'x'] }
  const misleadingFile = path.join(fakeDir, 'misleading.json')
  fs.writeFileSync(misleadingFile, JSON.stringify({ fake: { delete: { draws: 'a backspace key', use: ['trash'] } } }))
  // listed: its key lists a use icon first -> accepted; listed but the key still starts with the misleading icon -> flagged; an unlisted icon named like its key -> flagged
  fs.writeFileSync(path.join(preferredDir, 'fake.json'), JSON.stringify({ delete: ['trash'], cross: ['x', 'cross'] }))
  let [res] = lintSearch([fake], { preferredDir, glossaryDir, misleadingFile })
  assert.deepEqual(res.named.map((n) => n.key), ['cross'], 'cross is not listed as misleading: its key must list the icon itself first')
  assert.deepEqual(res.misleading.map((m) => m.icon), ['delete'])
  fs.writeFileSync(path.join(preferredDir, 'fake.json'), JSON.stringify({ delete: ['delete', 'trash'], cross: ['cross', 'x'] }))
  ;[res] = lintSearch([fake], { preferredDir, glossaryDir, misleadingFile })
  assert.deepEqual(res.named.map((n) => n.key), ['delete'], 'delete is listed as misleading: its key must start with a use icon')
  assert.match(formatLintSearch([res]), /"delete" -> \[delete, trash\] {3}\("delete" is listed in misleading\.json: the list must start with trash\)/)
  // the real data: nothing flagged, and the exceptions are printed
  const realRows = lintSearch(packs, { configured: config.packs })
  assert.deepEqual(realRows.map((r) => [r.pack, r.named.length]), config.packs.map((id) => [id, 0]))
  assert.match(formatLintSearch(realRows), /== lucide: \d+ icons listed in misleading\.json/)
  fs.rmSync(fakeDir, { recursive: true, force: true })
})

// ---------------------------------------------------------------------------
// Bootstrap Icons: one style (kind fill, drawn and shown at 16), 2,078 icons, 701 outline / -fill twins, 41 names that start with a digit,
// 85 brand logos, 21 former names, MIT without visible credit. The generic tests above already run for the pack; these are its specifics.
// ---------------------------------------------------------------------------

const bootstrapPack = packs.find((p) => p.id === 'bootstrap')
const getB = (name, platform, extra = []) => json(['get', name, '--pack', 'bootstrap', '--platform', platform, '--json', ...extra])
const searchB = (q, extra = []) => json(['search', q, '--pack', 'bootstrap', '--json', ...extra])
const infoB = (name) => json(['info', name, '--pack', 'bootstrap', '--json'])

test('bootstrap catalog: the pack, its twins, 41 digit names, 85 logos and former names; no style to choose; the other catalogs gain no twin keys', () => {
  const cat = JSON.parse(fs.readFileSync(path.join(SKILL, 'catalog', 'bootstrap.json'), 'utf8'))
  assert.equal(cat.pack, 'bootstrap')
  assert.equal(cat.count, 2078)
  assert.equal(cat.icons.length, 2078)
  assert.deepEqual(cat.styles, [{ id: 'regular', kind: 'fill', duotone: false }])
  assert.deepEqual(cat.twins, bootstrapPack.twinPairs, 'the catalog carries exactly the pairs the pack computed')
  assert.equal(cat.twins.length, 701)
  assert.equal(cat.brandLogos, 85)
  assert.equal(bootstrapPack.names.filter((n) => /^\d/.test(n)).length, 41)
  for (const [outline, filled] of cat.twins) assert.ok(bootstrapPack.names.includes(outline) && bootstrapPack.names.includes(filled) && outline !== filled, `${outline} / ${filled}`)
  // no false twin: the four icons with "fill" in the name and no base are not paired, and an icon is in at most one pair
  const inPairs = cat.twins.flat()
  assert.equal(new Set(inPairs).size, inPairs.length)
  for (const loner of ['person-lines-fill', 'person-check-fill', 'person-dash-fill', 'person-x-fill']) assert.ok(!inPairs.includes(loner), `${loner} has no twin`)
  assert.deepEqual(cat.twins.find(([o]) => o === 'person-add'), ['person-add', 'person-fill-add'])
  for (const other of ['solar', 'lucide', 'heroicons', 'phosphor', 'tabler']) assert.equal(JSON.parse(fs.readFileSync(path.join(SKILL, 'catalog', `${other}.json`), 'utf8')).twins, undefined, `${other}: no twins key`)
})

test('bootstrap naming: CLI identifiers equal tools/lib/naming.mjs for every icon; no identifier starts with a digit and the drawable, path and sprite id keep the plain name', () => {
  const cli = lib.loadPacks().find((p) => p.id === 'bootstrap')
  assert.equal(lib.isSingle(cli), true)
  for (const name of bootstrapPack.names) {
    const a = lib.identifiers(cli, name)
    const b = naming.identifiers(bootstrapPack, name)
    assert.deepEqual(a, b, name)
    assert.equal(a.style, null)
    for (const id of [a.swift.icon, a.android.composeName, a.web.data, a.web.component]) assert.match(id, /^[A-Za-z_]\w*$/, `${name}: ${id}`)
    assert.match(a.android.drawable, /^bootstrap_[a-z0-9_]+$/)
    assert.equal(a.web.symbol, `bootstrap-${name}`)
  }
  const z = lib.identifiers(cli, '0-circle')
  assert.deepEqual([z.swift.icon, z.android.composeName, z.android.drawable, z.web.data, z.web.component, z.web.symbol], ['_0Circle', '_0Circle', 'bootstrap_0_circle', '_0CircleIcon', '_0CircleIcon', 'bootstrap-0-circle'])
  assert.equal(lib.identifiers(cli, '1-square-fill').swift.icon, '_1SquareFill')
  assert.equal(lib.identifiers(cli, '123').web.data, '_123Icon')
  assert.equal(lib.identifiers(cli, 'a0-circle').swift.icon, 'a0Circle', 'a digit elsewhere changes nothing')
})

test('bootstrap get: the nine platforms print the settled single-style shapes, for a plain name and a name that starts with a digit', () => {
  const heart = {
    swiftui: ['import BootstrapIcons', 'Image(bootstrap: .heart)'],
    uikit: ['import UIKit', 'import BootstrapIcons', 'UIImage.bootstrap(.heart)'],
    appkit: ['import AppKit', 'import BootstrapIcons', 'NSImage.bootstrap(.heart)'],
    'android-xml': ['<ImageView', '    android:layout_width="16dp"', '    android:layout_height="16dp"', '    android:src="@drawable/bootstrap_heart"', '    app:tint="?attr/colorOnSurface" />'],
    'android-view': ['import dev.iconkit.bootstrap.R as BootstrapR', '', 'imageView.setImageResource(BootstrapR.drawable.bootstrap_heart)'],
    compose: ['import dev.iconkit.bootstrap.compose.BootstrapIcons', 'import dev.iconkit.bootstrap.compose.Heart', '', 'Icon(', '    imageVector = BootstrapIcons.Heart,', '    contentDescription = null,', '    tint = MaterialTheme.colorScheme.primary,', ')'],
    react: ["import { HeartIcon } from '@iconkit/icons-bootstrap/react/icons'", '', '<HeartIcon />'],
    web: ["import heartIcon from '@iconkit/icons-bootstrap/icons/heart'", "import { toElement } from '@iconkit/icons-bootstrap'", '', 'document.body.append(toElement(heartIcon, { size: 16 }))'],
    sprite: ['<svg width="16" height="16" style="color: currentColor">', '  <use href="/sprite.svg#bootstrap-heart" />', '</svg>'],
  }
  const zero = {
    swiftui: ['import BootstrapIcons', 'Image(bootstrap: ._0Circle)'],
    uikit: ['import UIKit', 'import BootstrapIcons', 'UIImage.bootstrap(._0Circle)'],
    appkit: ['import AppKit', 'import BootstrapIcons', 'NSImage.bootstrap(._0Circle)'],
    'android-xml': ['<ImageView', '    android:layout_width="16dp"', '    android:layout_height="16dp"', '    android:src="@drawable/bootstrap_0_circle"', '    app:tint="?attr/colorOnSurface" />'],
    'android-view': ['import dev.iconkit.bootstrap.R as BootstrapR', '', 'imageView.setImageResource(BootstrapR.drawable.bootstrap_0_circle)'],
    compose: ['import dev.iconkit.bootstrap.compose.BootstrapIcons', 'import dev.iconkit.bootstrap.compose._0Circle', '', 'Icon(', '    imageVector = BootstrapIcons._0Circle,', '    contentDescription = null,', '    tint = MaterialTheme.colorScheme.primary,', ')'],
    react: ["import { _0CircleIcon } from '@iconkit/icons-bootstrap/react/icons'", '', '<_0CircleIcon />'],
    web: ["import _0CircleIcon from '@iconkit/icons-bootstrap/icons/0-circle'", "import { toElement } from '@iconkit/icons-bootstrap'", '', 'document.body.append(toElement(_0CircleIcon, { size: 16 }))'],
    sprite: ['<svg width="16" height="16" style="color: currentColor">', '  <use href="/sprite.svg#bootstrap-0-circle" />', '</svg>'],
  }
  assert.deepEqual(Object.keys(heart), Object.keys(lib.PLATFORMS))
  for (const [expect, name] of [[heart, 'heart'], [zero, '0-circle']]) {
    for (const [platform, code] of Object.entries(expect)) {
      const j = getB(name, platform)
      assert.deepEqual(j.code, code, `${name}/${platform}`)
      assert.equal(j.pack, 'bootstrap')
      assert.equal(j.style, null, `${platform}: no style`)
      assert.ok(j.dependency.lines.length > 0 && j.dependency.published === SWIFT_PLATFORMS.includes(platform)) // per channel: only the Swift ones are live (the Git URL)
      assert.doesNotMatch(JSON.stringify(j), /regular|<style>|--style/, `${platform}: the internal style id does not leak`)
    }
  }
  assert.deepEqual(getB('0-circle', 'react').alternatives, ["import _0CircleIcon from '@iconkit/icons-bootstrap/react/icons/0-circle'   // deep import, smallest bundle"])
  assert.match(getB('heart', 'swiftui').dependency.lines.join('\n'), /\.product\(name: "BootstrapIcons"/)
  assert.match(getB('heart', 'compose').dependency.lines.join('\n'), /implementation\("dev\.iconkit:bootstrap-compose:0\.1\.0"\)/)
  assert.match(getB('heart', 'android-xml').dependency.lines.join('\n'), /implementation\("dev\.iconkit:bootstrap-drawable:0\.1\.0"\)/)
  assert.equal(runAll(['get', 'heart', '--pack', 'bootstrap', '--platform', 'swiftui', '--style', 'regular']).code, 2, 'a single-style pack refuses --style')
})

test('bootstrap twins: get names the twin in one line (both directions, every platform), info both ways, and an icon with none says so', () => {
  for (const platform of Object.keys(lib.PLATFORMS)) {
    const a = getB('heart', platform)
    const b = getB('heart-fill', platform)
    assert.equal(a.notes.filter((n) => /^twin:/.test(n)).length, 1, `${platform}: one twin line`)
    assert.match(a.notes.find((n) => /^twin:/.test(n)), /heart-fill is the filled form of heart .*outline\) by default and heart-fill \(filled\) for the selected \/ active state.*never use the two as different icons/)
    assert.deepEqual([a.twin.kind, a.twin.name], ['filled', 'heart-fill'])
    assert.deepEqual([b.twin.kind, b.twin.name], ['outline', 'heart'])
    assert.ok(a.twin.ref && b.twin.ref && a.twin.ref !== b.twin.ref)
  }
  assert.equal(getB('0-circle', 'swiftui').twin.ref, 'Image(bootstrap: ._0CircleFill)')
  assert.equal(getB('person-add', 'react').twin.name, 'person-fill-add', 'the infix form is the twin')
  assert.equal(getB('person-fill-add', 'react').twin.name, 'person-add')
  assert.equal(infoB('heart').filledTwin, 'heart-fill')
  assert.equal(infoB('heart-fill').outlineTwin, 'heart')
  assert.equal(infoB('person-add').filledTwin, 'person-fill-add')
  const text = runAll(['info', 'heart', '--pack', 'bootstrap']).out
  assert.match(text, /^twin: heart-fill is the filled form of heart/m)
  assert.match(runAll(['info', 'heart-fill', '--pack', 'bootstrap']).out, /^twin: heart is the outline form of heart-fill/m)
  // no twin: no false pairing, said in one line, and the JSON field is absent / null rather than a guess (person-check-fill is a legacy fill with a real twin: tools/test/looks.test.mjs)
  for (const lone of ['123', 'person-lines-fill']) {
    const j = getB(lone, 'react')
    assert.equal(j.twin, undefined, lone)
    assert.ok(j.notes.some((n) => /^no (filled|outline) twin: /.test(n) && /keep it and change the colour/.test(n)), lone)
  }
  assert.equal(infoB('123').twin, null)
  // consistency: the CLI agrees with the catalog for every pair
  const cli = lib.loadPacks().find((p) => p.id === 'bootstrap')
  for (const [o, f] of bootstrapPack.twinPairs) assert.deepEqual([lib.fillTwinOf(cli, o), lib.outlineTwinOf(cli, f), lib.fillTwinOf(cli, f), lib.outlineTwinOf(cli, o)], [f, o, null, null], o)
})

test('bootstrap search: a look word ("heart filled", "tô đặc", "solid") leads to the -fill twin with a note and no unknown-style error; a plain query lists the outline with its twin and no -fill row of its own', () => {
  for (const [q, first] of [['heart filled', 'heart-fill'], ['filled heart', 'heart-fill'], ['star solid', 'star-fill'], ['tô đặc trái tim', 'heart-fill'], ['trái tim tô đặc', 'heart-fill'], ['ngôi sao tô đặc', 'star-fill']]) {
    const j = searchB(q)
    assert.equal(j.results[0].name, first, q)
    assert.equal(j.results[0].outlineTwin, first.replace(/-fill$/, ''), q)
    assert.ok((j.notes ?? []).some((n) => n.code === 'twin_read'), `${q}: twin_read note`)
    assert.ok(j.twinRead && j.twinRead.kind === 'filled', q)
    assert.ok(!(j.notes ?? []).some((n) => /^style/.test(n.code)), `${q}: not an unknown-style error`)
    assert.notEqual(j.confidence, 'none', q)
  }
  // a name typed in full is that icon, not a look word to read ("bell fill" is `bell-fill`)
  assert.equal(searchB('bell fill').results[0].name, 'bell-fill')
  assert.equal(searchB('bell fill').twinRead, undefined)
  // a row with no filled form is marked, not hidden and not swapped for another icon
  assert.ok(searchB('heart filled').results.some((r) => r.noTwin === true))
  // the outline look word goes back to the plain icon
  assert.equal(searchB('heart outline').results[0].name, 'heart')
  assert.equal(searchB('heart outline').twinRead.kind, 'outline')
  // a plain query: the outline icon with its twin, and the -fill icon is no row of its own
  const plain = searchB('heart')
  assert.equal(plain.results[0].name, 'heart')
  assert.equal(plain.results[0].filledTwin, 'heart-fill')
  assert.ok(!plain.results.some((r) => r.name === 'heart-fill'), 'the twin is not a competing row')
  assert.equal(plain.twinRead, undefined)
  // a name typed in full is still that name ("pin fill" is the icon pin-fill? only when it exists), and a look word alone is not a query
  assert.equal(searchB('heart-fill').results[0].name, 'heart-fill')
  assert.equal(searchB('person fill add').results[0].name, 'person-fill-add')
  assert.notEqual(searchB('tô đặc').confidence, 'high', 'a look word alone names nothing')
  // text output shows the twin on the row and explains the reading
  const text = runAll(['search', 'heart filled', '--pack', 'bootstrap']).out
  assert.match(text, /heart-fill +shapes +\(outline twin: heart\)/)
  assert.match(text, /^note: read "filled" as the filled look/m)
  // --style is not valid here, and the message says where the filled look is
  const bad = runAll(['search', 'heart', '--style', 'filled', '--pack', 'bootstrap'])
  assert.equal(bad.code, 2)
  assert.match(bad.err, /single style: do not pass --style/)
  assert.match(bad.err, /-fill twin/)
  const badJ = json(['search', 'heart', '--style', 'filled', '--pack', 'bootstrap', '--json'])
  assert.equal(badJ.error?.code ?? badJ.code, 'no_styles')
})

test('bootstrap search: X and X-fill are one base (decorated variants, off variants), digit names and numbers, brand logos with the trademark line', () => {
  // the off variant of a base: "bell off" is bell-slash (its twin is bell-slash-fill, not a second answer)
  const off = searchB('notification off')
  assert.equal(off.results[0].name, 'bell-slash')
  assert.ok(!off.results.slice(0, 3).some((r) => r.name === 'bell-slash-fill'))
  // decorated variants of one base: "heart" does not fill the top rows with -fill copies of the decorated icons
  const names = searchB('shopping bag', ['--limit', '8']).results.map((r) => r.name)
  assert.equal(names.filter((n) => /-fill/.test(n)).length, 0, names.join(','))
  // numbers
  const zero = searchB('0')
  assert.ok(zero.results.some((r) => r.name === '0-circle'), zero.results.map((r) => r.name).join(','))
  const n123 = searchB('123')
  assert.equal(n123.results[0].name, '123')
  assert.equal(n123.confidence, 'high')
  assert.equal(searchB('0-circle').results[0].name, '0-circle')
  assert.equal(searchB('1 square').results[0].name, '1-square')
  assert.equal(searchB('number 1 in a square').results[0].name, '1-square')
  // brand logos: found by a brand request in both word orders, with the trademark line
  for (const [q, name] of [['github logo', 'github'], ['logo github', 'github'], ['logo facebook', 'facebook'], ['logo youtube', 'youtube'], ['whatsapp logo', 'whatsapp']]) {
    const j = searchB(q)
    assert.equal(j.results[0].name, name, q)
    assert.equal(j.results[0].category, 'brands', q)
    assert.ok((j.notes ?? []).some((n) => n.code === 'brand' && /brand guidelines/.test(n.text)), `${q}: trademark line`)
  }
  // a brand it lacks is not answered with a loosely related icon as if it were the logo
  assert.notEqual(searchB('kubernetes logo').confidence, 'high')
  // the catalog's 85 logos are in the brands category
  assert.equal(lib.loadPacks().find((p) => p.id === 'bootstrap').icons.filter((i) => i.category === 'brands').length, 85)
})

test('bootstrap: former names resolve (verify, get, info), attribution says MIT with no visible credit, and the packs line shows the twins', () => {
  for (const [old, now] of [['mortorboard', 'mortarboard'], ['document-text', 'file-text'], ['arrow-up-down', 'arrow-down-up'], ['wrench-adjustable-cricle', 'wrench-adjustable-circle'], ['ticket-perferated', 'ticket-perforated'], ['patch-check-fll', 'patch-check-fill']]) {
    const v = json(['verify', old, '--pack', 'bootstrap', '--json'])
    assert.equal(v.ok, false, old)
    assert.deepEqual([v.results[0].status, v.results[0].name, v.results[0].via], ['renamed', now, 'former'], old)
    const g = runAll(['get', old, '--pack', 'bootstrap', '--platform', 'react', '--json'])
    assert.equal(g.code, 1, `${old}: get of a former name is refused with the new name`)
    assert.ok(JSON.parse(g.out).error.suggestions.includes(now), old)
  }
  assert.equal(json(['verify', 'heart-fill', '--pack', 'bootstrap', '--json']).ok, true)
  const att = runAll(['attribution', '--pack', 'bootstrap']).out
  assert.match(att, /Bootstrap Icons: no visible credit required \(credit is optional\), but the licence notice must accompany copies/)
  assert.match(att, /Bootstrap Icons by The Bootstrap Authors, licensed under MIT/)
  const row = json(['packs', '--json']).find((p) => p.id === 'bootstrap')
  assert.equal(row.count, 2078)
  assert.equal(row.brandLogos, 85)
  assert.equal(row.twins, 701)
  assert.match(runAll(['packs']).out, /bootstrap +Bootstrap Icons +2078 icons +single style \(no --style\)\n +outline \/ fill twins: 701 pairs/)
  const md = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8')
  assert.match(md, /\*\*Outline \/ fill twins\*\*/)
  assert.match(md, /Use the plain icon by default and its -fill twin for the selected \/ active state/)
  assert.match(md, /never use the two as if they were different icons/)
  const ios = fs.readFileSync(path.join(SKILL, 'references', 'ios.md'), 'utf8')
  for (const form of ['import BootstrapIcons', 'Image(bootstrap: .heart)', 'Image(bootstrap: ._0Circle)', 'Image(decorativeBootstrap: .gear)']) assert.ok(ios.includes(form), `ios.md documents ${form}`)
  const web = fs.readFileSync(path.join(SKILL, 'references', 'web.md'), 'utf8')
  for (const form of ['@iconkit/icons-bootstrap/react/icons', '_0CircleIcon', 'bootstrap-0-circle', '#bootstrap-heart']) assert.ok(web.includes(form), `web.md documents ${form}`)
  const android = fs.readFileSync(path.join(SKILL, 'references', 'android.md'), 'utf8')
  for (const form of ['dev.iconkit:bootstrap-compose:0.1.0', '@drawable/bootstrap_heart', '`bootstrap_0_circle`', 'BootstrapIcons._0Circle']) assert.ok(android.includes(form), `android.md documents ${form}`)
})

test('bootstrap gen: a skill generated for Bootstrap alone carries no other pack word and its files reproduce', async () => {
  const only = await genSkill({ only: [bootstrapPack], glossaryDir: glossaryOf(['bootstrap']) })
  for (const f of ['SKILL.md', 'references/ios.md', 'references/android.md', 'references/web.md', 'references/styles.md', 'references/attribution.md']) {
    // (SKILL.md has one generic sentence that names Phosphor's `repeat` as an example of a tag from another domain)
    const text = fs.readFileSync(path.join(only.dir, f), 'utf8').replace('(Phosphor `repeat` is tagged music)', '')
    assert.doesNotMatch(text, /Solar|solar|Lucide|lucide|Heroicons|heroicons|Phosphor|phosphor|Tabler|tabler/, `${f} (bootstrap only)`)
  }
  assert.equal(JSON.parse(runAll(['packs', '--json'], { cli: only.cli }).out).length, 1)
  assert.equal(JSON.parse(runAll(['get', '0-circle', '--platform', 'react', '--json'], { cli: only.cli }).out).pack, 'bootstrap', 'with one pack the pack is implicit')
  assert.equal(JSON.parse(runAll(['search', 'heart filled', '--json'], { cli: only.cli }).out).results[0].name, 'heart-fill')
  only.cleanup()
})

test('bootstrap apple: every swiftui/uikit/appkit snippet names a case that exists in the generated BootstrapIcon enum (digit names with their underscore)', () => {
  const dir = path.join(ROOT, 'apple', 'Sources', 'BootstrapIcons')
  const file = fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).find((f) => f.endsWith('.swift') && /enum BootstrapIcon\b/.test(fs.readFileSync(f, 'utf8'))) : null
  if (!file) return // the apple emitter has not produced the Bootstrap target
  const cases = new Map()
  for (const m of fs.readFileSync(file, 'utf8').matchAll(/^\s*case `?(\w+)`?(?: = "([^"]+)")?\s*$/gm)) cases.set(m[1], m[2] ?? m[1])
  assert.equal(cases.size, bootstrapPack.names.length)
  const cli = lib.loadPacks().find((p) => p.id === 'bootstrap')
  for (const name of bootstrapPack.names) {
    for (const platform of ['swiftui', 'uikit', 'appkit']) {
      const ref = lib.snippet(cli, name, null, platform).ref
      const id = ref.match(/\(\.?(?:bootstrap: )?\.(\w+)\)$/)
      assert.ok(id, `${name}/${platform}: cannot parse ${ref}`)
      assert.equal(cases.get(id[1]), name, `${name}/${platform}: .${id[1]} is not a BootstrapIcon case with that raw value`)
    }
  }
})

// Compiles the printed Bootstrap Apple snippets for real (a digit-leading name, a twin, only digits). Slow, macOS + Xcode only:
//   ICONKIT_SWIFT=1 node --test --test-name-pattern="bootstrap apple: printed" tools/test/skill.test.mjs
test('bootstrap apple: printed snippets compile in a throwaway consumer package (macOS swift build, iOS Simulator xcodebuild)', { skip: !process.env.ICONKIT_SWIFT && 'set ICONKIT_SWIFT=1 (needs macOS + Xcode)' }, (t) => {
  const names = ['heart', 'heart-fill', '0-circle', '0-circle-fill', '1-square-fill', '123', 'person-fill-add', 'github']
  const build = (platforms, command) => {
    const dir = tempDir(t, 'iconkit-consumer-bootstrap-')
    const src = path.join(dir, 'Sources', 'Consumer')
    fs.mkdirSync(src, { recursive: true })
    const products = new Set()
    for (const platform of platforms) {
      for (const name of names) {
        const j = getB(name, platform)
        for (const l of j.dependency.lines) { const m = l.match(/\.product\(name: "([^"]+)"/); if (m) products.add(m[1]) }
        const expr = j.code.filter((l) => !l.startsWith('import ') && l.trim()).join('\n')
        const imports = j.code.filter((l) => l.startsWith('import ')).join('\n')
        const fn = `use_${platform}_${naming.camel(name)}`
        const body = platform === 'swiftui' ? `import SwiftUI\n@MainActor func ${fn}() -> some View {\n    ${expr}\n}` : `@MainActor func ${fn}() {\n    let _ = ${expr}\n}`
        fs.writeFileSync(path.join(src, `${platform}_${fn}.swift`), `${imports}\n${body}\n`)
      }
    }
    // the twin references `get` prints, and the accessibility forms references/ios.md documents
    fs.writeFileSync(path.join(src, 'twins.swift'), `import SwiftUI
import BootstrapIcons
@MainActor func twins(selected: Bool) -> some View {
    VStack {
        Image(bootstrap: selected ? .heartFill : .heart)
        Image(bootstrap: ._0CircleFill)
        Image(bootstrap: ._123, label: Text("123"))
        Image(decorativeBootstrap: ._1SquareFill)
        Label("Cài đặt", bootstrap: .gear)
        Text(BootstrapIcon._0Circle.accessibilityLabel)
        Text(BootstrapIcon(rawValue: "0-circle")?.accessibilityLabel ?? "")
    }
}
`)
    fs.writeFileSync(path.join(dir, 'Package.swift'), `// swift-tools-version: 5.9
import PackageDescription
let package = Package(
    name: "Consumer",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [.library(name: "Consumer", targets: ["Consumer"])],
    dependencies: [${SWIFT_SOURCE.dependency}],
    targets: [.target(name: "Consumer", dependencies: [${[...products].map((p) => `.product(name: "${p}", package: ${JSON.stringify(SWIFT_SOURCE.packageName)})`).join(', ')}])]
)
`)
    const cmd = consumerCommand(command, dir) // build products stay inside dir, which tempDir removes
    return spawnSync(cmd[0], cmd.slice(1), { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 })
  }
  const mac = build(['swiftui', 'appkit'], ['swift', 'build'])
  assert.equal(mac.status, 0, (mac.stdout + mac.stderr).split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
  const ios = build(['swiftui', 'uikit'], ['xcodebuild', '-scheme', 'Consumer', '-destination', 'generic/platform=iOS Simulator', 'build'])
  assert.equal(ios.status, 0, (ios.stdout + ios.stderr).split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
})

// ---------------------------------------------------------------------------
// Material Symbols: six styles (outlined, rounded, sharp, each with a -fill style; kind fill, weight 400 only), 3,945 icons each, drawn on a 960 grid whose viewBox
// starts at 0 -960 and shown at 24, 67 names that start with a digit, a filled look that depends on the family, no brand logos, Apache-2.0 without visible credit.
// The generic tests above already run for the pack; these are its specifics.
// ---------------------------------------------------------------------------

const materialPack = packs.find((p) => p.id === 'material')
const MSTYLES = ['outlined', 'outlined-fill', 'rounded', 'rounded-fill', 'sharp', 'sharp-fill']
const getM = (name, style, platform, extra = []) => json(['get', name, '--pack', 'material', '--style', style, '--platform', platform, '--json', ...extra])
const searchM = (q, extra = []) => json(['search', q, '--pack', 'material', '--json', ...extra])

test('material catalog: the pack, its six styles with the origin, the per-family filled look, 67 digit names, no logo category, no former names', () => {
  const cat = JSON.parse(fs.readFileSync(path.join(SKILL, 'catalog', 'material.json'), 'utf8'))
  assert.equal(cat.pack, 'material')
  assert.equal(cat.count, 3945)
  assert.equal(cat.icons.length, 3945)
  assert.deepEqual(cat.styles.map((s) => s.id), MSTYLES)
  assert.ok(cat.styles.every((s) => s.kind === 'fill' && s.duotone === false))
  assert.deepEqual(cat.identifiers, { collection: 'MaterialSymbols', icon: 'MaterialSymbol', label: 'materialSymbol' })
  for (const s of MSTYLES) assert.deepEqual(cat.sizes[s], { viewBox: 960, display: 24, origin: { x: 0, y: -960 } }, s)
  assert.deepEqual(cat.looks, { filled: { family: { outlined: 'outlined-fill', rounded: 'rounded-fill', sharp: 'sharp-fill' }, default: 'outlined-fill' }, outline: { family: { outlined: 'outlined', 'outlined-fill': 'outlined', rounded: 'rounded', 'rounded-fill': 'rounded', sharp: 'sharp', 'sharp-fill': 'sharp' }, default: 'outlined' } })
  assert.equal(cat.strokeWidth, undefined, 'no stroke width: every style is made of filled shapes')
  assert.equal(cat.twins, undefined)
  assert.equal(cat.brandLogos, undefined)
  // before: ['android', 'javascript']; the open-source review found the NOTICE naming more brand glyphs than the skill, so brand-words.json now declares all of them (one source for both).
  assert.deepEqual(cat.brandGlyphs, ['android', 'chromecast-2', 'chromecast-device', 'flutter', 'flutter-dash', 'g-translate', 'ios', 'javascript', 'php', 'upi-pay'], 'the product marks brand-words.json declares; the two *-logo names (home-app-logo, logo-dev) are read as logos from their names by the engine')
  assert.equal(materialPack.names.filter((n) => /^\d/.test(n)).length, 67)
  assert.equal(cat.icons.filter((i) => i[5]?.length).length, 0, 'no former names')
  assert.equal(cat.license.attribution, 'none')
  assert.equal(cat.licenseName, 'Apache 2.0')
  assert.equal(cat.license.packagedBy.author, 'marella')
  // the other catalogs gain no origin
  for (const other of ['solar', 'lucide', 'heroicons', 'phosphor', 'tabler', 'bootstrap']) {
    const sizes = JSON.parse(fs.readFileSync(path.join(SKILL, 'catalog', `${other}.json`), 'utf8')).sizes ?? {}
    assert.ok(Object.values(sizes).every((z) => z.origin === undefined), other)
  }
})

test('material naming: CLI identifiers equal tools/lib/naming.mjs for every icon in every style (23,670); only identifiers get the underscore, drawable, path and sprite id keep the plain name', () => {
  const cli = lib.loadPacks().find((p) => p.id === 'material')
  assert.equal(lib.isSingle(cli), false)
  for (const name of materialPack.names) {
    for (const style of MSTYLES) {
      const a = lib.identifiers(cli, name, style)
      const b = naming.identifiers(materialPack, name, style)
      assert.deepEqual(a, b, `${name}/${style}`)
      for (const id of [a.swift.icon, a.android.composeName, a.web.data, a.web.component]) assert.match(id, /^[A-Za-z_]\w*$/, `${name}/${style}: ${id}`)
      assert.match(a.android.drawable, /^material_[a-z0-9_]+$/)
      assert.equal(a.web.symbol, `material-${name}-${style}`)
    }
  }
  const z = lib.identifiers(cli, '3d-rotation', 'outlined')
  assert.deepEqual([z.swift.icon, z.swift.style, z.android.composeName, z.android.drawable, z.web.data, z.web.component, z.web.symbol], ['_3dRotation', 'outlined', '_3dRotation', 'material_3d_rotation_outlined', '_3dRotationOutlined', '_3dRotationOutlined', 'material-3d-rotation-outlined'])
  const f = lib.identifiers(cli, '10k', 'sharp-fill')
  assert.deepEqual([f.swift.icon, f.swift.style, f.android.drawable, f.web.data], ['_10k', 'sharpFill', 'material_10k_sharp_fill', '_10kSharpFill'])
  assert.equal(lib.identifiers(cli, 'a0-circle', 'sharp').swift.icon, 'a0Circle', 'a digit elsewhere changes nothing')
  assert.equal(lib.identifiers(cli, 'format-color-fill', 'rounded-fill').android.drawable, 'material_format_color_fill_rounded_fill', 'a name that ends in -fill is a name, never a style')
})

test('material get: the nine platforms print the settled shapes, for a plain name in a plain style, a digit-leading name in a -fill style and a name that ends in -fill', () => {
  const home = {
    swiftui: ['import MaterialSymbolsOutlined', 'Image(materialSymbol: .home, .outlined)'],
    uikit: ['import UIKit', 'import MaterialSymbolsOutlined', 'UIImage.materialSymbol(.home, .outlined)'],
    appkit: ['import AppKit', 'import MaterialSymbolsOutlined', 'NSImage.materialSymbol(.home, .outlined)'],
    'android-xml': ['<ImageView', '    android:layout_width="24dp"', '    android:layout_height="24dp"', '    android:src="@drawable/material_home_outlined"', '    app:tint="?attr/colorOnSurface" />'],
    'android-view': ['import dev.iconkit.material.outlined.R as MaterialOutlined', '', 'imageView.setImageResource(MaterialOutlined.drawable.material_home_outlined)'],
    compose: ['import dev.iconkit.material.compose.MaterialSymbols', 'import dev.iconkit.material.compose.outlined.Home', '', 'Icon(', '    imageVector = MaterialSymbols.Outlined.Home,', '    contentDescription = null,', '    tint = MaterialTheme.colorScheme.primary,', ')'],
    react: ["import { HomeOutlined } from '@iconkit/icons-material/react/outlined'", '', '<HomeOutlined />'],
    web: ["import homeOutlined from '@iconkit/icons-material/outlined/home'", "import { toElement } from '@iconkit/icons-material'", '', 'document.body.append(toElement(homeOutlined, { size: 24 }))'],
    sprite: ['<svg width="24" height="24" style="color: currentColor">', '  <use href="/sprite/outlined.svg#material-home-outlined" />', '</svg>'],
  }
  const rotation = {
    swiftui: ['import MaterialSymbolsOutlinedFill', 'Image(materialSymbol: ._3dRotation, .outlinedFill)'],
    uikit: ['import UIKit', 'import MaterialSymbolsOutlinedFill', 'UIImage.materialSymbol(._3dRotation, .outlinedFill)'],
    appkit: ['import AppKit', 'import MaterialSymbolsOutlinedFill', 'NSImage.materialSymbol(._3dRotation, .outlinedFill)'],
    'android-xml': ['<ImageView', '    android:layout_width="24dp"', '    android:layout_height="24dp"', '    android:src="@drawable/material_3d_rotation_outlined_fill"', '    app:tint="?attr/colorOnSurface" />'],
    'android-view': ['import dev.iconkit.material.outlinedfill.R as MaterialOutlinedFill', '', 'imageView.setImageResource(MaterialOutlinedFill.drawable.material_3d_rotation_outlined_fill)'],
    compose: ['import dev.iconkit.material.compose.MaterialSymbols', 'import dev.iconkit.material.compose.outlinedfill._3dRotation', '', 'Icon(', '    imageVector = MaterialSymbols.OutlinedFill._3dRotation,', '    contentDescription = null,', '    tint = MaterialTheme.colorScheme.primary,', ')'],
    react: ["import { _3dRotationOutlinedFill } from '@iconkit/icons-material/react/outlined-fill'", '', '<_3dRotationOutlinedFill />'],
    web: ["import _3dRotationOutlinedFill from '@iconkit/icons-material/outlined-fill/3d-rotation'", "import { toElement } from '@iconkit/icons-material'", '', 'document.body.append(toElement(_3dRotationOutlinedFill, { size: 24 }))'],
    sprite: ['<svg width="24" height="24" style="color: currentColor">', '  <use href="/sprite/outlined-fill.svg#material-3d-rotation-outlined-fill" />', '</svg>'],
  }
  assert.deepEqual(Object.keys(home), Object.keys(lib.PLATFORMS))
  for (const [expect, name, style] of [[home, 'home', 'outlined'], [rotation, '3d-rotation', 'outlined-fill']]) {
    for (const [platform, code] of Object.entries(expect)) {
      const j = getM(name, style, platform)
      assert.deepEqual(j.code, code, `${name}/${style}/${platform}`)
      assert.equal(j.pack, 'material')
      assert.equal(j.style, style)
      assert.ok(j.dependency.lines.length > 0 && j.dependency.published === SWIFT_PLATFORMS.includes(platform)) // per channel: only the Swift ones are live (the Git URL)
    }
  }
  assert.deepEqual(getM('format-color-fill', 'sharp-fill', 'compose').code.slice(0, 2), ['import dev.iconkit.material.compose.MaterialSymbols', 'import dev.iconkit.material.compose.sharpfill.FormatColorFill'])
  assert.equal(getM('format-color-fill', 'sharp-fill', 'react').code[0], "import { FormatColorFillSharpFill } from '@iconkit/icons-material/react/sharp-fill'")
  assert.match(getM('home', 'rounded', 'swiftui').dependency.lines.join('\n'), /\.product\(name: "MaterialSymbolsRounded"/)
  assert.match(getM('home', 'sharp-fill', 'compose').dependency.lines.join('\n'), /implementation\("dev\.iconkit:material-compose-sharp-fill:0\.1\.0"\)/)
  assert.match(getM('home', 'rounded-fill', 'android-xml').dependency.lines.join('\n'), /implementation\("dev\.iconkit:material-drawable-rounded-fill:0\.1\.0"\)/)
  // a style that does not exist, and a pack with styles needs one
  const bad = runAll(['get', 'home', '--pack', 'material', '--style', 'outlined-filled', '--platform', 'swiftui'])
  assert.equal(bad.code, 2)
  assert.match(bad.err + bad.out, /unknown style "outlined-filled". Styles: outlined, outlined-fill, rounded, rounded-fill, sharp, sharp-fill/)
  assert.equal(runAll(['get', 'home', '--pack', 'material', '--platform', 'swiftui']).code, 2, 'a pack with styles needs --style')
})

test('material filled look: a look word gives the filled style of the family, with and without --pack and with --style, with one look_read note', () => {
  const rows = (res, pack = 'material') => res.results.filter((r) => r.pack === pack)
  // with --pack, no family named: outlined-fill (the default); the first row is the icon itself
  for (const [q, name] of [['home filled', 'home'], ['favorite selected', 'favorite'], ['star filled', 'star'], ['trang chủ tô đặc', 'home'], ['yêu thích đã chọn', 'favorite'], ['ngôi sao tô đặc', 'star']]) {
    const r = searchM(q)
    assert.equal(r.results[0].name, name, q)
    assert.equal(r.lookRead.byPack.material.style, 'outlined-fill', q)
    assert.equal(r.notes.filter((n) => n.code === 'look_read').length, 1, `${q}: one look_read note`)
    assert.match(r.notes.find((n) => n.code === 'look_read').text, /--style outlined-fill in material/)
    assert.equal(searchM(q, ['--platform', 'swiftui']).results[0].usage, `Image(materialSymbol: .${naming.camel(name)}, .outlinedFill)`, q)
  }
  // with a family
  for (const [style, filled, swift] of [['rounded', 'rounded-fill', 'roundedFill'], ['sharp', 'sharp-fill', 'sharpFill'], ['outlined', 'outlined-fill', 'outlinedFill'], ['rounded-fill', 'rounded-fill', 'roundedFill']]) {
    const r = searchM('home filled', ['--style', style, '--platform', 'swiftui'])
    assert.equal(r.results[0].name, 'home', style)
    assert.equal(r.lookRead.byPack.material.style, filled, style)
    assert.equal(r.notes.filter((n) => n.code === 'look_read').length, 1, `${style}: one look_read note`)
    assert.equal(r.results[0].usage, `Image(materialSymbol: .home, .${swift})`, style)
  }
  // without --pack: every pack with a filled look answers in its own way, one note, Material with its default family
  const all = json(['search', 'home filled', '--json'])
  assert.equal(all.notes.filter((n) => n.code === 'look_read').length, 1)
  assert.equal(all.lookRead.byPack.material.style, 'outlined-fill')
  assert.ok(rows(all).length > 0 && rows(all)[0].name === 'home')
  // with --style rounded and no --pack: only the packs that have the style (Material), answered in rounded-fill
  const family = json(['search', 'home filled', '--style', 'rounded', '--json'])
  assert.ok(family.results.every((r) => r.pack === 'material'))
  assert.equal(family.lookRead.byPack.material.style, 'rounded-fill')
  assert.equal(family.notes.filter((n) => n.code === 'look_read').length, 1)
  // a plain request keeps the plain style; a style typed as a word is a style filter, as before
  assert.equal(searchM('home', ['--style', 'rounded']).lookRead, undefined)
  assert.equal(searchM('home').lookRead, undefined)
})

test('material search: misleading names answer the usual meaning first with a note; jargon, brands and digits are answered honestly', () => {
  for (const [q, first] of [['camera', 'photo-camera'], ['computer', 'desktop-windows'], ['domain', 'language'], ['hide', 'visibility-off'], ['tag', 'sell'], ['power', 'power-settings-new'], ['filter', 'filter-list'], ['dehaze', 'menu'], ['arrow left', 'arrow-back']]) {
    const r = searchM(q)
    if (q === 'arrow left') { assert.equal(r.results[0].name === 'arrow-back' || r.results.slice(0, 3).some((x) => x.name === 'arrow-back'), true, q); continue }
    assert.equal(r.results[0].name, first, q)
    const mis = r.results.find((x) => x.name === q)
    assert.ok(mis && /draws/.test(mis.note), `${q} carries its note`)
  }
  assert.match(runAll(['info', 'camera', '--pack', 'material']).out, /lens aperture/)
  // no logo: honest answer, with the two glyphs the pack does have
  for (const q of ['github logo', 'youtube logo', 'logo facebook', 'apple logo']) {
    const r = searchM(q)
    assert.notEqual(r.confidence, 'high', q)
    assert.match(r.message ?? r.notes?.map((n) => n.text).join(' ') ?? '', /no such logo/, q)
    assert.ok(!r.results.some((x) => ['github', 'youtube', 'facebook', 'apple'].includes(x.name)), q)
  }
  assert.equal(searchM('youtube logo').results[0]?.name, 'youtube-searched-for')
  assert.match(searchM('youtube logo').results[0].note, /no YouTube mark/)
  assert.match(searchM('dev logo').notes.find((n) => n.code === 'brand').text, /trademark/)
  // the digit names
  for (const [q, name] of [['3d rotation', '3d-rotation'], ['xoay 3d', '3d-rotation'], ['123', '123'], ['360 độ', '360'], ['10k', '10k']]) assert.equal(searchM(q).results[0].name, name, q)
  assert.equal(searchM('3d').results.some((x) => x.name === '3d-rotation'), true, '"3d" finds the digit-leading names')
})

test('material: attribution says Apache-2.0 with no visible credit, the licence text accompanies copies and the changes are stated; the packs line and the styles text say weight 400', () => {
  const att = runAll(['attribution', '--pack', 'material']).out
  assert.match(att, /Material Symbols: no visible credit required \(credit is optional\), but the licence notice must accompany copies of the icons/)
  assert.match(att, /Icons: Material Symbols by Google, licensed under Apache 2\.0 \(credit optional\)\./)
  const md = fs.readFileSync(path.join(SKILL, 'references', 'attribution.md'), 'utf8')
  const section = md.slice(md.indexOf('## Material Symbols'))
  assert.match(section, /Apache 2\.0/)
  assert.match(section, /the artwork is Google's; the files are repackaged by marella, also Apache 2\.0/)
  assert.match(section, /Changes: stated/)
  assert.match(section, /static vectors, not the variable font/)
  assert.match(section, /Say what was changed when you redistribute the converted files/)
  const styles = fs.readFileSync(path.join(SKILL, 'references', 'styles.md'), 'utf8')
  const s = styles.slice(styles.indexOf('## Material Symbols'))
  for (const phrase of ['Weight 400 only', '`outlined`', '`outlined-fill`', 'one family per product', 'idle', 'no stroke width', 'no `google`, `youtube`']) assert.ok(new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(s) || s.toLowerCase().includes(phrase.toLowerCase()), `styles.md says: ${phrase}`)
  const android = fs.readFileSync(path.join(SKILL, 'references', 'android.md'), 'utf8')
  assert.match(android, /static vectors\*\* \(weight 400\), not the variable font/)
  assert.match(android, /independent of `androidx\.compose\.material\.icons`/)
  const ios = fs.readFileSync(path.join(SKILL, 'references', 'ios.md'), 'utf8')
  for (const form of ['import MaterialSymbolsOutlined', 'Image(materialSymbol: .home, .outlined)', '._10k', 'Image(decorativeMaterialSymbol:']) assert.ok(ios.includes(form), `ios.md documents ${form}`)
  const web = fs.readFileSync(path.join(SKILL, 'references', 'web.md'), 'utf8')
  for (const form of ['@iconkit/icons-material/react/outlined', '_10kOutlined', 'material-10k-outlined-fill', '0 -960 960 960']) assert.ok(web.includes(form), `web.md documents ${form}`)
  for (const form of ['dev.iconkit:material-compose-outlined:0.1.0', '@drawable/material_home_outlined', '`material_10k_outlined`', 'MaterialSymbols.OutlinedFill._10k']) assert.ok(android.includes(form), `android.md documents ${form}`)
  const row = json(['packs', '--json']).find((p) => p.id === 'material')
  assert.equal(row.count, 3945)
  assert.deepEqual(row.brandGlyphs, ['android', 'chromecast-2', 'chromecast-device', 'flutter', 'flutter-dash', 'g-translate', 'ios', 'javascript', 'php', 'upi-pay'])
})

test('material gen: a skill generated for Material alone carries no other pack word and its files reproduce', async () => {
  const only = await genSkill({ only: [materialPack], glossaryDir: glossaryOf(['material']) })
  for (const f of ['SKILL.md', 'references/ios.md', 'references/android.md', 'references/web.md', 'references/styles.md', 'references/attribution.md']) {
    const text = fs.readFileSync(path.join(only.dir, f), 'utf8').replace('(Phosphor `repeat` is tagged music)', '')
    assert.doesNotMatch(text, /Solar|solar|Lucide|lucide|Heroicons|heroicons|Phosphor|phosphor|Tabler|tabler|Bootstrap|bootstrap/, `${f} (material only)`)
  }
  assert.equal(JSON.parse(runAll(['packs', '--json'], { cli: only.cli }).out).length, 1)
  assert.equal(JSON.parse(runAll(['get', '3d-rotation', '--style', 'rounded-fill', '--platform', 'react', '--json'], { cli: only.cli }).out).pack, 'material', 'with one pack the pack is implicit')
  const filled = JSON.parse(runAll(['search', 'home filled', '--json'], { cli: only.cli }).out)
  assert.equal(filled.results[0].name, 'home')
  assert.equal(filled.lookRead.byPack.material.style, 'outlined-fill')
  assert.equal(JSON.parse(runAll(['search', 'home filled', '--style', 'sharp', '--json'], { cli: only.cli }).out).lookRead.byPack.material.style, 'sharp-fill')
  only.cleanup()
})

test('material apple: every swiftui/uikit/appkit snippet names a case that exists in the generated MaterialSymbol enum (digit names with their underscore), in every style', () => {
  const dir = path.join(ROOT, 'apple', 'Sources', 'MaterialSymbolsCore')
  const file = fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).find((f) => f.endsWith('.swift') && /enum MaterialSymbol\b/.test(fs.readFileSync(f, 'utf8'))) : null
  if (!file) return // the apple emitter has not produced the Material target
  const cases = new Map()
  for (const m of fs.readFileSync(file, 'utf8').matchAll(/^\s*case `?(\w+)`?(?: = "([^"]+)")?\s*$/gm)) cases.set(m[1], m[2] ?? m[1])
  assert.equal(cases.size, materialPack.names.length)
  const cli = lib.loadPacks().find((p) => p.id === 'material')
  for (const name of materialPack.names) {
    for (const platform of ['swiftui', 'uikit', 'appkit']) {
      for (const style of ['outlined', 'rounded-fill']) {
        const ref = lib.snippet(cli, name, style, platform).ref
        const id = ref.match(/\(\.?(?:materialSymbol: )?\.(\w+), \.\w+\)$/)
        assert.ok(id, `${name}/${platform}: cannot parse ${ref}`)
        assert.equal(cases.get(id[1]), name, `${name}/${platform}: .${id[1]} is not a MaterialSymbol case with that raw value`)
      }
    }
  }
})

// Compiles the printed Material Apple snippets for real (a digit-leading name in a -fill style, a name that ends in -fill, every family). Slow, macOS + Xcode only:
//   ICONKIT_SWIFT=1 node --test --test-name-pattern="material apple: printed" tools/test/skill.test.mjs
test('material apple: printed snippets compile in a throwaway consumer package (macOS swift build, iOS Simulator xcodebuild)', { skip: !process.env.ICONKIT_SWIFT && 'set ICONKIT_SWIFT=1 (needs macOS + Xcode)' }, (t) => {
  const cases = [['home', 'outlined'], ['home', 'outlined-fill'], ['favorite', 'rounded-fill'], ['3d-rotation', 'outlined'], ['3d-rotation', 'sharp-fill'], ['10k', 'rounded'], ['123', 'outlined-fill'], ['format-color-fill', 'sharp']]
  const build = (platforms, command) => {
    const dir = tempDir(t, 'iconkit-consumer-material-')
    const src = path.join(dir, 'Sources', 'Consumer')
    fs.mkdirSync(src, { recursive: true })
    const products = new Set()
    for (const platform of platforms) {
      for (const [name, style] of cases) {
        const j = getM(name, style, platform)
        for (const l of j.dependency.lines) { const m = l.match(/\.product\(name: "([^"]+)"/); if (m) products.add(m[1]) }
        const expr = j.code.filter((l) => !l.startsWith('import ') && l.trim()).join('\n')
        const imports = j.code.filter((l) => l.startsWith('import ')).join('\n')
        const fn = `use_${platform}_${naming.camel(name)}_${naming.camel(style)}`
        const body = platform === 'swiftui' ? `import SwiftUI\n@MainActor func ${fn}() -> some View {\n    ${expr}\n}` : `@MainActor func ${fn}() {\n    let _ = ${expr}\n}`
        fs.writeFileSync(path.join(src, `${platform}_${fn}.swift`), `${imports}\n${body}\n`)
      }
    }
    // the selected state the skill describes (outlined idle, outlined-fill selected: a ternary on the style argument), and the accessibility forms references/ios.md documents
    fs.writeFileSync(path.join(src, 'selected.swift'), `import SwiftUI
import MaterialSymbolsOutlined
import MaterialSymbolsOutlinedFill
@MainActor func tab(selected: Bool) -> some View {
    VStack {
        Image(materialSymbol: .home, selected ? .outlinedFill : .outlined)
        Image(materialSymbol: ._3dRotation, .outlined, label: Text("3D"))
        Image(decorativeMaterialSymbol: .settings, .outlinedFill)
        Label("Cài đặt", materialSymbol: .settings, .outlined)
        Text(MaterialSymbol._123.accessibilityLabel)
        Text(MaterialSymbol(rawValue: "3d-rotation")?.accessibilityLabel ?? "")
    }
}
`)
    fs.writeFileSync(path.join(dir, 'Package.swift'), `// swift-tools-version: 5.9
import PackageDescription
let package = Package(
    name: "Consumer",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [.library(name: "Consumer", targets: ["Consumer"])],
    dependencies: [${SWIFT_SOURCE.dependency}],
    targets: [.target(name: "Consumer", dependencies: [${[...products, 'MaterialSymbolsOutlined', 'MaterialSymbolsOutlinedFill'].filter((p, i, all) => all.indexOf(p) === i).map((p) => `.product(name: "${p}", package: ${JSON.stringify(SWIFT_SOURCE.packageName)})`).join(', ')}])]
)
`)
    const cmd = consumerCommand(command, dir) // build products stay inside dir, which tempDir removes
    return spawnSync(cmd[0], cmd.slice(1), { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 })
  }
  const mac = build(['swiftui', 'appkit'], ['swift', 'build'])
  assert.equal(mac.status, 0, (mac.stdout + mac.stderr).split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
  const ios = build(['swiftui', 'uikit'], ['xcodebuild', '-scheme', 'Consumer', '-destination', 'generic/platform=iOS Simulator', 'build'])
  assert.equal(ios.status, 0, (ios.stdout + ios.stderr).split('\n').filter((l) => /error:/.test(l)).slice(0, 5).join('\n'))
})
