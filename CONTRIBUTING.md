# Contributing to IconKit

Thanks for helping. IconKit is a generator: one Node program (`tools/`) turns pinned upstream icon packages into the Swift package, the Android modules, the web packages and the AI skill. Almost every contribution is a change to the generator, to a pack's data, or to the search data, followed by a regeneration.

Repository: <https://github.com/thuyetngocluong/IconKit>

## Prerequisites

| You touch | You need |
|---|---|
| Anything (generator, packs, search, web, skill) | Node 22 or newer and pnpm (`packageManager` in `package.json`); `pnpm install` once |
| Apple (`apple/Sources`, `Package.swift`, `samples/apple`) | macOS with Xcode and Swift 5.9 or newer; iOS 15 / macOS 12 are the minimums |
| Android (`android/`) | A JDK (17 is what the build is documented with) and the Android SDK; see [`android/README.md`](android/README.md). The Gradle daemon needs about 8 GB of heap (already set in `android/gradle.properties`), plan for about 10 GB of free RAM |
| Web (`web/`, `samples/web`) | Node and pnpm only |

You only need the toolchain of the platform you change. The generator itself needs just Node.

The first `gen` downloads the pinned source packages into `.cache/` and verifies them against the integrity hashes in `packs/<id>/pack.json`.

## The golden rules

1. **Never edit generated output by hand.** That is `apple/Sources`, `Package.swift`, `NOTICE`, `android/*-drawable*`, `android/*-compose*`, `web/*/dist`, `web/*/package.json`, `web/*/README.md`, `web/*/LICENSE`, `web/*/NOTICE`, `skills/icon-kit/**` and the sample catalogs. Change the generator or its templates under `tools/` and run `node tools/cli.mjs gen`. A hand edit is overwritten by the next run and fails `check` and the tests.
2. **One pack is `packs/<id>/pack.json` plus one adapter `tools/packs/<id>.mjs`.** Everything else (naming, Swift, Kotlin, web, skill, notices) is derived. Do not special-case a pack elsewhere in the generator.
3. **Data before rules, for search.** If the skill finds the wrong icon, first fix the data (`tools/emit/skill/preferred/<id>.json`, `glossary/<id>.vi.json`, `synonyms.json`, `misleading.json`). Add a rule to the search engine only when no data can express the fix.
4. **Every search rule needs a generated test.** A rule that is not covered by a test derived from the data (see `tools/test/search-*.test.mjs`) does not get merged.
5. **Regeneration must be stable.** After `gen`, a second `gen` writes 0 files.
6. **Do not weaken a test.** A test that states a fact you deliberately changed (a count, a holder name) is updated to the new fact, with a comment saying why. Nothing else.
7. **Documentation is English.** Vietnamese stays only where it is data or an example of the skill's Vietnamese search support (glossaries, synonym keys, example queries).

## Before you open a pull request

Run these from the repository root, in this order:

```sh
pnpm install
node tools/cli.mjs gen            # writes the outputs (first run downloads the pinned packages)
node tools/cli.mjs gen            # second run must write 0 files
node tools/cli.mjs check          # reads every source icon into the intermediate form, writes nothing
node tools/cli.mjs lint-search    # review aid for the search data; the error count must be 0
node --test "tools/test/*.test.mjs"   # the full suite (about 15 minutes); 0 failures
```

`gen --pack <id> --only <apple|android|web|skill>` limits a run while you iterate; run the full commands before you push. Commit the regenerated output together with the change that caused it.

The preview pictures at the top of the README (`docs/preview-light.svg`, `docs/preview-dark.svg`) are drawn by `node tools/readme-preview.mjs`. Run it again and commit the result when a pack, an icon count or a style changes.

Platform builds, only for the platform you touched:

```sh
swift build && swift test                        # Apple (Swift 6.4 / Xcode 27.2; with an older Xcode: xcodebuild test -scheme IconKit-Package -destination 'platform=macOS')
cd android && ./gradlew buildLibraries           # Android (see android/README.md for the rest)
cd web/icons-lucide && npm pack --dry-run        # Web package contents
```

## Adding an icon pack

See the section on adding a pack in [`README.md`](README.md) for the adapter contract and the search data it needs, and [`DESIGN.md`](DESIGN.md) for the decisions behind it. In short: add `packs/<id>/pack.json`, write the adapter, add it to `packs` in `icons.config.json`, fill the search data, then run the commands above.

A contributed icon set must:

- have a licence that allows redistribution of the artwork in binary and source form;
- record that licence in `pack.json` (`license`), so it is carried into `NOTICE`, the web packages, the Android artifacts and the skill; the upstream licence text must be taken verbatim from the pinned source, never retyped;
- come from a pinned, integrity-checked source (npm tarball), not a copy pasted into the repository;
- say so in the pull request if it contains logos of other companies (they are trademarks; the generated `NOTICE` has a Trademarks section for that).

## Commits and pull requests

- Keep a pull request to one topic. Describe what changed and why, and say which of the commands above you ran.
- Keep the commit subject short and in the imperative ("Fix Lucide alias lookup"). Reference an issue with `#123` where there is one.
- Do not mix a generator change with unrelated reformatting. Do not add dependencies without a reason in the pull request.
- Output for the seven packs is byte-for-byte reproducible: if your change alters icon files, the pull request must explain why.
- No personal data in the repository: no local absolute paths, usernames, e-mail addresses or temporary-folder paths.

## Licence of contributions

By contributing you agree that your contribution is licensed under the MIT License of this repository (see [`LICENSE`](LICENSE)). Icon artwork is not covered by that licence: each icon set keeps its own, listed in [`NOTICE`](NOTICE).
