import { expect, test } from "@playwright/test";

const recipe = { slug: "rice", title: "Rice", timeCategory: "fast", ingredients: [{ amount: "1", unit: "cup", name: "rice" }], cookInstructions: [], cookBook: null, pageNumber: null };
const writeError = { code: "REQUEST_TOO_LARGE", error: "ignored" };

test.beforeEach(async ({ page }) => {
    page.on("dialog", (dialog) => dialog.accept());
    await page.route("**/api/**", (route) => route.abort());
    await page.route("**/api/recipes", (route) => route.fulfill({ json: [recipe] }));
    await page.route("**/api/favorites", (route) => route.fulfill({ json: { favoriteRecipeSlugs: [] } }));
});

for (const mode of ["create", "edit"] as const) {
    test(`a size rejection keeps the ${mode} draft`, async ({ page }) => {
        await page.route(mode === "create" ? "**/api/recipes" : "**/api/recipes/rice", (route) => route.fulfill(
            route.request().method() === "GET" ? { json: [recipe] } : { status: 413, json: writeError }
        ));
        await page.goto(mode === "create" ? "/add-recipe" : "/edit-recipe/rice");
        await page.getByPlaceholder("Add Title").fill("Keep my draft");
        await page.getByPlaceholder("Amt", { exact: true }).fill("1");
        await page.getByPlaceholder("Unit", { exact: true }).fill("cup");
        await page.getByPlaceholder("Ingredient", { exact: true }).fill("rice");
        await page.getByRole("button", { name: mode === "create" ? "Add Recipe" : "Update Recipe", exact: true }).click();
        await expect(page.getByRole("main").getByRole("alert")).toContainText("256 KiB");
        await expect(page.getByPlaceholder("Add Title")).toHaveValue("Keep my draft");
        await expect(page).toHaveURL(mode === "create" ? "/add-recipe" : "/edit-recipe/rice");
    });
}

test("an oversized import leaves the entire local collection untouched", async ({ page }) => {
    const source = JSON.stringify(Array.from({ length: 501 }, (_, index) => ({
        slug: `local-${index}`, title: `Local ${index}`, timeCategory: "fast", structuredIngredients: [{ amount: "1", unit: "cup", name: "rice" }],
    })));
    await page.addInitScript((source) => localStorage.setItem("saved-recipes", source), source);
    await page.route("**/api/recipes/import", (route) => route.fulfill({ status: 413, json: { code: "IMPORT_TOO_LARGE", error: "ignored" } }));
    await page.goto("/");
    await page.getByRole("button", { name: "Import Local Recipes" }).click();
    await expect(page.getByRole("status")).toContainText("500 entries or 5 MiB");
    expect(await page.evaluate(() => localStorage.getItem("saved-recipes"))).toBe(source);
    expect(await page.evaluate(() => localStorage.getItem("recipe-vault:legacy-recovery:v1"))).toBeNull();
});

test("a known pre-write favorite rejection keeps the state and remains retryable", async ({ page }) => {
    let reject = true;
    await page.route("**/api/favorites", (route) => route.fulfill(route.request().method() === "GET"
        ? { json: { favoriteRecipeSlugs: [] } }
        : reject ? { status: 413, json: writeError } : { json: { favoriteRecipeSlugs: ["rice"] } }));
    await page.goto("/recipes/rice");
    const favorite = page.getByRole("button", { name: "Favorite recipe", exact: true });
    await favorite.click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("256 KiB");
    await expect(favorite).toBeEnabled();
    await expect(favorite).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByRole("button", { name: "Reload favorites" })).toHaveCount(0);
    reject = false;
    await favorite.click();
    await expect(favorite).toHaveAttribute("aria-pressed", "true");
});
