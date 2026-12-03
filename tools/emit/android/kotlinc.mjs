// Compiles generated Kotlin with the real Kotlin compiler, if one can be found without a download.
//
// Gradle already fetched kotlin-compiler-embeddable (for the build) and the Compose jars (the
// declared minimum, android/gradle/libs.versions.toml `composeLibMin`) into its cache, so
// `./gradlew buildLibraries` or `publishLibraries` once makes them available here. Used by
// tools/test/android.test.mjs; when something is missing the caller skips with `reason`.

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const cacheDir = () => path.join(process.env.GRADLE_USER_HOME ?? path.join(os.homedir(), '.gradle'), 'caches', 'modules-2', 'files-2.1')

const versions = () => {
  const toml = fs.readFileSync(path.join(ROOT, 'android', 'gradle', 'libs.versions.toml'), 'utf8')
  return Object.fromEntries([...toml.matchAll(/^(\w+) = "([^"]+)"/gm)].map((m) => [m[1], m[2]]))
}

/** Every file of a cached artifact: <group>/<artifact>/<version>/<hash>/<file>. */
function cachedFiles(group, artifact, version) {
  const base = path.join(cacheDir(), group, artifact)
  if (!fs.existsSync(base)) return []
  const out = []
  for (const v of fs.readdirSync(base)) {
    if (version && v !== version) continue
    for (const hash of fs.readdirSync(path.join(base, v))) {
      for (const f of fs.readdirSync(path.join(base, v, hash))) out.push({ version: v, file: path.join(base, v, hash, f) })
    }
  }
  return out
}

const newest = (list) => list.sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }))[0]?.file

/**
 * @returns {{ compile: (dir: string, extraArgs?: string[]) => { ok: boolean, output: string } } | { reason: string }}
 */
export function kotlinCompiler(tmpDir) {
  const v = versions()
  const compilerJars = []
  for (const [group, artifact, version] of [
    ['org.jetbrains.kotlin', 'kotlin-compiler-embeddable', v.kotlin],
    ['org.jetbrains.kotlin', 'kotlin-stdlib', v.kotlin],
    ['org.jetbrains.kotlin', 'kotlin-reflect', v.kotlin],
    ['org.jetbrains.kotlin', 'kotlin-script-runtime', v.kotlin],
    ['org.jetbrains.kotlin', 'kotlin-daemon-embeddable', v.kotlin],
    ['org.jetbrains.kotlinx', 'kotlinx-coroutines-core-jvm'],
    ['org.jetbrains', 'annotations'],
  ]) {
    const jar = newest(cachedFiles(group, artifact, version).filter((f) => f.file.endsWith('.jar') && !f.file.includes('sources')))
    if (!jar) return { reason: `${artifact}${version ? ` ${version}` : ''} is not in the Gradle cache (run ./gradlew buildLibraries once)` }
    compilerJars.push(jar)
  }

  // Compose at the declared minimum: the classes.jar of each AAR, extracted once.
  const libs = path.join(tmpDir, 'compose-classpath')
  fs.mkdirSync(libs, { recursive: true })
  const classpath = []
  for (const [group, artifact] of [
    ['androidx.compose.ui', 'ui-android'],
    ['androidx.compose.ui', 'ui-graphics-android'],
    ['androidx.compose.ui', 'ui-unit-android'],
    ['androidx.compose.ui', 'ui-geometry-android'],
    ['androidx.compose.ui', 'ui-util-android'],
    ['androidx.compose.runtime', 'runtime-android'],
  ]) {
    const aar = cachedFiles(group, artifact, v.composeLibMin).find((f) => f.file.endsWith('.aar'))?.file
    if (!aar) return { reason: `${artifact} ${v.composeLibMin} is not in the Gradle cache (run ./gradlew publishLibraries once)` }
    const jar = path.join(libs, `${artifact}.jar`)
    if (!fs.existsSync(jar)) {
      const r = spawnSync('unzip', ['-p', aar, 'classes.jar'], { maxBuffer: 1 << 28 })
      if (r.status !== 0) return { reason: `cannot unzip ${aar}` }
      fs.writeFileSync(jar, r.stdout)
    }
    classpath.push(jar)
  }
  for (const [group, artifact] of [['androidx.annotation', 'annotation-jvm'], ['androidx.collection', 'collection-jvm']]) {
    const jar = newest(cachedFiles(group, artifact).filter((f) => f.file.endsWith('.jar') && !f.file.includes('sources')))
    if (jar) classpath.push(jar)
  }
  const stdlib = compilerJars[1]
  const local = path.join(ROOT, 'android', 'local.properties')
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? (fs.existsSync(local) ? /^sdk\.dir=(.*)$/m.exec(fs.readFileSync(local, 'utf8'))?.[1] : undefined)
  const androidJar = [sdk && path.join(sdk, 'platforms', 'android-37.0', 'android.jar')].find((p) => p && fs.existsSync(p))
  if (androidJar) classpath.push(androidJar)

  return {
    compile(sourceDir, extraArgs = []) {
      const out = path.join(tmpDir, 'kotlin-out')
      fs.rmSync(out, { recursive: true, force: true })
      const r = spawnSync(
        'java',
        ['-cp', compilerJars.join(':'), 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler', '-no-stdlib', '-jvm-target', '11', '-cp', [...classpath, stdlib].join(':'), '-d', out, ...extraArgs, sourceDir],
        { encoding: 'utf8', maxBuffer: 1 << 26 },
      )
      return { ok: r.status === 0, output: `${r.stdout ?? ''}${r.stderr ?? ''}` }
    },
  }
}
