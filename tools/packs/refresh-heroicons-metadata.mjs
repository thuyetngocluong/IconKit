#!/usr/bin/env node
// Vendors the upstream data the Heroicons npm package lacks into the "upstream" block of
// packs/heroicons/metadata.json: the list of deprecated icons (scripts/deprecated.js at the pinned
// tag) and what upstream says about them in two GitHub release notes:
//   v2.1.0  "Deprecations": two renames, and "all *-small icons ... use mini set / micro set instead"
//   v2.0.0  "Upgrading from v1": the v1 -> v2 rename table (120 rows)
//
//   node tools/packs/refresh-heroicons-metadata.mjs
//
// Reads packs/heroicons/pack.json "metadataSource" (repository + tag), downloads that tag of
// the upstream repository, parses scripts/deprecated.js (a plain array of file names; read as
// text, never executed) and records the ref and commit it came from. The "authored" block of
// the file (categories and tags) is written by this project and is preserved untouched.
// Normal generation never runs this and never reaches GitHub.
//
// The release text is stored verbatim (`lines`, `rows`) next to what is parsed from it, with the
// release tag and URL as the source; a release whose text no longer has the expected shape fails.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../lib/pack.mjs'

const packDir = path.join(ROOT, 'packs', 'heroicons')
const pack = JSON.parse(fs.readFileSync(path.join(packDir, 'pack.json'), 'utf8'))
const { repository, ref } = pack.metadataSource
const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)$/.exec(repository)
if (!match || !/^[\w.-]+$/.test(ref)) throw new Error(`[heroicons-metadata] unsupported metadataSource ${JSON.stringify(pack.metadataSource)}`)

const workDir = path.join(ROOT, '.cache', 'heroicons-metadata', ref)
fs.rmSync(workDir, { recursive: true, force: true })
fs.mkdirSync(workDir, { recursive: true })

const res = await fetch(`https://codeload.github.com/${match[1]}/${match[2]}/tar.gz/refs/tags/${ref}`)
if (!res.ok) throw new Error(`[heroicons-metadata] download failed (${res.status}) for tag ${ref}`)
fs.writeFileSync(path.join(workDir, 'repo.tgz'), Buffer.from(await res.arrayBuffer()))
execFileSync('tar', ['-xzf', path.join(workDir, 'repo.tgz'), '-C', workDir, '--include', '*/scripts/deprecated.js'])
const top = fs.readdirSync(workDir).find((entry) => fs.statSync(path.join(workDir, entry)).isDirectory())
const text = fs.readFileSync(path.join(workDir, top, 'scripts', 'deprecated.js'), 'utf8')
const list = /deprecated\s*=\s*\[([^\]]*)\]/.exec(text)
if (!list) throw new Error('[heroicons-metadata] scripts/deprecated.js has an unexpected shape')
const deprecated = [...list[1].matchAll(/'([a-z0-9-]+)\.svg'/g)].map((m) => m[1]).sort()
const items = list[1].split(',').map((s) => s.trim()).filter(Boolean)
if (deprecated.length === 0 || deprecated.length !== items.length) throw new Error('[heroicons-metadata] could not read every entry of scripts/deprecated.js')

const RELEASE_API = `https://api.github.com/repos/${match[1]}/${match[2]}/releases/tags/`
async function releaseNotes(tag) {
  const r = await fetch(RELEASE_API + tag, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'icon-kit-refresh' } })
  if (!r.ok) throw new Error(`[heroicons-metadata] release ${tag} not found (${r.status})`)
  const j = await r.json()
  if (j.tag_name !== tag) throw new Error(`[heroicons-metadata] release ${tag}: unexpected tag ${j.tag_name}`)
  return { url: j.html_url, body: String(j.body ?? '').replace(/\r\n/g, '\n') }
}
const section = (body, heading) => {
  const m = new RegExp(`^#{2,4}\\s*${heading}\\s*$([\\s\\S]*?)(?=^#{1,4}\\s|(?![\\s\\S]))`, 'm').exec(body)
  if (!m) throw new Error(`[heroicons-metadata] release notes have no "${heading}" section`)
  return m[1]
}
const kebab = /^[a-z0-9]+(-[a-z0-9]+)*$/

