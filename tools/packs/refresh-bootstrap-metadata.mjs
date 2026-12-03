#!/usr/bin/env node
// Vendors what the npm package of Bootstrap Icons lacks into packs/bootstrap/metadata.json: the categories and tags of every icon,
// the Hugo URL aliases (old names) and the renames of the release notes.
//
//   node tools/packs/refresh-bootstrap-metadata.mjs
//
// Source: packs/bootstrap/pack.json "metadataSource" (repository + tag, which must be the pinned version: v1.13.2) of github.com/twbs/icons:
//   docs/content/icons/<name>.md   front matter: categories, tags, aliases (one file per icon; the names must be exactly the icons of the npm package)
//   GitHub releases                the sentences RELEASE_NOTE_RENAMES (bootstrap-metadata.mjs) quotes must still be in the release body
// Normal generation never runs this and never reaches GitHub: the adapter reads the vendored file (and refuses one whose ref is not the pinned
// version). A refresh adds and never loses: it stops when it would drop a vendored rename row or alias, and writes nothing.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, ensureNpmSource } from '../lib/pack.mjs'
import { RELEASE_NOTE_RENAMES, buildIconData, lostEntries, missingQuotes, resolveFormerNames } from './bootstrap-metadata.mjs'

const fail = (msg) => {
  throw new Error(`[bootstrap-metadata] ${msg}`)
}
const packDir = path.join(ROOT, 'packs', 'bootstrap')
const pack = JSON.parse(fs.readFileSync(path.join(packDir, 'pack.json'), 'utf8'))
const { repository, ref } = pack.metadataSource
const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)$/.exec(repository)
if (!match || !/^[\w.-]+$/.test(ref)) fail(`unsupported metadataSource ${JSON.stringify(pack.metadataSource)}`)
if (ref !== `v${pack.source.version}`) fail(`metadataSource ref ${ref} is not the pinned version v${pack.source.version}`)

// The icons of the pinned npm package (integrity-checked download, cached).
const sourceDir = await ensureNpmSource('bootstrap', pack.source)
const names = fs.readdirSync(path.join(sourceDir, 'icons')).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)).sort()

const workDir = path.join(ROOT, '.cache', 'bootstrap-metadata', ref)
fs.rmSync(workDir, { recursive: true, force: true })
fs.mkdirSync(workDir, { recursive: true })
const res = await fetch(`https://codeload.github.com/${match[1]}/${match[2]}/tar.gz/refs/tags/${ref}`)
if (!res.ok) fail(`download failed (${res.status}) for tag ${ref}`)
fs.writeFileSync(path.join(workDir, 'repo.tgz'), Buffer.from(await res.arrayBuffer()))
execFileSync('tar', ['-xzf', path.join(workDir, 'repo.tgz'), '-C', workDir, '--include', '*/docs/content/icons/*.md'])
const top = fs.readdirSync(workDir).find((entry) => fs.statSync(path.join(workDir, entry)).isDirectory())
const docsDir = path.join(workDir, top, 'docs', 'content', 'icons')
const files = new Map()
for (const f of fs.readdirSync(docsDir)) if (f.endsWith('.md') && f !== '_index.md') files.set(f.slice(0, -3), fs.readFileSync(path.join(docsDir, f), 'utf8'))
const missing = names.filter((n) => !files.has(n))
const extra = [...files.keys()].filter((n) => !names.includes(n))
if (missing.length || extra.length) fail(`the docs of ${ref} and the npm package disagree: no docs for [${missing.join(', ')}], docs without an icon [${extra.join(', ')}]`)
const data = buildIconData(files)

// Release notes: the quoted sentences must still be there.
const bodies = new Map()
for (let page = 1; ; page += 1) {
  const r = await fetch(`https://api.github.com/repos/${match[1]}/${match[2]}/releases?per_page=100&page=${page}`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'icon-kit-refresh' } })
  if (!r.ok) fail(`release list failed (${r.status})`)
  const batch = await r.json()
  if (batch.length === 0) break
  for (const release of batch) bodies.set(release.tag_name, String(release.body ?? '').replace(/\r\n/g, '\n'))
}
const lostQuotes = missingQuotes(RELEASE_NOTE_RENAMES, bodies)
if (lostQuotes.length) fail(`the release notes no longer contain the sentence of ${lostQuotes.length} row(s), for example ${JSON.stringify(lostQuotes[0])}; nothing was written`)

