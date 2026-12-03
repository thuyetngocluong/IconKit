// Source SVG -> platform-neutral icon IR.
//
// Every emitter (Apple, Android, Web, skill) consumes this IR and nothing else,
// so all platforms render the same geometry. The IR resolves everything that
// SVG leaves implicit (inherited paint, root stroke width, unused <defs>) and
// rejects anything it does not understand instead of passing it through.
//
// ---------------------------------------------------------------------------
// IR shape
// ---------------------------------------------------------------------------
// IconIR = {
//   pack: 'solar', name: 'heart', style: 'bold',
//   size: 24,                      // side of the square viewBox 0 0 size size: the grid THIS icon is drawn on
//                                  // (its style's "viewBox" in pack.json, else the pack's). It is not the size the icon is
//                                  // shown at: emitters take that from displaySize(ir).
//   display: 24,                   // the size the icon is shown at (pack.json "size", overridable per style; default: size).
//                                  // Phosphor: size 256, display 24. Read it through displaySize(ir), never as ir.size.
//   origin?: { x: number, y: number },   // the viewBox origin when it is NOT 0,0 (Material Symbols: viewBox="0 -960 960 960", so size 960,
//                                  // origin { x: 0, y: -960 }). ABSENT for every icon whose viewBox starts at 0 0 (every other pack),
//                                  // so the IR of those packs is unchanged. Coordinates are never rewritten: the path data is the source's,
//                                  // and the viewBox is (origin.x, origin.y, size, size). Read it through viewBoxOrigin(ir) and
//                                  // viewBoxAttr(ir), never as ir.origin.
//   nodes: IrNode[]
// }
//
// IrNode is either a group or a shape.
//
// Group: { tag: 'g', secondary: boolean, children: IrNode[] }
//   Groups survive only when they carry the duotone "secondary layer" flag.
//   Every other source group is flattened into its children.
//
// Shape: {
//   tag: 'path' | 'circle' | 'ellipse' | 'rect',   (<line>, <polyline> and <polygon> become 'path', see below)
//   // geometry, numbers kept as the source strings (no rounding):
//   d?            (path)
//   cx?, cy?, r?  (circle)       cx?, cy?, rx?, ry? (ellipse)
//   x?, y?, width?, height?, rx?, ry?  (rect; x/y default '0')
//   // paint, fully resolved (inheritance already applied):
//   fill: boolean,                 // true = painted with the tint colour
//   fillRule?: 'evenodd',          // omitted = nonzero
//   stroke: boolean,               // true = stroked with the tint colour
//   strokeWidth?: string,          // set ONLY when it overrides the pack default
//   strokeLinecap?: 'round' | 'square',   // omitted = butt
//   strokeLinejoin?: 'round' | 'bevel',   // omitted = miter
//   // optional:
//   secondary: boolean,            // duotone secondary layer (rendered at pack.secondaryOpacity)
//   rotate?: { angle: string, cx: string, cy: string },
//   clip?: string                  // path data; the shape is clipped to this region
//   opacity?: number               // constant opacity of this one shape, 0 < opacity < 1. Only where an adapter's exact rule
//                                  // (opts.shapeOpacity) accepts the source attribute (Tabler: brand-parsinta, outline, opacity=".5").
//                                  // It is not the duotone secondary layer: no tunable colour or opacity, and it never combines with it.
// }
//
// A pack's adapter may declare an implicit-fill rule (opts.implicitFill, Material Symbols): a shape that has neither a fill nor a stroke
// anywhere in its context is painted with the tint colour (SVG's default fill is black). The IR then says fill: true like for an explicit
// fill; there is no marker. Every other pack has no such rule and a shape with no paint still fails (validateIr).
//
// <line x1 y1 x2 y2>, <polyline points> and <polygon points> are rewritten to a
// path with exactly the same outline: "M x1 y1 L x2 y2", "M p0 L p1 L p2 ..."
// (polygon adds Z). Numbers keep their source spelling, so nothing is rounded
// and every platform strokes and fills the same geometry. A shape can be both
// filled and stroked (fill: true AND stroke: true), for example a Lucide dot
// drawn as <circle fill="currentColor"/> over inherited stroke attributes;
// emitters must paint the fill and the stroke of such a shape.
//
// A style of kind "stroke" is stroke-only except where an upstream "inside
// stroke" mask resolves to a plain filled shape (see maskToClip): such shapes
// are fills. `clip` remains only for masks that cannot be resolved that way;
// no icon of the solar pack needs it.
//
// Invariants (checked by validateIr): every shape has fill or stroke; a shape
// inside a secondary group does not itself carry secondary=true; groups never
// nest; no ids or references remain.

