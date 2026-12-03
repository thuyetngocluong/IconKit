#!/usr/bin/env node
// Icon library generator.
//
//   node tools/cli.mjs gen [--only apple,android,web,skill] [--pack solar]
//   node tools/cli.mjs check [--pack solar]
//   node tools/cli.mjs lint-search [--pack solar]   review aid: preferred keys vs glossary phrases (never fails)
//
// `gen` runs each target's emitter (tools/emit/<target>.mjs), then rewrites the
// repository NOTICE from every pack in icons.config.json. `check` parses every
// icon of every style into IR and reports what it found, without writing anything.

import path from 'node:path'
import { pathToFileURL } from 'node:url'
import * as fsx from './lib/fsx.mjs'
import * as ir from './lib/ir.mjs'
import * as naming from './lib/naming.mjs'
import { noticeText } from './lib/notice.mjs'
import { identifierStems } from './lib/naming.mjs'
import { ROOT, loadConfig, loadPack } from './lib/pack.mjs'
import * as svg from './lib/svg.mjs'

const TARGETS = ['apple', 'android', 'web', 'skill']

function parseArgs(argv) {
  const [command, ...rest] = argv
  const flags = {}
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i]
    if (!arg.startsWith('--')) throw new Error(`Unexpected argument "${arg}"`)
    const eq = arg.indexOf('=')
    if (eq !== -1) flags[arg.slice(2, eq)] = arg.slice(eq + 1)
    else if (rest[i + 1] !== undefined && !rest[i + 1].startsWith('--')) flags[arg.slice(2)] = rest[++i]
    else flags[arg.slice(2)] = true
  }
  return { command, flags }
}

/**
 * Context handed to every emitter. `packs` is the requested subset, except for an emitter that exports `packWide = true`.
 * @typedef {Object} EmitContext
 * @property {string} root                 repository root (absolute)
 * @property {object} config               icons.config.json
 * @property {import('./lib/pack.mjs').Pack[]} packs   every configured pack, loaded
 * @property {typeof naming} naming
 * @property {typeof ir} ir
 * @property {typeof svg} svg
 * @property {typeof fsx} fsx
 * @property {(msg: string) => void} log
 */

/** Every pack of icons.config.json, in config order, reusing the ones already loaded. */
async function allConfiguredPacks(loaded) {
  const all = []
  for (const id of loadConfig().packs) all.push(loaded.find((p) => p.id === id) ?? (await loadPack(id)))
  return all
}

/**
 * Pack features an emitter must opt into, because generating a pack that uses one without the emitter handling it would write wrong output:
 *   identifierStems  pack.json "identifiers" differs from the defaults (<Pack>Icons, <Pack>Icon, the pack id)
 *   styleSizes       the styles do not all draw on the same viewBox
 *   displaySize      a style is shown at a size other than its viewBox side (Phosphor: drawn on 256, shown at 24): width/height,
 *                    dp/pt and default sizes come from displaySize(ir) / pack.sizeOf(style).display, coordinates from the viewBox
 *   fillOnly         the pack has no stroke style at all: nothing may advertise or default a stroke width for it
 *   partialCoverage  a style exists for only some icons (pack.json "coverage": "partial"): every loop over names x styles must use
 *                    pack.namesIn(style) / pack.has(name, style), and an unavailable combination must not be referencable on any platform
 *   shapeOpacity     an icon has a shape with a constant opacity (IR shape.opacity, Tabler brand-parsinta): every output format must carry it
 *   digitNames       a canonical name starts with a digit (Bootstrap 0-circle, 123): every identifier is spelled by naming.camel / pascal / fileStems
 *                    (one leading underscore, naming.digitSafe), and nothing may build an identifier, a file stem or a symbol from the raw name
 *   viewBoxOrigin   a style's viewBox does not start at 0 0 (Material Symbols: 0 -960 960 960; pack.json "viewBoxOrigin", IR `origin`): every place that writes or
 *                   reads a viewBox or a viewport must use viewBoxAttr(ir) / viewBoxOrigin(ir) (tools/lib/ir.mjs), the Android emitters must translate the path
 *                   by the negated origin, and nothing may assume the viewBox is "0 0 <size> <size>"
 * An emitter that handles a feature lists it in `export const supports = ['identifierStems', 'styleSizes']`.
 * @param {import('./lib/pack.mjs').Pack} pack
 */
