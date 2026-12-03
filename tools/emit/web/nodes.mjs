// IR -> web icon data (IconNode trees) and their JavaScript source.

import { minifyPath, validatePath } from './path-data.mjs'

/**
 * Same IR with every path (and clip path) minified. Other geometry is untouched.
 * With `minify: false` (a pack whose paths are not in the absolute subset minifyPath reads, and are already compact)
 * the data is kept verbatim, after a syntax check.
 */
export function optimizeIr(ir, { minify = true } = {}) {
  const path = minify ? minifyPath : validatePath
  const shape = (s) => {
    const out = { ...s }
    if (out.d !== undefined) out.d = path(out.d)
    if (out.clip !== undefined) out.clip = path(out.clip)
    return out
  }
  return { ...ir, nodes: ir.nodes.map((n) => (n.tag === 'g' ? { ...n, children: n.children.map(shape) } : shape(n))) }
}

/**
 * IR -> IconNode[]. Attribute spelling and order follow tools/lib/svg.mjs in
 * 'cssvar' mode, minus clip-rule: it only matters inside a <clipPath>, and the
 * clip geometry here is a plain path.
 * @returns {Array} IconNode[]
 */
export function irToNodes(ir, { secondaryOpacity, vars }) {
  const idPrefix = `${ir.pack}-${ir.name}-${ir.style}-`
  const clips = []
  const secondaryStyle = `color:var(${vars.secondaryColor},currentColor);opacity:var(${vars.secondaryOpacity},${secondaryOpacity})`

  const shape = (s) => {
    const attrs = {}
    for (const key of ['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height']) {
      if (s[key] !== undefined) attrs[key] = s[key]
    }
    if (s.fill) {
      attrs.fill = 'currentColor'
      if (s.fillRule) attrs['fill-rule'] = s.fillRule
    }
    if (s.stroke) {
      attrs.stroke = 'currentColor'
      if (s.strokeWidth !== undefined) attrs['stroke-width'] = s.strokeWidth
      if (s.strokeLinecap) attrs['stroke-linecap'] = s.strokeLinecap
      if (s.strokeLinejoin) attrs['stroke-linejoin'] = s.strokeLinejoin
    }
    if (s.rotate) attrs.transform = `rotate(${s.rotate.angle} ${s.rotate.cx} ${s.rotate.cy})`
    if (s.clip) {
      const id = `${idPrefix}clip${clips.length}`
      clips.push(['clipPath', { id }, [['path', { d: s.clip }]]])
      attrs['clip-path'] = `url(#${id})`
    }
    if (s.secondary) attrs.style = secondaryStyle
    // A constant opacity of one shape (Tabler brand-parsinta): not a duotone layer, not tunable.
    if (s.opacity !== undefined) attrs.opacity = String(s.opacity)
    return [s.tag, attrs]
  }

  const nodes = ir.nodes.map((n) => (n.tag === 'g' ? ['g', { style: secondaryStyle }, n.children.map(shape)] : shape(n)))
  if (clips.length) nodes.unshift(['defs', {}, clips])
  return nodes
}

const IDENT = /^[A-Za-z_$][\w$]*$/

/** Compact JS literal for JSON-like data: unquoted keys where legal. */
export function toJs(value) {
  if (Array.isArray(value)) return `[${value.map(toJs).join(',')}]`
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value)
      .map(([k, v]) => `${IDENT.test(k) ? k : JSON.stringify(k)}:${toJs(v)}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}
