// Where generated Android output lives and how it is named. Shared by the
// emitter and tests so both agree on module names, packages and directories.

import path from 'node:path'
import { flat, isSingleStyle, packLevelNames, packNames } from '../../lib/naming.mjs'

// Package segments use naming.flat(). The Gradle convention plugin
// (android/build-logic/.../IconkitLibraryPlugin.kt) derives the AGP namespace of
// every module from the module directory name with the same rule (dashes
// removed); tools/test/android.test.mjs checks both agree.

export function androidLayout(root, config, pack, style) {
  const group = config.mavenGroup
  const androidDir = path.join(root, 'android')
  if (isSingleStyle(pack)) return singleStyleLayout(root, config, pack)
  const drawableModule = `${pack.id}-drawable-${style}`
  const composeModule = `${pack.id}-compose-${style}`
  const composePackage = `${group}.${pack.id}.compose.${flat(style)}`
  const corePackage = `${group}.${pack.id}.compose`
  const coreModule = `${pack.id}-compose-core`
  return {
    androidDir,
    drawableModule,
    drawableDir: path.join(androidDir, drawableModule, 'src', 'main', 'res', 'drawable'),
    drawableNamespace: `${group}.${pack.id}.${flat(style)}`,
    composeModule,
    // The directory is named "generated" (git-ignored as a unit); Kotlin does not require it to match the package.
    composeDir: path.join(androidDir, composeModule, 'src', 'main', 'kotlin', ...composePackage.split('.'), 'generated'),
    composePackage,
    corePackage,
    coreModule,
    coreObject: packLevelNames(pack, config).android.composeObject,
    coreDir: path.join(androidDir, coreModule, 'src', 'main', 'kotlin', ...corePackage.split('.'), 'generated'),
    /** Per-artifact licence files (packaged into classes.jar and the sources jar). */
    resourcesDir: (module) => path.join(androidDir, module, 'src', 'main', 'resources', 'META-INF'),
  }
}

export const sampleDirs = (root) => {
  const sample = path.join(root, 'android', 'sample')
  return {
    indexDir: path.join(sample, 'src', 'gallery', 'kotlin', 'dev', 'iconkit', 'sample', 'gallery', 'generated'),
    indexPackage: 'dev.iconkit.sample.gallery.generated',
    assetsDir: path.join(sample, 'src', 'gallery', 'assets'),
  }
}

/**
 * A single-style pack (Lucide) has two modules and no core: `<pack>-drawable` (R class in
 * `<group>.<pack>`) and `<pack>-compose`, which also holds the `<Pack>Icons` object. Every icon is an
 * extension property of that object in the one package `<group>.<pack>.compose`.
 */
function singleStyleLayout(root, config, pack) {
  const names = packNames(pack, config).android
  const androidDir = path.join(root, 'android')
  const composeDir = path.join(androidDir, names.composeModule, 'src', 'main', 'kotlin', ...names.composePackage.split('.'), 'generated')
  return {
    single: true,
    androidDir,
    drawableModule: names.drawableModule,
    drawableDir: path.join(androidDir, names.drawableModule, 'src', 'main', 'res', 'drawable'),
    drawableNamespace: names.drawableNamespace,
    composeModule: names.composeModule,
    composeDir,
    composePackage: names.composePackage,
    corePackage: names.composePackage,
    coreModule: null,
    coreObject: names.composeObject,
    coreDir: composeDir,
    resourcesDir: (module) => path.join(androidDir, module, 'src', 'main', 'resources', 'META-INF'),
  }
}