// v2.1.0 Deprecations: "Renamed `a` to `b`" and "All `*-small` icons in the <styles> set(s), use <style> set instead"
const dep = await releaseNotes('v2.1.0')
const depLines = section(dep.body, 'Deprecations').split('\n').map((l) => l.replace(/^\s*[-*]\s*/, '').trim()).filter(Boolean)
const renamed = {}
const smallStyles = {}
for (const line of depLines) {
  let m = /^Renamed `([a-z0-9-]+)` to `([a-z0-9-]+)`$/.exec(line)
  if (m) { renamed[m[1]] = m[2]; continue }
  m = /^All `\*-small` icons in the (.+?) sets?, use (\w+) set instead$/.exec(line)
  if (m) { for (const from of m[1].split(/\s+and\s+/)) smallStyles[from] = m[2]; continue }
  throw new Error(`[heroicons-metadata] v2.1.0 Deprecations: cannot read the line ${JSON.stringify(line)}`)
}
if (Object.keys(renamed).length !== 2 || smallStyles.outline !== 'mini' || smallStyles.solid !== 'mini' || smallStyles.mini !== 'micro') {
  throw new Error('[heroicons-metadata] v2.1.0 Deprecations changed shape; read the notes and update this script')
}

// v2.0.0 Upgrading from v1: the markdown table "| v1.0.6 | v2.0.10 |"
const v2 = await releaseNotes('v2.0.0')
const v1Rows = {}
let v1Header = null
for (const line of v2.body.split('\n')) {
  const cells = line.split('|').map((c) => c.trim().replace(/^`|`$/g, ''))
  if (cells.length !== 4 || cells[0] !== '') continue
  if (/^v\d/.test(cells[1])) { v1Header = `${cells[1]} -> ${cells[2]}`; continue }
  if (!kebab.test(cells[1]) || !kebab.test(cells[2])) continue
  if (v1Rows[cells[1]]) throw new Error(`[heroicons-metadata] v2.0.0 rename table lists "${cells[1]}" twice`)
  v1Rows[cells[1]] = cells[2]
}
if (!v1Header || Object.keys(v1Rows).length < 100) throw new Error(`[heroicons-metadata] v2.0.0 rename table not found (${Object.keys(v1Rows).length} rows)`)

const commit = execFileSync('git', ['ls-remote', repository, `refs/tags/${ref}`], { encoding: 'utf8' }).split(/\s/)[0]
if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`[heroicons-metadata] could not resolve the commit of tag ${ref}`)

const file = path.join(packDir, 'metadata.json')
const current = JSON.parse(fs.readFileSync(file, 'utf8'))
const out = {
  generatedBy: current.generatedBy,
  upstream: {
    repository, ref, commit, source: 'scripts/deprecated.js', deprecated,
    deprecations: {
      source: 'GitHub release notes v2.1.0, section "Deprecations"', tag: 'v2.1.0', url: dep.url,
      lines: depLines, renamed,
      smallStyles, // style the *-small icons of a style were replaced by (outline/solid -> mini, mini -> micro)
    },
    v1Renames: { source: 'GitHub release notes v2.0.0, section "Upgrading from v1", table "Update icon names"', tag: 'v2.0.0', url: v2.url, columns: v1Header, rows: v1Rows },
  },
  authored: current.authored,
}
fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n')
console.log(`heroicons metadata: ${deprecated.length} deprecated icons (tag ${ref}, ${commit.slice(0, 10)}), ${Object.keys(renamed).length} renames + small-icon rule (v2.1.0), ${Object.keys(v1Rows).length} v1 rows (v2.0.0)`)
