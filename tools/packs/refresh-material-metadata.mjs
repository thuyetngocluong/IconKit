#!/usr/bin/env node
// Vendors the categories and tags of every Material Symbols icon into packs/material/metadata.json:
//
//   node tools/packs/refresh-material-metadata.mjs
//
// Source: Google's public fonts metadata endpoint, packs/material/pack.json "metadataSource.url"
// (https://fonts.google.com/metadata/icons?key=material_symbols&incomplete=true). The npm package @material-symbols/svg-400 has no tags and no
// categories, and the endpoint has no version tag: the vendored file therefore records where and when it was read (upstream.source: url, fetchedAt
// from the response's Date header, the SHA-256 and the size of the response body) and the adapter never reaches the network.
// Normal generation and the tests never run this: the adapter reads the vendored file. Re-run it deliberately (a new pin of the package, or to refresh
// the tags); the diff of metadata.json is the review.
//
// A refresh adds and changes and never loses: it stops, writing nothing, when an icon row or a category id of the vendored file is missing from the
// fresh read. The rows are selected and filtered by tools/packs/material-metadata.mjs (pure, tested without the network): the Material Symbols rows of
// the response, only for the icons of the pinned package, tags verbatim (the adapter filters them when it reads them).

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, ensureNpmSource } from '../lib/pack.mjs'
import { UNCATEGORIZED, buildIconData, httpDate, lostEntries, parseEndpoint, symbolRows } from './material-metadata.mjs'

const fail = (msg) => {
  throw new Error(`[material-metadata] ${msg}`)
}
const packDir = path.join(ROOT, 'packs', 'material')
const pack = JSON.parse(fs.readFileSync(path.join(packDir, 'pack.json'), 'utf8'))
const url = pack.metadataSource?.url
if (typeof url !== 'string' || !url.startsWith('https://fonts.google.com/metadata/icons?')) fail(`unsupported metadataSource ${JSON.stringify(pack.metadataSource)}`)

// The icons of the pinned npm package (integrity-checked download, cached): the upstream names, from the outlined/ directory (every icon is in all six combinations).
const sourceDir = await ensureNpmSource('material', pack.source)
const packageNames = fs.readdirSync(path.join(sourceDir, 'outlined')).filter((f) => f.endsWith('.svg') && !f.endsWith('-fill.svg')).map((f) => f.slice(0, -4)).sort()
if (packageNames.length < 3000) fail(`only ${packageNames.length} icons in the package; the layout changed`)

const res = await fetch(url, { headers: { 'User-Agent': 'icon-kit-refresh' } })
if (!res.ok) fail(`download failed (${res.status}) for ${url}`)
const body = Buffer.from(await res.arrayBuffer())
const fetchedAt = httpDate(res.headers.get('date') ?? fail('the response has no Date header'))
const json = parseEndpoint(body.toString('utf8'))
const rows = symbolRows(json.icons)
const data = buildIconData(packageNames, rows)

// Every package icon is covered except the ones recorded as uncovered below; a symbol the package does not ship is only reported (the package lags).
if (data.uncovered.length > 5) fail(`${data.uncovered.length} package icons have no row (${data.uncovered.slice(0, 5).join(', ')}, ...); the response changed shape`)

const out = {
  generatedBy: 'node tools/packs/refresh-material-metadata.mjs',
  upstream: {
    source: {
      url,
      fetchedAt,
      responseSha256: crypto.createHash('sha256').update(body).digest('hex'),
      responseBytes: body.length,
      rows: json.icons.length,
      symbolRows: rows.size,
      note: 'JSON behind the )]}\' prefix. The Material Symbols rows are those whose unsupported_families lists none of Material Symbols Outlined, Rounded and Sharp; the rest are the legacy Material Icons. The endpoint has no version tag.',
    },
    categories: {
      source: 'the "categories" of each Material Symbols row (titles, one per icon); the id is the lowercase title with "&" read as "and" and other runs of non-alphanumerics as hyphens',
      ids: data.categories,
    },
    uncategorized: {
      decision: `an icon of the package that the endpoint has no Material Symbols row for gets the category "${UNCATEGORIZED.id}" (title "${UNCATEGORIZED.title}") and no tags, so it is found by its name only`,
      id: UNCATEGORIZED.id,
      title: UNCATEGORIZED.title,
      names: data.uncovered,
    },
    notInPackage: {
      note: 'Material Symbols rows of the endpoint for names the pinned package does not ship (not vendored)',
      names: data.notInPackage,
    },
    icons: data.icons,
  },
}

// The vendored file is the record: a refresh never drops an icon row or a category.
const vendoredFile = path.join(packDir, 'metadata.json')
if (fs.existsSync(vendoredFile)) {
  const { lostIcons, lostCategories } = lostEntries(JSON.parse(fs.readFileSync(vendoredFile, 'utf8')).upstream ?? {}, out.upstream)
  if (lostIcons.length || lostCategories.length) {
    fail(`the fresh read lost ${lostIcons.length} icon row(s) and ${lostCategories.length} categor${lostCategories.length === 1 ? 'y' : 'ies'} of the vendored file, for example ${JSON.stringify(lostIcons[0] ?? lostCategories[0])}; nothing was written`)
  }
}
fs.writeFileSync(vendoredFile, JSON.stringify(out, null, 1) + '\n')
console.log(
  `material metadata: ${Object.keys(data.icons).length} icons, ${Object.keys(data.categories).length} categories, ${data.uncovered.length} uncovered (${data.uncovered.join(', ') || 'none'}), ` +
    `${data.notInPackage.length} rows for names the package does not ship, fetched ${fetchedAt}, ${rows.size} symbol rows of ${json.icons.length}`,
)
