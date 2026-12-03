// Reading the "Renamed icons" list of the Tabler release notes (used by refresh-tabler-metadata.mjs; pure, so a test can feed it text without GitHub).
//
// The lists were written by hand over the years in more than one form, all of them one rename per bullet:
//   - `outline/a` renamed to `outline/b`      (since v3.0.0-beta.2)
//   - `a` renamed to `b`                      (before)
//   - `a` → `b`   /   - a -> b   /   - `outline/a` → `outline/b`   (the arrow forms, for example v3.36.1)
// A bullet under the heading that matches none of them is an error: a silently skipped rename would be a former name nobody can find.

const KEBAB = '[a-z0-9]+(?:-[a-z0-9]+)*'
const NAME = `\`?(?:(outline|filled)/)?(${KEBAB})\`?`
const LINE = new RegExp(`^[-*]\\s*${NAME}\\s+(?:renamed\\s+to|→|->|=>|⇒)\\s+${NAME}\\s*\\.?$`)
const HEADING = /^(?:#+\s*)?(?:\*\*)?Renamed icons:?(?:\*\*)?$/i

/**
 * @param {string} tag   release tag, for the messages
 * @param {string} body  release notes (markdown)
 * @param {(message: string) => never} fail
 * @returns {{tag: string, style: string|null, from: string, to: string}[]}
 */
export function parseRenames(tag, body, fail) {
  const rows = []
  let inSection = false
  for (const line of String(body ?? '').replace(/\r\n/g, '\n').split('\n').map((l) => l.trim())) {
    if (HEADING.test(line)) {
      inSection = true
      continue
    }
    if (!inSection) continue
    if (line === '') continue
    if (!/^[-*]\s/.test(line)) {
      inSection = false
      continue
    }
    const m = LINE.exec(line)
    if (!m) fail(`release ${tag}: cannot read the line ${JSON.stringify(line)} under "Renamed icons"`)
    if (m[1] !== m[3]) fail(`release ${tag}: ${JSON.stringify(line)} renames across styles`)
    rows.push({ tag, style: m[1] ?? null, from: m[2], to: m[4] })
  }
  return rows
}

const rowKey = (r) => `${r.tag} ${r.style ?? ''} ${r.from} ${r.to}`

/** The rows of the vendored file that a fresh read no longer has: a refresh must never lose one (a release whose notes were edited or deleted upstream keeps its rows). */
export const lostRows = (vendored, fresh) => {
  const have = new Set(fresh.map(rowKey))
  return vendored.filter((r) => !have.has(rowKey(r)))
}
