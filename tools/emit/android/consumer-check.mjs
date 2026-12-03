// Opt-in end-to-end check of the PUBLISHED Android artifacts and of the AI skill's Android snippets.
//
// Builds a throwaway Gradle app that resolves <mavenGroup>:* from android/build/localRepo (never via
// project dependencies) and compiles, verbatim, what
//   node skills/<skillName>/scripts/icons.mjs get <name> --style <style> --platform <android-xml|android-view|compose> --json
// prints for 48 icon cases (ten Solar icon/style pairs, seven Lucide icons, four Heroicons icon/style pairs, seven Phosphor icon/style pairs, six Tabler icon/style pairs, seven Bootstrap icons, seven Material Symbols icon/style pairs): layout XML, View Kotlin and Compose Kotlin, plus the dependency lines
// the skill prints. Then it runs assembleDebug and assembleRelease (R8 + shrinkResources).
//
// ICONKIT_CONSUMER_COMPOSE_BOM=<version> builds the consumer with another Compose BOM than the sample's
// (for example an older one): the library modules only require ui >= composeLibMin and publish no BOM.
//
// Prerequisite: `cd android && ./gradlew publishLibraries`. Used by tools/test/android.test.mjs when
// ICONKIT_ANDROID_CONSUMER=1 (takes minutes); also usable directly:
//   node tools/emit/android/consumer-check.mjs <scratch-dir>

import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

// [name, style, pack = 'solar']: a single-style pack (Lucide) has no style, so its cases pass null and the skill is asked with --pack only.
export const CASES = [
  ['heart', 'linear'],
  ['cart-large-2', 'bold'],
  ['import', 'linear'],
  ['case', 'linear'],
  ['repeat', 'linear'],
  ['heart', 'bold-duotone'],
  ['import', 'line-duotone'],
  ['case', 'bold-duotone'],
  ['repeat', 'broken'],
  ['heart', 'outline'],
  ['heart', null, 'lucide'],
  ['map-pin', null, 'lucide'],
  ['import', null, 'lucide'],
  ['repeat', null, 'lucide'],
  ['letter-s', null, 'lucide'], // differs from "letters" only by case: distinct file stems
  ['letters', null, 'lucide'],
  ['chart-scatter', null, 'lucide'], // filled-and-stroked circles
  ['heart', 'outline', 'heroicons'], // one design size per style: 24, 24, 20, 16
  ['archive-box', 'solid', 'heroicons'], // even-odd fill
  ['bars-3', 'mini', 'heroicons'], // a digit in the name
  ['arrow-path', 'micro', 'heroicons'],
  ['heart', 'regular', 'phosphor'], // drawn on a 256 grid, shown at 24 dp
  ['shopping-cart', 'duotone', 'phosphor'], // secondary layer at 20%
  ['cell-signal-none', 'duotone', 'phosphor'], // the duotone icon without a secondary layer
  ['repeat', 'bold', 'phosphor'], // a Kotlin-keyword-like name
  ['file-image', 'fill', 'phosphor'],
  ['arrow-u-down-left', 'thin', 'phosphor'], // a letter in the name
  ['heart', 'light', 'phosphor'],
  ['heart', 'outline', 'tabler'], // stroke 2, round caps and joins
  ['shopping-cart', 'filled', 'tabler'], // the partial style
  ['a-b', 'outline', 'tabler'], // an icon that has no filled version
  ['brand-parsinta', 'outline', 'tabler'], // the one shape with a constant opacity
  ['repeat', 'outline', 'tabler'], // a Kotlin-keyword-like name
  ['parking', 'filled', 'tabler'], // even-odd fill
  ['heart', null, 'bootstrap'], // drawn at 16 dp
  ['heart-fill', null, 'bootstrap'], // the filled twin
  ['0-circle', null, 'bootstrap'], // a name that starts with a digit: BootstrapIcons._0Circle, bootstrap_0_circle
  ['1-square-fill', null, 'bootstrap'], // digit and twin together
  ['123', null, 'bootstrap'], // a name that is only digits
  ['opencollective', null, 'bootstrap'], // the one shape with a constant opacity
  ['box-arrow-down', null, 'bootstrap'], // even-odd fill
  ['home', 'outlined', 'material'], // drawn on a 960 grid whose viewBox starts at 0 -960: the path sits in a translated group
  ['home', 'outlined-fill', 'material'], // a -fill style: material_home_outlined_fill, MaterialSymbols.OutlinedFill.Home
  ['3d-rotation', 'rounded', 'material'], // a name that starts with a digit: MaterialSymbols.Rounded._3dRotation, material_3d_rotation_rounded
  ['10k', 'sharp-fill', 'material'], // digit and -fill style together
  ['123', 'sharp', 'material'], // a name that is only digits
  ['format-color-fill', 'outlined-fill', 'material'], // the one name that ends in -fill, in a -fill style
  ['repeat', 'rounded-fill', 'material'], // a Kotlin-keyword-like name
]
const PLATFORMS = ['android-xml', 'android-view', 'compose']

