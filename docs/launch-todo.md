# Recipe Vault Launch Todo

Scope: single-user MVP, shared recipes and favorites on desktop and iPhone. Hosting, access method, and grocery sync are still decisions. See [project-status.md](project-status.md) for findings and rationale.

## Completed Foundation

- [x] Database-backed recipe CRUD and favorites.
- [x] Starter seed data and legacy browser import bridges.
- [x] Runtime validation on create, update, and recipe import.
- [x] Malformed JSON handling for recipe and favorite write requests.
- [x] Numeric form conversion and form-to-API regression tests.
- [x] Prevent repeated imports of missing legacy favorites.
- [x] Recipe/favorite JSON export and health endpoint.
- [x] Environment checks, explicit type checks, unit tests, and production build command.
- [x] Desktop/mobile Chromium browser workflow tests with mocked APIs.
- [x] Manifest, Home Screen icons, and mobile form layout checks.
- [x] Manual smoke checklist and backup/restore notes.
- [x] Runtime dependency advisory remediation from the November review.

## Next: Reliability Without Hosting

- [x] Run the complete browser suite for favorite migration and cross-tab scenarios.
- [x] Retire confirmed legacy recipe copies safely; deleted imported recipes stay deleted after refresh.
- [x] Preserve original browser copies in a downloadable recovery archive before retirement.
- [x] Retire confirmed browser favorites so they cannot restore later database unfavorites; retain missing-recipe favorites for a later visit.
- [x] Serialize initial favorite migration and toggles within a page; add browser tests for cleanup notifications across tabs.
- [x] Handle malformed/unavailable browser-storage reads with raw download, retry, and confirmed single-entry reset.
- [x] Cache only valid snapshots and reject resets when the stored data has changed.
- [x] Save grocery items and selections together; report write failures without losing state or navigating away.
- [x] Track grocery contributions at add time; preserve snapshots through recipe edits and retain untracked older items for explicit clearing.
- [x] Verify grocery mutation failures, retries, ownership, legacy migration, resets, and cross-tab notifications in desktop/mobile Chromium.
- [x] Return consistent JSON errors from recipe/favorite operations and export; cover simulated duplicate, deletion, and favorite conflicts.
- [ ] Verify concurrent writes/deletes against isolated PostgreSQL, including transaction rollback and conflict behavior.
- [x] Display approved API validation/conflict messages while keeping failed recipe drafts and unconfirmed browser imports available.
- [x] Require a fresh read after an uncertain or conflicting favorite toggle; keep the displayed state until reload.
- [x] Account for every recipe import entry; distinguish existing recipes, earlier duplicates, and missing identifiers, and validate confirmation before browser cleanup.
- [x] Bound JSON writes to 256 KiB and recipe/favorite imports to 5 MiB and 500 entries; reject before database access and retain browser originals/drafts.
- [ ] Add CI for checks, production build, and browser workflows.
- [ ] Add isolated live-Postgres tests for migrations and recipe/favorite persistence.
- [x] Verify backup downloads, failed/unreadable exports, retries, and pending-button behavior in desktop/mobile Chromium.
- [ ] Extend unavailable-server browser checks to initial page loads and remaining recovery paths.
- [ ] Resolve simultaneous grocery writes across tabs when defining grocery persistence and sync behavior.
- [ ] Review form semantics, accessible names, long titles, and all mobile pages.
- [ ] Recheck development-tool advisories when upstream fixes become available.

## Data Transfer And Recovery

- [ ] Choose app-level JSON restore or a documented provider recovery procedure for v1; JSON restore is the preferred provider-independent path.
- [x] Read backup recipes, ingredients, and favorites in one repeatable-read snapshot; cover transaction failures.
- [x] Version new database exports and provide a read-only backup-file checker, including original unversioned exports.
- [x] Validate exports before download and offer a separate recovery copy when a recognizable export fails validation.
- [x] Verify backup snapshot consistency when a second PostgreSQL connection deletes a favorited recipe between reads.
- [ ] Implement and test validated JSON restore with duplicate preview and explicit confirmation.
- [x] Export a small test collection, transfer it through the migration routes to an empty PostgreSQL database, and compare the new export.
- [ ] Restore a downloaded file through the confirmed restore workflow and verify the result in the app after reload.
- [ ] Document transfer from localhost to the hosted origin; localStorage does not move between URLs.
- [ ] Define production backup retention and test the restore procedure.

## Decisions Before Deployment

- [ ] Choose the app host and PostgreSQL provider, including free-tier limits.
- [ ] Choose protection for both UI and API routes. An unlisted URL is not protection.
- [ ] Confirm whether per-device grocery lists are acceptable for v1.
- [ ] Confirm which local data to transfer and the restore requirement for launch.

## Deployment And Acceptance

- [ ] Configure production secrets outside source control.
- [ ] Apply committed migrations and verify status against the intended production database.
- [ ] Transfer/seed approved data and verify recipe/favorite counts.
- [ ] Verify unauthorized requests cannot read/export or modify protected data.
- [ ] Run production health and [manual smoke tests](manual-smoke-test.md).
- [ ] Confirm desktop changes appear on the phone using the same hosted URL.
- [ ] Test iPhone Safari and Add to Home Screen on a real device.
- [ ] Confirm backup and recovery work before relying on the app for real use.

## Deferred Unless Required

- Multiple accounts and separate ownership.
- Offline editing or offline synchronization.
- Measurement conversion and fraction parsing.
- Visual redesign and nonessential notifications.

Keep changes incremental: one behavior or workflow per commit, with relevant tests and docs. Launch is determined by these checks, not a fixed number of commits or sessions.
