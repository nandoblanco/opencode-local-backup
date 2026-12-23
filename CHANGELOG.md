# Changelog

## 1.1.5 (2026-12-22)

- Fixed first-click recovery when Solid defers missing-tab registration: retry after rendering, cancel on session/panel changes, and stop with a user-facing error if registration never completes. Tested extracted official host implementations from 2.4.1 through 2.4.6 in Chromium (`test/release-panel-compat.mjs`).

- Register missing session tabs without requesting focus, then reopen the selected panel when Desktop 2.4.6 leaves both layout opening and `review.toggle` ineffective. Added fresh-tabless-session first-click and repeated-open regression coverage for all five sidebar plugins.

- Worked around Desktop 2.4.6 preview sessions (where host `ctx.layout.open`/`toggle` leaves `#review-panel` hidden) by invoking `review.toggle` when `#review-panel` is `aria-hidden="true"` and closing via `ctx.layout.close` when toggling an already-visible preview panel, with Playwright regression coverage (`gui.tsx`, `dist/gui-experimental.cjs`, `test/panel-fallback.tsx`, `test/panel-fallback.mjs`).

- Legacy GUI compatibility is verified through OpenCode Desktop 2.4.6. Desktop 2.6.0 and later require the `plugin.toml` Psychoscript GUI contract; the server and TUI entrypoints remain separate.

## 1.1.4 (2026-11-26)

- Refreshed `assets/screenshot.png` (OpenCode Desktop) and added `assets/screenshot-tui.png` (OpenCode TUI), embedding both side by side with full-size links and a Playwright capture note in `README.md`, and packaging `assets/screenshot-tui.png` in `package.json` `"files"`.

## 1.1.3 (2026-11-26)

- Updated `installPlugin` (`index.js`) to write only to `opencode.jsonc` using OpenCode V2 object syntax (`{ "package", "options" }`) instead of duplicating entries into `cli.json` or emitting V1 tuple syntax, and standardized `README.md` to lead with `opencode plugin add`.

## 1.1.2 (2026-11-26)

- Fixed the Desktop side panel overflowing its container: long backup paths stretched the grid so `Restore File`, `Open Backup`, `Diff in Editor`, row badges and ages rendered off-screen (`gui.css` grid tracks now `minmax(0, 1fr)`).
- Desktop panel now uses a container query: list and preview sit side by side at 640px and wider, and below that the list fills the panel and a row opens the preview with a `Back` button (Escape returns to the list) (`gui.tsx`, `gui.css`).
- Desktop list rows show the original file folder (start-truncated) instead of the backup folder, list all snapshots instead of a 500 cap, and render 200 at a time with `Load more`.
- Desktop toolbar fits on one row (icon Refresh button, shorter filter placeholder); diff lines no longer show a doubled `-`/`+` prefix.
- TUI `/backups` count line no longer shows the `0 tokens` label (`tui.ts`).
- TUI `/backups` pane headers are shorter (`SNAPSHOTS`, `DIFF PREVIEW`) and stay on one line with truncating meta, and the header path truncates instead of colliding with the key hints at narrow widths.
- `package-lock.json` root version synced to the package version.
- Desktop `Prune` (button and `Ctrl+D`) now asks for confirmation with an estimated folder count before deleting snapshot folders; Escape cancels, Enter confirms (`gui.tsx`).
- TUI `/backups` header keeps the workspace path visible at 100 columns, the preview title shows only the path and tool badge on one line (size and age stay in the pane header), the action menu has no blank row when wrapped, and `Diff in editor` has a shorter label (`tui.ts`).

## 1.1.1 (2026-11-17)

- Removed the trailing keyboard shortcut badge (`Ctrl+Shift+B`) from the left sidebar `vertical-tabs-backups` button and added `whitespace-nowrap` so sidebar button labels do not wrap (`gui.tsx`).
- Expanded the cross-plugin Playwright suite (`test/panel-fallback.tsx`, `test/panel-fallback.mjs`) to verify sidebar labels and icons (`Search`, `DLab Balance`, `Token Audit`), `DLab Balance` timeframe and date-range model breakdowns, `Token Audit` sorting, manual tagging, and `Per Tag` view, and `Search` centered loading spinner.

## 1.1.0 (2026-11-12)

- Added OpenCode Desktop Backup Manager (`gui.tsx`, `gui.css`, `dist/gui-experimental.cjs`, and `BackupRpc` in `rpc.js`) with a persistent side panel (`Ctrl+Shift+B` to open/focus, `Ctrl+Alt+B` to toggle), fallback dialog when no session is active, scope/tool/date/retention filters, unified diff preview, and validated snapshot restore with pre-restore safety backups.
- Added Desktop GUI smoke and fallback dialog tests (`test/gui-smoke.mjs`, `test/panel-fallback.mjs`).

## 1.0.3 (2026-10-28)

- Refined the `/backups` OpenTUI modal layout (`tui.ts`) with bordered filter and diff cards and removed duplicate slash command aliases.

## 1.0.2 (2026-10-27)

- Fixed `backup_list` and `backup_restore` tool registration on the OpenCode V2 server plugin API (`index.js`).

## 1.0.1 (2026-10-26)

- Scoped npm package as `@nandoblanco/opencode-local-backup` with public `publishConfig` and normalized `bin` and `repository` fields.
- Hardened relative path traversal checks on restore, external diff binary spawning (`openExternalDiff`), and comment-preserving JSONC config installation (`installPlugin`).

## 1.0.0 (2026-10-26)

- Initial release of `opencode-local-backup` for OpenCode.
- Added engine-level `execute.before` hook intercepting `edit`, `write`, `patch`, `apply_patch`, and `multiedit` tool calls to snapshot files into `<project-root>/.backups/<timestamp>_<slug>/` with `.backup-meta.json`.
- Added upward project-root resolution (`findProjectRoot`), configurable retention auto-pruning (`pruneBackups`), pre-restore safety snapshots (`restoreSnapshot`), `backup_list` and `backup_restore` agent tools, CLI commands (`install`, `list`, `restore`, `prune`, `root`), and the zero-token `/backups` TUI diff and restore modal (`tui.ts`).
