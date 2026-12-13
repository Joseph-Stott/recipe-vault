# Recipe Vault Project Status

Updated December 12, 2026. The app supports one collection shared between desktop and iPhone. Production deployment is pending.

Use [launch-todo.md](launch-todo.md) for the ordered backlog, [manual-smoke-test.md](manual-smoke-test.md) for release checks, and [backup-restore-notes.md](backup-restore-notes.md) for recovery limitations.

## Current Capabilities

| Area | Current behavior | Remaining limitation |
| --- | --- | --- |
| Recipes | PostgreSQL-backed create, read, edit, delete; starter seed data | Live database/browser integration is not automated |
| Validation | Runtime validation, consistent API errors, bounded JSON writes/imports, complete recipe-import counts | Large imports need a manual split/transfer procedure; no automatic batching |
| Form | Typed amounts convert to numbers; invalid quantities and cookbook pages are rejected | Use decimal quantities; fractions such as `1/2` are not parsed |
| Favorites | Database-backed toggle and import with transactional confirmation; conflicts return JSON errors; uncertain toggles require reload | Live concurrency verification remains; missing-recipe legacy favorites stay pending |
| Grocery list | Browser-local ingredient snapshots with recipe ownership, aggregation, purchased-item tracking, recovery, and atomic saves with retryable errors | No cross-device sync; simultaneous tab writes can conflict; older items require explicit clearing |
| Search | Title, ingredients, time category; case/spacing normalization | All recipes load client-side, appropriate for current small scope |
| Backup | Versioned JSON export, verified snapshot during a concurrent deletion, and a read-only file checker | General restore remains pending. Grocery state is stored separately. |
| iPhone | Manifest, icons, dark presentation, responsive layouts | No offline support; real Safari/Home Screen verification remains |

## Architecture And Data Boundaries

Pages/components collect input. Hooks load data and coordinate browser storage. `lib/recipeService.ts` handles grouping and form conversion; `lib/recipeValidation.ts` validates typed form drafts. `lib/recipeRequest.ts` validates untrusted API input. API routes use Prisma with PostgreSQL.

Recipes, ingredients, and favorites live in the database. Grocery items, grocery recipe slugs, pending legacy records, and migration recovery copies live in localStorage. After a successful database read or import acknowledgement, matching recipe/favorite copies are archived and removed from the active browser store. Unconfirmed recipes remain available for import. The database version wins slug matches; different browser versions remain in the archive.

Cleanup saves recovery data before removing active copies and stops if that save fails. The homepage offers a recovery download. Edit/delete is blocked when recipe cleanup fails, preventing a retained copy from reappearing after deletion. Browser storage events notify other open tabs about retirement; database changes still require a fresh load.

Favorite migration runs once per visit, with toggles disabled until it finishes. Missing-recipe favorites remain pending for a later visit, including after their recipe is imported. A pending local-only favorite can be explicitly removed without a database toggle. Cleanup applies only to the current browser/origin; an untouched browser's legacy copies still need migration. Changing the database behind the same URL also requires an explicit data-transfer plan, because retired copies do not automatically become active again.

Historical deletions cannot be inferred from absence alone. A browser copy whose database record was deleted before this cleanup existed is indistinguishable from a never-imported recipe. It remains pending for explicit review/import or deletion; cleanup does not automatically import it.

localStorage belongs to an origin as well as a browser/device. A hosted URL cannot read recipes stored under localhost. Deployment needs an explicit export/restore or database transfer procedure, not just the existing homepage import button.

Unreadable active browser data opens a recovery screen identifying the affected entry. The screen offers an untouched-data download, a local retry, and an explicitly confirmed reset of that entry. Reset checks that the entry has not changed since the error. Blocked storage offers retry without pretending the data is empty or allowing a reset.

Grocery mutations save items and recipe selections together in one versioned entry. Write failure leaves prior state intact and shows an error without navigating away. Legacy grocery entries migrate on the first successful action and remain untouched but inactive afterward. Clear and recovery reset write an empty combined record to prevent legacy fallback. Storage events update other open tabs. This prevents partial writes within an action; it does not serialize simultaneous read-modify-write actions across tabs or synchronize devices.

