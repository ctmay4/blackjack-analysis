# Project instructions

Blackjack Studio: a local-only browser blackjack basic-strategy trainer
(React + TypeScript + Vite in `frontend/`, deployed from `frontend/dist/` to
GitHub Pages). No backend, accounts, analytics, or server state — play,
scoring, and persistence run entirely in the browser (IndexedDB, per origin).

For architecture, storage, and testing detail, `frontend/README.md` is
authoritative; the root `README.md` describes user-facing behaviour. Read the
relevant sections before changing those areas.

## Current state (after PR #4, master `10b682d`)

- PR #1 consolidated the UI: `src/App.tsx` is orchestration only (560 lines);
  views live in `AppHeader`, `PracticeWorkspace`, `SetupScreen`,
  `SetupOptions`, `Settings`, `StrategyChart`, `Stats`, `Help`, `Card`,
  `Modal`; shortcuts in `usePracticeKeyboard`; labels in `practice-labels.ts`;
  formatting in `format.ts`. CSS is split into `base`, `table`, `panels`,
  `dialogs`, `responsive` (import order in `main.tsx` preserves the original
  cascade — do not reorder casually), then `live`, `desktop`,
  `compact-desktop`, `header`. The `mockup/` prototype was deleted; see Git
  history if needed.
- PR #2 added per-cell mastery and review-due drills (details below).
- PR #4 persisted advanced-practice progress: scores (running/true count, bet
  sizing, deviations) and settings (tab, ramp, simulation
  prediction/rounds/seed/rules) live in a separate version-1
  `advanced-progress` IndexedDB record (`src/advanced-progress.ts`), merged
  atomically via `SessionStore.change`/`updateAdvancedProgress`. Full backups
  include it as the optional `advancedProgress` field only when a record
  exists; older backups restore with it cleared (restore replaces, never
  merges). Corrupt/future records never block active practice and are
  replaced only by the explicit confirmed reset. Current questions/feedback
  and simulation runs remain transient.
- 606 unit tests; Chromium (86) and Firefox (subset) Playwright locally,
  WebKit/mobile Safari in CI only (this host cannot launch WebKit).

## Invariants — hard-won, do not regress

- **Persistence:** checkpoints are format 1. New fields must be optional so
  older saves/backups restore unchanged; validate with the bounded Zod
  schemas in `src/engine/checkpoint.ts`. Never render checkpoints directly —
  UI uses masked snapshots (`TrainerSession.snapshot()`). Advanced progress
  is a separate version-1 record, not part of the checkpoint: save by
  merging into the latest stored record inside one store transaction (never
  whole-object writes from a stale tab/instance), keep the backup field
  optional, and never let corrupt advanced data block or alter the active
  session — explicit reset is its only recovery overwrite.
- **Coverage/mastery:** chart coverage is derived from retained journals
  (latest 200 rounds per archived session; whole-session counters survive
  pruning), filtered by exact table rules. Correction retries count as
  decisions but never clear `needsReview` or confer mastery. Mastered =
  ≥5 attempts, ≥80% correct, last attempt correct; a later miss revokes it.
- **Review targeting:** opening misses match by situation label
  (`drillSituations`), but review-due cells match by **opening cards**
  (`drillTargets`, shared `openingMatches()` with chart drills). Labels
  erase identity — e.g. with splitting disabled, 8,8 and 10,6 are both
  "hard 16" — so regression tests in this area must assert actual cards.
- **Filtered dealing:** `targeted` and `missed` use a 100,000-candidate
  search limit; a single rare cell (pair of 2s vs ace, one deck) can exhaust
  the ordinary 10,000 limit. Discarded candidates are never scored or
  settled, and failed searches roll back shoe/RNG state.
- **Honesty limits:** strategy tables target multi-deck play (not
  deck-specific); simulations are Monte Carlo estimates with block-mean
  intervals — not exact EV, risk of ruin, or profit claims. Keep README
  disclaimers accurate when touching these areas.
- **Offline/PWA:** production build + preview only (no worker in dev).
  Updates must not interrupt or lose committed IndexedDB practice.

## Next steps, in priority order

1. **Expand advanced-practice drills** (persistence landed in PR #4):
   - Expand Hi-Lo deviation drills beyond the initial four stand/hit
     indices in `src/advanced-practice.ts` (keep the Wizard of Odds / Don
     Schlesinger attribution and explicit assumptions), and add a
     deck-estimation drill — true-count conversion currently supplies
     decks remaining, so it never trains estimation.
   - One focused branch/PR per sub-item.
2. **Deepen simulation mode:** risk-of-ruin / bankroll-distribution output;
   paired-difference intervals (strategies share block seeds today but are
   not paired tests); export or share seed + rules + results.
3. **Close waived verification gaps** listed in `frontend/RELEASE.md`:
   real iOS Safari/Android install + offline relaunch, NVDA/VoiceOver
   passes, real 200–400% browser zoom, OS forced-colors/reduced-motion,
   cross-device backup restore. These need devices/people — Playwright
   emulation and axe scans do not substitute, and waived checks must never
   be described as passed.

Not planned: accounts, cloud sync, multiplayer, real-money features, or
analytics. They conflict with the local-only design; sync only if revisited
as an explicit opt-in.

## Verification (run from `frontend/`)

```sh
npm ci            # first, if node_modules is incomplete (missing .bin/packages)
npm run format:check
npm run test:unit
npm run build && npm run check:build
npx playwright test --project=chromium        # full suite locally
npx playwright test --project=firefox         # configured subset
```

WebKit/mobile Safari run in CI. If CI fails on a single timeout while the
same SHA passes elsewhere, rerun the failed job before changing code.

## Working agreements

- Branch from `master` (`feat/…`, `refactor/…`, `docs/…`), focused PRs with
  commit messages in the repo's imperative style; include verification
  results (and known flakes) in the PR description.
- Refactors must be behaviour-preserving; behaviour changes need regression
  tests at the level that pins the guarantee (unit for engine/controller,
  Playwright for UI flows).
- Update both READMEs when user-visible behaviour or persistence changes.
  Keep `RELEASE.md` claims evidence-based.
