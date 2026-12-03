// The one renderer. It turns icon data into a resolved <svg> node tree; the
// string, DOM and React adapters only serialise that tree, so every output
// path agrees on structure, accessibility and CSS-variable behaviour.
//
// Tunables are CSS custom properties on the root <svg>:
//   --icon-stroke-width, --icon-secondary-color, --icon-secondary-opacity
// The icon markup reads them with the pack defaults as fallbacks, so they can
// be set from the options below or from any ancestor's stylesheet.

__VIEW_BOX_DECL__const DEFAULT_STROKE_WIDTH = '__DEFAULT_STROKE_WIDTH__'

/** @param {Array} nodes @param {string} attr */
const uses = (nodes, attr) =>
  nodes.some((node) => attr in node[1] || (node[2] !== undefined && uses(node[2], attr)))

/**
 * Does this icon define ids (<clipPath id>, ...)? Ordinary icons do not; only an icon with a clipped shape does.
 * Ids are the one thing that must differ between two instances of the same icon in one document.
 * @param {import('./types.js').IconData} icon
 */
export const usesIds = (icon) => uses(icon.nodes, 'id')

let instances = 0

const ID_PREFIX = /^[A-Za-z_][\w-]*$/
const UNSAFE_VALUE = /[;{}\r\n]|\/\*/

/** A value that lands in a style="" declaration must not be able to end it and start another. */
const cssValue = (name, value) => {
  const text = String(value)
  if (UNSAFE_VALUE.test(text)) throw new TypeError(`[icons] unsafe ${name}: ${text}`)
  return text
}

/** Prefix every id and every url(#id) reference. Returns new nodes; the icon data is never mutated. */
const scopeIds = (nodes, prefix) =>
  nodes.map(([tag, attrs, children]) => {
    const next = {}
    for (const key in attrs) {
      const value = attrs[key]
      next[key] = key === 'id' ? prefix + value : String(value).replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${prefix}${id})`)
    }
    return children ? [tag, next, scopeIds(children, prefix)] : [tag, next]
  })

/**
 * Resolve icon data + options into a root node: ['svg', attrs, children].
 * Children may contain strings (text nodes, only inside <title>).
 * @param {import('./types.js').IconData} icon
 * @param {import('./types.js').RenderOptions} [options]
 */
export function buildSvg(icon, options = {}) {
  const { size = __DEFAULT_SIZE__, color, strokeWidth, secondaryColor, secondaryOpacity, title, className, ariaLabel, ariaLabelledby } = options
  let { idPrefix } = options
  const style = []
  if (color && color !== 'currentColor') style.push(`color:${cssValue('color', color)}`)
  if (strokeWidth != null) style.push(`--icon-stroke-width:${cssValue('strokeWidth', strokeWidth)}`)
  if (secondaryColor != null) style.push(`--icon-secondary-color:${cssValue('secondaryColor', secondaryColor)}`)
  if (secondaryOpacity != null) style.push(`--icon-secondary-opacity:${cssValue('secondaryOpacity', secondaryOpacity)}`)
  // Must be a style declaration: a presentation attribute cannot read var().
  if (uses(icon.nodes, 'stroke')) style.push(`stroke-width:var(--icon-stroke-width,${DEFAULT_STROKE_WIDTH})`)

  let nodes = icon.nodes
  if (usesIds(icon)) {
    // Per instance: a caller-supplied prefix, else a process-wide counter (React passes useId() instead).
    if (idPrefix == null || idPrefix === '') idPrefix = `ik${instances++}-`
    else if (!ID_PREFIX.test(idPrefix)) throw new TypeError(`[icons] bad idPrefix: ${idPrefix}`)
    nodes = scopeIds(nodes, idPrefix)
  }

  // Root fill="none" is required: shapes opt in to fill, everything else must stay unpainted.
  const attrs = { width: String(size), height: String(size), viewBox: __VIEW_BOX_ATTR__, fill: 'none' }
  if (style.length) attrs.style = style.join(';')
  const text = title == null ? '' : String(title)
  const labelled = text !== '' || (ariaLabel != null && ariaLabel !== '') || (ariaLabelledby != null && ariaLabelledby !== '')
  if (labelled) attrs.role = 'img'
  else attrs['aria-hidden'] = 'true'
  if (ariaLabel != null && ariaLabel !== '') attrs['aria-label'] = String(ariaLabel)
  if (ariaLabelledby != null && ariaLabelledby !== '') attrs['aria-labelledby'] = String(ariaLabelledby)
  if (className) attrs.class = className
  return ['svg', attrs, text !== '' ? [['title', {}, [text]], ...nodes] : nodes]
}

/**
 * Split an inline style string ("a:b;c:d") into [name, value] pairs.
 * Values here never contain ";" or a top-level ":".
 * @param {string} style
 * @returns {[string, string][]}
 */
export const parseStyle = (style) =>
  style
    .split(';')
    .filter(Boolean)
    .map((declaration) => {
      const at = declaration.indexOf(':')
      return [declaration.slice(0, at).trim(), declaration.slice(at + 1).trim()]
    })
