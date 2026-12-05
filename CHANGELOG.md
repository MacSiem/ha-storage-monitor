# Changelog — Storage Monitor

## Unreleased — 5.3

- Read current capacity from the explicitly selected, confirmed same-filesystem sensor pair, including on HA Core / Container. Show source, scope and timestamps; label calculated free space. Invalid pairs never fall back to another disk or inherit Supervisor categories. Existing administrator and context protections remain.
- Add an Integration that samples selected filesystems visible to the Home Assistant process and retains local measurement history. The card can show a qualified fill estimate when sufficient comparable samples exist; otherwise it explains that the forecast is unknown. A separate forecast sensor and sidebar panel are optional.
- Add Full, Compact and Tile card variants and an optional initial tab. Existing cards without a variant remain Full; Compact can be opened in Full view.
- Guide the transition from the Dashboard resource to the Integration resource while preserving card configuration; the repair avoids overwriting an existing resource and supports retry and rollback.
- Count only known local backup copies in the local backup total. Remote and unknown locations do not inflate it; the backup list still shows the measured main-copy size.
- Remove arbitrary folder and integration size estimates and the double-counted “System & Other” residual. Show unmeasured values and partial backup or add-on totals explicitly; cleanup guidance remains advisory.
- Preserve both horizontal and vertical history-table scroll positions and the focused row when updated measurements repaint the table. Repeated local times during a daylight-saving transition include their offsets.

## 4.2.2 (2026-12-05)

- The automatic refresh every 2 minutes no longer replaces the card with a loading spinner. Current values, scroll position, focus and the selected tab stay in place; progress shows only on the Refresh button, and the content changes only when the values changed. Manual Refresh also keeps the loaded values visible.
- Reduce Supervisor load: the automatic refresh reads the add-on list each time but reuses each add-on's details for up to 15 minutes (until its version changes). Refresh reads everything again.
- The Measured history tab is no longer redrawn by the storage refresh.
- Faster updates: the theme is checked only when the Home Assistant theme changes, not on every state update.
- The card picker shows one correct description of what the card displays.
- The visual editor reports the title and filesystem scope after you pause typing or leave the field, instead of on every keystroke.
- Tabs and grids follow the card's own width, so a narrow card in a Sections dashboard on a wide screen gets the compact layout.
- README: consistent HACS path for the optional sidebar panel and a new section on automations with disk sensors.

## 4.2.1 (2026-11-26)

- Inform administrators in Polish or English about the planned Dashboard catalog retirement after a transition period and its Integration successor. The notice can be dismissed; existing cards and settings remain.

## 4.2.0 (2026-10-13)

- Add measured storage history for the last 7 or 30 days from two existing Recorder sensors selected in the visual editor. Used space and capacity keep their original source, timestamp and units. Missing measurements and capacity changes remain explicit.
- Offer interactive Chart and Data views for history and measured categories, with keyboard selection, exact byte values and paginated history records. No interpolated values or storage forecasts are created.
- Preserve all seven tabs on narrow cards, using a labelled selector when the available width is small. Enlarge controls and preserve editor focus and configuration fields.
- Show persistent, translated refresh results: Success, Partial, No data, Error and Not checked. Reject malformed records without exposing raw server errors.
- Discard stale reads when the connection, account, permissions or Home Assistant instance changes; retain valid pending reads across language updates in the same context.
- Improve the light-theme contrast of partial-result labels.

## 4.1.16 (2026-10-06)

- Preserve loaded content after configuration edits and restore the selected tab after reload, including invalid-state recovery and accessible selection.
- Clear cached storage data when administrator authority or account changes, and cancel stale work when the card detaches. Recheck authority and load fresh data when Home Assistant reconnects the existing card after dashboard editing.
- Distinguish missing Supervisor, permission denial and temporary connection failures; unavailable inventories never appear empty.
- Show measured values, explicit zero, N/A and partial totals honestly. Backup and add-on totals are not presented as directory measurements, and free disk space is never inferred.
- Show the Home Assistant / Supervisor source and time of the last successful read. Use the supported config-entry API without guessing Core/HACS provenance or entry source.
- Translate tabs, data labels, cleanup guidance, support and editor title into Polish or English using the Home Assistant language, while retaining the selected tab and sorting.
- Keep support administrator-only and preserve dismissal for the card session when browser storage cannot save it.
- Avoid duplicate initial reads. Cleanup remains advisory and never deletes data.
- Correct HACS discovery, resource registration and measurement limitations in the installation guide.

