import { expect, test, type Page } from "@playwright/test";

const rice = {
    slug: "rice", title: "Rice", timeCategory: "fast", cookBook: null, pageNumber: null,
    ingredients: [{ amount: "1", unit: "cup", name: "rice" }], cookInstructions: ["Cook rice"],
};

test.beforeEach(async ({ page }) => {
    await page.route("**/api/**", (route) => route.abort());
    await page.route("**/api/recipes", (route) => route.fulfill({ json: [rice] }));
    await page.route("**/api/favorites", (route) => route.fulfill({ json: { favoriteRecipeSlugs: [] } }));
    page.on("dialog", (dialog) => dialog.accept());
});

async function fillRecipe(page: Page) {
    await page.getByPlaceholder("Add Title").fill("Soup");
    await page.getByPlaceholder("Amt", { exact: true }).fill("2");
    await page.getByPlaceholder("Unit", { exact: true }).fill("cups");
    await page.getByPlaceholder("Ingredient", { exact: true }).fill("beans");
}

for (const [status, code, error, expected] of [
    [400, "VALIDATION_ERROR", "Ingredient amount is invalid", "Ingredient amount is invalid"],
    [409, "RECIPE_CONFLICT", "ignored", "Use a different title, or edit the existing recipe"],
] as const) {
    test(`create shows ${code}, retains the draft, and supports a corrected submission`, async ({ page }) => {
        let fail = true;
        let writes = 0;
        await page.route("**/api/recipes", (route) => {
            if (route.request().method() === "GET") return route.fulfill({ json: [] });
            writes++;
            return route.fulfill(fail ? { status, json: { code, error } } : { status: 201, json: { ...rice, slug: "soup", title: "Soup" } });
        });
        await page.goto("/add-recipe");
        await fillRecipe(page);
        await page.getByRole("button", { name: "Add Recipe", exact: true }).click();
        await expect(page.getByRole("main").getByRole("alert")).toContainText(expected);
        await expect(page.getByPlaceholder("Add Title")).toHaveValue("Soup");
        await expect(page.getByPlaceholder("Ingredient", { exact: true })).toHaveValue("beans");
        await expect(page).toHaveURL("/add-recipe");
        expect(writes).toBe(1);
        await page.screenshot({ path: test.info().outputPath(`${code.toLowerCase()}.png`), fullPage: true });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        fail = false;
        await page.getByRole("button", { name: "Add Recipe", exact: true }).click();
        await expect(page).toHaveURL("/");
        expect(writes).toBe(2);
    });
}

