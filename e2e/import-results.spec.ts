import { expect, test } from "@playwright/test";

const original = { slug: "rice", title: "Original rice", timeCategory: "fast", structuredIngredients: [{ amount: "1", unit: "cup", name: "rice" }] };
const latest = { ...original, title: "Latest rice" };
const databaseRecipe = { slug: "rice", title: "Latest rice", timeCategory: "fast", ingredients: [{ amount: "1", unit: "cup", name: "rice" }], cookInstructions: [], cookBook: null, pageNumber: null };

test.beforeEach(async ({ page }) => {
    await page.route("**/api/**", (route) => route.abort());
    await page.route("**/api/recipes", (route) => route.fulfill({ json: [] }));
    await page.route("**/api/favorites", (route) => route.fulfill({ json: { favoriteRecipeSlugs: [] } }));
});

test("duplicate import reporting preserves both originals in recovery", async ({ page }) => {
    await page.addInitScript((recipes) => localStorage.setItem("saved-recipes", JSON.stringify(recipes)), [original, latest]);
    await page.route("**/api/recipes/import", (route) => route.fulfill({ json: {
        totalCount: 2, importedCount: 1, skippedCount: 0, duplicateCount: 1, rejectedCount: 0, recipes: [databaseRecipe],
    } }));
    await page.goto("/");
    await page.getByRole("button", { name: "Import Local Recipes" }).click();
    await expect(page.getByRole("status")).toContainText("Imported 1 recipe. 1 earlier duplicate entry was skipped");
    await expect(page.getByRole("status")).not.toContainText("already in the database");
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("saved-recipes")!))).toEqual([]);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("recipe-vault:legacy-recovery:v1")!).recipes)).toEqual([original, latest]);
    await expect(page.getByRole("link", { name: /Latest rice/ })).toBeVisible();
    await page.getByRole("status").scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath("import-result.png"), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("an incomplete import acknowledgement keeps every original", async ({ page }) => {
    const source = JSON.stringify([original, { ...original, slug: "soup" }]);
    await page.addInitScript((source) => localStorage.setItem("saved-recipes", source), source);
    await page.route("**/api/recipes/import", (route) => route.fulfill({ json: {
        totalCount: 2, importedCount: 1, skippedCount: 0, duplicateCount: 0, rejectedCount: 0, recipes: [databaseRecipe],
    } }));
    await page.goto("/");
    await page.getByRole("button", { name: "Import Local Recipes" }).click();
    await expect(page.getByRole("status")).toContainText("The import result could not be confirmed");
    expect(await page.evaluate(() => localStorage.getItem("saved-recipes"))).toBe(source);
    expect(await page.evaluate(() => localStorage.getItem("recipe-vault:legacy-recovery:v1"))).toBeNull();
});

test("an invalid entry stops the import and leaves the browser source available", async ({ page }) => {
    const source = JSON.stringify([original, { ...original, slug: "soup", title: "" }]);
    await page.addInitScript((source) => localStorage.setItem("saved-recipes", source), source);
    await page.route("**/api/recipes/import", (route) => route.fulfill({ status: 400, json: {
        code: "VALIDATION_ERROR", error: "Import stopped at entry 2: Recipe title is required. No recipes were imported.",
    } }));
    await page.goto("/");
    await page.getByRole("button", { name: "Import Local Recipes" }).click();
    await expect(page.getByRole("status")).toContainText("Import stopped at entry 2");
    expect(await page.evaluate(() => localStorage.getItem("saved-recipes"))).toBe(source);
    expect(await page.evaluate(() => localStorage.getItem("recipe-vault:legacy-recovery:v1"))).toBeNull();
});
