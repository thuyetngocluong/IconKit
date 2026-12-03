import { buildSvg, parseStyle } from './core.js'

const SVG_NS = 'http://www.w3.org/2000/svg'
const escapeAttr = (value) =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const escapeText = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const serialize = (node) => {
  const [tag, attrs, children] = node
  let out = `<${tag}`
  for (const key in attrs) out += ` ${key}="${escapeAttr(attrs[key])}"`
  if (!children || children.length === 0) return `${out}/>`
  let inner = ''
  for (const child of children) inner += typeof child === 'string' ? escapeText(child) : serialize(child)
  return `${out}>${inner}</${tag}>`
}

/**
 * Serialise an icon to an SVG string (SSR, templates, string concatenation).
 * @param {import('./types.js').IconData} icon
 * @param {import('./types.js').RenderOptions} [options]
 * @returns {string}
 */
export function toSvg(icon, options) {
  const [tag, attrs, children] = buildSvg(icon, options)
  return serialize([tag, { xmlns: SVG_NS, ...attrs }, children])
}

const toDom = (node) => {
  const [tag, attrs, children] = node
  const element = document.createElementNS(SVG_NS, tag)
  for (const key in attrs) {
    // Declarations go through the CSSOM so a strict CSP (style-src without
    // 'unsafe-inline') does not block them the way setAttribute('style') is.
    if (key === 'style') for (const [name, value] of parseStyle(attrs[key])) element.style.setProperty(name, value)
    else element.setAttribute(key, attrs[key])
  }
  if (children) for (const child of children) element.append(typeof child === 'string' ? child : toDom(child))
  return element
}

/**
 * Build an <svg> element. DOM only; use toSvg() on the server.
 * @param {import('./types.js').IconData} icon
 * @param {import('./types.js').RenderOptions} [options]
 * @returns {SVGSVGElement}
 */
export function toElement(icon, options) {
  return /** @type {SVGSVGElement} */ (toDom(buildSvg(icon, options)))
}