New grocery items store their source recipe slug and the ingredients as they were added. Editing a recipe leaves that shopping snapshot unchanged; removing and re-adding it uses the latest ingredients. Removal uses recorded ownership rather than matching ingredient values, so identical items from another recipe survive. Older items have no reliable owner and remain available for explicit check-off/clear actions, with a notice in the UI. Clearing purchased items retains recipe selections; clearing the full list clears both. Recipe deletion from the database does not rewrite an existing grocery snapshot.

## Changes From This Review

- Fixed typed quantities being sent as strings and rejected by the creation API.
- Added form-to-API contract tests and browser tests for create/edit and invalid quantities.
- Stopped automatic favorite-import request loops when a legacy favorite references a missing recipe.
- Shared runtime validation across recipe write endpoints; legacy import converts old numeric strings without modifying the source record.
- Updated Next.js and compatible dependencies to address reported runtime advisories.
- Added explicit type checking to the standard verification command.

The migration-cleanup follow-up added recipe/favorite retirement, recovery downloads, shared database loading across recipe pages, and browser tests for deletion/reload, unfavorite/reload, failed/skipped imports, storage-write failures, and cross-tab notifications. Database schemas and migration files were not changed.

The November 13 follow-up verified those browser scenarios, added storage recovery and snapshot validation, improved recipe-form accessible names and numeric keyboard hints, removed homepage search autofocus, and made the Vitest configuration an ES module.

The November 26 follow-up replaced separate grocery writes with one combined record, added visible mutation errors and cross-tab updates, and tracked recipe contributions. Browser checks cover save failures, retries, edits after adding, preserved older items, cancelled actions, and recovery without resurrecting old grocery data. No database schema, hosting, or authentication changes were required.

The API follow-up added shared error responses, transactional favorite confirmation, safe client messages, preserved drafts, and a reload requirement after uncertain favorite toggles. Backup downloads now check the response envelope, report failures in place, and prevent duplicate requests while preparing a file. Full restore validation remains separate.

## Verification And Its Limits

- `npm run check`: schema validation, generated Next.js route types, TypeScript checking, ESLint, and unit/route tests.
- `npm run preflight`: environment checks, standard checks, and a production build.
- `npm run test:browser`: Playwright tests on desktop and mobile-sized Chromium. API responses are intercepted; no real database writes occur. This is browser workflow coverage, not end-to-end database verification or an iPhone Safari test.
- `npm run test:postgres` runs the API routes against disposable PostgreSQL databases with the committed migrations. It requires local Docker.
- `npm run smoke:health`: a running server and reachable database are required. Build success alone does not establish this.
- `npm audit --omit=dev`: runtime dependency advisory check. The November review cleared runtime advisories; eight moderate reports remained in the development-only ESLint/minimatch dependency chain. Recheck before release rather than forcing npm's suggested lint-config downgrade.

There is no committed CI workflow yet. The build downloads Google fonts and needs network access. No production environment, real-device session, production migration, or restore drill was verified in this review. See the release checklist before declaring the app ready.

The December 10 verification passed preflight, including the production build and 482 unit/route/CLI tests across 32 files. All eight focused backup-export browser checks passed on desktop/mobile Chromium; the most recent full browser run passed 112 checks on December 3. New coverage checks the export transaction boundary, failed snapshot reads/completion, filename timestamps across midnight, versioned and original backup formats, invalid recipe/favorite data, and read-only CLI behavior without database configuration.

On December 12, the separate PostgreSQL 17 test verified snapshot consistency across a concurrent deletion. The test uses the export route and two real connections to a disposable database. A second test passed a validated two-recipe export through both migration routes into a separate empty database and compared the resulting collection, including favorite links, optional fields and ingredient amounts. These imports commit independently.

## Findings Still To Address

### Data Lifecycle

