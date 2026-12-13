# Manual Smoke Test Checklist

Use this checklist before calling a local build or deployed environment ready for real use.

## Local Preflight

- [ ] Run `npm run preflight` (environment, schema, TypeScript, lint, unit/route tests, and build).
- [ ] Install Chromium with `npx playwright install chromium` on first use, then run `npm run test:browser` with no other development server running for this checkout.
- [ ] Review `npm audit` and `npm audit --omit=dev`; record unresolved advisories.
- [ ] Start the local database with `npm run db:dev:detach` if needed.
- [ ] Start the app with `npm run dev`.
- [ ] Run `npm run smoke:health`.

## Core Recipe Flows

- [ ] Homepage loads recipes.
- [ ] Search finds recipes by title.
- [ ] Search finds recipes by ingredient.
- [ ] Search finds recipes by time category.
- [ ] Recipe detail page opens from a recipe card.
- [ ] Add Recipe creates a database recipe.
- [ ] Enter a decimal amount such as `0.5`, save, and reload the detail page to confirm it persists.
- [ ] Invalid amounts such as `1/2` and invalid cookbook pages show an error without saving.
- [ ] Edit Recipe updates a database recipe.
- [ ] Delete Recipe removes a database recipe and it stays deleted after reload, including recipes imported from browser storage.
- [ ] Export Backup downloads JSON from `/api/recipes/export`.
- [ ] While export is pending, its button is disabled. A failed or unreadable export shows an error without downloading a file or leaving the page. Retry works after the server recovers.
- [ ] In a test browser, simulate a favorite pointing to a missing recipe in the export response. Confirm the warning appears without a download. **Download recovery copy** should save the unchanged response under a recovery filename. A fresh valid export should clear the warning and download normally.
- [ ] Confirm the export contains the saved recipes, ingredients, and favorite slugs. Follow the [recovery checklist](backup-restore-notes.md) before relying on the backup.
- [ ] Run `npm run backup:check -- "path/to/backup.json"` on the downloaded file and confirm its counts. This read-only check does not replace a restore drill.

## Legacy Migration

- [ ] Import results distinguish existing database recipes, earlier duplicate entries, and missing identifiers. All submitted entries are accounted for; both originals of an imported duplicate remain in the recovery archive.
- [ ] An invalid identified recipe stops the import with its entry number. An incomplete/unreadable confirmation leaves browser originals untouched until a fresh database read confirms them.
- [ ] Requests above 256 KiB and imports above 5 MiB or 500 entries return a size error without saving or retiring browser data. Verify failed create/edit requests retain their drafts. Keep original data before any manual split/transfer of a larger import.

- [ ] Use a disposable browser profile with one legacy recipe matching a database slug and another recipe not yet imported.
- [ ] Reload and confirm the database version is active, the matching browser copy is retired, and the unimported recipe is still available.
- [ ] Download Legacy Recovery and verify it preserves the original browser fields. Save this separately from the database backup.
- [ ] Import the remaining local recipe, delete it, and reload; it must stay deleted.
- [ ] Verify failed imports retain active local copies, and recovery-write failures show a warning and prevent unsafe deletion.
- [ ] Verify skipped imports are retired only after a successful database read confirms them.
- [ ] Complete migration in one tab and verify another open tab stops displaying retired local copies. Reload to fetch current database records.

## Favorites

- [ ] Favorite a recipe from the detail page.
- [ ] Unfavorite a recipe from the detail page.
- [ ] Favorite recipes appear on the homepage.
- [ ] Unfavoriting stays effective after reload, including migrated browser favorites.
- [ ] A missing legacy favorite does not repeatedly call the import endpoint.
- [ ] Confirmed local favorites retire; favorites for missing recipes remain pending for the next visit.
- [ ] Favorite controls remain disabled while initial migration is pending or has failed; reload retries a failed migration.
- [ ] Favorite errors show a user-facing status message if the database is unavailable.

## Grocery List

- [ ] Add a recipe to the grocery list.
- [ ] Grocery list page shows added ingredients.
- [ ] Matching grocery items combine by ingredient and unit.
- [ ] Check and uncheck grocery items.
- [ ] Clear purchased items.
- [ ] Remove a recipe from the homepage grocery section.
- [ ] Add two recipes with a shared ingredient, edit one recipe, and verify the grocery list keeps the original ingredient snapshot.
- [ ] Remove the edited recipe from groceries; confirm only its tracked contributions disappear, including when identical items have different purchased states.
- [ ] Re-add the recipe and confirm its latest ingredients appear.
- [ ] With older grocery data, confirm the notice is visible and recipe removal preserves untracked items until explicitly checked off/cleared.
- [ ] Clear the full grocery list.
- [ ] Block grocery writes in a disposable profile; add/remove, check-off, clear-purchased, and clear-all show an error without changing saved state or navigating away. Restore writes and retry.
- [ ] Observe another open tab updating after a successful grocery action.
- [ ] Reload after clearing or resetting the combined grocery record; older entries must not reappear.

## Failure And Accessibility Checks

- [ ] A rejected recipe save shows the API validation/conflict message, keeps form values, and allows correction.
- [ ] If a recipe disappears while its edit page is open, update/delete explains the missing record and keeps the page available.
- [ ] After a conflicting, lost, or unreadable favorite response, the star keeps its displayed state and is disabled; **Reload favorites** reads the current state and re-enables it without another toggle request.
- [ ] An import conflict preserves the unconfirmed browser originals; no successful import count is shown.
- [ ] On a disposable browser profile, malformed localStorage shows a recoverable state without silently discarding data.
- [ ] Download the original entry and confirm its contents match the damaged data exactly.
- [ ] Cancel a reset and confirm the data remains; then confirm a reset and verify only the affected entry is removed.
- [ ] Repair the entry while the recovery screen is open; a stale reset must be refused and Retry must load the repaired data.
- [ ] Block storage access and confirm Retry is available without offering reset or showing a falsely empty collection.
- [ ] Network/database failures show useful messages and allow retry without losing a form draft.
- [ ] Keyboard users can reach and identify form controls, ingredient removal, and favorite actions.
- [ ] Long titles and ingredient names fit on narrow screens; text remains readable with light and dark system preferences.

Some of these checks expose known open issues. Record failures against [launch-todo.md](launch-todo.md); automated checks passing does not mark this checklist complete.

## Deployed Environment

- [ ] Set `APP_URL` and run `npm run smoke:health` using the [PowerShell or Bash example](../README.md#verification).
- [ ] Confirm production migrations have run with `npm run db:migrate:status`.
- [ ] Confirm unauthenticated requests cannot read, export, or modify protected data through either pages or API routes.
- [ ] Repeat the core recipe, favorites, grocery list, and backup checks against the deployed URL.
- [ ] Confirm the approved local data was transferred; the hosted origin cannot read localhost's browser storage.
- [ ] Edit a recipe and change a favorite on desktop, then reload the same hosted URL on the phone and confirm both changes.

## iPhone Home Screen

- [ ] Open the deployed URL in iPhone Safari.
- [ ] Confirm homepage, recipe detail, add/edit form, and grocery list layouts are usable.
- [ ] Add the site to the Home Screen.
- [ ] Confirm the app name, icon, and standalone display look correct.
- [ ] Confirm the Home Screen version can browse recipes and open the grocery list.
- [ ] Check data after closing and reopening Safari and the Home Screen app. Grocery state is currently browser-local, so verify the accepted behavior explicitly.
