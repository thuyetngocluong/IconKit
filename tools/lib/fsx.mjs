// Small filesystem helpers that keep generation idempotent: unchanged files
// are not rewritten (so build tools do not see spurious changes) and files
// that are no longer generated are removed.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const OWNED_FILE = path.join(ROOT, 'tools', 'generated-dirs.json')

/** Glob match on path segments: `*` is exactly one segment, `**` is one or more. */
function matchSegments(pattern, segments) {
  if (pattern.length === 0) return segments.length === 0
  const [head, ...rest] = pattern
  if (head === '**') {
    for (let take = 1; take <= segments.length; take += 1) {
      if (matchSegments(rest, segments.slice(take))) return true
    }
    return false
  }
  if (segments.length === 0) return false
  if (head !== '*' && head !== segments[0]) return false
  return matchSegments(rest, segments.slice(1))
}

/**
 * syncDir deletes every file it did not just write, so it only ever runs on
 * directories the generator owns: those listed in tools/generated-dirs.json
 * (paths relative to the repo root). Anything else is refused, which stops a
 * bad config value or an emitter bug from wiping hand-written files.
 */
export function assertGeneratedDir(dir) {
  const rel = path.relative(ROOT, path.resolve(dir))
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`[fsx] refusing to sync "${dir}": it is not inside the repository`)
  }
  const segments = rel.split(path.sep)
  const patterns = JSON.parse(fs.readFileSync(OWNED_FILE, 'utf8'))
  if (!patterns.some((pattern) => matchSegments(pattern.split('/'), segments))) {
    throw new Error(
      `[fsx] refusing to sync "${rel}": it is not a generator-owned directory. ` +
        'Generated directories must be listed in tools/generated-dirs.json.',
    )
  }
}

/** Write only when content differs. Returns true when the file changed. */
export function writeIfChanged(file, content) {
  const data = typeof content === 'string' ? Buffer.from(content, 'utf8') : content
  try {
    const existing = fs.readFileSync(file)
    if (existing.equals(data)) return false
  } catch {
    // missing file: fall through and write
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, data)
  return true
}

const listFiles = (dir) => {
  const out = []
  const visit = (current) => {
    let entries
    try {
      entries = fs.readdirSync(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) visit(full)
      else out.push(full)
    }
  }
  visit(dir)
  return out
}

const pruneEmptyDirs = (dir) => {
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) if (entry.isDirectory()) pruneEmptyDirs(path.join(dir, entry.name))
  if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir)
}

/**
 * Make `dir` contain exactly `files` (relative path -> content).
 * A directory owned by syncDir must contain ONLY generated files: anything
 * else in it is deleted.
 * @param {string} dir
 * @param {Map<string, string | Buffer> | Record<string, string | Buffer>} files
 * @returns {{ written: number, unchanged: number, removed: number, removedPaths: string[] }}
 */
export function syncDir(dir, files) {
  assertGeneratedDir(dir)
  const entries = files instanceof Map ? [...files.entries()] : Object.entries(files)
  for (const [rel] of entries) {
    if (path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) {
      throw new Error(`[fsx] refusing to write "${rel}": generated paths must stay inside "${dir}"`)
    }
  }
  const keep = new Set()
  let written = 0
  let unchanged = 0
  for (const [rel, content] of entries) {
    const full = path.join(dir, rel)
    keep.add(full)
    if (writeIfChanged(full, content)) written += 1
    else unchanged += 1
  }
  const removedPaths = []
  for (const full of listFiles(dir)) {
    if (!keep.has(full)) {
      fs.rmSync(full)
      removedPaths.push(path.relative(ROOT, full))
    }
  }
  // Removals are never silent: a stale generated file and a hand-written file
  // dropped into a generated directory look the same from here.
  if (removedPaths.length) {
    const shown = removedPaths.slice(0, 10).join('\n  ')
    const more = removedPaths.length > 10 ? `\n  ... and ${removedPaths.length - 10} more` : ''
    console.warn(`[fsx] removed ${removedPaths.length} file(s) not produced by this run:\n  ${shown}${more}`)
  }
  pruneEmptyDirs(dir)
  fs.mkdirSync(dir, { recursive: true })
  return { written, unchanged, removed: removedPaths.length, removedPaths }
}
