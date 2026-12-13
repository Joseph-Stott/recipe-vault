# Backup And Restore Notes

Recipe Vault currently supports backup export, but not full restore.

This document defines the operating expectation until a restore flow exists.

## Current Backup Capability

The app can export database recipes and favorite recipe slugs as JSON from:

```text
/api/recipes/export
```

On the homepage, **Export Backup** requests a fresh export and checks it with the same validator as `npm run backup:check`.

- A valid export downloads automatically as `recipe-vault-backup-YYYY-MM-DD.json`.
- A recognizable export with invalid data, such as a missing recipe for a favorite, shows a warning. **Download recovery copy** saves the original response as `recipe-vault-recovery-YYYY-MM-DD.json` without making another request. Keep the last good backup. Save the recovery copy before retrying or leaving the page if you want to investigate it.
- Server errors, unreadable files and responses without the expected export structure show an error. Neither download starts. Try **Export Backup** again after the problem is resolved.

The export includes:

- App identifier.
- Format version (`1` for current exports).
- Export timestamp.
- Recipe count.
- Favorite recipe slugs.
- Recipes with structured ingredients, cook instructions, cookbook, and page number data.

It does not include grocery lists, purchased-item state, or legacy recipes/favorites that have not reached the database. Recipes, ingredients, and favorites are read in one `RepeatableRead` transaction so the export uses a consistent PostgreSQL snapshot. Recipe and ingredient ordering is explicit, and the filename uses the export timestamp. A failed read or transaction returns an error without an attachment. The `npm run test:postgres` suite deletes a favorited recipe between reads and checks that the in-progress export still contains both records while the next export contains neither.

## Current Restore Capability

Downloaded files can be checked without a running app or database:

```bash
npm run backup:check -- "path/to/recipe-vault-backup.json"
```

The checker validates the timestamp, recipe count and fields, unique recipe identifiers, and favorite references. It accepts current version-1 exports and original unversioned database exports; unknown versions fail explicitly. A leading UTF-8 byte-order mark is supported. It does not modify the file, connect to the database, or apply the 500-entry import-batch limit to an entire backup collection.

A successful check reports recipe/favorite counts and exits with code 0. Unreadable files, malformed JSON, and invalid backup data exit with code 1. Browser recovery archives are a different format and are not accepted as database backups. Validation does not prove that a backup can be restored; the separate restore drill below remains required.

There is no general restore UI yet.

Existing import paths are narrower:

- Older browser-saved recipes can be imported into the database from the homepage.
- Older browser-saved favorites can be copied into the database.
- Starter recipes can be seeded with `npm run db:seed`.

The PostgreSQL integration suite transfers a small synthetic export into a second, empty database using the recipe and favorite import routes. It compares the new export with the original, excluding the timestamp. The two imports commit separately and have request limits. This check covers a successful transfer only. A failure between imports could leave recipes without their favorites. A confirmed restore workflow and a recovery drill from a downloaded file are still pending.

localStorage is tied to the browser and origin. The homepage import on a hosted URL cannot see older records saved under localhost. Keep the original data until a transfer has been verified.

## Legacy Migration Recovery

Confirmed recipe and favorite copies are removed from the active browser stores only after their original contents have been saved under `recipe-vault:legacy-recovery:v1`. A matching database slug remains authoritative; recovery preserves different local versions without automatically restoring them. Failed or unconfirmed imports stay in the active local stores. Favorite slugs whose recipes do not yet exist remain pending for a later page visit.

The homepage's **Download Legacy Recovery** button saves the archive as JSON. Download it before clearing browser/site data and keep it outside the project folder. It contains a version, original recipe copies, and archived favorite slugs. It does not contain the current database collection or groceries and is not a substitute for **Export Backup**.

The archive is browser-local, not synchronized or protected against clearing site data. There is no automatic restore UI. To recover a specific older version, inspect the downloaded file and re-enter the needed fields through the recipe form, or use a separately reviewed import procedure. Do not replace the active browser stores with the whole archive: it can contain intentionally deleted recipes and old versions.

If the recovery archive is unreadable or cannot be saved, cleanup stops and retains active copies. Download the existing archive if available, preserve the active data, and resolve the storage issue before retrying.

## Unreadable Browser Data

Unreadable recipe, favorite, grocery-item, or grocery-selection data opens **Browser data needs attention**. This is separate from the legacy migration archive.

1. Use **Download original data** to save the exact affected entry as a text file, including malformed JSON. The download is a recovery source, not a validated restore file.
2. Use **Retry** after correcting the entry or restoring browser-storage access. It re-reads local state without requiring a server refresh.
3. If the local entry cannot be repaired, **Reset damaged entry** asks for confirmation and clears only that entry. Records not saved to the database must be recovered from the downloaded file. Other local entries, the legacy archive, and database records are not reset.

Reset refuses to remove data that changed since the recovery screen opened; retry to inspect the current value. A failed reset leaves the original entry in place and shows an error. When browser access is blocked, download and reset are unavailable because the app cannot read the contents. Restore access and retry instead of clearing all site data.

Grocery items and selections now share `recipe-vault:grocery:v1`. Resetting this entry clears both. It writes an empty combined record rather than deleting the key, preventing fallback to older grocery entries. Before a browser's first successful grocery action, the older `grocery-list` and `grocery-recipe-slugs` entries are still read separately; recovery resets only the damaged old entry. Once the combined record exists, the old entries are retained untouched but ignored, even if damaged. Do not delete the combined key manually to clear a list; use the app's clear action. These retained entries are not a current backup and are not part of the recipe/favorite recovery download.

A failed grocery save leaves the prior data intact. Allow browser storage or address the reported storage limit, then repeat the action. Avoid clearing site data to free space without first preserving any browser-only information.

## Recommended Manual Backup Routine

Before any risky production change:

- [ ] Run the production health smoke test.
- [ ] Export a backup from the deployed app.
- [ ] Confirm the downloaded JSON opens and contains recipes.
- [ ] Store the backup somewhere outside the project folder.
- [ ] Verify a tested database-level backup and restore procedure is available until app-level restore exists. Opening JSON alone does not prove recoverability.
- [ ] Run production migrations only after the backup is saved.

After production launch:

- [ ] Export a backup after meaningful recipe-entry sessions.
- [ ] Export a backup before schema or migration work.
- [ ] Keep at least one known-good backup from before each larger change.

## Restore Direction

A future restore flow should:

- Accept a Recipe Vault JSON backup.
- Validate the backup shape before writing data.
- Preview recipe and favorite counts.
- Skip duplicate recipe slugs by default.
- Report imported and skipped recipes.
- Restore favorites only for recipes that exist after import.
- Require explicit confirmation after preview and preserve the original file.
- Reject invalid or oversized inputs before writing; report failures without claiming a complete restore.

## Recovery Acceptance

- [ ] Export a known collection with recipes, ingredient amounts, optional fields, and favorites.
- [ ] Restore into a separate disposable database using the documented procedure.
- [ ] Compare recipe/favorite counts and verify field values in the UI after reload.
- [ ] Repeat with duplicate slugs and malformed records; verify the chosen conflict policy and failure reporting.
- [ ] Record the tested procedure and backup retention policy before production use.

## Open Decision

Choose whether recovery for v1 will use the app's future JSON restore or a documented database-provider restore procedure. Either approach needs a successful recovery drill; export-only has not yet demonstrated that data can be recovered. Hosting/provider selection remains open.