const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}
const versions = (toml) => Object.fromEntries([...toml.matchAll(/^(\w+) = "([^"]+)"$/gm)].map((m) => [m[1], m[2]]))

/** Literal output of the skill CLI for every case and platform. */
export function skillSnippets(config) {
  const cli = path.join(ROOT, 'skills', config.skillName, 'scripts', 'icons.mjs')
  const out = []
  for (const [name, style, pack = 'solar'] of CASES) {
    for (const platform of PLATFORMS) {
      // --pack is always given: a name like "heart" exists in more than one pack and is ambiguous without it
      const args = ['get', name, '--pack', pack, ...(style ? ['--style', style] : []), '--platform', platform, '--json']
      const json = JSON.parse(execFileSync('node', [cli, ...args], { encoding: 'utf8' }))
      out.push({ name, style, pack, platform, code: json.code, dependency: json.dependency?.lines ?? [], notes: json.notes ?? [], raw: json })
    }
  }
  return out
}

/**
 * Writes the consumer project into `dir` (created/overwritten) and returns the snippet list.
 * @param {string} dir
 * @param {object} config
 * @param {{ composeBom?: string }} [options] composeBom: BOM of the consumer app (default: the sample's)
 */
export function writeConsumer(dir, config, options = {}) {
  const android = path.join(ROOT, 'android')
  const v = versions(fs.readFileSync(path.join(android, 'gradle', 'libs.versions.toml'), 'utf8'))
  const snippets = skillSnippets(config)
  const composeBom = options.composeBom ?? process.env.ICONKIT_CONSUMER_COMPOSE_BOM ?? v.composeBom
  const localRepo = path.join(android, 'build', 'localRepo')
  fs.rmSync(path.join(dir, 'app'), { recursive: true, force: true })

  write(path.join(dir, 'settings.gradle.kts'), `pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        // what a consumer has to add: the published artifacts of this repository
        maven { url = uri(${JSON.stringify(localRepo)}) }
    }
}
rootProject.name = "iconkit-consumer"
include(":app")
`)
  write(path.join(dir, 'build.gradle.kts'), `plugins {
    id("com.android.application") version "${v.agp}" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "${v.kotlin}" apply false
}
`)
  write(path.join(dir, 'gradle.properties'), 'org.gradle.jvmargs=-Xmx4g\nandroid.useAndroidX=true\n')
  const lp = path.join(android, 'local.properties')
  if (fs.existsSync(lp)) fs.copyFileSync(lp, path.join(dir, 'local.properties'))

  const deps = [...new Set(snippets.flatMap((s) => s.dependency))].sort()
  write(path.join(dir, 'app', 'build.gradle.kts'), `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}
android {
    namespace = "consumer.app"
    compileSdk = 37
    defaultConfig { applicationId = "consumer.app"; minSdk = ${config.android.minSdk}; targetSdk = 36; versionCode = 1; versionName = "1" }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    buildFeatures { compose = true }
}
dependencies {
    implementation(platform("androidx.compose:compose-bom:${composeBom}"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.appcompat:appcompat:${v.appcompat}")
    implementation("androidx.core:core-ktx:${v.coreKtx}")
    implementation("com.google.android.material:material:${v.material}")
    // dependency lines exactly as the skill prints them
${deps.map((d) => `    ${d}`).join('\n')}
}
`)
  write(path.join(dir, 'app', 'src', 'main', 'AndroidManifest.xml'), `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="consumer" android:theme="@style/Theme.Material3.DayNight.NoActionBar">
        <activity android:name="consumer.app.MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`)
  // 1. layout XML: every android-xml snippet verbatim, inside a root that declares xmlns:app (as the skill's note says)
  const xml = snippets.filter((s) => s.platform === 'android-xml').map((s) => s.code.join('\n')).join('\n')
  write(path.join(dir, 'app', 'src', 'main', 'res', 'layout', 'activity_main.xml'), `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:app="http://schemas.android.com/apk/res-auto"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical">
${xml}
</LinearLayout>
`)
  // 2. one Kotlin file per View / Compose snippet: its import lines on top, the rest as the function body
  const kotlinDir = path.join(dir, 'app', 'src', 'main', 'kotlin', 'consumer', 'app')
  fs.rmSync(kotlinDir, { recursive: true, force: true })
  const split = (code) => ({
    imports: code.filter((l) => l.startsWith('import ')),
    body: code.filter((l) => !l.startsWith('import ')).join('\n').trim(),
  })
  const indent = (text) => text.split('\n').map((l) => (l ? `    ${l}` : l)).join('\n')
  const calls = []
  snippets.forEach((s, i) => {
    if (s.platform === 'android-view') {
      const { imports, body } = split(s.code)
      write(path.join(kotlinDir, `View${i}.kt`), `package consumer.app

import android.widget.ImageView
${imports.join('\n')}

fun view${i}(imageView: ImageView) {
${indent(body)}
}
`)
      calls.push(`        view${i}(ImageView(this))`)
    } else if (s.platform === 'compose') {
      const { imports, body } = split(s.code)
      // the skill's note: Icon and MaterialTheme come from material3, "add those imports if the file lacks them"
      write(path.join(kotlinDir, `Compose${i}.kt`), `package consumer.app

import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
${imports.join('\n')}

@Composable
fun Compose${i}() {
${indent(body)}
}
`)
    }
  })
  const composeCalls = snippets.map((s, i) => (s.platform === 'compose' ? `            Compose${i}()` : null)).filter(Boolean)
  write(path.join(kotlinDir, 'MainActivity.kt'), `package consumer.app

import android.os.Bundle
import android.widget.ImageView
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.platform.ComposeView

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
${calls.join('\n')}
        setContentView(ComposeView(this).apply {
            setContent {
                MaterialTheme {
                    Column {
${composeCalls.join('\n').replaceAll('            ', '                        ')}
                    }
                }
            }
        })
        // the XML layout is compiled (aapt2) but not inflated here: R.layout.activity_main
        @Suppress("UNUSED_VARIABLE") val layout = R.layout.activity_main
    }
}
`)
  return snippets
}

/**
 * Coverage check of a partial style on the published artifacts: a consumer that references an icon the style does not have must fail to
 * compile, in Compose (`TablerIcons.Filled.AB`, an unresolved reference) and in View code (`R.drawable.tabler_a_b_filled`, no such resource).
 * Run after runConsumerCheck in the same project (its app already depends on the Tabler filled modules). The positive control line proves the
 * file fails only because of the two missing references.
 * @returns {{ ok: boolean, errors: string[], log: string }} ok = it failed with exactly the expected unresolved references
 */
export function runMissingCombinationCheck(dir, logFile) {
  const kotlinDir = path.join(dir, 'app', 'src', 'main', 'kotlin', 'consumer', 'app')
  const file = path.join(kotlinDir, 'MissingFilled.kt')
  write(file, `package consumer.app

import androidx.compose.ui.graphics.vector.ImageVector
import dev.iconkit.tabler.compose.TablerIcons
import dev.iconkit.tabler.compose.filled.AB
import dev.iconkit.tabler.compose.filled.Heart
import dev.iconkit.tabler.filled.R as TablerFilledR

// exists: no error
val control: ImageVector = TablerIcons.Filled.Heart
val controlRes: Int = TablerFilledR.drawable.tabler_heart_filled

// does not exist in the filled style: two unresolved references
val missing: ImageVector = TablerIcons.Filled.AB
val missingRes: Int = TablerFilledR.drawable.tabler_a_b_filled
`)
  const gradlew = path.join(ROOT, 'android', 'gradlew')
  const result = spawnSync(gradlew, ['-p', dir, '--no-daemon', 'compileDebugKotlin'], { encoding: 'utf8', maxBuffer: 1 << 28 })
  fs.rmSync(file, { force: true })
  const log = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
  if (logFile) fs.writeFileSync(logFile, log)
  const errors = [...new Set(log.split('\n').filter((l) => /^e: /.test(l)))].map((l) => l.replace(/^e: file:\/\/\S*\//, ''))
  const wanted = [/MissingFilled\.kt.*Unresolved reference 'AB'/, /MissingFilled\.kt.*Unresolved reference 'tabler_a_b_filled'/]
  const unexpected = errors.filter((e) => !wanted.some((w) => w.test(e)) && !/Unresolved reference 'AB'/.test(e))
  return { ok: result.status !== 0 && wanted.every((w) => errors.some((e) => w.test(e))) && unexpected.length === 0, errors, log }
}

/** Writes the project and runs assembleDebug + assembleRelease. Returns { ok, apks, log }. */
export function runConsumerCheck(dir, config, logFile, options = {}) {
  const snippets = writeConsumer(dir, config, options)
  const gradlew = path.join(ROOT, 'android', 'gradlew')
  const result = spawnSync(gradlew, ['-p', dir, '--no-daemon', 'assembleDebug', 'assembleRelease'], { encoding: 'utf8', maxBuffer: 1 << 28 })
  const log = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
  if (logFile) fs.writeFileSync(logFile, log)
  const apks = ['debug/app-debug.apk', 'release/app-release.apk'].map((p) => path.join(dir, 'app', 'build', 'outputs', 'apk', p))
  return { ok: result.status === 0, status: result.status, apks: apks.filter((a) => fs.existsSync(a)), log, snippets }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(process.argv[2] ?? '')
  if (!process.argv[2]) throw new Error('usage: node consumer-check.mjs <scratch-dir>')
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'icons.config.json'), 'utf8'))
  const r = runConsumerCheck(dir, config, path.join(dir, 'consumer-build.log'))
  console.log(JSON.stringify({ ok: r.ok, status: r.status, apks: r.apks }, null, 2))
  process.exit(r.ok ? 0 : 1)
}
