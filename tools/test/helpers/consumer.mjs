// Build commands of the opt-in Swift consumer tests (ICONKIT_SWIFT=1): every build product stays inside the throwaway consumer directory.
//
// Why: `xcodebuild` without -derivedDataPath writes ~/Library/Developer/Xcode/DerivedData/<scheme>-<hash> (here "Consumer-*" and
// "iconkit-consumer-*", about 80 MB each), outside the temp directory the test removes, so every run left one behind. With
// -derivedDataPath <dir>/DerivedData the build, the module cache and the resolved packages are all under <dir>, which tempDir()
// removes when the test ends (pass or fail). `swift build` already builds in <dir>/.build (its cwd); --scratch-path says so explicitly.
// foundation.test.mjs fails when a test file spawns xcodebuild / swift build without going through consumerCommand().

import path from 'node:path'

/** The directory (inside the consumer directory) that holds the build products of xcodebuild. */
export const derivedDataOf = (dir) => path.join(dir, 'DerivedData')
/** The directory (inside the consumer directory) that holds the build products of swift build. */
export const scratchOf = (dir) => path.join(dir, '.build')

/**
 * @param {string[]} command  ['swift', 'build'] or ['xcodebuild', '-scheme', ...]
 * @param {string} dir        the throwaway consumer directory (the cwd of the build; removed by the test's t.after)
 * @returns {string[]} the same command with the build-products option that keeps everything under `dir`
 */
export function consumerCommand(command, dir) {
  const [tool, ...args] = command
  if (tool === 'xcodebuild') return [tool, ...args, '-derivedDataPath', derivedDataOf(dir)]
  if (tool === 'swift' && args[0] === 'build') return [tool, ...args, '--scratch-path', scratchOf(dir)]
  throw new Error(`[consumer] ${command.join(' ')}: only "swift build" and "xcodebuild" are run in a consumer directory`)
}
