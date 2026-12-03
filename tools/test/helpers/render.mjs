// Shared rasterization helpers for tests: render SVG text to pixels and
// compare two renders. Used by the foundation tests and by every platform's
// parity test.

import { Resvg } from '@resvg/resvg-js'

/**
 * Rasterize SVG text to RGBA pixels, painting currentColor black.
 * loadSystemFonts: false matters: icons have no text, and scanning system
 * fonts costs ~190 ms per render.
 * @param {string} svgText
 * @param {number} [size] output width/height in pixels
 * @returns {Uint8Array | Buffer}
 */
export function render(svgText, size = 64) {
  const resvg = new Resvg(svgText.replace(/currentColor/g, '#000'), {
    fitTo: { mode: 'width', value: size },
    font: { loadSystemFonts: false },
  })
  return resvg.render().pixels
}

/** PNG bytes for the same render (for writing contact sheets / debugging). */
export function renderPng(svgText, size = 64) {
  const resvg = new Resvg(svgText.replace(/currentColor/g, '#000'), {
    fitTo: { mode: 'width', value: size },
    font: { loadSystemFonts: false },
  })
  return resvg.render().asPng()
}

/** How many icons a comparison loop renders before it lets the event loop turn (see compareToUpstream). */
export const YIELD_EVERY = 100
/** Resolves on the next turn of the event loop, after pending native finalizers have run. */
export const nextTurn = () => new Promise((resolve) => setImmediate(resolve))

/** Number of pixels whose alpha differs by more than `tolerance` (0-255). */
export function diffPixels(a, b, tolerance = 8) {
  if (a.length !== b.length) throw new Error(`diffPixels: size mismatch (${a.length} vs ${b.length})`)
  let count = 0
  for (let i = 3; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > tolerance) count += 1
  return count
}

/** Static SVG options for a pack (literal mode). */
export function literalOptions(pack) {
  return { defaultStrokeWidth: pack.meta.defaultStrokeWidth, secondaryOpacity: pack.meta.secondaryOpacity }
}

/**
 * The upstream source of one icon, ready to render: as shipped, except that a
 * pack's CSS-variable duotone marker (`style="...--<pack>-secondary..."`) is
 * made static, which is what the IR's literal mode expresses. For a pack
 * without duotone styles (Lucide) this is the file as shipped.
 */
export function referenceSvg(pack, name, style) {
  const text = pack.readSvg(name, style)
  if (pack.meta.secondaryOpacity === undefined) return text
  return text.replace(new RegExp(`style="[^"]*--${pack.id}-secondary[^"]*"`, 'g'), `opacity="${pack.meta.secondaryOpacity}"`)
}

/** True when the upstream file contains a <mask> (those icons are deliberately rendered differently, see ir.mjs maskToClip). */
export const hasMask = (pack, name, style) => pack.readSvg(name, style).includes('<mask')

/**
 * Render parity of an emitter's output against the upstream source, for every
 * icon of every style of a pack. Platform tests reuse it with their own
 * `produce`: any function that turns (icon IR, name, style id) into standalone
 * SVG text in the pack's 24x24 space (the web test passes its serialized SVG,
 * the Apple test the generated imageset SVG, the Android test the SVG a
 * VectorDrawable converts back to, ...).
 *
 * Icons with a <mask> are counted and skipped.
 *
 * @param {import('../../lib/pack.mjs').Pack} pack
 * @param {(icon: object, name: string, style: string) => string} produce
 * @param {{ size?: number | ((styleId: string) => number), tolerance?: number, styles?: string[], names?: string[] }} [options]
 *   size: raster width in pixels, or a function of the style id (a pack whose styles draw on different grids compares each at its own size)
 * @returns {Promise<{ checked: number, masked: number, worst: {icon: string, diff: number}[] }>} worst: icons with any differing pixel, largest first
 *
 * Async on purpose: resvg frees the native memory of a render (the pixmap and the parsed tree) only when the event loop
 * turns. A synchronous loop over a whole pack kept every render alive until the test returned (more than 10 GB for
 * Material Symbols at 240 px, which stopped a 16 GB CI runner), so the loop yields every YIELD_EVERY icons.
 */
export async function compareToUpstream(pack, produce, options = {}) {
  const worst = []
  let masked = 0
  let checked = 0
  for (const style of pack.styles) {
    if (options.styles && !options.styles.includes(style.id)) continue
    // only the icons the style has (a style of partial coverage has fewer than the pack)
    for (const name of options.names ?? pack.namesIn(style.id)) {
      if (hasMask(pack, name, style.id)) {
        masked += 1
        continue
      }
      const px = typeof options.size === 'function' ? options.size(style.id) : options.size
      const diff = diffPixels(render(referenceSvg(pack, name, style.id), px), render(produce(pack.ir(name, style.id), name, style.id), px), options.tolerance)
      checked += 1
      if (diff > 0) worst.push({ icon: `${style.id}/${name}`, diff })
      if (checked % YIELD_EVERY === 0) await nextTurn()
    }
  }
  worst.sort((a, b) => b.diff - a.diff)
  return { checked, masked, worst }
}
