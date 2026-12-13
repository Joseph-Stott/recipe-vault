import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { validateRecipeBackup } from "@/lib/recipeBackupValidation";
import { withPostgres } from "./postgres";

beforeEach(() => {
    // Fail closed if a route ever bypasses the injected test client.
    vi.stubEnv("DATABASE_URL", undefined);
});

afterEach(() => {
    vi.doUnmock("@/lib/prisma");
    vi.resetModules();
    vi.unstubAllEnvs();
});

async function exportBackup() {
    const { GET } = await import("@/app/api/recipes/export/route");
    const response = await GET();
    expect(response.status).toBe(200);
    const result = validateRecipeBackup(await response.json());
    if (!result.valid) throw new Error(result.error);
    return result.backup;
}

function post(body: unknown) {
    return new Request("http://localhost/api", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
}

it("exports the original favorite when another connection deletes its recipe between reads", async () => {
    await withPostgres(async (createDatabase) => {
        const db = createDatabase("snapshot_test");
        await db.recipe.create({ data: {
            slug: "soup", title: "Soup", timeCategory: "fast", cookInstructions: ["Simmer"],
            ingredients: { create: [{ name: "stock", amount: 1.5, unit: "cups" }] },
            favorite: { create: {} },
        } });

        // Pause the real transaction after its first query. The base client uses
        // another connection to commit the delete before the favorite query.
        let deleted = false;
        const reader = db.$extends({ query: { recipe: {
            async findMany({ args, query }) {
                const rows = await query(args);
                if (!deleted) {
                    await db.recipe.delete({ where: { slug: "soup" } });
                    deleted = true;
                }
                return rows;
            },
        } } });
        vi.doMock("@/lib/prisma", () => ({ default: reader }));
        const snapshot = await exportBackup();
        expect(deleted).toBe(true);
        expect(snapshot.recipes).toMatchObject([{
            slug: "soup", structuredIngredients: [{ name: "stock", amount: 1.5, unit: "cups" }],
        }]);
        expect(snapshot.favoriteRecipeSlugs).toEqual(["soup"]);
        expect(await exportBackup()).toMatchObject({ recipeCount: 0, recipes: [], favoriteRecipeSlugs: [] });
    });
}, 120_000);

it("reproduces a checked export in an empty database through the two import routes", async () => {
    await withPostgres(async (createDatabase) => {
        const source = createDatabase("backup_source");
        const target = createDatabase("backup_target");
        await source.recipe.create({ data: {
            slug: "rice-pudding", title: "Crème rice", timeCategory: "slow",
            cookBook: "Desserts", pageNumber: 23, cookInstructions: ["Stir", "Chill"],
            ingredients: { create: [
                { name: "milk", amount: 0.75, unit: "cup" },
                { name: "cinnamon", amount: null, unit: "" },
            ] },
            favorite: { create: {} },
        } });
        await source.recipe.create({ data: {
            slug: "bread", title: "Bread", timeCategory: "medium", cookInstructions: [],
            ingredients: { create: [{ name: "flour", amount: 2, unit: "cups" }] },
        } });
        vi.doMock("@/lib/prisma", () => ({ default: source }));
        const original = await exportBackup();
        expect(original.recipeCount).toBe(2);
        expect(original.recipes[1]).toMatchObject({
            slug: "rice-pudding", title: "Crème rice", cookBook: "Desserts", pageNumber: 23,
            cookInstructions: ["Stir", "Chill"],
            structuredIngredients: [
                { name: "milk", amount: 0.75, unit: "cup" },
                { name: "cinnamon", amount: "", unit: "" },
            ],
        });
        expect(original.favoriteRecipeSlugs).toEqual(["rice-pudding"]);

        // Reload the handlers with the second real client. The two migration
        // calls below are independent writes, only used here with a fresh target.
        vi.resetModules();
        vi.doMock("@/lib/prisma", () => ({ default: target }));
        expect(await exportBackup()).toMatchObject({ recipeCount: 0, favoriteRecipeSlugs: [] });
        const { POST: importRecipes } = await import("@/app/api/recipes/import/route");
        const { POST: importFavorites } = await import("@/app/api/favorites/import/route");
        const imported = await importRecipes(post({ recipes: original.recipes }));
        expect(imported.status).toBe(200);
        expect(await imported.json()).toMatchObject({
            importedCount: 2, skippedCount: 0, rejectedCount: 0, duplicateCount: 0,
        });
        const favorites = await importFavorites(post({ recipeSlugs: original.favoriteRecipeSlugs }));
        expect(favorites.status).toBe(200);
        const transferred = await exportBackup();
        expect(transferred).toStrictEqual({ ...original, exportedAt: transferred.exportedAt });
    });
}, 120_000);