function packNeeds(pack) {
  const defaults = identifierStems({ id: pack.id })
  const stems = pack.stems
  const needs = []
  if (stems.collection !== defaults.collection || stems.icon !== defaults.icon || stems.label !== defaults.label) needs.push('identifierStems')
  if (new Set(pack.styles.map((s) => pack.viewBoxOf(s.id))).size > 1) needs.push('styleSizes')
  if (pack.styles.some((s) => pack.sizeOf(s.id).display !== pack.viewBoxOf(s.id))) needs.push('displaySize')
  if (pack.styles.every((s) => s.kind === 'fill')) needs.push('fillOnly')
  if (pack.hasPartialStyle) needs.push('partialCoverage')
  if (pack.shapeOpacity) needs.push('shapeOpacity')
  if (pack.names.some(naming.startsWithDigit)) needs.push('digitNames')
  if (pack.hasViewBoxOrigin) needs.push('viewBoxOrigin')
  return needs
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2))
  if (!command || command === 'help' || flags.help) {
    console.log('Usage:\n  node tools/cli.mjs gen [--only apple,android,web,skill] [--pack <id>]\n  node tools/cli.mjs check [--pack <id>]\n  node tools/cli.mjs lint-search [--pack <id>]')
    return
  }
  const config = loadConfig()
  const packIds = flags.pack ? String(flags.pack).split(',') : config.packs
  const started = performance.now()
  const packs = []
  for (const id of packIds) packs.push(await loadPack(id))

  // Two packs of one repository must not end up with the same public name: checked on every configured pack, whichever subset was requested.
  const configured = await allConfiguredPacks(packs)
  naming.assertPacksCompatible(configured, config)

  if (command === 'lint-search') {
    const { lintSearch, formatLintSearch, lintViSpellings } = await import('./emit/skill/lint-search.mjs')
    console.log(formatLintSearch(lintSearch(packs, { configured: config.packs }), { spellings: lintViSpellings(configured) }))
    return
  }

  if (command === 'check') {
    for (const pack of packs) {
      let shapes = 0
      let secondary = 0
      let clipped = 0
      let rotated = 0
      let mixed = 0
      let opaque = 0
      let files = 0
      const perStyle = new Map() // style id -> { icons with a secondary layer, secondary shapes, names without one }
      for (const style of pack.styles) {
        const stat = { withSecondary: 0, shapes: 0, without: [] }
        perStyle.set(style.id, stat)
        for (const name of pack.namesIn(style.id)) {
          files += 1
          const icon = pack.ir(name, style.id)
          if (style.duotone) {
            if (ir.hasSecondary(icon)) stat.withSecondary += 1
            else stat.without.push(name)
          }
          for (const shape of ir.flattenShapes(icon)) {
            shapes += 1
            if (shape.secondary) {
              secondary += 1
              stat.shapes += 1
            }
            if (shape.clip) clipped += 1
            if (shape.rotate) rotated += 1
            if (shape.fill && shape.stroke) mixed += 1
            if (shape.opacity !== undefined) opaque += 1
          }
        }
      }
      console.log(
        `${pack.id}: ${pack.hasPartialStyle ? `${pack.names.length} icons, ${files} icon files in ${pack.styles.length} styles` : `${pack.names.length} icons x ${pack.styles.length} styles = ${pack.names.length * pack.styles.length}`} ok ` +
          `(${shapes} shapes, ${secondary} secondary, ${clipped} clipped, ${rotated} rotated, ${pack.categories.length} categories` +
          `${mixed ? `, ${mixed} filled and stroked` : ''}${opaque ? `, ${opaque} with a constant opacity` : ''}${pack.singleStyle ? ', single style' : ''}${new Set(pack.styles.map((s) => pack.viewBoxOf(s.id))).size > 1 ? `, viewBox ${pack.styles.map((s) => `${s.id} ${pack.viewBoxOf(s.id)}`).join(' / ')}` : ''}, ${pack.icons.reduce((n, i) => n + i.formerNames.length, 0)} former names)`,
      )
      if (pack.hasPartialStyle) {
        console.log(`  coverage: ${pack.styles.map((s) => (pack.isPartial(s.id) ? `${s.id} ${pack.countIn(s.id)} of ${pack.names.length} icons (partial)` : `${s.id} ${pack.countIn(s.id)} (all)`)).join(', ')}`)
      }
      if (pack.brandIcons.length) console.log(`  brand icons: ${pack.brandIcons.length} third-party logos (trademarks; category ${pack.icons.find((i) => i.name === pack.brandIcons[0]).category})`)
      if (pack.twinPairs.length) {
        const lone = pack.names.filter((n) => n.split('-').includes('fill') && pack.twinOf(n) === null)
        console.log(`  twins: ${pack.twinPairs.length} outline/fill pairs (${pack.twinPairs.length * 2} icons); ${lone.length} icon${lone.length === 1 ? '' : 's'} with "fill" in the name and no twin${lone.length ? ` (${lone.join(', ')})` : ''}`)
      }
      if (pack.meta.formerNamesNote) console.log(`  former names: none (${pack.meta.formerNamesNote})`)
      const digits = pack.names.filter(naming.startsWithDigit)
      if (digits.length) console.log(`  digit-leading names: ${digits.length} (identifiers get one leading underscore: ${digits[0]} -> ${naming.camel(digits[0])})`)
      if (pack.hasViewBoxOrigin) {
        console.log(`  viewBox origin: ${pack.styles.map((s) => `${s.id} ${ir.viewBoxAttr({ size: pack.viewBoxOf(s.id), origin: pack.originOf(s.id) })}`).join('; ')} (coordinates are kept as in the source; every icon's IR carries the origin)`)
      }
      if (pack.styles.some((s) => pack.sizeOf(s.id).display !== pack.viewBoxOf(s.id))) {
        console.log(`  sizes: ${pack.styles.map((s) => `${s.id} drawn on ${pack.viewBoxOf(s.id)}, shown at ${pack.sizeOf(s.id).display}`).join('; ')}`)
      }
      for (const style of pack.styles.filter((s) => s.duotone)) {
        const stat = perStyle.get(style.id)
        console.log(
          `  ${style.id}: ${stat.withSecondary} icons with a secondary layer (${stat.shapes} secondary shapes, opacity ${pack.meta.secondaryOpacity}), ` +
            `${stat.without.length} without${stat.without.length ? ` (${stat.without.join(', ')}: drawn opaque)` : ''}`,
        )
      }
    }
    console.log(`naming: ${configured.map((p) => p.id).join(', ')} have no colliding public names`)
    console.log(`check passed in ${((performance.now() - started) / 1000).toFixed(1)}s`)
    return
  }

  if (command !== 'gen') throw new Error(`Unknown command "${command}"`)
  const only = flags.only ? String(flags.only).split(',') : TARGETS
  for (const target of only) if (!TARGETS.includes(target)) throw new Error(`Unknown target "${target}"`)

  for (const target of only) {
    const t0 = performance.now()
    const mod = await import(pathToFileURL(path.join(ROOT, 'tools', 'emit', `${target}.mjs`)).href)
    // An emitter whose output is one thing for all packs (the skill) is always built from every configured pack, whichever subset was requested.
    const wanted = mod.packWide === true ? configured : packs
    // A pack that needs a feature this emitter does not support yet: refused when it was asked for by name, skipped (loudly) when it only came along from the config.
    const requested = flags.pack ? new Set(packIds) : new Set()
    const targetPacks = []
    const skipped = new Set()
    for (const pack of wanted) {
      const missing = packNeeds(pack).filter((need) => !(mod.supports ?? []).includes(need))
      if (missing.length === 0) targetPacks.push(pack)
      else if (requested.has(pack.id)) throw new Error(`[${target}] the ${target} emitter does not support ${pack.id} yet (${missing.join(', ')}); run it for the other packs with --pack <ids>`)
      else {
        skipped.add(pack.id)
        console.log(`[${target}] skipping ${pack.id}: the ${target} emitter does not support ${missing.join(', ')} yet`)
      }
    }
    // Manifests and sample indexes list `config.packs`: a pack the emitter skips must not appear there either (its output does not exist).
    for (const pack of configured) {
      if (!skipped.has(pack.id) && packNeeds(pack).some((need) => !(mod.supports ?? []).includes(need))) {
        skipped.add(pack.id)
        console.log(`[${target}] leaving ${pack.id} out of the manifests: the ${target} emitter does not support it yet`)
      }
    }
    const emitConfig = skipped.size ? { ...config, packs: config.packs.filter((id) => !skipped.has(id)) } : config
    /** @type {EmitContext} */
    const ctx = { root: ROOT, config: emitConfig, packs: targetPacks, naming, ir, svg, fsx, log: (msg) => console.log(`[${target}] ${msg}`) }
    await mod.emit(ctx)
    console.log(`[${target}] done in ${((performance.now() - t0) / 1000).toFixed(1)}s`)
  }

  // The repository NOTICE always covers every configured pack, whichever subset was generated.
  const allPacks = await allConfiguredPacks(packs)
  const noticeFile = path.join(ROOT, 'NOTICE')
  if (fsx.writeIfChanged(noticeFile, noticeText(allPacks, { subject: 'repository' }))) console.log('[notice] NOTICE written')
}

main().catch((error) => {
  console.error(error.stack ?? String(error))
  process.exit(1)
})