import { sameOutline, strokeCoversInterior } from './geometry.mjs'
import { parseXml } from './xml.mjs'

const SHAPES = new Set(['path', 'circle', 'ellipse', 'rect'])
// Elements the reader accepts; line, polyline and polygon leave the IR as paths.
const CONVERTED = new Set(['line', 'polyline', 'polygon'])
const INPUT_SHAPES = new Set([...SHAPES, ...CONVERTED])
const GEOMETRY = {
  line: ['x1', 'y1', 'x2', 'y2'],
  polyline: ['points'],
  polygon: ['points'],
  path: ['d'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
}
const INHERITED = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'clip-rule']
// Attributes every shape element may carry; its own geometry attributes (GEOMETRY) come on top.
// ('opacity' is listed too: it is checked against the adapter's secondary-layer rule before this list is consulted.)
const COMMON_SHAPE_ATTRS = [...INHERITED, 'style', 'transform', 'mask', 'clip-path', 'id', 'opacity']
const KNOWN_GROUP_ATTRS = new Set([...INHERITED, 'style', 'clip-path', 'id'])
const KNOWN_ROOT_ATTRS = new Set([...INHERITED, 'xmlns', 'width', 'height', 'viewBox', 'class'])

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/
// SVG path whitespace is space, tab, CR and LF only (not form feed, NBSP, ...).
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9eE., \t\r\n+-]+$/
const NON_NEGATIVE = new Set(['r', 'rx', 'ry', 'width', 'height'])

/**
 * The size, in points / dp / CSS px, an icon is shown at when nobody asks for another one
 * (Image intrinsic size, VectorDrawable width/height, Compose defaultWidth/Height, web default `size`).
 * Distinct from the viewBox side (`ir.size`), which is the grid the artwork is drawn on: Solar, Lucide and Heroicons
 * show at their grid (display = size); Phosphor is drawn on 256 and shown at 24.
 * Coordinates always use `ir.size`; outer dimensions (width/height, dp, pt, default `size` prop) always use this.
 * @param {{ size: number, display?: number }} ir   an icon IR (anything with the viewBox side as `size`; `display` defaults to it)
 * @returns {number}
 */
export function displaySize(ir) {
  return ir.display ?? ir.size
}

/**
 * The viewBox origin of an icon: its `origin`, or 0,0 when it has none (every pack but Material Symbols).
 * @param {{ origin?: { x: number, y: number } }} ir
 * @returns {{ x: number, y: number }}
 */
export function viewBoxOrigin(ir) {
  return ir.origin ?? { x: 0, y: 0 }
}

/**
 * The viewBox attribute value of an icon: "<x> <y> <size> <size>", "0 0 24 24" for the packs whose viewBox starts at 0 0, "0 -960 960 960"
 * for Material Symbols. Every emitter that writes a viewBox takes it from here.
 * @param {{ size: number, origin?: { x: number, y: number } }} ir
 * @returns {string}
 */
export function viewBoxAttr(ir) {
  const { x, y } = viewBoxOrigin(ir)
  return `${x} ${y} ${ir.size} ${ir.size}`
}

/**
 * @param {string} svgText
 * @param {{ pack: string, name: string, style: string, size: number, display?: number,
 *           origin?: { x: number, y: number },
 *           implicitFill?: (shape: { tag: string, attrs: Record<string, string> }, root: { attrs: Record<string, string> }) => boolean,
 *           defaultStrokeWidth: number,
 *           isSecondary: (styleAttr: string | undefined) => boolean,
 *           isSecondaryOpacity?: (opacityAttr: string) => boolean,
 *           shapeOpacity?: (opacityAttr: string) => number | undefined,
 *           isInvisibleShape?: (shape: { tag: string, attrs: Record<string, string>, first: boolean }) => boolean,
 *           normalizeShape?: (shape: { tag: string, attrs: Record<string, string> }) => Record<string, string> | undefined,
 *           rootAttributes?: Record<string, string> }} opts
 *   size: viewBox side of this icon's style (the source must declare exactly <origin.x> <origin.y> size size).
 *   origin: the viewBox origin of this icon's style (default 0,0). Kept on the IR only when it is not 0,0.
 *   implicitFill: the adapter's exact rule for a shape without any paint (Material Symbols: no fill and no stroke on the file means "filled with
 *   the tint colour"). It sees the element's own attributes and the root's, and is asked only for a shape whose context has neither a fill nor a
 *   stroke. Without the hook such a shape fails as "neither filled nor stroked", as in every other pack.
 *   display: the size the style is shown at (default: size).
 *   isSecondaryOpacity: the adapter's exact rule for an `opacity` attribute on a shape that marks the duotone secondary layer
 *   (Phosphor: opacity="0.2" in the duotone style). Without the hook, or when it returns false, any opacity attribute is rejected.
 *   shapeOpacity: the adapter's exact rule for an `opacity` attribute that is a constant opacity of one shape (Tabler: ".5" in the outline style);
 *   it returns the number, or undefined to refuse. Tried after isSecondaryOpacity.
 *   isInvisibleShape: the adapter's exact rule for a shape that draws nothing and is dropped (Tabler's invisible bounding box). It sees the element's tag,
 *   its own attributes (nothing inherited) and whether it is the first child of the root. Anything it does not accept goes through the normal checks,
 *   so an unpainted shape still fails.
 *   normalizeShape: the adapter's exact rule for an element whose markup says the same thing in a form the IR does not read (Bootstrap align-top:
 *   a rect flipped by transform="matrix(1 0 0 -1 6 15)" is the rect at y=3; opencollective: fill-opacity=".4" on a path without a stroke is opacity=".4").
 *   It sees the tag and the element's own attributes and returns the equivalent attributes, or undefined. The result is parsed like any other markup.
 *   rootAttributes: root attributes the pack's adapter accepts, each with exactly the one value listed
 *   (Heroicons: aria-hidden="true", data-slot="icon"); they carry no drawing information and are dropped.
 */
