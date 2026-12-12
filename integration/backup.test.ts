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