// shippedIn / checked: the old name must be in the npm package of that version (and in none of the `checked` versions for a `null` row).
const npmIcons = new Map()
const npmHas = async (version, name) => {
  if (!npmIcons.has(version)) {
    const meta = await fetch(`https://registry.npmjs.org/bootstrap-icons/${version}`)
    if (!meta.ok) fail(`npm has no bootstrap-icons@${version} (${meta.status})`)
    const tarball = (await meta.json()).dist.tarball
    const file = path.join(workDir, `npm-${version}.tgz`)
    fs.writeFileSync(file, Buffer.from(await (await fetch(tarball)).arrayBuffer()))
    npmIcons.set(version, new Set(execFileSync('tar', ['-tzf', file], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n')))
  }
  return npmIcons.get(version).has(`package/icons/${name}.svg`)
}
for (const row of RELEASE_NOTE_RENAMES) {
  if (typeof row.shippedIn === 'string' && !(await npmHas(row.shippedIn, row.from))) fail(`${row.from}: bootstrap-icons@${row.shippedIn} has no icons/${row.from}.svg; nothing was written`)
  if (row.shippedIn === null) for (const version of row.checked ?? fail(`${row.from}: shippedIn null needs the list "checked"`)) if (await npmHas(version, row.from)) fail(`${row.from}: bootstrap-icons@${version} has icons/${row.from}.svg, the row says it was never published; nothing was written`)
}

const { skipped } = resolveFormerNames(names, data.aliases, RELEASE_NOTE_RENAMES)
const sortObject = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)))
const commit = execFileSync('git', ['ls-remote', repository, `refs/tags/${ref}`, `refs/tags/${ref}^{}`], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
  .map((l) => l.split(/\s/))
  .sort((a, b) => (a[1].endsWith('^{}') ? -1 : 1) - (b[1].endsWith('^{}') ? -1 : 1))[0]?.[0]
if (!/^[0-9a-f]{40}$/.test(commit ?? '')) fail(`could not resolve the commit of tag ${ref}`)

const out = {
  generatedBy: 'node tools/packs/refresh-bootstrap-metadata.mjs',
  upstream: {
    repository,
    ref,
    commit,
    categories: {
      source: `docs/content/icons/<name>.md front matter "categories" at ${ref}; the id is the lowercase title with "&" read as "and" and spaces as hyphens ("Brand" is "brands")`,
      ids: data.categories,
    },
    uncategorized: {
      decision: `an icon whose front matter has no category gets the category "other" (title "Other"); ${ref} has none`,
      names: data.uncategorized,
    },
    icons: data.icons,
    aliases: {
      source: `front matter "aliases" at ${ref} (Hugo URL aliases: the old pages upstream keeps working after a rename): { old name: current name }`,
      url: `${repository}/tree/${ref}/docs/content/icons`,
      entries: sortObject(data.aliases),
    },
    renames: {
      source: `GitHub release notes of ${repository}: the sentence quoted in each row, checked against the release body by this script`,
      url: `${repository}/releases`,
      rows: RELEASE_NOTE_RENAMES,
      skipped,
    },
  },
}

const vendoredFile = path.join(packDir, 'metadata.json')
if (fs.existsSync(vendoredFile)) {
  const { lostRows, lostAliases } = lostEntries(JSON.parse(fs.readFileSync(vendoredFile, 'utf8')).upstream ?? {}, out.upstream)
  if (lostRows.length || lostAliases.length) fail(`the fresh read lost ${lostRows.length} rename row(s) and ${lostAliases.length} alias(es) of the vendored file, for example ${JSON.stringify(lostRows[0] ?? lostAliases[0])}; nothing was written`)
}
fs.writeFileSync(vendoredFile, JSON.stringify(out, null, 1) + '\n')
fs.rmSync(workDir, { recursive: true, force: true })
console.log(
  `bootstrap metadata: ${Object.keys(data.icons).length} icons, ${Object.keys(data.categories).length} categories, ${Object.keys(data.aliases).length} front matter aliases, ` +
    `${RELEASE_NOTE_RENAMES.length} release-note rows (${skipped.length} skipped), tag ${ref} ${commit.slice(0, 10)}`,
)