export function parseIcon(svgText, opts) {
  const where = `${opts.pack}/${opts.style}/${opts.name}`
  const fail = (msg) => {
    throw new Error(`[ir] ${where}: ${msg}`)
  }
  const root = parseXml(svgText)
  if (root.tag !== 'svg') fail(`root element is <${root.tag}>`)
  const origin = opts.origin ?? { x: 0, y: 0 }
  if (!Number.isInteger(origin.x) || !Number.isInteger(origin.y)) fail(`viewBox origin ${JSON.stringify(origin)} must be two integers`)
  const expectedBox = `${origin.x} ${origin.y} ${opts.size} ${opts.size}`
  if (root.attrs.viewBox !== expectedBox) fail(`viewBox is "${root.attrs.viewBox}", expected "${expectedBox}"`)
  const accepted = opts.rootAttributes ?? {}
  for (const [key, value] of Object.entries(root.attrs)) {
    if (KNOWN_ROOT_ATTRS.has(key) || key.startsWith('xmlns:')) continue
    if (Object.hasOwn(accepted, key)) {
      if (value !== accepted[key]) fail(`<svg> attribute ${key}="${value}": this pack accepts only ${key}="${accepted[key]}"`)
      continue
    }
    fail(`unsupported <svg> attribute "${key}"`)
  }

  /** A plain finite number: no units, no percentages. */
  const number = (value, what) => {
    if (typeof value !== 'string' || !NUMBER.test(value)) fail(`${what} "${value}" is not a plain number`)
    return Number(value)
  }

  // Collect referenced definitions (clip paths and masks) by id.
  /** @type {Map<string, import('./xml.mjs').XmlNode>} */
  const defsById = new Map()
  const collectDefs = (node, inDefs) => {
    for (const child of node.children) {
      if (child.tag === 'clipPath' || child.tag === 'mask') {
        if (!child.attrs.id) fail(`<${child.tag}> without id`)
        if (defsById.has(child.attrs.id)) fail(`duplicate id "${child.attrs.id}"`)
        // Only the plain forms are understood: units, transforms or regions on
        // the definition itself would change what it clips.
        const allowed = child.tag === 'mask' ? ['id', 'fill'] : ['id']
        for (const key of Object.keys(child.attrs)) {
          if (!allowed.includes(key)) fail(`unsupported <${child.tag}> attribute "${key}"`)
        }
        defsById.set(child.attrs.id, child)
      } else if (child.tag === 'defs') {
        collectDefs(child, true)
      } else if (child.tag === 'g') {
        collectDefs(child, inDefs)
      } else if (inDefs && !INPUT_SHAPES.has(child.tag)) {
        // Unreferenced shapes left in <defs> by the exporter are harmless and
        // ignored (nothing can reference them: <use> is not supported).
        fail(`unsupported element <${child.tag}> inside <defs>`)
      }
    }
  }
  collectDefs(root, false)

  const refId = (value) => {
    const m = /^url\(#([^)]+)\)$/.exec(value.trim())
    if (!m) fail(`unsupported reference "${value}"`)
    return m[1]
  }

  /** A clip-path is droppable when it is exactly the full canvas. */
  const isFullCanvasClip = (clipNode) => {
    if (clipNode.children.length !== 1) return false
    const r = clipNode.children[0]
    if (r.tag !== 'rect') return false
    const num = (v, d) => Number(v ?? d)
    return (
      num(r.attrs.x, 0) === origin.x && num(r.attrs.y, 0) === origin.y &&
      num(r.attrs.width, NaN) === opts.size && num(r.attrs.height, NaN) === opts.size &&
      !r.attrs.rx && !r.attrs.ry && !r.attrs.transform
    )
  }

  const checkClipPath = (value) => {
    const clipNode = defsById.get(refId(value))
    if (!clipNode || clipNode.tag !== 'clipPath') fail(`clip-path "${value}" does not resolve to a <clipPath>`)
    if (!isFullCanvasClip(clipNode)) fail(`non-trivial clip-path "${value}" is not supported yet`)
  }

  /**
   * Masks appear only as the Figma "inside stroke" export: a mask holding the
   * shape itself, applied to that same shape stroked at double width. The
   * intent is "keep the part of the stroke inside the shape", i.e. a clip to
   * the mask's geometry. (Upstream authors the mask with fill="currentColor",
   * which spec-correct renderers treat as near-black and so hide the shape;
   * clipping restores the evident design on every platform identically.)
   */
  const maskToClip = (value) => {
    const maskNode = defsById.get(refId(value))
    if (!maskNode || maskNode.tag !== 'mask') fail(`mask "${value}" does not resolve to a <mask>`)
    if (maskNode.children.length !== 1 || maskNode.children[0].tag !== 'path') {
      fail(`mask "${value}" is not a single <path>; unsupported`)
    }
    const maskPath = maskNode.children[0]
    for (const key of Object.keys(maskPath.attrs)) {
      if (key !== 'd') fail(`mask "${value}" path has unsupported attribute "${key}"`)
    }
    const d = maskPath.attrs.d
    if (!d || !PATH_DATA.test(d)) fail(`mask "${value}" path has no usable data`)
    return d
  }

  const parseRotate = (value) => {
    const m = /^rotate\(\s*(\S+?)[\s,]+(\S+?)[\s,]+(\S+?)\s*\)$/.exec(value.trim())
    if (!m) fail(`unsupported transform "${value}"`)
    for (const part of m.slice(1)) number(part, 'transform value')
    return { angle: m[1], cx: m[2], cy: m[3] }
  }

  /**
   * @param {import('./xml.mjs').XmlNode} node
   * @param {Record<string, string>} inherited
   * @param {boolean} inSecondary
   * @returns {object[]}
   */
  const walk = (node, inherited, inSecondary) => {
    const out = []
    for (const [index, original] of node.children.entries()) {
      if (original.tag === 'defs' || original.tag === 'clipPath' || original.tag === 'mask') continue
      if (opts.isInvisibleShape?.({ tag: original.tag, attrs: original.attrs, first: node === root && index === 0 }) === true) continue
      // The adapter's exact rule for the one markup form it spells differently from what the IR reads (Bootstrap: a flipped rect, a fill-opacity):
      // it returns the equivalent attributes, or undefined to leave the element alone. Everything it returns goes through the normal checks below.
      const rewritten = opts.normalizeShape?.({ tag: original.tag, attrs: original.attrs })
      const child = rewritten === undefined ? original : { ...original, attrs: rewritten }

      const ctx = { ...inherited }
      for (const key of INHERITED) if (child.attrs[key] !== undefined) ctx[key] = child.attrs[key]
      const styleSecondary = opts.isSecondary(child.attrs.style)
      if (child.attrs.style !== undefined && !styleSecondary) fail(`unsupported style attribute "${child.attrs.style}"`)
      // `opacity` is understood only where the adapter's exact rule says it marks the secondary layer, and only on a shape (a <g> with
      // opacity is rejected below as an unsupported attribute). Any other opacity would change the look and is never passed through.
      let opacitySecondary = false
      let constantOpacity
      if (child.attrs.opacity !== undefined && child.tag !== 'g') {
        opacitySecondary = opts.isSecondaryOpacity?.(child.attrs.opacity) === true
        if (!opacitySecondary) {
          constantOpacity = opts.shapeOpacity?.(child.attrs.opacity)
          if (constantOpacity === undefined) {
            fail(
              `unsupported opacity attribute "${child.attrs.opacity}"` +
                (opts.isSecondaryOpacity
                  ? ': this pack accepts opacity only as its exact secondary-layer marker, in the style that has one'
                  : opts.shapeOpacity
                    ? ': this pack accepts opacity only as its one exact constant opacity, in the style that has it'
                    : ': this pack has no opacity rule'),
            )
          }
          if (!(constantOpacity > 0 && constantOpacity < 1)) fail(`the adapter's opacity rule returned ${constantOpacity}, which is not between 0 and 1`)
          if (child.attrs.style !== undefined) fail('both a style and an opacity attribute on one shape')
          if (inSecondary) fail('a constant opacity on a shape of a secondary layer')
        } else if (child.attrs.style !== undefined) fail('both a style and an opacity attribute mark a secondary layer')
      }
      const secondaryHere = styleSecondary || opacitySecondary
      if (secondaryHere && inSecondary) fail('nested secondary layers')

      if (child.tag === 'g') {
        for (const key of Object.keys(child.attrs)) {
          if (!KNOWN_GROUP_ATTRS.has(key)) fail(`unsupported <g> attribute "${key}"`)
        }
        if (child.attrs['clip-path']) checkClipPath(child.attrs['clip-path'])
        const children = walk(child, ctx, inSecondary || secondaryHere)
        if (secondaryHere) {
          if (children.some((c) => c.tag === 'g')) fail('group nested inside a secondary group')
          out.push({ tag: 'g', secondary: true, children })
        } else {
          out.push(...children)
        }
        continue
      }

      if (!INPUT_SHAPES.has(child.tag)) fail(`unsupported element <${child.tag}>`)
      for (const key of Object.keys(child.attrs)) {
        if (!COMMON_SHAPE_ATTRS.includes(key) && !GEOMETRY[child.tag].includes(key)) fail(`unsupported <${child.tag}> attribute "${key}"`)
      }
      if (child.children.length) fail(`<${child.tag}> has children`)

      const paint = (value, what) => {
        if (value === undefined || value === 'none') return false
        if (value === 'currentColor') return true
        fail(`unsupported ${what} "${value}" (only currentColor/none)`)
      }
      const shape = { tag: child.tag }
      if (CONVERTED.has(child.tag)) {
        shape.tag = 'path'
        shape.d = convertedPathData(child, number, fail)
      } else {
        for (const key of GEOMETRY[child.tag]) {
          const value = child.attrs[key]
          if (value === undefined) continue
          if (key === 'd') {
            if (!PATH_DATA.test(value)) fail('<path> data contains unsupported characters')
          } else if (number(value, `<${child.tag}> ${key}`) < 0 && NON_NEGATIVE.has(key)) {
            fail(`<${child.tag}> ${key} "${value}" is negative`)
          }
          shape[key] = value
        }
      }
      const clipRule = ctx['clip-rule']
      if (clipRule !== undefined && clipRule !== 'evenodd' && clipRule !== 'nonzero') {
        fail(`unsupported clip-rule "${clipRule}"`)
      }
      // The adapter's exact implicit-fill rule: only for a shape that has no fill and no stroke at all in its context.
      const implicit = ctx.fill === undefined && ctx.stroke === undefined && opts.implicitFill?.({ tag: child.tag, attrs: child.attrs }, { attrs: root.attrs }) === true
      shape.fill = implicit ? true : paint(ctx.fill, 'fill')
      if (shape.fill) {
        const rule = ctx['fill-rule']
        if (rule === 'evenodd') shape.fillRule = 'evenodd'
        else if (rule !== undefined && rule !== 'nonzero') fail(`unsupported fill-rule "${rule}"`)
      }
      shape.stroke = paint(ctx.stroke, 'stroke')
      if (shape.stroke) {
        const width = ctx['stroke-width']
        if (width !== undefined) {
          if (number(width, 'stroke-width') <= 0) fail(`stroke-width "${width}" is not positive`)
          if (Number(width) !== opts.defaultStrokeWidth) shape.strokeWidth = width
        }
        const cap = ctx['stroke-linecap']
        if (cap === 'round' || cap === 'square') shape.strokeLinecap = cap
        else if (cap !== undefined && cap !== 'butt') fail(`unsupported stroke-linecap "${cap}"`)
        const join = ctx['stroke-linejoin']
        if (join === 'round' || join === 'bevel') shape.strokeLinejoin = join
        else if (join !== undefined && join !== 'miter') fail(`unsupported stroke-linejoin "${join}"`)
      }
      shape.secondary = secondaryHere
      if (constantOpacity !== undefined) shape.opacity = constantOpacity
      if (child.attrs.transform) shape.rotate = parseRotate(child.attrs.transform)
      if (child.attrs.mask) {
        // maskToClip is only valid for the "inside stroke" export: the shape
        // stroked at twice the normal width, of which the inner half is kept.
        if (!shape.stroke || shape.fill || Number(ctx['stroke-width']) !== opts.defaultStrokeWidth * 2) {
          fail('mask on a shape that is not a double-width stroke; unsupported')
        }
        const clip = maskToClip(child.attrs.mask)
        if (shape.tag === 'path' && sameOutline(clip, shape.d) && strokeCoversInterior(shape.d, opts.defaultStrokeWidth)) {
          // The shape is so small that the inner half of its stroke covers the
          // whole interior: the clipped stroke IS the filled shape. Emit the
          // fill, which needs no clip (and so no ids) on any platform.
          shape.fill = true
          shape.stroke = false
          delete shape.strokeWidth
          delete shape.strokeLinecap
          delete shape.strokeLinejoin
        } else {
          shape.clip = clip
        }
      }
      if (child.attrs['clip-path']) checkClipPath(child.attrs['clip-path'])
      out.push(shape)
    }
    return out
  }

  // Root-level inheritable attributes (Solar sets fill="none" stroke-width="1.5").
  const rootCtx = {}
  for (const key of INHERITED) if (root.attrs[key] !== undefined) rootCtx[key] = root.attrs[key]

  const ir = {
    pack: opts.pack,
    name: opts.name,
    style: opts.style,
    size: opts.size,
    display: opts.display ?? opts.size,
    ...(origin.x !== 0 || origin.y !== 0 ? { origin: { x: origin.x, y: origin.y } } : {}),
    nodes: walk(root, rootCtx, false),
  }
  validateIr(ir)
  return ir
}

/**
 * Exact path data for <line>, <polyline> and <polygon>. Numbers are validated
 * and copied as written; only the command letters are added.
 */
function convertedPathData(node, number, fail) {
  if (node.tag === 'line') {
    const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((key) => {
      const value = node.attrs[key] ?? '0'
      number(value, `<line> ${key}`)
      return value
    })
    return `M${x1} ${y1}L${x2} ${y2}`
  }
  const raw = node.attrs.points
  if (raw === undefined) fail(`<${node.tag}> without points`)
  const tokens = raw.trim().split(/[\s,]+/).filter(Boolean)
  for (const token of tokens) number(token, `<${node.tag}> point coordinate`)
  if (tokens.length % 2 !== 0) fail(`<${node.tag}> points has an odd number of coordinates`)
  if (tokens.length < 4) fail(`<${node.tag}> needs at least two points`)
  let d = ''
  for (let i = 0; i < tokens.length; i += 2) d += `${i === 0 ? 'M' : 'L'}${tokens[i]} ${tokens[i + 1]}`
  return node.tag === 'polygon' ? `${d}Z` : d
}

/** Throws when an IR breaks an invariant emitters rely on. */
export function validateIr(ir) {
  const where = `${ir.pack}/${ir.style}/${ir.name}`
  const fail = (msg) => {
    throw new Error(`[ir] ${where}: ${msg}`)
  }
  if (!ir.nodes.length) fail('icon has no shapes')
  if (ir.display !== undefined && !(Number.isInteger(ir.display) && ir.display > 0)) fail(`display size ${ir.display} is not a positive integer`)
  if (ir.origin !== undefined && !(Number.isInteger(ir.origin.x) && Number.isInteger(ir.origin.y) && (ir.origin.x !== 0 || ir.origin.y !== 0))) fail(`origin ${JSON.stringify(ir.origin)} must be two integers and is omitted when it is 0,0`)
  const checkShape = (shape, inGroup) => {
    if (!SHAPES.has(shape.tag)) fail(`unexpected node <${shape.tag}>`)
    if (!shape.fill && !shape.stroke) fail(`<${shape.tag}> is neither filled nor stroked`)
    if (inGroup && shape.secondary) fail('shape inside a secondary group is itself flagged secondary')
    if (shape.opacity !== undefined && !(shape.opacity > 0 && shape.opacity < 1 && !shape.secondary && !inGroup)) fail('shape opacity must be between 0 and 1 and cannot combine with a secondary layer')
    if (shape.tag === 'path' && !shape.d) fail('<path> without data')
    if (shape.tag === 'circle' && (shape.cx === undefined || shape.cy === undefined || shape.r === undefined)) {
      fail('<circle> missing cx/cy/r')
    }
    if (shape.tag === 'ellipse' && (shape.cx === undefined || shape.cy === undefined || shape.rx === undefined || shape.ry === undefined)) {
      fail('<ellipse> missing cx/cy/rx/ry')
    }
    if (shape.tag === 'rect' && (shape.width === undefined || shape.height === undefined)) {
      fail('<rect> missing width/height')
    }
  }
  for (const node of ir.nodes) {
    if (node.tag === 'g') {
      if (!node.secondary) fail('non-secondary group survived flattening')
      if (!node.children.length) fail('empty secondary group')
      for (const child of node.children) checkShape(child, true)
    } else {
      checkShape(node, false)
    }
  }
}

// ---------------------------------------------------------------------------
// Style availability: which icons exist in which style
// ---------------------------------------------------------------------------
// A style normally covers every icon of its pack (coverage "full", the default): that is the contract of the four first packs and of every
// emitter. A style may instead declare `"coverage": "partial"` in pack.json (Tabler: `filled` exists for 1,056 of 5,525 icons). The adapter
// then reports, per icon, the styles it has (IconMeta.styles; absent = all of the pack's styles) and this module turns that into the
// availability every emitter reads. The declaration and the data must agree, in both directions, or generation fails.

/**
 * @typedef {Object} Availability
 * @property {(name: string, style: string) => boolean} has        does the icon exist in the style (false for an unknown icon)
 * @property {(style: string) => string[]} namesIn                 names of the icons that exist in the style, in icon order
 * @property {(name: string) => string[]} stylesOf                 style ids the icon exists in, in the pack's style order
 * @property {(style: string) => number} countIn
 * @property {(style: string) => boolean} isPartial                the style is declared "coverage": "partial"
 * @property {string[]} partialStyles                              ids of the partial styles
 */

/**
 * Builds and validates the availability of a pack.
 * @param {string} packId
 * @param {{ id: string, coverage?: 'full'|'partial' }[]} styles   pack.json styles
 * @param {{ name: string, styles?: string[] }[]} icons            adapter icons; `styles` absent = every style of the pack
 * @returns {Availability}
 */
export function buildAvailability(packId, styles, icons) {
  const where = `[coverage] ${packId}`
  const ids = styles.map((s) => s.id)
  const partial = new Set(styles.filter((s) => s.coverage === 'partial').map((s) => s.id))
  const stylesByName = new Map()
  for (const icon of icons) {
    if (icon.styles === undefined) {
      stylesByName.set(icon.name, ids)
      continue
    }
    if (!Array.isArray(icon.styles) || icon.styles.length === 0) throw new Error(`${where}: icon "${icon.name}" lists no style`)
    for (const id of icon.styles) if (!ids.includes(id)) throw new Error(`${where}: icon "${icon.name}" lists the unknown style "${id}" (styles: ${ids.join(', ')})`)
    if (new Set(icon.styles).size !== icon.styles.length) throw new Error(`${where}: icon "${icon.name}" lists a style twice`)
    stylesByName.set(icon.name, ids.filter((id) => icon.styles.includes(id)))
  }
  const namesBy = new Map(ids.map((id) => [id, []]))
  for (const icon of icons) for (const id of stylesByName.get(icon.name)) namesBy.get(id).push(icon.name)
  const sample = (list) => `${list.slice(0, 5).join(', ')}${list.length > 5 ? `, ... (${list.length} in all)` : ''}`
  for (const id of ids) {
    const have = namesBy.get(id)
    if (partial.has(id)) {
      if (have.length === icons.length) {
        throw new Error(`${where}: style "${id}" is declared "coverage": "partial" but every one of the ${icons.length} icons has it; remove the declaration (a style covers every icon unless it says otherwise)`)
      }
      if (have.length === 0) throw new Error(`${where}: style "${id}" is declared "coverage": "partial" but no icon has it; remove the style`)
    } else if (have.length !== icons.length) {
      const missing = icons.filter((i) => !stylesByName.get(i.name).includes(id)).map((i) => i.name)
      throw new Error(
        `${where}: style "${id}" is not declared partial but ${missing.length} of ${icons.length} icons have no file in it (${sample(missing)}); ` +
          `declare "coverage": "partial" for the style in packs/${packId}/pack.json, or fix the source`,
      )
    }
  }
  const known = (style) => {
    if (!namesBy.has(style)) throw new Error(`${where}: unknown style "${style}" (styles: ${ids.join(', ')})`)
  }
  const sets = new Map(ids.map((id) => [id, new Set(namesBy.get(id))]))
  return {
    has: (name, style) => {
      known(style)
      return sets.get(style).has(name)
    },
    namesIn: (style) => {
      known(style)
      return [...namesBy.get(style)]
    },
    stylesOf: (name) => {
      const list = stylesByName.get(name)
      if (!list) throw new Error(`${where}: unknown icon "${name}"`)
      return [...list]
    },
    countIn: (style) => {
      known(style)
      return namesBy.get(style).length
    },
    isPartial: (style) => {
      known(style)
      return partial.has(style)
    },
    partialStyles: ids.filter((id) => partial.has(id)),
  }
}

/**
 * Checks the availability against the files the source really has, in both directions: an icon that has a style must have its file, and in a
 * partial style a file must not exist for an icon that does not have the style (the adapter would be hiding an icon).
 * @param {string} packId
 * @param {Availability} availability
 * @param {string[]} names           every icon name
 * @param {string[]} styleIds
 * @param {(name: string, style: string) => boolean} fileExists
 */
export function checkSourceFiles(packId, availability, names, styleIds, fileExists) {
  for (const style of styleIds) {
    const missing = []
    const unlisted = []
    for (const name of names) {
      const exists = fileExists(name, style)
      if (availability.has(name, style)) {
        if (!exists) missing.push(name)
      } else if (exists) unlisted.push(name)
    }
    const sample = (list) => `${list.slice(0, 5).join(', ')}${list.length > 5 ? `, ... (${list.length} in all)` : ''}`
    if (missing.length) {
      throw new Error(
        `[coverage] ${packId}: style "${style}" is ${availability.isPartial(style) ? 'declared partial' : 'not declared partial'} and ${missing.length} icons that have it have no source file (${sample(missing)}); ` +
          `${availability.isPartial(style) ? 'the adapter lists the style for icons the source does not have' : 'declare "coverage": "partial" for the style in pack.json, or fix the source'}`,
      )
    }
    if (unlisted.length) {
      throw new Error(`[coverage] ${packId}: style "${style}" has source files for ${unlisted.length} icons the adapter does not list it for (${sample(unlisted)}); the adapter would hide icons`)
    }
  }
}

/** Depth-first list of shapes with their effective secondary flag. */
export function flattenShapes(ir) {
  const out = []
  for (const node of ir.nodes) {
    if (node.tag === 'g') for (const child of node.children) out.push({ ...child, secondary: true })
    else out.push(node)
  }
  return out
}

/** True when the icon has at least one secondary (duotone) layer. */
export function hasSecondary(ir) {
  return ir.nodes.some((n) => n.secondary)
}

// ---------------------------------------------------------------------------
// Geometry helpers shared by emitters that need pure path data
// (Android VectorDrawable / Compose have no circle/ellipse/rect primitives).
// ---------------------------------------------------------------------------

const fmt = (n) => {
  const s = Number(n.toFixed(5)).toString()
  return s === '-0' ? '0' : s
}

/** Exact SVG path data for any IR shape (arcs, not Bezier approximations). */
export function shapeToPathData(shape) {
  switch (shape.tag) {
    case 'path':
      return shape.d
    case 'circle':
    case 'ellipse': {
      const cx = Number(shape.cx)
      const cy = Number(shape.cy)
      const rx = Number(shape.tag === 'circle' ? shape.r : shape.rx)
      const ry = Number(shape.tag === 'circle' ? shape.r : shape.ry)
      return `M${fmt(cx - rx)} ${fmt(cy)}A${fmt(rx)} ${fmt(ry)} 0 1 0 ${fmt(cx + rx)} ${fmt(cy)}A${fmt(rx)} ${fmt(ry)} 0 1 0 ${fmt(cx - rx)} ${fmt(cy)}Z`
    }
    case 'rect': {
      const x = Number(shape.x ?? 0)
      const y = Number(shape.y ?? 0)
      const w = Number(shape.width)
      const h = Number(shape.height)
      let rx = shape.rx !== undefined ? Number(shape.rx) : shape.ry !== undefined ? Number(shape.ry) : 0
      let ry = shape.ry !== undefined ? Number(shape.ry) : rx
      rx = Math.min(rx, w / 2)
      ry = Math.min(ry, h / 2)
      if (rx === 0 || ry === 0) return `M${fmt(x)} ${fmt(y)}H${fmt(x + w)}V${fmt(y + h)}H${fmt(x)}Z`
      return (
        `M${fmt(x + rx)} ${fmt(y)}H${fmt(x + w - rx)}A${fmt(rx)} ${fmt(ry)} 0 0 1 ${fmt(x + w)} ${fmt(y + ry)}` +
        `V${fmt(y + h - ry)}A${fmt(rx)} ${fmt(ry)} 0 0 1 ${fmt(x + w - rx)} ${fmt(y + h)}` +
        `H${fmt(x + rx)}A${fmt(rx)} ${fmt(ry)} 0 0 1 ${fmt(x)} ${fmt(y + h - ry)}` +
        `V${fmt(y + ry)}A${fmt(rx)} ${fmt(ry)} 0 0 1 ${fmt(x + rx)} ${fmt(y)}Z`
      )
    }
    default:
      throw new Error(`shapeToPathData: unsupported <${shape.tag}>`)
  }
}
