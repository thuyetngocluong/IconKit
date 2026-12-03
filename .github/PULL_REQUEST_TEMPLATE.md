## What and why

<!-- One or two sentences. Link the issue if there is one. -->

## Checklist

- [ ] Generated output was produced by `node tools/cli.mjs gen`, not edited by hand (`apple/Sources`, `android` modules, `web/*/dist`, `skills/icon-kit`, `Package.swift`, `NOTICE`). If a generated file is wrong, the fix is in `tools/`.
- [ ] A second `node tools/cli.mjs gen` writes 0 files.
- [ ] `node tools/cli.mjs check` passes.
- [ ] `node tools/cli.mjs lint-search` was run and its report read (it never fails by itself).
- [ ] `pnpm test` passes. No test was weakened; a test changed only because the fact it states changed on purpose.
- [ ] Icon artwork of the existing packs is unchanged, or the change is intended and explained above.
- [ ] No absolute local paths, usernames, e-mail addresses or tokens in any committed file.
- [ ] Documentation is English (Vietnamese only as search data or as an example of Vietnamese search).
