import { beforeEach, expect, it, vi } from "vitest";
import { IMPORT_ENTRY_LIMIT, IMPORT_REQUEST_BYTES, WRITE_REQUEST_BYTES } from "@/lib/requestLimits";

const prisma = vi.hoisted(() => ({
    recipe: { create: vi.fn(), update: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
    favoriteRecipe: { findMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ default: prisma }));
import { POST as create } from "@/app/api/recipes/route";
import { PUT as update } from "@/app/api/recipes/[slug]/route";
import { POST as importRecipes } from "@/app/api/recipes/import/route";
import { POST as toggleFavorite } from "@/app/api/favorites/route";
import { POST as importFavorites } from "@/app/api/favorites/import/route";

beforeEach(() => {
    vi.resetAllMocks();
    prisma.$transaction.mockImplementation((callback) => callback(prisma));
    prisma.recipe.findMany.mockResolvedValue([]);
    prisma.recipe.create.mockImplementation(async ({ data }) => data);
    prisma.favoriteRecipe.findMany.mockResolvedValue([]);
});

const request = (body: string) => new Request("http://localhost/api", { method: "POST", body });
const recipe = { slug: "rice", title: "Rice", timeCategory: "fast", structuredIngredients: [{ amount: 1, unit: "cup", name: "rice" }] };

it.each([
    ["create", create, WRITE_REQUEST_BYTES, "REQUEST_TOO_LARGE"],
    ["update", (input: Request) => update(input, { params: Promise.resolve({ slug: "rice" }) }), WRITE_REQUEST_BYTES, "REQUEST_TOO_LARGE"],
    ["favorite toggle", toggleFavorite, WRITE_REQUEST_BYTES, "REQUEST_TOO_LARGE"],
    ["recipe import", importRecipes, IMPORT_REQUEST_BYTES, "IMPORT_TOO_LARGE"],
    ["favorite import", importFavorites, IMPORT_REQUEST_BYTES, "IMPORT_TOO_LARGE"],
] as const)("rejects an oversized %s body before database access", async (_, operation, limit, code) => {
    const response = await operation(request(" ".repeat(limit + 1)));
    expect(response.status).toBe(413);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ code });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.recipe.findUnique).not.toHaveBeenCalled();
    expect(prisma.recipe.create).not.toHaveBeenCalled();
    expect(prisma.recipe.update).not.toHaveBeenCalled();
});

it.each([
    ["recipe", importRecipes, "recipes", recipe],
    ["favorite", importFavorites, "recipeSlugs", "rice"],
] as const)("limits %s imports before deduplication and allows the exact entry limit", async (_, operation, field, entry) => {
    const oversized = await operation(request(JSON.stringify({ [field]: Array(IMPORT_ENTRY_LIMIT + 1).fill(entry) })));
    expect(oversized.status).toBe(413);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    const accepted = await operation(request(JSON.stringify({ [field]: Array(IMPORT_ENTRY_LIMIT).fill(entry) })));
    expect(accepted.status).toBe(200);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
});
