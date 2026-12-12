import { readFile } from "node:fs/promises";
import { validateRecipeBackup } from "../lib/recipeBackupValidation";

async function main() {
    const args = process.argv.slice(2);
    if (args.length !== 1 || args[0] === "--help") {
        console.log('Usage: npm run backup:check -- "path/to/backup.json"');
        process.exitCode = args[0] === "--help" && args.length === 1 ? 0 : 1;
        return;
    }
    let contents: string;
    try {
        contents = await readFile(args[0], "utf8");
    } catch {
        console.error("Could not read the backup file. Check its path and permissions.");
        process.exitCode = 1;
        return;
    }
    let value: unknown;
    try {
        value = JSON.parse(contents.replace(/^\uFEFF/, "")) as unknown;
    } catch {
        console.error("Backup file is not valid JSON.");
        process.exitCode = 1;
        return;
    }
    const result = validateRecipeBackup(value);
    if (!result.valid) {
        console.error(`Backup validation failed: ${result.error}`);
        process.exitCode = 1;
        return;
    }
    console.log(`Backup valid: ${result.backup.recipeCount} recipes, ${result.backup.favoriteRecipeSlugs.length} favorites.`);
    console.log(result.legacy ? "Format: original unversioned export (compatible with version 1)." : `Format version: ${result.backup.formatVersion}.`);
    console.log("Read-only validation completed. Restore has not been performed or verified.");
}

void main();
