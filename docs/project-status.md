# Recipe Vault Project Status

Updated November 26, 2026 following grocery reliability, API error handling, and backup download changes. Scope: single-user recipe collection shared between desktop and iPhone. This is a working local app, not a verified production deployment.

Use [launch-todo.md](launch-todo.md) for the ordered backlog, [manual-smoke-test.md](manual-smoke-test.md) for release checks, and [backup-restore-notes.md](backup-restore-notes.md) for recovery limitations.

## Current Capabilities

| Area | Current behavior | Remaining limitation |
| --- | --- | --- |
| Recipes | PostgreSQL-backed create, read, edit, delete; starter seed data | Live database/browser integration is not automated |
| Validation | Shared runtime validation; consistent JSON errors for recipe/favorite operations and export | Request/import size limits and rejected-record accounting remain |
| Form | Typed amounts convert to numbers; invalid quantities and cookbook pages are rejected | Use decimal quantities; fractions such as `1/2` are not parsed |
| Favorites | Database-backed toggle and import with transactional confirmation; conflicts return JSON errors; uncertain toggles require reload | Live concurrency verification remains; missing-recipe legacy favorites stay pending |
| Grocery list | Browser-local ingredient snapshots with recipe ownership, aggregation, purchased-item tracking, recovery, and atomic saves with retryable errors | No cross-device sync; simultaneous tab writes can conflict; older items require explicit clearing |
| Search | Title, ingredients, time category; case/spacing normalization | All recipes load client-side, appropriate for current small scope |
| Backup | JSON export of recipes and favorite slugs; checked response envelope and visible download errors | No general restore or consistent snapshot; grocery state is not included |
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
- `npm run smoke:health`: a running server and reachable database are required. Build success alone does not establish this.
- `npm audit --omit=dev`: runtime dependency advisory check. The November review cleared runtime advisories; eight moderate reports remained in the development-only ESLint/minimatch dependency chain. Recheck before release rather than forcing npm's suggested lint-config downgrade.

There is no committed CI workflow yet. The build downloads Google fonts and needs network access. No production environment, real-device session, live migration, or restore drill was verified in this review. See the release checklist before declaring the app ready.

The November 26 verification passed preflight, including the production build and 411 unit/route tests across 27 files. The full browser suite passed 98 checks across desktop/mobile Chromium. All eight export checks passed again after adjusting error visibility on small screens. Coverage includes migration, cross-tab notifications, grocery ownership and failures, storage recovery, API conflicts, retained drafts, uncertain favorite reloads, and exact backup download contents. Mobile screenshots of the new error states were reviewed. Browser APIs and database calls in route tests are mocked; live transaction rollback and concurrency are not yet verified.

## Findings Still To Address

### Data Lifecycle

1. **Simultaneous grocery writes across tabs can overwrite each other.** A single action saves atomically and tabs receive updates, but read-modify-write is not a cross-tab transaction. Design conflict handling with the grocery persistence/sync decision.
2. **Older grocery entries have no recoverable ownership history.** Matching against today's recipe cannot prove who contributed an item. Preserve them until the user explicitly clears them; retained old storage keys are inactive originals, not current backups.

### API And User Experience

- Recipe/favorite operations and export return `{ code, error }`: 400 for invalid input, 404 for a missing recipe, 409 for recognized conflicts, 503 for recognized database unavailability, and a safe 500 fallback. Database details stay in server logs. The health endpoint retains its separate readiness schema.
- Favorite writes and their confirmation reads share a serializable transaction; favorite imports skip duplicate rows. Conflicts are reported without automatically replaying a toggle. Route tests simulate race failures; live PostgreSQL concurrency and rollback still need integration coverage.
- Recipe/favorite clients recognize the public error contract and keep status/code information. Forms display approved validation/conflict messages without clearing the draft. HTML, unrecognized bodies, and network failures use safe fallbacks. An uncertain favorite toggle keeps the displayed state and disables further toggles until a fresh read; the UI provides **Reload favorites**. Requests are not automatically replayed.
- Import counts omit entries without slugs; report rejected/skipped entries so migration results are understandable.
- Backup export reads recipes and favorites separately; use a consistent snapshot so concurrent edits cannot produce mismatched data.
- Put bounds on recipe sizes/import batches before exposing write endpoints.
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

1. Report rejected/skipped recipe imports accurately and put bounds on recipe requests and import batches.
2. Add CI and a disposable-Postgres integration suite covering create/edit/delete/import/export. Keep mock-based browser tests as the faster separate layer.
3. Implement a validated restore/transfer path and demonstrate recovery. Keep schema/import changes in their own reviewable commits.
4. Choose hosting and access protection, deploy, verify database migrations and HTTPS behavior, then test actual iPhone Safari and Home Screen use.

The first three tracks can proceed without a hosting decision. Keep each change focused on one behavior and its tests; do not use a target commit count or calendar estimate as a substitute for acceptance criteria.
