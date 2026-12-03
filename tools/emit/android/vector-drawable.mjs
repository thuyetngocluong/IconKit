// IR -> Android VectorDrawable XML.
//
// Rules (all measured in the Android spike):
//  - width/height = the size the icon is shown at (displaySize, in dp), viewport = the icon's own grid (24 for Solar,
//    24/24/20/16 for Heroicons); paint is opaque black and tinted at the use site.
//  - fill-rule evenodd -> android:fillType="evenOdd" (API 24, our minSdk).
//  - VectorDrawable <group> has no alpha, so the duotone secondary layer is
//    baked into each leaf as fillAlpha / strokeAlpha. Groups whose children overlap are
//    rewritten first (overlap.mjs), so the overlap is not painted twice.
//  - circle / ellipse / rect become exact arc path data.
//  - a viewBox whose origin is not 0,0 (Material Symbols: 0 -960 960 960): a VectorDrawable viewport always starts at 0,0 and coordinates are never
//    rewritten, so every shape sits inside one <group translateX translateY> by the negated origin (translateY="960"); the viewport stays 960 x 960.
//  - a rotated shape gets its own <group rotation pivotX pivotY>, a clipped one
//    <group><clip-path/>...</group>.

import { displaySize, flattenShapes, shapeToPathData, viewBoxOrigin } from '../../lib/ir.mjs'
import { escapeAttr } from '../../lib/xml.mjs'

const BLACK = '#FF000000'
const NS = 'xmlns:android="http://schemas.android.com/apk/res/android"'

/** Text for an XML comment: no control characters, no "--", no trailing "-". */
const xmlComment = (text) => String(text).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/-(?=-)/g, '- ').replace(/-$/, '- ')

const attr = (name, value) => `android:${name}="${escapeAttr(String(value))}"`

function leaf(shape, pack, indent) {
  const attrs = [attr('pathData', shapeToPathData(shape))]
  // the duotone secondary layer, or the one constant opacity an adapter accepts on a shape (IR shape.opacity; never both)
  const alpha = shape.secondary ? String(pack.meta.secondaryOpacity) : shape.opacity !== undefined ? String(shape.opacity) : null
  if (shape.fill) {
    attrs.push(attr('fillColor', BLACK))
    if (shape.fillRule === 'evenodd') attrs.push(attr('fillType', 'evenOdd'))
    if (alpha) attrs.push(attr('fillAlpha', alpha))
  }
  if (shape.stroke) {
    attrs.push(attr('strokeColor', BLACK))
    attrs.push(attr('strokeWidth', shape.strokeWidth ?? pack.meta.defaultStrokeWidth))
    if (alpha) attrs.push(attr('strokeAlpha', alpha))
    if (shape.strokeLinecap) attrs.push(attr('strokeLineCap', shape.strokeLinecap))
    if (shape.strokeLinejoin) attrs.push(attr('strokeLineJoin', shape.strokeLinejoin))
  }
  const pad = ' '.repeat(indent)
  return `${pad}<path\n${attrs.map((a) => `${pad}    ${a}`).join('\n')}/>\n`
}

function shapeNode(shape, pack) {
  if (shape.rotate && shape.clip) throw new Error('[android] a shape with both rotate and clip is not supported')
  if (shape.rotate) {
    const { angle, cx, cy } = shape.rotate
    return (
      `    <group ${attr('pivotX', cx)} ${attr('pivotY', cy)} ${attr('rotation', angle)}>\n` +
      leaf(shape, pack, 8) +
      `    </group>\n`
    )
  }
  if (shape.clip) {
    return `    <group>\n        <clip-path ${attr('pathData', shape.clip)}/>\n${leaf(shape, pack, 8)}    </group>\n`
  }
  return leaf(shape, pack, 4)
}

/** @param {object} ir @param {import('../../lib/pack.mjs').Pack} pack @param {string} header */
export function vectorDrawable(ir, pack, header) {
  let body = flattenShapes(ir)
    .map((shape) => shapeNode(shape, pack))
    .join('')
  const origin = viewBoxOrigin(ir)
  if (origin.x !== 0 || origin.y !== 0) {
    const indented = body.replace(/^(?=.)/gm, '    ')
    body = `    <group ${attr('translateX', 0 - origin.x)} ${attr('translateY', 0 - origin.y)}>\n${indented}    </group>\n`
  }
  return (
    `<?xml version="1.0" encoding="utf-8"?>\n<!-- ${xmlComment(header)} -->\n` +
    `<vector ${NS}\n    android:width="${displaySize(ir)}dp"\n    android:height="${displaySize(ir)}dp"\n` +
    `    android:viewportWidth="${ir.size}"\n    android:viewportHeight="${ir.size}">\n${body}</vector>\n`
  )
}
