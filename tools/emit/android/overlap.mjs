// Duotone secondary-group overlap for Android.
//
// In the SVG (IR) a secondary group is composited as ONE layer at the secondary opacity, so where
// two children of the group overlap the result is still opacity x 1. VectorDrawable and Compose
// groups have no alpha, so the emitters bake the opacity into every leaf, which paints the overlap
// twice and makes it darker.
//
// A single path, however, is painted with ONE coverage: Skia strokes a whole path into one outline
// and fills a whole path once, so overlaps *inside* one path are never doubled. Therefore, for every
// secondary group whose children genuinely overlap, the children are rewritten into fewer shapes:
//
//   - stroke-only children that share width / cap / join (and rotate / clip) become ONE path with
//     several subpaths;
//   - fill-only children that share rotate / clip are replaced by their geometric union (path-bool,
//     used at generation time only, for the affected groups only), emitted as one path.
//
// Overlap is detected on rendered pixels, not by icon name: two children overlap when some pixel is
// more than half covered by both (pixels that are only anti-aliasing seams between touching shapes
// never are). Groups without such an overlap are returned untouched, so the output for the other
// icons does not change. After rewriting, the result is checked again; anything that still overlaps
// (for example a fill that touches a stroke) is reported in `unresolved` instead of silently emitted.

import { Resvg } from '@resvg/resvg-js'
import * as PB from 'path-bool'
import { shapeToPathData } from '../../lib/ir.mjs'
import { irToSvg } from '../../lib/svg.mjs'

const RASTER = 256
const COVERED = 128 // alpha (0-255) above which a pixel counts as covered

const pathOnly = (shape) => {
  if (shape.tag === 'path') return shape
  const { cx, cy, r, rx, ry, x, y, width, height, ...rest } = shape
  return { ...rest, tag: 'path', d: shapeToPathData(shape) }
}

function coverage(shape, ir, options) {
  const single = { ...ir, nodes: [{ ...shape, secondary: false }] }
  const svg = irToSvg(single, { ...options, width: ir.size, height: ir.size })
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: RASTER }, font: { loadSystemFonts: false } })
  return resvg.render().pixels
}

/** True when any two of the shapes cover a common pixel (each by more than half). */
export function shapesOverlap(shapes, ir, options) {
  if (shapes.length < 2) return false
  const px = shapes.map((s) => coverage(s, ir, options))
  for (let a = 0; a < px.length; a += 1) {
    for (let b = a + 1; b < px.length; b += 1) {
      for (let i = 3; i < px[a].length; i += 4) if (px[a][i] > COVERED && px[b][i] > COVERED) return true
    }
  }
  return false
}

// --- path data helpers ------------------------------------------------------

const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i
const fmt = (n) => {
  const s = Number(n.toFixed(5)).toString()
  return s === '-0' ? '0' : s
}

