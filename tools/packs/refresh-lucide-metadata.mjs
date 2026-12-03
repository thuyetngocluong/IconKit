#!/usr/bin/env node
// Vendors the Lucide metadata the npm package lacks (categories and the
// authoritative alias list) into packs/lucide/metadata.json.
//
//   node tools/packs/refresh-lucide-metadata.mjs
//
// Reads packs/lucide/pack.json "metadataSource" (repository + tag), downloads
// that tag of the upstream repository, and records the ref and commit it came
// from in the file. Normal generation never runs this and never reaches
// GitHub: it only reads the vendored file. Re-run it when the pinned
// lucide-static version changes (the adapter refuses a metadata file whose ref
// differs from the source version).
//
// Upstream icons/<name>.json fields used:
//   categories  ids; "$extends:<icon>" means "the categories of <icon>" and is resolved here
//   aliases     [{ name, deprecated, deprecationReason }]  old names of the icon
//   use-cases   short English phrases
// Upstream "tags" are not used: the package's tags.json is the source of tags.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../lib/pack.mjs'

const packDir = path.join(ROOT, 'packs', 'lucide')
const pack = JSON.parse(fs.readFileSync(path.join(packDir, 'pack.json'), 'utf8'))
const { repository, ref } = pack.metadataSource
const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)$/.exec(repository)
if (!match || !/^[\w.-]+$/.test(ref)) throw new Error(`[lucide-metadata] unsupported metadataSource ${JSON.stringify(pack.metadataSource)}`)

const workDir = path.join(ROOT, '.cache', 'lucide-metadata', ref)
fs.rmSync(workDir, { recursive: true, force: true })
fs.mkdirSync(workDir, { recursive: true })

const res = await fetch(`https://codeload.github.com/${match[1]}/${match[2]}/tar.gz/refs/tags/${ref}`)
if (!res.ok) throw new Error(`[lucide-metadata] download failed (${res.status}) for tag ${ref}`)
fs.writeFileSync(path.join(workDir, 'repo.tgz'), Buffer.from(await res.arrayBuffer()))
execFileSync('tar', ['-xzf', path.join(workDir, 'repo.tgz'), '-C', workDir, '--include', '*/icons/*.json', '--include', '*/categories/*.json'])
const top = fs.readdirSync(workDir).find((entry) => fs.statSync(path.join(workDir, entry)).isDirectory())
const readJsonDir = (dir) =>
  Object.fromEntries(
    fs
      .readdirSync(path.join(workDir, top, dir))
      .filter((f) => f.endsWith('.json'))
      .sort()
      .map((f) => [f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(workDir, top, dir, f), 'utf8'))]),
  )
const rawIcons = readJsonDir('icons')
const rawCategories = readJsonDir('categories')

const commit = execFileSync('git', ['ls-remote', repository, `refs/tags/${ref}`], { encoding: 'utf8' }).split(/\s/)[0]
if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`[lucide-metadata] could not resolve the commit of tag ${ref}`)

// Resolve "$extends:<icon>" (categories of another icon), following chains.
const resolving = new Set()
const categoriesOf = (name) => {
  const raw = rawIcons[name]
  if (!raw) throw new Error(`[lucide-metadata] $extends points at unknown icon "${name}"`)
  if (resolving.has(name)) throw new Error(`[lucide-metadata] $extends cycle through "${name}"`)
  resolving.add(name)
  const out = []
  for (const entry of raw.categories ?? []) {
    const extended = /^\$extends:(.+)$/.exec(entry)
    for (const id of extended ? categoriesOf(extended[1]) : [entry]) if (!out.includes(id)) out.push(id)
  }
  resolving.delete(name)
  return out
}

const icons = {}
for (const name of Object.keys(rawIcons)) {
  const categories = categoriesOf(name)
  for (const id of categories) {
    if (!rawCategories[id]) throw new Error(`[lucide-metadata] ${name}: unknown category "${id}"`)
  }
  if (!categories.length) throw new Error(`[lucide-metadata] ${name}: no categories`)
  icons[name] = {
    categories,
    aliases: (rawIcons[name].aliases ?? []).map((a) => a.name).sort(),
    useCases: rawIcons[name]['use-cases'] ?? [],
  }
}
const categories = Object.fromEntries(
  Object.entries(rawCategories).map(([id, c]) => [id, { title: c.title, description: c.description }]),
)

const out = {
  generatedBy: 'node tools/packs/refresh-lucide-metadata.mjs',
  repository,
  ref,
  commit,
  categories,
  icons,
}
fs.writeFileSync(path.join(packDir, 'metadata.json'), JSON.stringify(out, null, 1) + '\n')
console.log(`lucide metadata: ${Object.keys(icons).length} icons, ${Object.keys(categories).length} categories, ${Object.values(icons).reduce((n, i) => n + i.aliases.length, 0)} aliases (tag ${ref}, ${commit.slice(0, 10)})`)
