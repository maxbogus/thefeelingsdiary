# The Feelings Diary

Anonymous mood diary with browser-based ML analysis. Entries live only in the user's browser. No servers, no accounts; third-party scripts (Yandex Metrika) load only after explicit consent.

**Status**: Phase 1 (MVP).  
Ready: editor, timeline with filters and infinite scroll, search, migration from `localStorage`, backups (JSON/Markdown/PDF), PWA offline, CSP, rule-based mood hint (T0).

## Principles

1. **Local-first by default**. Data stays in IndexedDB. Analytics and trackers are off by default; Yandex Metrika loads only after explicit consent (Google Search Console uses a verification meta tag, no visitor tracking). See `docs/ADR-007-analytics-consent.md`.
2. **Analysis is a hint, not a verdict**. ML suggests mood and topics. The user has the final say. Hints are labeled by source (rules/model) and can be disabled.
3. **Honest degradation**. Weak devices do not download 118 MB models. Lexicon arithmetic (T0, 0 KB) runs first. Models load only with explicit consent and if benchmarked speed exceeds the threshold.
4. **No promises without numbers**. Thresholds (60 chars, p95 inference, bundle size) are fixed in `docs/METRICS.md`, not postulated.

## Tech Stack

- Node 24 (Node 25 breaks `localStorage` in jsdom/Vitest), Yarn 4
- Vite 8, React 19, TipTap 3
- IndexedDB, transformers.js 4
- Compute ladder: WebGPU → WASM → rules

## Development

Unified entry point via `make`.

```bash
nvm use            # Switch to Node 24.x from .nvmrc
make install       # Install dependencies
make dev           # Start dev server at http://localhost:5173
make build         # Build: tsc --noEmit + vite build → dist/
make check         # Lint, types, tests, build, and budget checks (bundle/assets/styles)
make bundle-check  # Verify: first screen ≤ 150 KiB gzip
make styles-check  # Verify: typography 1:1 to original site, local fonts, 0 cross-origin requests
```

Design mirrors the original site. Fonts are local (`@fontsource`), zero third-party requests. Style value contracts are enforced by `scripts/check-styles.mjs`.

## Data & Migration

Data resides in IndexedDB (`tfd` store, `entries` and `meta` tables).

Legacy entries from `localStorage["entries"]` migrate automatically on first run. The migration screen (dry-run, report, rollback option) appears automatically.

> **Note**: `localhost` has a different origin, blocking auto-read of legacy data in dev. To test migration, open the console at `https://thefeelingsdiary.ru`, run `copy(localStorage.getItem('entries'))`, and paste the result into the import interface.

Full deployment and rollback checklist: `docs/MIGRATION.md`.

## Deployment

Production: Static site on GitHub Pages with custom domain `https://thefeelingsdiary.ru`.

- **Automated**: Push to `main` triggers `.github/workflows/deploy.yml`, builds `dist/`, and deploys. Repository settings must have Pages Source set to GitHub Actions.
- **Custom domain is mandatory**. Changing the scheme or domain breaks access to legacy `localStorage` data (see `docs/ADR-004-origin-and-legacy-data.md`).
- **Platform limitations**: GitHub Pages does not allow setting `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` headers. WASM runs single-threaded. Multi-threading (Phase 2) requires migrating to Cloudflare Pages or Netlify with `_headers` configuration.
- **Offline cache**: `workbox-precache` revisions `sw.js` per release. `UpdatePrompt` notifies users of available updates.

## Documentation

| File                                     | Content                                                                      |
| :--------------------------------------- | :--------------------------------------------------------------------------- |
| `docs/SPEC.md`                           | MVP requirements, data model, non-functional requirements                    |
| `docs/ADR-001-stack.md`                  | Stack selection rationale                                                    |
| `docs/ADR-002-compute-ladder.md`         | WebGPU → WASM → rules ladder, thresholds, tokenization benchmarks            |
| `docs/ADR-003-wasm-boundaries.md`        | Asset budget, CSP, WASM boundaries                                           |
| `docs/ADR-004-origin-and-legacy-data.md` | Migration rules, validation, origin constraints                              |
| `docs/ADR-005-list-rendering.md`         | Timeline rendering: PAGE_SIZE, content-visibility, virtualization thresholds |
| `docs/ADR-007-analytics-consent.md`      | Consent-gated analytics (Yandex Metrika), Google Search Console verification |
| `docs/METRICS.md`                        | Corpus length statistics, performance threshold validation                   |
| `docs/MIGRATION.md`                      | Runbook: migration, verification, rollback, deployment                       |
| `docs/HANDOFF.md`                        | Current work status and next steps                                           |
| `.clinerules/00-project.md`              | Project map for AI agents                                                    |

## License & Commercial Adaptation

Code is licensed under **MIT** © 2026 Maxim Boguslavskiy.  
You may use, modify, and distribute the code while retaining the copyright notice. ML model weights are excluded from the repository and served only from the authorized origin.

**Need a custom adaptation?**  
If you require tailored design, specific integrations, different language support, or a custom domain deployment for your organization, contact me directly to discuss commercial development and engineering terms.
