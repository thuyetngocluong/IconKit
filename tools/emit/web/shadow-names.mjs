// Icon names that, written bare, would shadow a browser global or be a reserved word in JavaScript. This is why every
// export of a single-style pack ends in "Icon" (mapIcon, ImageIcon, importIcon). Used by the package README and the
// AI skill so the sentence that explains the suffix only names icons the pack really has.

const RISKY = ['map', 'set', 'image', 'link', 'text', 'infinity', 'import', 'delete', 'package', 'event', 'history', 'screen', 'location', 'option', 'audio', 'video', 'date', 'number', 'symbol', 'array', 'object', 'function', 'name', 'status', 'form', 'table', 'list', 'new', 'default', 'export', 'case', 'repeat', 'switch', 'type', 'class']

/** The icon names of `names` that would clash when bare, sorted, as a comma-separated list of `code` spans. */
export function shadowNames(names, limit = 8) {
  const have = new Set(names)
  return RISKY.filter((n) => have.has(n)).sort().slice(0, limit).map((n) => `\`${n}\``).join(', ')
}