/** Re-serialize path-bool output compactly: 5 decimals, every subpath closed. */
function compact(pathData) {
  const tokens = pathData.match(/[A-Za-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []
  let out = ''
  let open = false
  let prev = ''
  for (const t of tokens) {
    if (NUMBER.test(t)) {
      out += (prev === 'num' ? ' ' : '') + fmt(Number(t))
      prev = 'num'
    } else {
      const cmd = t.toUpperCase()
      if (cmd === 'Z') {
        out += 'Z'
        open = false
      } else {
        if (cmd === 'M' && open) out += 'Z'
        open = true
        out += t
      }
      prev = 'cmd'
    }
  }
  return open ? `${out}Z` : out
}

/** A path's first moveto is always absolute, but once appended to another path "m" would be relative. */
function absoluteStart(d) {
  const m = /^\s*m\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/i.exec(d)
  if (!m || d.trimStart()[0] === 'M') return d.trim()
  const rest = d.slice(m[0].length)
  return `M${m[1]} ${m[2]}${/^\s*[-+.\d]/.test(rest) ? 'l' : ''}${rest}`.trim()
}

// --- rewriting ----------------------------------------------------------------

const transformKey = (s) => JSON.stringify([s.rotate ?? null, s.clip ?? null])
const fillKey = (s) => `fill:${transformKey(s)}`
// The join is not part of the key: a stroke without corners paints the same whatever its join is.
const strokeKey = (s) => `stroke:${JSON.stringify([s.strokeWidth ?? null, s.strokeLinecap ?? null, transformKey(s)])}`
const keyOf = (s) => (s.fill && !s.stroke ? fillKey(s) : s.stroke && !s.fill ? strokeKey(s) : null)

function unionFills(shapes) {
  const input = shapes.map((s) => ({
    path: PB.pathFromPathData(s.d),
    fillRule: s.fillRule === 'evenodd' ? PB.FillRule.EvenOdd : PB.FillRule.NonZero,
  }))
  const parts = new PB.PathBoolean(input).get(PB.PathBooleanOperation.Union)
  const { rotate, clip } = shapes[0]
  const merged = {
    tag: 'path',
    d: compact(parts.map(PB.pathToPathData).join(' ')),
    fill: true,
    // Union outlines are disjoint rings (holes included), so even-odd is exact whatever the hole winding is.
    fillRule: 'evenodd',
    stroke: false,
    secondary: false,
  }
  if (rotate) merged.rotate = rotate
  if (clip) merged.clip = clip
  return merged
}

const withJoin = (shape, join) => {
  const { strokeLinejoin, ...rest } = shape
  return join === undefined ? rest : { ...rest, strokeLinejoin: join }
}

/** Largest alpha difference between two renders of the same shape. */
const maxAlphaDiff = (a, b) => {
  let max = 0
  for (let i = 3; i < a.length; i += 4) max = Math.max(max, Math.abs(a[i] - b[i]))
  return max
}

/**
 * Merge strokes of one width/cap into as few paths as possible. Strokes whose join differs are put
 * on one path only when the join provably does not change how that stroke renders (measured on
 * pixels); otherwise they stay separate.
 */
function mergeStrokes(shapes, ir, options) {
  const joins = [...new Set(shapes.map((s) => s.strokeLinejoin))]
  const own = shapes.map((s) => coverage(s, ir, options))
  const groups = []
  const left = shapes.map((s, i) => i)
  while (left.length) {
    const seed = left[0]
    // Try the seed's join first, then the others, as the join of the merged path.
    const candidates = [shapes[seed].strokeLinejoin, ...joins.filter((j) => j !== shapes[seed].strokeLinejoin)]
    let taken = null
    for (const join of candidates) {
      const fits = left.filter(
        (i) => shapes[i].strokeLinejoin === join || maxAlphaDiff(coverage(withJoin(shapes[i], join), ir, options), own[i]) <= 8,
      )
      if (fits.includes(seed) && (taken === null || fits.length > taken.fits.length)) taken = { join, fits }
    }
    groups.push(taken)
    for (const i of taken.fits) left.splice(left.indexOf(i), 1)
  }
  return groups.map(({ join, fits }) => {
    if (fits.length === 1) return shapes[fits[0]]
    return { ...withJoin(shapes[fits[0]], join), d: fits.map((i) => absoluteStart(shapes[i].d)).join('') }
  })
}

/** Rewrite the children of one overlapping group. Returns the new children. */
function rewriteChildren(children, ir, options) {
  const shapes = children.map(pathOnly)
  const buckets = new Map()
  for (const s of shapes) {
    const key = keyOf(s)
    if (key === null) continue
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(s)
  }
  const result = []
  const done = new Set()
  for (const s of shapes) {
    const key = keyOf(s)
    if (key === null) {
      result.push(s)
    } else if (!done.has(key)) {
      done.add(key)
      const members = buckets.get(key)
      if (members.length === 1) result.push(members[0])
      else if (key.startsWith('fill:')) result.push(unionFills(members))
      else result.push(...mergeStrokes(members, ir, options))
    }
  }
  return result
}

/**
 * @param {object} ir
 * @param {{ defaultStrokeWidth: number, secondaryOpacity: number }} options  literal render options
 * @returns {{ ir: object, rewritten: number, unresolved: string[] }}
 */
export function resolveSecondaryOverlap(ir, options) {
  let rewritten = 0
  const unresolved = []
  const nodes = ir.nodes.map((node, index) => {
    if (node.tag !== 'g' || node.children.length < 2) return node
    if (!shapesOverlap(node.children, ir, options)) return node
    const children = rewriteChildren(node.children, ir, options)
    rewritten += 1
    if (shapesOverlap(children, ir, options)) unresolved.push(`${ir.style}/${ir.name} group #${index}`)
    return { ...node, children }
  })
  return { ir: rewritten ? { ...ir, nodes } : ir, rewritten, unresolved }
}