## 4.1.15 (2026-09-01)

- Removed the fixed six-row Sections allocation so the card's grid boundary follows its dynamic tab content height.
- Added a regression check that prevents a fixed row constraint from reintroducing cross-card overlap.

## 4.1.14 (2026-09-01)

- Fixed the Overview gauge overflowing narrow Home Assistant Sections while the browser viewport remains wide.
- Responsive rules now follow the card's own container width; long host and OS values wrap inside the card instead of crossing its boundary.
- Removed the remaining owner identifier from the public screenshot fixture and aligned README wording with unavailable add-on measurements.
- Tiny but valid measured add-ons now remain eligible for Top Consumers, while partial add-on totals are labelled as partial instead of estimated.

## 4.1.13 (2026-08-28)

- Isolation: Bento CSS is component-local and cannot be captured from `window.HAToolsBentoCSS` by load order.
- Isolation: persistence is now card-local, removing `window._haToolsPersistence` load-order coupling while retaining existing localStorage keys.
- Removed the document-wide sibling-card injector and its global observers/timers; the donate section now stays inside Storage Monitor's own card shadow root.
- Recorder and missing Supervisor disk values no longer use fabricated fallback sizes; unavailable measurements render as N/A and estimates are labelled.
- Fixed the 30-second render throttle and aligned persisted settings with the `ha-storage-monitor-` namespace.

## 4.1.12 (2026-08-21)

- Security: escape Supervisor and Home Assistant runtime values at every card HTML sink, including host/OS metadata, categories, integrations, backups, Top Consumers, and cleanup descriptions.

## 4.1.11 (2026-07-18)

- Fix (UI): the small accent dot before section titles no longer detaches from the title text (it was pushed to the opposite edge by the header's flex space-between); it is now pinned next to the title.

## [4.1.8] - 2026-06-15

- Theme: dark/light now follows the active Home Assistant theme (luminance of --card-background-color) instead of OS prefers-color-scheme.


## [4.1.7] - 2026-06-15

- Theme: dark/light now follows the active Home Assistant theme (luminance of --card-background-color) instead of OS prefers-color-scheme.


## [4.1.6] - 2026-06-15

- Theme: dark/light now follows the active Home Assistant theme (luminance of --card-background-color) instead of OS prefers-color-scheme.


## [4.1.3] - 2026-05-12

### Fixed
- Removed Google Fonts CDN @import (1 occurrence(s)); now uses system font stack with Inter as the preferred locally-installed face.
- Normalized bare `font-family: "Inter", sans-serif` declarations to a complete cross-platform system stack.
- Privacy section in README: claim now matches behaviour (no CDN dependencies).

All notable changes to **Storage Monitor** are documented here.

## [4.0.0] - 2026-05-10

### Major
- **Split from `MacSiem/ha-tools` monorepo** into a dedicated standalone HACS plugin.
- Bundled Bento Design System CSS inline — no shared dependency required.
- Inlined `_haToolsEsc` XSS sanitizer.
- Persistence keys migrated to per-tool namespace `ha-storage-monitor-…` (clean break — old data under `ha-tools-…` is **not** migrated automatically).
- Donation/support footer added to the panel.
- Cross-tool discovery banner removed; each tool stands on its own.

### Compatibility

- Home Assistant ≥ 2024.1.0
<<<<<<< ours
## 4.1.16 (2026-10-06) — storage truthfulness

- Remove arbitrary folder and integration size estimates and the double-counted "System & Other" residual. The category chart now covers measured sizes only; unknown sizes display `N/A`.
- Use only Supervisor `size_bytes` for backup bytes, label partial totals, and replace count-only backup deletion advice with a retention review prompt.
||||||| base
## Unreleased — storage truthfulness

- Remove arbitrary folder and integration size estimates and the double-counted "System & Other" residual. The category chart now covers measured sizes only; unknown sizes display `N/A`.
- Use only Supervisor `size_bytes` for backup bytes, label partial totals, and replace count-only backup deletion advice with a retention review prompt.
=======
>>>>>>> theirs
