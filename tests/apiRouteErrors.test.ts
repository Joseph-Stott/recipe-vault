import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/lib/generated/prisma/client";
import { API_ERRORS } from "@/lib/apiErrors";

const models = vi.hoisted(() => ({
    recipe: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    favoriteRecipe: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), delete: vi.fn(), createMany: vi.fn() },
}));
const prisma = vi.hoisted(() => ({ ...models, $transaction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ default: prisma }));
import { GET as recipes, POST as create } from "@/app/api/recipes/route";
import { PUT as update, DELETE as remove } from "@/app/api/recipes/[slug]/route";
import { POST as importRecipes } from "@/app/api/recipes/import/route";
import { GET as exportRecipes } from "@/app/api/recipes/export/route";
import { GET as favorites, POST as toggleFavorite } from "@/app/api/favorites/route";
import { POST as importFavorites } from "@/app/api/favorites/import/route";

const recipe = { slug: "rice", title: "Rice", timeCategory: "fast", structuredIngredients: [{ amount: 1, unit: "cup", name: "rice" }] };
const request = (body: unknown) => new Request("http://localhost/api", { method: "POST", body: JSON.stringify(body) });
const context = () => ({ params: Promise.resolve({ slug: "rice" }) });
const known = (code: string) => new Prisma.PrismaClientKnownRequestError("private query and connection details", { code, clientVersion: "7.10.1" });
const routes = [
    { name: "recipe list", call: () => recipes(), fail: models.recipe.findMany },
    { name: "recipe create", call: () => create(request(recipe)), fail: models.recipe.create },
    { name: "recipe update", call: () => update(request(recipe), context()), fail: models.recipe.update },
    { name: "recipe delete", call: () => remove(request({}), context()), fail: models.recipe.delete },
    { name: "recipe import", call: () => importRecipes(request({ recipes: [recipe] })), fail: models.recipe.create },
    { name: "recipe export", call: () => exportRecipes(), fail: models.recipe.findMany },
    { name: "favorite list", call: () => favorites(), fail: models.favoriteRecipe.findMany },
    { name: "favorite toggle", call: () => toggleFavorite(request({ recipeSlug: "rice" })), fail: models.favoriteRecipe.create },
    { name: "favorite import", call: () => importFavorites(request({ recipeSlugs: ["rice"] })), fail: models.favoriteRecipe.createMany },
];

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    prisma.$transaction.mockImplementation((callback) => callback(models));
    models.recipe.findUnique.mockResolvedValue({ slug: "rice", id: 1 });
    models.recipe.findMany.mockResolvedValue([]);
    models.recipe.create.mockResolvedValue(recipe);
    models.favoriteRecipe.findUnique.mockResolvedValue(null);
    models.favoriteRecipe.findMany.mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

describe.each(routes)("$name failure responses", ({ name, call, fail }) => {
    it.each([
        [new Error("private query and connection details"), "INTERNAL_ERROR"],
        [known("P1001"), "DATABASE_UNAVAILABLE"],
        [new Prisma.PrismaClientInitializationError("private credentials", "7.10.1", "P1000"), "DATABASE_UNAVAILABLE"],
    ] as const)("returns safe JSON for %s", async (error, code) => {
        if (name === "favorite import") models.recipe.findMany.mockResolvedValue([{ slug: "rice" }]);
        fail.mockRejectedValueOnce(error);
        const response = await call();
        expect(response.status).toBe(API_ERRORS[code].status);
        expect(response.headers.get("Content-Type")).toContain("application/json");
        expect(response.headers.get("Cache-Control")).toBe("no-store");
        expect(response.headers.has("Content-Disposition")).toBe(false);
        expect(await response.json()).toEqual({ code, error: API_ERRORS[code].message });
        expect(console.error).toHaveBeenCalled();
    });
});

it.each(["update", "delete"])("handles a recipe disappearing between lookup and %s", async (action) => {
    const operation = action === "update" ? models.recipe.update : models.recipe.delete;
    operation.mockRejectedValueOnce(known("P2025"));
    const response = await (action === "update" ? update(request(recipe), context()) : remove(request({}), context()));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ code: "RECIPE_NOT_FOUND", error: "Recipe not found" });
});

it("reports a duplicate recipe-import race without a partial success acknowledgement or automatic retry", async () => {
    models.recipe.create.mockRejectedValueOnce(known("P2002"));
    const response = await importRecipes(request({ recipes: [recipe] }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: "IMPORT_CONFLICT", error: API_ERRORS.IMPORT_CONFLICT.message });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
});

it.each(["P2002", "P2025", "P2034", "P2003"])("handles a favorite race (%s) without replaying the toggle", async (code) => {
    models.favoriteRecipe.create.mockRejectedValueOnce(known(code));
    const response = await toggleFavorite(request({ recipeSlug: "rice" }));
    const expected = code === "P2003" ? "RECIPE_NOT_FOUND" : "FAVORITE_CONFLICT";
    expect(response.status).toBe(API_ERRORS[expected].status);
    expect(await response.json()).toEqual({ code: expected, error: API_ERRORS[expected].message });
    expect(models.favoriteRecipe.create).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
});

it.each(["toggle", "import"])("keeps the favorite %s write and confirmation read inside the same transaction", async (action) => {
    models.recipe.findMany.mockResolvedValue([{ slug: "rice" }]);
    models.favoriteRecipe.findMany.mockRejectedValueOnce(new Error("read failed"));
    let transactionRejected = false;
    prisma.$transaction.mockImplementation(async (callback) => {
        try { return await callback(models); } catch (error) {
            transactionRejected = true;
            throw error;
        }
    });
    const response = await (action === "toggle" ? toggleFavorite(request({ recipeSlug: "rice" })) : importFavorites(request({ recipeSlugs: ["rice"] })));
    expect(response.status).toBe(500);
    expect(transactionRejected).toBe(true);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
});

it.each(["P2003", "P2034"])("reports a favorite-import conflict (%s) without acknowledging imported slugs", async (code) => {
    models.recipe.findMany.mockResolvedValue([{ slug: "rice" }]);
    models.favoriteRecipe.createMany.mockRejectedValueOnce(known(code));
    const response = await importFavorites(request({ recipeSlugs: ["rice"] }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: "IMPORT_CONFLICT", error: API_ERRORS.IMPORT_CONFLICT.message });
});

it("returns a conflict for a transaction deadlock without leaking details", async () => {
    prisma.$transaction.mockRejectedValueOnce(known("P2034"));
    const response = await importRecipes(request({ recipes: [recipe] }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: "WRITE_CONFLICT", error: API_ERRORS.WRITE_CONFLICT.message });
});

it("does not mistake an arbitrary object with a database-like code for a known error", async () => {
    models.recipe.create.mockRejectedValueOnce({ code: "P2002", message: "private" });
    const response = await create(request(recipe));
    expect(response.status).toBe(500);
    expect((await response.json()).code).toBe("INTERNAL_ERROR");
});