1. **Simultaneous grocery writes across tabs can overwrite each other.** A single action saves atomically and tabs receive updates, but read-modify-write is not a cross-tab transaction. Design conflict handling with the grocery persistence/sync decision.
2. **Older grocery entries have no recoverable ownership history.** Matching against today's recipe cannot prove who contributed an item. Preserve them until the user explicitly clears them; retained old storage keys are inactive originals, not current backups.

### API And User Experience

- Recipe/favorite operations and export return `{ code, error }`: 400 for invalid input, 404 for a missing recipe, 409 for recognized conflicts, 413 for oversized requests/imports, 503 for recognized database unavailability, and a safe 500 fallback. Database details stay in server logs. The health endpoint retains its separate readiness schema.
- Favorite writes and their confirmation reads share a serializable transaction; favorite imports skip duplicate rows. Conflicts are reported without automatically replaying a toggle. Route tests simulate race failures; live PostgreSQL concurrency and rollback still need integration coverage.
- Recipe/favorite clients recognize the public error contract and keep status/code information. Forms display approved validation/conflict messages without clearing the draft. HTML, unrecognized bodies, and network failures use safe fallbacks. An uncertain favorite toggle keeps the displayed state and disables further toggles until a fresh read; the UI provides **Reload favorites**. Requests are not automatically replayed.
- Recipe import accounts for every entry as created, already present, an earlier duplicate, or missing an identifier. Existing database recipes win; the last entry with a repeated identifier is considered for import. Invalid identified recipes reject the whole batch before writes. The client verifies balanced counts, classifications, and returned recipes before cleanup; originals remain available when confirmation is incomplete.
- Backup export reads recipes, ingredients, and favorites in one repeatable-read transaction, with stable recipe/ingredient ordering and one export timestamp.
- New backups declare format version 1. `npm run backup:check -- "path/to/backup.json"` validates recipe fields, counts, duplicate identifiers, and favorite references without file changes or database access. Original unversioned exports remain supported. This is file validation, not a restore implementation or recovery drill.
- Recipe create/edit and favorite toggles accept up to 256 KiB; recipe/favorite imports accept up to 5 MiB and 500 submitted entries. Actual UTF-8 bytes are counted while reading, regardless of size headers. Rejections happen before database access. These are request limits, not a collection-size limit. Larger legacy collections still require a deliberate split/transfer procedure; the UI does not select batches automatically.
- Complete keyboard/screen-reader labels, long-title/mobile overflow checks, and error-state tests. Current browser checks cover the form, not every page.
- Grocery unit handling strips/adds `s`; it is not a measurement-conversion system. Avoid implying conversion between different units.

## Launch Decisions

| Decision | Needed for | Recommended direction |
| --- | --- | --- |
| Hosting/database provider | Public HTTPS URL and shared data | Free-first, with explicit sleep, storage, backup limits; provider selection is still open |
| Access protection | Prevent anyone on the internet reading/changing the collection | Protect both pages and API routes before public use; an obscure URL is not access control |
| Grocery sync | Same grocery list on phone and desktop | Confirm whether per-device state is acceptable for v1 before designing a database migration |
| Restore and initial data | Moving local data and recovering mistakes | Prove JSON restore or the chosen provider's recovery procedure on a disposable database |

Single-user scope avoids account administration and multi-tenant ownership, but it does not remove the need for access protection. Authentication method and hosting remain product decisions; neither was selected in this review.

## Recommended Development Order

1. Preview validated backups and identify existing recipes before writing any data.
2. Implement confirmed restore and demonstrate recovery from a downloaded file, including a failed write and a fresh read in the app.
3. Add CI and extend the disposable-Postgres integration suite to create/edit/delete/import. Keep mock-based browser tests as the faster separate layer.
4. Choose hosting and access protection, deploy, verify database migrations and HTTPS behavior, then test actual iPhone Safari and Home Screen use.

The first three tracks can proceed without a hosting decision. Keep each change focused on one behavior and its tests; do not use a target commit count or calendar estimate as a substitute for acceptance criteria.
