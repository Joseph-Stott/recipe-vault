import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, expect, it } from "vitest";

const directory = mkdtempSync(join(tmpdir(), "recipe-vault-backup-check-"));
const files: string[] = [];
const cli = [resolve("node_modules/tsx/dist/cli.mjs"), resolve("scripts/check-backup.ts")];
const env = { ...process.env };
delete env.DATABASE_URL;

function fixture(contents: string) {
    const path = join(directory, `backup-${files.length}.json`);
    files.push(path);
    writeFileSync(path, contents);
    return path;
}

afterAll(() => {
    for (const path of files) rmSync(path, { force: true });
    rmdirSync(directory);
});

it("checks a UTF-8 BOM file with no database configuration and leaves it untouched", () => {
    const contents = "\uFEFF" + JSON.stringify({ app: "recipe-vault", formatVersion: 1, exportedAt: "2026-12-10T12:00:00.000Z", recipeCount: 0, recipes: [], favoriteRecipeSlugs: [] }, null, 2) + "\n";
    const path = fixture(contents);
    const output = execFileSync(process.execPath, [...cli, path], { env, encoding: "utf8" });
    expect(output).toContain("Backup valid: 0 recipes, 0 favorites.");
    expect(output).toContain("Read-only validation completed");
    expect(readFileSync(path, "utf8")).toBe(contents);
});

it("returns failure for malformed JSON without echoing file contents", () => {
    const path = fixture('{"private-diagnostic-marker":');
    const result = spawnSync(process.execPath, [...cli, path], { env, encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Backup file is not valid JSON.");
    expect(result.stderr).not.toContain("private-diagnostic-marker");
});

it("returns failure for an unsupported backup version", () => {
    const result = spawnSync(process.execPath, [...cli, fixture('{"app":"recipe-vault","formatVersion":99}')], { env, encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Unsupported backup format version");
});

it("reports an unreadable path", () => {
    const result = spawnSync(process.execPath, [...cli, join(directory, "does-not-exist.json")], { env, encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Could not read the backup file");
});
