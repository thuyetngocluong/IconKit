// IR -> SVG text. One serializer for every consumer that needs real SVG
// (Apple asset catalogs, web .svg files, sprites, reference renders in tests).

import { displaySize, viewBoxAttr } from './ir.mjs'
import { escapeAttr } from './xml.mjs'

export { displaySize, viewBoxAttr }

/**
 * @typedef {Object} SvgOptions
 * @property {'literal' | 'cssvar'} [mode]
 *   literal (default): static values only (opacity="0.5", stroke-width="1.5",
 *     fill="currentColor"). Safe for Xcode asset catalogs and rasterizers.
 *   cssvar: runtime-tunable web output. Stroke width and the duotone secondary
 *     layer read CSS custom properties with the static values as fallbacks.
 * @property {string} [color]   Paint value, default 'currentColor'.
 * @property {number} defaultStrokeWidth
 * @property {number} secondaryOpacity
 * @property {string} [idPrefix]  Prefix for generated ids (clip paths). Must be unique per document.
 * @property {{ strokeWidth: string, secondaryColor: string, secondaryOpacity: string }} [vars]
 *   CSS custom property names for cssvar mode.
 */

export const DEFAULT_VARS = {
  strokeWidth: '--icon-stroke-width',
  secondaryColor: '--icon-secondary-color',
  secondaryOpacity: '--icon-secondary-opacity',
}

const attrsToString = (attrs) =>
  Object.entries(attrs)
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
    .join('')

/**
 * Returns the children markup (no <svg> wrapper) plus any <defs> it needs.
 * @param {object} ir
 * @param {SvgOptions} options
 * @returns {{ body: string, defs: string, usesStroke: boolean }}
 */
export function irToSvgBody(ir, options) {
  const mode = options.mode ?? 'literal'
  const color = options.color ?? 'currentColor'
  const vars = options.vars ?? DEFAULT_VARS
  const idPrefix = options.idPrefix ?? `${ir.pack}-${ir.name}-${ir.style}-`
  let clipCount = 0
  let defs = ''
  let usesStroke = false

  const secondaryAttrs = () => {
    if (mode === 'cssvar') {
      return {
        style: `color:var(${vars.secondaryColor},currentColor);opacity:var(${vars.secondaryOpacity},${options.secondaryOpacity})`,
      }
    }
    return { opacity: String(options.secondaryOpacity) }
  }

  const shapeMarkup = (shape) => {
    const attrs = {}
    for (const key of ['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height']) {
      if (shape[key] !== undefined) attrs[key] = shape[key]
    }
    if (shape.fill) {
      attrs.fill = color
      if (shape.fillRule) {
        attrs['fill-rule'] = shape.fillRule
        attrs['clip-rule'] = shape.fillRule
      }
    }
    if (shape.stroke) {
      usesStroke = true
      attrs.stroke = color
      if (shape.strokeWidth !== undefined) attrs['stroke-width'] = shape.strokeWidth
      if (shape.strokeLinecap) attrs['stroke-linecap'] = shape.strokeLinecap
      if (shape.strokeLinejoin) attrs['stroke-linejoin'] = shape.strokeLinejoin
    }
    if (shape.rotate) attrs.transform = `rotate(${shape.rotate.angle} ${shape.rotate.cx} ${shape.rotate.cy})`
    if (shape.clip) {
      const id = `${idPrefix}clip${clipCount++}`
      defs += `<clipPath id="${escapeAttr(id)}"><path d="${escapeAttr(shape.clip)}"/></clipPath>`
      attrs['clip-path'] = `url(#${id})`
    }
    if (shape.secondary) Object.assign(attrs, secondaryAttrs())
    if (shape.opacity !== undefined) attrs.opacity = String(shape.opacity)
    return `<${shape.tag}${attrsToString(attrs)}/>`
  }

  let body = ''
  for (const node of ir.nodes) {
    if (node.tag === 'g') {
      body += `<g${attrsToString(secondaryAttrs())}>${node.children.map(shapeMarkup).join('')}</g>`
    } else {
      body += shapeMarkup(node)
    }
  }
  return { body, defs: defs ? `<defs>${defs}</defs>` : '', usesStroke }
}

/** Root-level stroke-width attribute/style for the given mode (strokes inherit it). */
export function rootStrokeAttrs(options) {
  const mode = options.mode ?? 'literal'
  const vars = options.vars ?? DEFAULT_VARS
  if (mode === 'cssvar') return { style: `stroke-width:var(${vars.strokeWidth},${options.defaultStrokeWidth})` }
  return { 'stroke-width': String(options.defaultStrokeWidth) }
}

/**
 * Full standalone SVG document for one icon.
 * @param {object} ir
 * @param {SvgOptions & { width?: number | string | null, height?: number | string | null,
 *                       rootAttrs?: Record<string, string> }} options
 *   width/height: explicit size (default: displaySize(ir), the size the icon is shown at: 24 for Phosphor, whose viewBox is 256);
 *   pass null to omit both (viewBox only). The viewBox is always the icon's own grid and origin (viewBoxAttr(ir): `0 0 ir.size ir.size`, or `0 -960 960 960` for Material Symbols), whatever the display size.
 */
export function irToSvg(ir, options) {
  const { body, defs, usesStroke } = irToSvgBody(ir, options)
  const attrs = { xmlns: 'http://www.w3.org/2000/svg' }
  const width = options.width === undefined ? displaySize(ir) : options.width
  const height = options.height === undefined ? displaySize(ir) : options.height
  if (width !== null) attrs.width = String(width)
  if (height !== null) attrs.height = String(height)
  attrs.viewBox = viewBoxAttr(ir)
  attrs.fill = 'none'
  if (usesStroke) Object.assign(attrs, rootStrokeAttrs(options))
  Object.assign(attrs, options.rootAttrs ?? {})
  return `<svg${attrsToString(attrs)}>${defs}${body}</svg>`
}
