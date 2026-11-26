import { expect, test, type Page } from "@playwright/test";

const key = "recipe-vault:grocery:v1";
const rice = { amount: 1, unit: "cup", name: "rice" };
const milk = { amount: 2, unit: "cups", name: "milk" };
const recipes = [
    { slug: "rice", title: "Rice", timeCategory: "fast", cookBook: null, pageNumber: null, cookInstructions: ["Cook rice"], ingredients: [rice] },
    { slug: "dinner", title: "Dinner", timeCategory: "medium", cookBook: null, pageNumber: null, cookInstructions: ["Cook dinner"], ingredients: [rice, milk] },
];

test.beforeEach(async ({ context, page }) => {
    await context.route("**/api/**", (route) => route.abort());
    await context.route("**/api/recipes", (route) => route.fulfill({ json: recipes }));
    await context.route("**/api/favorites", (route) => route.fulfill({ json: { favoriteRecipeSlugs: [] } }));
    page.on("dialog", (dialog) => dialog.accept());
    await page.addInitScript((key) => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (name, value) {
            if (name === key && document.documentElement?.dataset.blockGroceryWrites === "yes") {
                throw new DOMException("Full", "QuotaExceededError");
            }
            set.call(this, name, value);
        };
    }, key);
});

async function blockWrites(page: Page, blocked: boolean) {
    await page.evaluate((blocked) => { document.documentElement.dataset.blockGroceryWrites = blocked ? "yes" : "no"; }, blocked);
}

async function readState(page: Page) {
    return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), key);
}

async function seedCurrent(page: Page) {
    await page.addInitScript(({ key, rice, milk }) => {
        if (sessionStorage.getItem("grocery-fixture")) return;
        localStorage.setItem(key, JSON.stringify({ version: 1, recipeSlugs: ["rice", "dinner"], items: [
            { ...rice, id: "rice-1", checked: false, sourceRecipeSlug: "rice" },
            { ...rice, id: "rice-2", checked: false, sourceRecipeSlug: "dinner" },
            { ...milk, id: "milk", checked: false, sourceRecipeSlug: "dinner" },
        ] }));
        sessionStorage.setItem("grocery-fixture", "yes");
    }, { key, rice, milk });
}

async function seedLegacy(page: Page) {
    await page.addInitScript((rice) => {
        if (sessionStorage.getItem("grocery-fixture")) return;
        localStorage.setItem("grocery-list", JSON.stringify([{ ...rice, checked: true }]));
        localStorage.setItem("grocery-recipe-slugs", '["rice"]');
        sessionStorage.setItem("grocery-fixture", "yes");
    }, rice);
}

