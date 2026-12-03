#!/usr/bin/env node
// Vendors what upstream documents as old icon names into packs/tabler/metadata.json ("upstream" block):
//
//   node tools/packs/refresh-tabler-metadata.mjs
//
// Two sources, both of the pinned release (packs/tabler/pack.json "metadataSource": repository + tag):
//   aliases.json   at the tag, in the upstream repository (the npm package does not ship it): { outline: {old: new}, filled: {old: new} },
//                  the old names upstream keeps working for backwards compatibility after a rename (v3.0.0 release notes,
//                  "Backward Compatibility through Aliases"). Stored verbatim.
//   release notes  every GitHub release up to the pinned version, the list under "Renamed icons:" ("- `outline/a` renamed to
//                  `outline/b`" since v3.0.0-beta.2, "- `a` renamed to `b`" before, and the arrow forms "- `a` → `b`", read by
//                  tabler-release-notes.mjs). Stored as rows { tag, from, to, style }; a refresh that would lose a vendored row stops.
// Normal generation never runs this and never reaches GitHub: the adapter reads the vendored file. Re-run it when the pin changes
// (the adapter refuses a metadata file whose ref differs from the pinned version).

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../lib/pack.mjs'
import { lostRows, parseRenames } from './tabler-release-notes.mjs'

const fail = (msg) => {
  throw new Error(`[tabler-metadata] ${msg}`)
}
const packDir = path.join(ROOT, 'packs', 'tabler')
const pack = JSON.parse(fs.readFileSync(path.join(packDir, 'pack.json'), 'utf8'))
const { repository, ref } = pack.metadataSource
const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)$/.exec(repository)
if (!match || !/^[\w.-]+$/.test(ref)) fail(`unsupported metadataSource ${JSON.stringify(pack.metadataSource)}`)
if (ref !== `v${pack.source.version}`) fail(`metadataSource ref ${ref} is not the pinned version v${pack.source.version}`)

const workDir = path.join(ROOT, '.cache', 'tabler-metadata', ref)
fs.rmSync(workDir, { recursive: true, force: true })
fs.mkdirSync(workDir, { recursive: true })
const res = await fetch(`https://codeload.github.com/${match[1]}/${match[2]}/tar.gz/refs/tags/${ref}`)
if (!res.ok) fail(`download failed (${res.status}) for tag ${ref}`)
fs.writeFileSync(path.join(workDir, 'repo.tgz'), Buffer.from(await res.arrayBuffer()))
execFileSync('tar', ['-xzf', path.join(workDir, 'repo.tgz'), '-C', workDir, '--include', '*/aliases.json'])
const top = fs.readdirSync(workDir).find((entry) => fs.statSync(path.join(workDir, entry)).isDirectory())
const aliases = JSON.parse(fs.readFileSync(path.join(workDir, top, 'aliases.json'), 'utf8'))
if (JSON.stringify(Object.keys(aliases)) !== '["outline","filled"]') fail(`aliases.json has the keys ${Object.keys(aliases)}, expected outline and filled`)
const sortObject = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)))
for (const style of ['outline', 'filled']) {
  for (const [from, to] of Object.entries(aliases[style])) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(from) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(to)) fail(`aliases.json ${style}: unreadable entry ${JSON.stringify([from, to])}`)
  }
}

// Release notes
const semver = (tag) => {
  const m = /^v(\d+)\.(\d+)\.(\d+)/.exec(tag)
  if (!m) fail(`unexpected release tag ${tag}`)
  return m.slice(1).map(Number)
}
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
const pinned = semver(ref)
const releases = []
for (let page = 1; ; page += 1) {
  const r = await fetch(`https://api.github.com/repos/${match[1]}/${match[2]}/releases?per_page=100&page=${page}`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'icon-kit-refresh' } })
  if (!r.ok) fail(`release list failed (${r.status})`)
  const batch = await r.json()
  if (batch.length === 0) break
  releases.push(...batch)
}
const rows = []
let scanned = 0
for (const release of releases) {
  if (cmp(semver(release.tag_name), pinned) > 0) continue
  scanned += 1
  rows.push(...parseRenames(release.tag_name, release.body, fail))
}
if (rows.length < 50) fail(`only ${rows.length} rename rows found in ${scanned} releases; the release notes changed shape`)
rows.sort((a, b) => cmp(semver(a.tag), semver(b.tag)) || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0) || (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))

// The vendored file is the record: a refresh adds rows and never drops one (the release notes of an old release may have been edited upstream).
const vendoredFile = path.join(packDir, 'metadata.json')
if (fs.existsSync(vendoredFile)) {
  const lost = lostRows(JSON.parse(fs.readFileSync(vendoredFile, 'utf8')).upstream?.renames?.rows ?? [], rows)
  if (lost.length) fail(`the fresh read lost ${lost.length} rename row(s) of the vendored file, for example ${JSON.stringify(lost[0])}; nothing was written`)
}

const commit = execFileSync('git', ['ls-remote', repository, `refs/tags/${ref}`], { encoding: 'utf8' }).split(/\s/)[0]
if (!/^[0-9a-f]{40}$/.test(commit)) fail(`could not resolve the commit of tag ${ref}`)

const out = {
  generatedBy: 'node tools/packs/refresh-tabler-metadata.mjs',
  upstream: {
    repository,
    ref,
    commit,
    aliases: {
      source: `aliases.json at ${ref} (upstream repository root; not part of the npm package). The old names upstream keeps working after a rename: { style: { old name: current name } }`,
      url: `${repository}/blob/${ref}/aliases.json`,
      outline: sortObject(aliases.outline),
      filled: sortObject(aliases.filled),
    },
    renames: {
      source: `GitHub release notes of ${scanned} releases up to ${ref}, the list under "Renamed icons:"`,
      url: `${repository}/releases`,
      rows,
    },
  },
}
fs.writeFileSync(path.join(packDir, 'metadata.json'), JSON.stringify(out, null, 1) + '\n')
fs.rmSync(workDir, { recursive: true, force: true })
console.log(`tabler metadata: ${Object.keys(aliases.outline).length} outline + ${Object.keys(aliases.filled).length} filled aliases (tag ${ref}, ${commit.slice(0, 10)}), ${rows.length} release-note renames from ${scanned} releases`)
