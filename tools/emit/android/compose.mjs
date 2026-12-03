// IR -> one Kotlin file per icon declaring a lazily built, cached ImageVector
// as an extension property of the style object in solar-compose-core.
//
// Uses only the public ImageVector.Builder API: addPath with a parsed path
// string, addGroup(rotate / clipPathData) closed by clearGroup().
//
// Every Compose type in a function body is written fully qualified. The body runs with the
// style object (`SolarIcons.Bold`) as implicit receiver, and every icon of the module is an
// extension property of that object, so an icon called "color" or "image-vector" (accessors
// `Color`, `ImageVector`) would otherwise win over the imported class of the same name and
// break every other icon of the module. The file therefore has no imports at all.

import { displaySize, flattenShapes, shapeToPathData, viewBoxOrigin } from '../../lib/ir.mjs'

const G = 'androidx.compose.ui.graphics'
const VEC = `${G}.vector`

const kfloat = (value) => `${Number(value)}f`

/**
 * A Kotlin string literal. Everything outside printable ASCII becomes \uXXXX (UTF-16 code
 * units), so no control character, line separator or lone surrogate can reach the source, and
 * `\`, `"` and `$` (string template) are escaped.
 */
export function kstring(value) {
  let out = '"'
  for (const ch of String(value)) {
    const code = ch.codePointAt(0)
    if (ch === '\\') out += '\\\\'
    else if (ch === '"') out += '\\"'
    else if (ch === '$') out += '\\$'
    else if (code >= 0x20 && code <= 0x7e) out += ch
    else {
      for (let i = 0; i < ch.length; i += 1) out += `\\u${ch.charCodeAt(i).toString(16).padStart(4, '0')}`
    }
  }
  return `${out}"`
}

/** Text for a `//` comment: one line, no raw control characters. */
const lineComment = (text) => String(text).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')

const nodes = (d) => `${VEC}.PathParser().parsePathString(${kstring(d)}).toNodes()`

function pathCall(shape, pack) {
  const args = [`pathData = ${nodes(shapeToPathData(shape))}`]
  // the duotone secondary layer, or the one constant opacity an adapter accepts on a shape (IR shape.opacity; never both)
  const alpha = shape.secondary ? kfloat(pack.meta.secondaryOpacity) : shape.opacity !== undefined ? kfloat(shape.opacity) : null
  if (shape.fill) {
    args.push(`fill = ${G}.SolidColor(${G}.Color.Black)`)
    if (alpha) args.push(`fillAlpha = ${alpha}`)
    if (shape.fillRule === 'evenodd') {
      args.push(`pathFillType = ${G}.PathFillType.EvenOdd`)
    }
  }
  if (shape.stroke) {
    args.push(`stroke = ${G}.SolidColor(${G}.Color.Black)`)
    if (alpha) args.push(`strokeAlpha = ${alpha}`)
    args.push(`strokeLineWidth = ${kfloat(shape.strokeWidth ?? pack.meta.defaultStrokeWidth)}`)
    if (shape.strokeLinecap) {
      args.push(`strokeLineCap = ${G}.StrokeCap.${shape.strokeLinecap === 'round' ? 'Round' : 'Square'}`)
    }
    if (shape.strokeLinejoin) {
      args.push(`strokeLineJoin = ${G}.StrokeJoin.${shape.strokeLinejoin === 'round' ? 'Round' : 'Bevel'}`)
    }
  }
  return `addPath(\n${args.map((a) => `                ${a},`).join('\n')}\n            )`
}

function shapeCalls(shape, pack) {
  if (shape.rotate && shape.clip) throw new Error('[android] a shape with both rotate and clip is not supported')
  const call = pathCall(shape, pack)
  if (shape.rotate) {
    const { angle, cx, cy } = shape.rotate
    return [`addGroup(rotate = ${kfloat(angle)}, pivotX = ${kfloat(cx)}, pivotY = ${kfloat(cy)})`, call, 'clearGroup()']
  }
  if (shape.clip) return [`addGroup(clipPathData = ${nodes(shape.clip)})`, call, 'clearGroup()']
  return [call]
}

/**
 * @param {object} ir
 * @param {import('../../lib/pack.mjs').Pack} pack
 * @param {{ composePackage: string, corePackage: string, coreObject: string, objectName: string, accessor: string, header: string, fileClass?: string }} target
 * `fileClass` (optional) pins the JVM class of the file (`@file:JvmName`): needed when two icon files would otherwise
 * produce class files that differ only by letter case (Lucide letter-s / letters).
 */
export function composeFile(ir, pack, target) {
  let calls = flattenShapes(ir).flatMap((shape) => shapeCalls(shape, pack))
  // A viewport starts at 0,0 and coordinates are never rewritten: a viewBox with another origin (Material Symbols 0 -960) puts every shape in one translated group.
  const origin = viewBoxOrigin(ir)
  if (origin.x !== 0 || origin.y !== 0) {
    calls = [`addGroup(translationX = ${kfloat(0 - origin.x)}, translationY = ${kfloat(0 - origin.y)})`, ...calls, 'clearGroup()']
  }
  const cache = `_${target.accessor}`
  const body = calls.map((c) => `            ${c}`).join('\n')
  const jvmName = target.fileClass ? `@file:JvmName(${kstring(target.fileClass)})\n` : ''
  return `// ${lineComment(target.header)}
${jvmName}package ${target.composePackage}

val ${target.corePackage}.${target.objectName}.${target.accessor}: ${VEC}.ImageVector
    get() {
        ${cache}?.let { return it }
        return ${VEC}.ImageVector.Builder(
            name = ${kstring(`${target.objectName}.${target.accessor}`)},
            defaultWidth = androidx.compose.ui.unit.Dp(${kfloat(displaySize(ir))}),
            defaultHeight = androidx.compose.ui.unit.Dp(${kfloat(displaySize(ir))}),
            viewportWidth = ${kfloat(ir.size)},
            viewportHeight = ${kfloat(ir.size)},
        ).apply {
${body}
        }.build().also { ${cache} = it }
    }

private var ${cache}: ${VEC}.ImageVector? = null
`
}