test("failed add stays on the recipe and retry saves items and selection together", async ({ page }) => {
    await page.goto("/recipes/rice");
    await expect(page.getByRole("button", { name: "Add to Grocery List", exact: true })).toBeVisible();
    await blockWrites(page, true);
    await page.getByRole("button", { name: "Add to Grocery List", exact: true }).click();
    await expect(page).toHaveURL("/recipes/rice");
    await expect(page.getByRole("main").getByRole("alert")).toContainText("browser storage is full");
    expect(await readState(page)).toBeNull();
    const alertBox = await page.getByRole("main").getByRole("alert").boundingBox();
    const addBox = await page.getByRole("button", { name: "Add to Grocery List", exact: true }).boundingBox();
    expect(alertBox!.y).toBeGreaterThanOrEqual(addBox!.y + addBox!.height);
    await page.screenshot({ path: test.info().outputPath("grocery-save-error.png"), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await blockWrites(page, false);
    await page.getByRole("button", { name: "Add to Grocery List", exact: true }).click();
    await expect(page).toHaveURL("/");
    expect(await readState(page)).toMatchObject({ recipeSlugs: ["rice"], items: [{ ...rice, checked: false }] });
    await page.reload();
    await expect(page.getByRole("heading", { name: /Recipes in Grocery List \(1\)/ })).toBeVisible();
    await page.goto("/recipes/rice");
    await expect(page.getByRole("button", { name: "Remove from Grocery List", exact: true })).toBeVisible();
});

for (const route of ["/", "/recipes/rice"]) {
    test(`failed removal on ${route} retains the recipe and ingredients until retry`, async ({ page }) => {
        await seedCurrent(page);
        await page.goto(route);
        const remove = page.getByRole("button", { name: /^Remove from grocery list$/i }).first();
        await expect(remove).toBeVisible();
        const original = await readState(page);
        await blockWrites(page, true);
        await remove.click();
        await expect(page.getByRole("main").getByRole("alert")).toContainText("was not saved");
        await expect(page).toHaveURL(route);
        expect(await readState(page)).toEqual(original);
        await blockWrites(page, false);
        await remove.click();
        await expect(page).toHaveURL("/");
        await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
        await expect(page.getByRole("heading", { name: /Recipes in Grocery List \(1\)/ })).toBeVisible();
        expect((await readState(page)).recipeSlugs).toHaveLength(1);
    });
}

test("failed checkbox and purchased-item saves stay truthful and can be retried", async ({ page }) => {
    await seedCurrent(page);
    await page.goto("/grocery-list");
    const row = page.getByRole("checkbox", { name: "2 cups rice", exact: true });
    await expect(row).not.toBeChecked();
    const original = await readState(page);
    await blockWrites(page, true);
    await row.click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("was not saved");
    await expect(row).not.toBeChecked();
    expect(await readState(page)).toEqual(original);
    await blockWrites(page, false);
    await row.check();
    await expect(row).toBeChecked();
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
    const checked = await readState(page);
    expect(checked.items.slice(0, 2).every((item: { checked: boolean }) => item.checked)).toBe(true);
    await blockWrites(page, true);
    await page.getByRole("button", { name: "Clear Purchased Items" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("was not saved");
    expect(await readState(page)).toEqual(checked);
    await expect(row).toBeChecked();
    await blockWrites(page, false);
    await page.getByRole("button", { name: "Clear Purchased Items" }).click();
    await expect(row).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: "2 cups milk" })).not.toBeChecked();
    expect((await readState(page)).recipeSlugs).toEqual(["rice", "dinner"]);
    await page.reload();
    await expect(page.getByRole("checkbox")).toHaveCount(1);
});

test("clear-all failure preserves legacy data and a successful retry stays empty after reload", async ({ page }) => {
    await seedLegacy(page);
    await page.goto("/grocery-list");
    await expect(page.getByRole("checkbox", { name: "1 cup rice" })).toBeChecked();
    const original = await page.evaluate(() => [localStorage.getItem("grocery-list"), localStorage.getItem("grocery-recipe-slugs")]);
    await blockWrites(page, true);
    await page.getByRole("button", { name: "Clear grocery list", exact: true }).click();
    await expect(page).toHaveURL("/grocery-list");
    await expect(page.getByRole("main").getByRole("alert")).toContainText("was not saved");
    await expect(page.getByRole("checkbox")).toBeChecked();
    expect(await readState(page)).toBeNull();
    await blockWrites(page, false);
    await page.getByRole("button", { name: "Clear grocery list", exact: true }).click();
    await expect(page).toHaveURL("/");
    expect(await readState(page)).toEqual({ version: 1, items: [], recipeSlugs: [] });
    expect(await page.evaluate(() => [localStorage.getItem("grocery-list"), localStorage.getItem("grocery-recipe-slugs")])).toEqual(original);
    await page.reload();
    await expect(page.getByRole("heading", { name: /Recipes in Grocery List \(0\)/ })).toBeVisible();
    await page.goto("/grocery-list");
    await expect(page.getByText("Your grocery list is empty")).toBeVisible();
});

test("other open tabs observe successful grocery changes without reload", async ({ page, context }) => {
    await page.goto("/recipes/rice");
    const other = await context.newPage();
    await other.goto("/");
    await expect(other.getByRole("heading", { name: /Recipes in Grocery List \(0\)/ })).toBeVisible();
    await page.getByRole("button", { name: "Add to Grocery List", exact: true }).click();
    await expect(other.getByRole("heading", { name: /Recipes in Grocery List \(1\)/ })).toBeVisible();
    await other.goto("/grocery-list");
    await page.goto("/grocery-list");
    await page.getByRole("checkbox", { name: "1 cup rice" }).check();
    await expect(other.getByRole("checkbox", { name: "1 cup rice" })).toBeChecked();
    await blockWrites(page, true);
    await page.getByRole("button", { name: "Clear grocery list", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("was not saved");
    await expect(other.getByRole("checkbox")).toBeChecked();
    await blockWrites(page, false);
    await page.getByRole("button", { name: "Clear grocery list", exact: true }).click();
    await expect(other.getByText("Your grocery list is empty")).toBeVisible();
    await other.close();
});

test("editing a recipe preserves its grocery snapshot and removing it keeps the other recipe's ingredients", async ({ page }) => {
    let currentRice = { ...recipes[0] };
    await page.route("**/api/recipes", (route) => route.fulfill({ json: [currentRice, recipes[1]] }));
    await page.route("**/api/recipes/rice", async (route) => {
        const draft = route.request().postDataJSON();
        currentRice = { ...currentRice, ingredients: draft.structuredIngredients };
        await route.fulfill({ json: currentRice });
    });
    await page.goto("/recipes/dinner");
    await page.getByRole("button", { name: "Add to Grocery List", exact: true }).click();
    await expect(page).toHaveURL("/");
    await page.goto("/recipes/rice");
    await page.getByRole("button", { name: "Add to Grocery List", exact: true }).click();
    await expect(page).toHaveURL("/");
    const original = await readState(page);
    await page.goto("/edit-recipe/rice");
    await page.getByPlaceholder("Amt", { exact: true }).fill("4");
    await page.getByPlaceholder("Ingredient", { exact: true }).fill("oats");
    await page.getByRole("button", { name: "Update Recipe", exact: true }).click();
    await expect(page).toHaveURL("/");
    expect(currentRice.ingredients).toEqual([{ amount: 4, unit: "cup", name: "oats" }]);
    expect(await readState(page)).toEqual(original);
    await page.goto("/grocery-list");
    await expect(page.getByRole("checkbox", { name: "2 cups rice" })).toBeVisible();
    await page.goto("/recipes/rice");
    await expect(page.getByText(/Recipe edits do not change items/)).toBeVisible();
    await page.getByRole("button", { name: "Remove from Grocery List", exact: true }).click();
    await expect(page).toHaveURL("/");
    expect((await readState(page)).items).toEqual(original.items.filter((item: { sourceRecipeSlug: string }) => item.sourceRecipeSlug === "dinner"));
    await page.goto("/recipes/rice");
    await page.getByRole("button", { name: "Add to Grocery List", exact: true }).click();
    await expect(page).toHaveURL("/");
    await page.goto("/grocery-list");
    await expect(page.getByRole("checkbox", { name: "4 cups oats" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "1 cup rice" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "2 cups milk" })).toBeVisible();
});

test("older ingredients stay visible after recipe removal until explicitly cleared", async ({ page }) => {
    await seedLegacy(page);
    await page.goto("/");
    await expect(page.getByText(/Some older grocery items have no recipe link/)).toBeVisible();
    await page.getByRole("button", { name: "Remove from grocery list", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Recipes in Grocery List \(0\)/ })).toBeVisible();
    expect((await readState(page)).items).toMatchObject([{ ...rice, checked: true }]);
    await page.goto("/recipes/rice");
    await expect(page.getByText(/Removing a recipe keeps those items/)).toBeVisible();
    await page.getByRole("button", { name: "Add to Grocery List", exact: true }).click();
    await expect(page).toHaveURL("/");
    expect((await readState(page)).items).toHaveLength(2);
    await page.getByRole("button", { name: "Remove from grocery list", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Recipes in Grocery List \(0\)/ })).toBeVisible();
    expect((await readState(page)).items).toMatchObject([{ ...rice, checked: true }]);
    await page.goto("/grocery-list");
    await expect(page.getByRole("checkbox", { name: "1 cup rice" })).toBeChecked();
    await page.screenshot({ path: test.info().outputPath("older-grocery-items.png"), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", { name: "Clear Purchased Items" }).click();
    await expect(page.getByText("Your grocery list is empty")).toBeVisible();
    await expect(page.getByText(/Some older grocery items/)).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Your grocery list is empty")).toBeVisible();
});

test("cancelled grocery actions do not create or change a snapshot", async ({ page }) => {
    page.removeAllListeners("dialog");
    page.on("dialog", (dialog) => dialog.dismiss());
    await page.goto("/recipes/rice");
    await page.getByRole("button", { name: "Add to Grocery List", exact: true }).click();
    expect(await readState(page)).toBeNull();
    await seedCurrent(page);
    await page.reload();
    const original = await readState(page);
    await page.getByRole("button", { name: "Remove from Grocery List", exact: true }).click();
    expect(await readState(page)).toEqual(original);
    await page.goto("/grocery-list");
    await page.getByRole("button", { name: "Clear grocery list", exact: true }).click();
    expect(await readState(page)).toEqual(original);
    await expect(page).toHaveURL("/grocery-list");
});
