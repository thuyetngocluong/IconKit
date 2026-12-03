// How an app depends on the generated libraries. One source for the CLI
// (`get` prints it), SKILL.md, the references and the generated web package
// READMEs, so they cannot disagree.
//
// icons.config.json "published" is a per-channel switch: { swift, npm, maven }.
//   swift  true once the repository is pushed and tagged <version>: SwiftPM resolves the Git URL
//          (apple/Sources is committed, so nothing has to be built first).
//   npm / maven  true once the packages are on the registry / a Maven repository.
// A channel that is false prints the route that works from a clone of the repository
// (commands checked against Package.swift, android/build.gradle.kts `publishLibraries` and
// web/icons-solar/package.json). The Git URL comes from "project.repository".

const CHECKOUT = '<path-to-checkout>'

/** A repository URL ("https://host/owner/repo", with or without .git): its url without .git, its name and its "owner/repo" shorthand. Null when none. */
export function repoInfo(repository) {
  if (!repository) return null
  let url = String(repository).trim().replace(/\.git$/, '').replace(/\/+$/, '')
  if (/^[\w.-]+\/[\w.-]+$/.test(url)) url = `https://github.com/${url}`
  const name = url.split(/[/:]/).pop()
  const gh = url.match(/github\.com[/:]([^/]+\/[^/]+)$/)
  return { url, name, shorthand: gh ? gh[1] : url }
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const pascal = (name) => name.split('-').map(cap).join('')

/** Tarball name `npm pack` writes for "@scope/pkg" at a version. */
export const tarballName = (npmScope, pkg, version) => `${npmScope.replace(/^@/, '')}-${pkg}-${version}.tgz`

/**
 * @param {object} config icons.config.json
 * @param {string} packId
 * @param {string | null} style  null for a single-style pack
 * @param {object} [names]  naming.packNames(pack, config), required for a single-style pack (modules and packages have no style in their name)
 * @param {{collection:string}} [stems]  the pack's identifier stems (pack.stems): the SwiftPM product of a style is `<collection><Style>` (default `<Pack>Icons<Style>`)
 * @returns {{published:{swift:boolean, npm:boolean, maven:boolean}, swift:Dep, gradleDrawable:Dep, gradleCompose:Dep, npm:Dep, sprite:Dep}}
 *   Dep = {tool:string, published:boolean, note:string|null, lines:string[]}; published is that channel's switch, note is set only while it is false.
 */
export function installPlan(config, packId, style, names = null, stems = null) {
  const repo = repoInfo(config.project?.repository)
  const flags = { swift: Boolean(config.published?.swift), npm: Boolean(config.published?.npm), maven: Boolean(config.published?.maven) }
  const { version, npmScope, mavenGroup } = config
  if ((style === null) !== (names !== null)) throw new Error(`[skill] installPlan(${packId}): a single-style pack needs names and no style, a pack with styles needs a style and no names`)
  if (flags.swift && !repo) throw new Error(`[skill] installPlan(${packId}): published.swift needs project.repository (the Git URL)`)
  const product = names ? names.swift.product : `${stems?.collection ?? `${pascal(packId)}Icons`}${pascal(style)}`
  const npmPkg = names ? names.web.npmName : `${npmScope}/icons-${packId}`
  const npmDir = names ? names.web.dir : `icons-${packId}`
  const tgz = tarballName(npmScope, npmDir, version)
  // The routes of an unpublished channel all start from a clone of the repository.
  const clone = repo ? `git clone ${repo.url}.git` : 'git clone the repository'
  const cloneStep = `// 0. get the repository once:  ${clone}   (${CHECKOUT} below is that folder)`
  const cloneNote = repo ? `These routes need a clone of the repository (${clone}).` : 'These routes need a clone of the repository.'

  const gradle = (kind) => {
    const dep = `implementation("${mavenGroup}:${names ? names.android[`${kind}Module`] : `${packId}-${kind}-${style}`}:${version}")`
    if (flags.maven) return { tool: 'Gradle', published: true, note: null, lines: [dep] }
    return {
      tool: 'Gradle',
      published: false,
      note:
        `NOT PUBLISHED: this library is not on a Maven repository yet. ${cloneNote} ` +
        'Publish it from the clone into its local Maven directory once, then add that directory as a repository.',
      lines: [
        cloneStep,
        `// 1. in the clone (needs Node 22+, pnpm, and the Android SDK in android/local.properties):`,
        '//      pnpm install && node tools/cli.mjs gen --only android && cd android && ./gradlew publishLibraries   # writes android/build/localRepo',
        `// 2. app settings.gradle.kts, dependencyResolutionManagement { repositories { ... } }:`,
        `//      maven { url = uri("${CHECKOUT}/android/build/localRepo") }`,
        dep,
      ],
    }
  }

  const npm = (extra = []) => {
    if (flags.npm) return { tool: 'npm', published: true, note: null, lines: [`npm install ${npmPkg}`, ...extra] }
    return {
      tool: 'npm',
      published: false,
      note:
        `NOT PUBLISHED: ${npmPkg} is not on the npm registry yet, so \`npm install ${npmPkg}\` fails. ${cloneNote} ` +
        'Pack it from the clone and install the tarball, or point a file: dependency at the package folder.',
      lines: [
        cloneStep,
        `// 1. in the clone:  node tools/cli.mjs gen --only web && cd web/${npmDir} && npm pack   # writes ${tgz}`,
        `// 2. in the app:  npm install <path-to>/${tgz}`,
        `//    or in the app's package.json:  "${npmPkg}": "file:${CHECKOUT}/web/${npmDir}"`,
        `//    inside the clone's own pnpm workspace:  "${npmPkg}": "workspace:*"`,
        ...extra,
      ],
    }
  }

  const swift = flags.swift
    ? {
        tool: 'SwiftPM',
        published: true,
        note: null,
        lines: [
          `.package(url: "${repo.url}", from: "${version}")`,
          `.product(name: "${product}", package: "${repo.name}")   // in the app target's dependencies`,
        ],
      }
    : {
        tool: 'SwiftPM',
        published: false,
        note:
          `NOT PUBLISHED: the Swift package is not on a Git host yet. ${cloneNote} ` +
          `Depend on the clone: ${CHECKOUT} is the folder that holds Package.swift; in Xcode use File > Add Package Dependencies > Add Local.`,
        lines: [
          `.package(path: "${CHECKOUT}")   // the clone folder, absolute or relative to the app's Package.swift`,
          `.product(name: "${product}", package: "<checkout-folder-name>")   // in the app target's dependencies; the package name is the clone folder's name`,
        ],
      }

  const spriteExport = names ? 'sprite.svg' : `sprite/${style}.svg`
  const spriteFile = `serve the file the package resolves for ${npmPkg}/${spriteExport} (on disk: node_modules/${npmPkg}/dist/${spriteExport}) at /${spriteExport}`
  return {
    published: flags,
    swift,
    gradleDrawable: gradle('drawable'),
    gradleCompose: gradle('compose'),
    npm: npm(),
    sprite: flags.npm ? { tool: 'npm', published: true, note: null, lines: [spriteFile] } : npm([spriteFile]),
  }
}
