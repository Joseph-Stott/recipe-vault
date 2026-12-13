import { afterEach, expect, it, vi } from "vitest";
import { getRecipeBackup } from "@/lib/backupApi";

const backup = {
    app: "recipe-vault", exportedAt: "2026-11-26T12:34:56.000Z", recipeCount: 1,
    favoriteRecipeSlugs: ["rice"],
    recipes: [{ slug: "rice", title: "Crème rice", timeCategory: "fast", structuredIngredients: [{ amount: 1, unit: "cup", name: "rice" }] }],
};

afterEach(() => vi.restoreAllMocks());

it("preserves the response contents and derives a filename from the export date", async () => {
    const contents = JSON.stringify(backup, null, 2) + "\n";
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(contents, {
        headers: { "Content-Disposition": 'attachment; filename="untrusted.html"' },
    }));
    expect(await getRecipeBackup()).toEqual({ contents, filename: "recipe-vault-backup-2026-11-26.json" });
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/recipes/export", { cache: "no-store" });
});

it("allows an empty collection", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ...backup, recipeCount: 0, recipes: [], favoriteRecipeSlugs: [] }));
    expect((await getRecipeBackup()).filename).toBe("recipe-vault-backup-2026-11-26.json");
});

it.each([
    [{ recipeCount: 2 }, "Recipe count"],
    [{ recipeCount: "1" }, "Recipe count"],
    [{ recipes: [null] }, "Recipe 1"],
    [{ recipes: [{ ...backup.recipes[0], title: 42 }] }, "Recipe title is required"],
    [{ recipeCount: 2, recipes: [...backup.recipes, ...backup.recipes] }, "Recipe 2 repeats"],
    [{ favoriteRecipeSlugs: [42] }, "Favorite 1"],
    [{ favoriteRecipeSlugs: ["missing"] }, "Favorite 1"],
    [{ favoriteRecipeSlugs: ["rice", "rice"] }, "Favorite 2 repeats"],
    [{ formatVersion: 2 }, "Unsupported backup format"],
] as const)("offers the unchanged export only as a recovery copy for %j", async (changes, reason) => {
    const contents = "\uFEFF" + JSON.stringify({ ...backup, formatVersion: 1, ...changes }, null, 2) + "\n";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(contents));
    expect(await getRecipeBackup()).toEqual({
        contents, filename: "recipe-vault-recovery-2026-11-26.json", warning: expect.stringContaining(reason),
    });
});

it.each([
    "<h1>Proxy failure</h1>", "{", "null", "[]", JSON.stringify({ error: "Unavailable" }),
    JSON.stringify({ ...backup, error: "private diagnostic" }),
    JSON.stringify({ ...backup, app: "another-app" }),
    JSON.stringify({ ...backup, exportedAt: "invalid" }),
    JSON.stringify({ ...backup, exportedAt: "2026-02-30T12:34:56.000Z" }),
    JSON.stringify({ ...backup, recipeCount: undefined }),
    JSON.stringify({ ...backup, recipes: null }),
    JSON.stringify({ ...backup, favoriteRecipeSlugs: {} }),
])("rejects an invalid export envelope: %s", async (contents) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(contents));
    await expect(getRecipeBackup()).rejects.toMatchObject({ code: "INVALID_RESPONSE", status: 200, message: expect.stringContaining("No file was downloaded") });
});

it("rejects invalid UTF-8 instead of silently replacing a character in a recipe", async () => {
    const bytes = new TextEncoder().encode(JSON.stringify(backup));
    bytes[bytes.indexOf(0xc3)] = 0xff;
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(bytes));
    await expect(getRecipeBackup()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
});

it("rejects an interrupted successful response", async () => {
    const response = new Response();
    vi.spyOn(response, "arrayBuffer").mockRejectedValue(new Error("stream interrupted"));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(response);
    await expect(getRecipeBackup()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
});

it("preserves a recognized failure and does not retry automatically", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ code: "DATABASE_UNAVAILABLE", error: "private diagnostic" }, { status: 503 }));
    await expect(getRecipeBackup()).rejects.toMatchObject({ code: "DATABASE_UNAVAILABLE", status: 503, message: "The database is unavailable. Please try again later." });
    expect(fetch).toHaveBeenCalledTimes(1);
});
