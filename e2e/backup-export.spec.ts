import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const backup = {
    app: "recipe-vault", formatVersion: 1, exportedAt: "2026-11-26T12:34:56.000Z", recipeCount: 1,
    favoriteRecipeSlugs: ["rice"],
    recipes: [{ slug: "rice", title: "Crème rice", timeCategory: "fast", structuredIngredients: [{ amount: 1, unit: "cup", name: "rice" }], cookInstructions: ["Cook rice"] }],
};
const contents = JSON.stringify(backup, null, 2) + "\n";

test.beforeEach(async ({ page }) => {
    await page.route("**/api/**", (route) => route.abort());
    await page.route("**/api/recipes", (route) => route.fulfill({ json: [] }));
    await page.route("**/api/favorites", (route) => route.fulfill({ json: { favoriteRecipeSlugs: [] } }));
});

test("a failed export stays on the page and can be retried to download the exact backup", async ({ page }) => {
    let fail = true;
    let downloads = 0;
    let requests = 0;
    page.on("download", () => downloads++);
    await page.route("**/api/recipes/export", (route) => {
        requests++;
        return route.fulfill(fail
            ? { status: 503, json: { code: "DATABASE_UNAVAILABLE", error: "private database detail" } }
            : { contentType: "application/json", body: contents });
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Export Backup", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("The database is unavailable. Please try again later.");
    await expect(page.getByRole("button", { name: "Download recovery copy" })).toHaveCount(0);
    expect(downloads).toBe(0);
    expect(requests).toBe(1);
    await expect(page).toHaveURL("/");
    const alertBox = await page.getByRole("main").getByRole("alert").boundingBox();
    const addBox = await page.getByRole("link", { name: "Add Recipe", exact: true }).boundingBox();
    expect(alertBox).not.toBeNull();
    expect(addBox).not.toBeNull();
    expect(alertBox!.y + alertBox!.height <= addBox!.y || alertBox!.x + alertBox!.width <= addBox!.x).toBe(true);
    await page.screenshot({ path: test.info().outputPath("backup-error.png") });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    fail = false;
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export Backup", exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("recipe-vault-backup-2026-11-26.json");
    const path = await download.path();
    expect(path).not.toBeNull();
    expect(await readFile(path!, "utf8")).toBe(contents);
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
    expect(requests).toBe(2);
    expect(downloads).toBe(1);
});

for (const [name, response, message] of [
    ["HTML error", { status: 502, contentType: "text/html", body: "<h1>private proxy detail</h1>" }, "The result could not be confirmed"],
    ["invalid success", { status: 200, json: { error: "private diagnostic" } }, "No file was downloaded"],
] as const) {
    test(`an export with ${name} reports failure without downloading`, async ({ page }) => {
        let downloads = 0;
        page.on("download", () => downloads++);
        await page.route("**/api/recipes/export", (route) => route.fulfill(response));
        await page.goto("/");
        await page.getByRole("button", { name: "Export Backup", exact: true }).click();
        await expect(page.getByRole("main").getByRole("alert")).toContainText(message);
        await expect(page.getByRole("button", { name: "Download recovery copy" })).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Export Backup", exact: true })).toBeEnabled();
        expect(downloads).toBe(0);
        await expect(page).toHaveURL("/");
    });
}

test("a missing favorite target offers the original file only after confirmation", async ({ page }) => {
    const damaged = JSON.stringify({ ...backup, favoriteRecipeSlugs: ["missing"] }, null, 4) + "\n";
    let requests = 0;
    let downloads = 0;
    page.on("download", () => downloads++);
    await page.route("**/api/recipes/export", (route) =>
        route.fulfill({ contentType: "application/json", body: ++requests === 1 ? damaged : contents }));
    await page.goto("/");
    const exportButton = page.getByRole("button", { name: "Export Backup", exact: true });
    const recovery = page.getByRole("button", { name: "Download recovery copy" });
    const alert = page.getByRole("main").getByRole("alert");
    await exportButton.click();
    await expect(alert).toContainText("Favorite 1 does not identify a recipe in this backup.");
    await expect(alert).toContainText("Keep your last good backup");
    await expect(recovery).toBeInViewport({ ratio: 1 });
    await recovery.click({ trial: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath("recovery-warning.png"), scale: "css" });
    expect(downloads).toBe(0);

    const saved = page.waitForEvent("download");
    await recovery.click();
    const file = await saved;
    expect(file.suggestedFilename()).toBe("recipe-vault-recovery-2026-11-26.json");
    expect(await readFile(await file.path(), "utf8")).toBe(damaged);
    expect(requests).toBe(1);
    expect(downloads).toBe(1);

    const retried = page.waitForEvent("download");
    await exportButton.click();
    expect((await retried).suggestedFilename()).toBe("recipe-vault-backup-2026-11-26.json");
    await expect(alert).toHaveCount(0);
    await expect(recovery).toHaveCount(0);
    expect(requests).toBe(2);
});

test("an invalid recipe warns in place and a failed retry clears the old recovery copy", async ({ page }) => {
    let fail = false;
    let downloads = 0;
    page.on("download", () => downloads++);
    await page.route("**/api/recipes/export", (route) => route.fulfill(fail
        ? { status: 503, json: { code: "DATABASE_UNAVAILABLE" } }
        : { json: { ...backup, recipes: [{ ...backup.recipes[0], structuredIngredients: [] }] } }));
    await page.goto("/");
    const exportButton = page.getByRole("button", { name: "Export Backup", exact: true });
    const recovery = page.getByRole("button", { name: "Download recovery copy" });
    const alert = page.getByRole("main").getByRole("alert");
    await exportButton.click();
    await expect(alert).toContainText("At least one ingredient is required");
    await expect(recovery).toBeVisible();
    fail = true;
    await exportButton.click();
    await expect(alert).toContainText("The database is unavailable");
    await expect(recovery).toHaveCount(0);
    expect(downloads).toBe(0);
});

test("export disables duplicate requests while preparing the file", async ({ page }) => {
    let release!: () => void;
    const responseReady = new Promise<void>((resolve) => { release = resolve; });
    let requests = 0;
    await page.route("**/api/recipes/export", async (route) => {
        requests++;
        await responseReady;
        await route.fulfill({ contentType: "application/json", body: contents });
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Export Backup", exact: true }).click();
    const busy = page.getByRole("button", { name: "Preparing backup...", exact: true });
    await expect(busy).toBeDisabled();
    await expect(busy).toHaveAttribute("aria-busy", "true");
    await busy.evaluate((button: HTMLButtonElement) => button.click());
    const downloaded = page.waitForEvent("download");
    release();
    await downloaded;
    await expect(page.getByRole("button", { name: "Export Backup", exact: true })).toBeEnabled();
    expect(requests).toBe(1);
});
