// Temporary directories for tests. EVERY test that needs a scratch directory must get it from here: the directory is removed when the
// test ends, pass or fail (a consumer project is ~200 MB; thousands of forgotten ones filled a disk before this existed).
//
//   test('...', async (t) => {
//     const dir = tempDir(t, 'iconkit-thing-')                       // removed by t.after(...), also when the test throws
//     const dir2 = tempDir(t, 'iconkit-consumer-', { env: 'ICONKIT_ANDROID_CONSUMER_DIR' })  // a directory the caller chose is used and never removed
//   })
//   const dir = tempDirForProcess('iconkit-x-')                      // module level, outside a test: removed when the process exits
//   await withTempDir('iconkit-y-', async (dir) => { ... })          // try/finally, for code that runs outside node:test (scripts)
//
// A check in foundation.test.mjs fails when a test file creates a temp directory (fs.mkdtemp*, os.tmpdir()) without this helper.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const live = new Set()

const remove = (dir) => {
  live.delete(dir)
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
}

process.on('exit', () => {
  for (const dir of [...live]) {
    try {
      remove(dir)
    } catch {
      /* nothing left to do while exiting */
    }
  }
})

const make = (prefix) => {
  if (typeof prefix !== 'string' || !/^[\w.-]+$/.test(prefix)) throw new Error(`[tmp] prefix ${JSON.stringify(prefix)} must be a plain word such as "iconkit-thing-"`)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  live.add(dir)
  return dir
}

/**
 * A fresh directory under os.tmpdir() that `t.after` removes. `t` is the node:test context of the test (or subtest) that uses it.
 * @param {{ after: (fn: () => void) => void }} t
 * @param {string} prefix
 * @param {{ env?: string }} [options]  name of an environment variable that may name a directory to use instead; that one is created if
 *   missing and never removed (it belongs to whoever set the variable)
 */
export function tempDir(t, prefix, options = {}) {
  if (typeof t?.after !== 'function') throw new Error('[tmp] tempDir(t, prefix): pass the test context so the directory is removed when the test ends')
  const given = options.env ? process.env[options.env] : undefined
  if (given) {
    fs.mkdirSync(given, { recursive: true })
    return given
  }
  const dir = make(prefix)
  t.after(() => remove(dir))
  return dir
}

/** A directory removed when the process exits (module-level fixtures). Prefer tempDir(t, ...). */
export const tempDirForProcess = (prefix) => make(prefix)

/** Runs `fn(dir)` and removes the directory afterwards, whether `fn` returns, rejects or throws. */
export async function withTempDir(prefix, fn) {
  const dir = make(prefix)
  try {
    return await fn(dir)
  } finally {
    remove(dir)
  }
}

/** Directories made by this module that still exist (for the helper's own test). */
export const liveTempDirs = () => [...live]
