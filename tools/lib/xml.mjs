// Minimal, strict XML reader for icon SVGs. Zero dependencies.
// Supports elements, attributes (double or single quoted), self-closing tags,
// comments, the XML declaration and DOCTYPE. Text content is ignored: icon
// sources carry none that matters, and anything that does is rejected upstream
// by the IR validator (unknown tags throw). Rejected outright: CDATA sections,
// duplicate attributes, and entities other than the five predefined ones and
// numeric character references.

/**
 * @typedef {{ tag: string, attrs: Record<string, string>, children: XmlNode[] }} XmlNode
 */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
/** Decode the five predefined entities and numeric character references; anything else is an error. */
const decode = (s) =>
  s.replace(/&([^;&\s]*);?/g, (match, body) => {
    if (!match.endsWith(';')) throw new Error(`XML parse error: bare "&" in attribute value "${s}"`)
    if (Object.hasOwn(ENTITIES, body)) return ENTITIES[body]
    const numeric = /^#(?:x([0-9a-fA-F]+)|([0-9]+))$/.exec(body)
    if (numeric) return String.fromCodePoint(numeric[1] ? parseInt(numeric[1], 16) : parseInt(numeric[2], 10))
    throw new Error(`XML parse error: unknown entity "${match}"`)
  })

/**
 * @param {string} src
 * @returns {XmlNode} the root element
 */
export function parseXml(src) {
  let i = 0
  const n = src.length
  /** @type {XmlNode[]} */
  const stack = []
  /** @type {XmlNode | null} */
  let root = null

  const fail = (msg) => {
    throw new Error(`XML parse error at offset ${i}: ${msg}`)
  }

  while (i < n) {
    const lt = src.indexOf('<', i)
    if (lt === -1) break
    i = lt
    if (src.startsWith('<!--', i)) {
      const end = src.indexOf('-->', i + 4)
      if (end === -1) fail('unterminated comment')
      i = end + 3
      continue
    }
    if (src.startsWith('<?', i)) {
      const end = src.indexOf('?>', i + 2)
      if (end === -1) fail('unterminated processing instruction')
      i = end + 2
      continue
    }
    if (src.startsWith('<![CDATA[', i)) fail('CDATA sections are not supported')
    if (src.startsWith('<!', i)) {
      const end = src.indexOf('>', i + 2)
      if (end === -1) fail('unterminated declaration')
      i = end + 1
      continue
    }
    if (src[i + 1] === '/') {
      const end = src.indexOf('>', i)
      if (end === -1) fail('unterminated closing tag')
      const tag = src.slice(i + 2, end).trim()
      const open = stack.pop()
      if (!open || open.tag !== tag) fail(`mismatched closing tag </${tag}>`)
      i = end + 1
      continue
    }

    // Opening tag
    i += 1
    const nameMatch = /^[A-Za-z_][\w:.-]*/.exec(src.slice(i, i + 64))
    if (!nameMatch) fail('invalid tag name')
    const tag = nameMatch[0]
    i += tag.length
    /** @type {Record<string, string>} */
    const attrs = {}
    let selfClosing = false
    for (;;) {
      while (i < n && /\s/.test(src[i])) i += 1
      if (i >= n) fail(`unterminated tag <${tag}>`)
      if (src[i] === '>') {
        i += 1
        break
      }
      if (src[i] === '/' && src[i + 1] === '>') {
        selfClosing = true
        i += 2
        break
      }
      const attrMatch = /^([A-Za-z_][\w:.-]*)\s*=\s*(["'])/.exec(src.slice(i, i + 128))
      if (!attrMatch) fail(`invalid attribute in <${tag}>`)
      const quote = attrMatch[2]
      const valueStart = i + attrMatch[0].length
      const valueEnd = src.indexOf(quote, valueStart)
      if (valueEnd === -1) fail(`unterminated attribute value in <${tag}>`)
      if (Object.hasOwn(attrs, attrMatch[1])) fail(`duplicate attribute "${attrMatch[1]}" in <${tag}>`)
      attrs[attrMatch[1]] = decode(src.slice(valueStart, valueEnd))
      i = valueEnd + 1
    }

    /** @type {XmlNode} */
    const node = { tag, attrs, children: [] }
    if (stack.length) stack[stack.length - 1].children.push(node)
    else if (root) fail('multiple root elements')
    else root = node
    if (!selfClosing) stack.push(node)
  }

  if (stack.length) fail(`unclosed tag <${stack[stack.length - 1].tag}>`)
  if (!root) fail('no root element')
  return root
}

/** Escape a string for use inside a double-quoted XML attribute. */
export function escapeAttr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