test("editing a recipe deleted elsewhere explains the missing record without losing the draft", async ({ page }) => {
    await page.route("**/api/recipes/rice", (route) => route.fulfill({ status: 404, json: { code: "RECIPE_NOT_FOUND", error: "Recipe not found" } }));
    await page.goto("/edit-recipe/rice");
    await page.getByPlaceholder("Amt", { exact: true }).fill("4");
    await page.getByRole("button", { name: "Update Recipe", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("This recipe no longer exists");
    await expect(page.getByPlaceholder("Amt", { exact: true })).toHaveValue("4");
    await expect(page).toHaveURL("/edit-recipe/rice");
});

test("a failed delete displays the conflict and leaves the edit page available", async ({ page }) => {
    await page.route("**/api/recipes/rice", (route) => route.fulfill({ status: 409, json: { code: "WRITE_CONFLICT", error: "private details ignored" } }));
    await page.goto("/edit-recipe/rice");
    await page.getByRole("button", { name: "Delete recipe", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("The data changed during this request");
    await expect(page.getByText("private details ignored")).toHaveCount(0);
    await expect(page.getByPlaceholder("Add Title")).toHaveValue("Rice");
    await expect(page).toHaveURL("/edit-recipe/rice");
});

test("an unreadable server error uses a safe message and never retries a create automatically", async ({ page }) => {
    let writes = 0;
    await page.route("**/api/recipes", (route) => {
        if (route.request().method() === "GET") return route.fulfill({ json: [] });
        writes++;
        return route.fulfill({ status: 502, contentType: "text/html", body: "<h1>private proxy diagnostic</h1>" });
    });
    await page.goto("/add-recipe");
    await fillRecipe(page);
    await page.getByRole("button", { name: "Add Recipe", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("The result could not be confirmed");
    await expect(page.getByText("private proxy diagnostic")).toHaveCount(0);
    await expect(page.getByPlaceholder("Add Title")).toHaveValue("Soup");
    expect(writes).toBe(1);
});

for (const failure of ["conflict", "lost response", "invalid response", "unrecognized rejection"]) {
    test(`a favorite ${failure} preserves the display and requires reload before another toggle`, async ({ page }) => {
        let serverFavorite = false;
        let toggles = 0;
        await page.route("**/api/favorites", (route) => {
            if (route.request().method() === "GET") return route.fulfill({ json: { favoriteRecipeSlugs: serverFavorite ? ["rice"] : [] } });
            toggles++;
            serverFavorite = true;
            if (failure === "lost response") return route.abort("failed");
            if (failure === "invalid response") return route.fulfill({ json: { favoriteRecipeSlugs: "invalid" } });
            if (failure === "unrecognized rejection") return route.fulfill({ status: 400, json: { error: "unrecognized" } });
            return route.fulfill({ status: 409, json: { code: "FAVORITE_CONFLICT", error: "ignored" } });
        });
        await page.goto("/recipes/rice");
        const favorite = page.getByRole("button", { name: "Favorite recipe", exact: true });
        await expect(favorite).toBeEnabled();
        await expect(favorite).toHaveAttribute("aria-pressed", "false");
        await favorite.click();
        await expect(page.getByRole("heading", { name: "Favorites need attention" })).toBeVisible();
        await expect(favorite).toBeDisabled();
        await expect(favorite).toHaveAttribute("aria-pressed", "false");
        await expect(page.getByText(/Reload to confirm the current favorite state/)).toBeVisible();
        expect(toggles).toBe(1);
        await page.screenshot({ path: test.info().outputPath("favorite-reload.png"), fullPage: true });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.getByRole("button", { name: "Reload favorites" }).click();
        await expect(favorite).toBeEnabled();
        await expect(favorite).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByRole("heading", { name: "Favorites need attention" })).toHaveCount(0);
        expect(toggles).toBe(1);
    });
}

test("a rejected favorite input remains retryable without claiming the toggle succeeded", async ({ page }) => {
    let reject = true;
    await page.route("**/api/favorites", (route) => {
        if (route.request().method() === "GET") return route.fulfill({ json: { favoriteRecipeSlugs: [] } });
        return route.fulfill(reject ? { status: 400, json: { code: "VALIDATION_ERROR", error: "Recipe slug is required" } } : { json: { favoriteRecipeSlugs: ["rice"] } });
    });
    await page.goto("/recipes/rice");
    const favorite = page.getByRole("button", { name: "Favorite recipe", exact: true });
    await expect(favorite).toBeEnabled();
    await favorite.click();
    await expect(page.getByRole("main").getByText("Recipe slug is required", { exact: true })).toBeVisible();
    await expect(favorite).toHaveAttribute("aria-pressed", "false");
    await expect(favorite).toBeEnabled();
    reject = false;
    await favorite.click();
    await expect(favorite).toHaveAttribute("aria-pressed", "true");
});

test("an import conflict preserves the untouched local source for review and retry", async ({ page }) => {
    const local = JSON.stringify([{ slug: "local-rice", title: "Original", timeCategory: "fast", structuredIngredients: [{ amount: "1", unit: "cup", name: "rice" }] }]);
    await page.addInitScript((local) => localStorage.setItem("saved-recipes", local), local);
    await page.route("**/api/recipes/import", (route) => route.fulfill({ status: 409, json: { code: "IMPORT_CONFLICT", error: "ignored" } }));
    await page.goto("/");
    await page.getByRole("button", { name: "Import Local Recipes" }).click();
    await expect(page.getByRole("main").getByText(/Recipes changed during import/)).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("saved-recipes"))).toBe(local);
    expect(await page.evaluate(() => localStorage.getItem("recipe-vault:legacy-recovery:v1"))).toBeNull();
});
