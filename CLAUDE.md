# CLAUDE.md

_Created: 09-05-2026 · Last updated: 2026-12-07_

Guidance for Claude Code when working in this repository.

## Project

BookIndex / Zalizniakiada — single-page PWA reference for A. A. Zaliznyak's scholarly legacy. UI strings, issues, commit messages, and docs are **Russian**; code identifiers and tooling are English.

`aaz-index.html` inlines `app_data.json` and `v3_app.js` through `v3_template.html` (no runtime fetch). `npm run build` also regenerates **699 prerendered deep-link pages** (`all/`, `ethnonyms/`, `languages/`, `lexicon/`, `lexicon_reverse/`, `lexicon_tech/`, `materials/`, `names/`, `scholar/`, `subject/`, `toponyms/`), all of which must be committed alongside `aaz-index.html`. The prerendered «дата обращения» is intentionally deterministic (#325).

## How to run

```sh
npm run build:all          # src/runtime/ -> v3_app.js -> aaz-index.html + 699 prerendered pages
npm run serve:static       # serves aaz-index.html on port 4173 (the tested runtime contract)
npm run check:e2e:smoke    # fast Playwright smoke subset
npm run check              # typecheck + JS/UI guards + full Playwright suite
npm run e2e                # full Playwright suite (no bare `npm test`)
```

`npm run dev:vite` / `npm run build:vite` are the Vite workbench only, not the tested runtime contract.

## Irreducible build & runtime hazards

- **Generated artifacts are committed:** Never hand-edit `v3_app.js` or `aaz-index.html`. Edit `src/runtime/` (then `npm run build:all`), or `v3_template.html` / `app_data.json` (then `npm run build`).
- **`scripts/bundle.js` is a regex concatenator**, not a real bundler: do not run `node scripts/bundle.js` as a routine publish step, do not add ESM syntax it cannot strip (default exports, `export *`, dynamic `import()`), and do not switch production to `src/entry.js` without full Playwright parity. `scripts/viz/*.js` are loaded separately.
- **Vendored libraries** (`vendor/`) are loaded locally by `v3_template.html`, not from a CDN.
- **`scripts/dev/reconcile_runtime_source.mjs`** is a spent one-shot repair tool — do not `--force` it unless `src/runtime/` has genuinely diverged from `v3_app.js`.
- **Rolldown (`vite.runtime.config.mjs`):**
  - `treeshake` / `minify` / code-splitting were priced in H4012 and declined by МГ (03-09-2026) — **do not re-measure** unless a new feature pushes the runtime toward its 162 000 B ceiling.
  - A state variable and its setter must live in the **same** module and be exported, or rolldown collision-renames free identifiers (`currentVideoId` → `currentVideoId$1`).
  - `treeshake: false` does not keep unexported, unreferenced module-level bindings; declarations read only from `legacy.js` must live in `legacy.js`.
  - Compose characters that `scripts/check_encoding.py` flags (e.g. `REPLACEMENT_CHAR` in `legacy.js`); rolldown strips trailing allowlist comments.
- **Data split (`app_data.json` ↔ `data/modules/*.json`):** Run `npm run data:split` after editing `app_data.json`, or `npm run data:assemble` after editing modules, and commit both. Modify `data/modules/manifest.json` deliberately. New corpora enter via `scripts/import_source.py` (`data/imports/<book_id>/draft.json`); active book is `app_data.corpus.active_book_id`.

## Pre-publish checks & conventions

Full Codex workflow: [docs/CODEX_WORKFLOW_RU.md](https://github.com/gasyoun/BookIndex/blob/main/docs/CODEX_WORKFLOW_RU.md). Core local gates:

```sh
npm run check
python runtime_test.py
python scripts/check_encoding.py
python scripts/check_encoding.py README.md CLAUDE.md docs/*.md
python -m unittest discover -s tests/unit -t .
python scripts/validate_content.py app_data.json
```

- **Versions & changelog:** Keep `CHANGELOG.md`, `CITATION.cff`, `package.json`, and `package-lock.json` in sync at release cuts. Changelog entries land as one file per change under `changelog_queue/`.
- **Issues:** Russian only; all four label groups (`priority:*`, `area:*`, `type:*`, `phase:*`); run `python scripts/issue_quality_guard.py --repo gasyoun/BookIndex --issues <N> --strict-template` before closing.
- **Russian capitalization:** Capital letters only at sentence start and for proper nouns (UI strings, list headers, glossary entries).
- **Memory store:** [`.claude/projects/BookIndex/memory/`](https://github.com/gasyoun/BookIndex/tree/main/.claude/projects/BookIndex/memory) (indexed in `MEMORY.md`).

_Dr. Mārcis Gasūns_
