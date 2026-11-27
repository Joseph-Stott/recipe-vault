import { beforeEach, describe, expect, it, vi } from "vitest";

const tx = vi.hoisted(() => ({
    recipe: { findMany: vi.fn() },
    favoriteRecipe: { findMany: vi.fn(), createMany: vi.fn() },
}));
const prisma = vi.hoisted(() => ({ $transaction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ default: prisma }));
import { POST } from "@/app/api/favorites/import/route";

const request = (body: unknown) => new Request("http://localhost/api/favorites/import", { method: "POST", body: JSON.stringify(body) });

describe("POST /api/favorites/import", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        prisma.$transaction.mockImplementation((callback) => callback(tx));
        tx.recipe.findMany.mockResolvedValue([]);
        tx.favoriteRecipe.findMany.mockResolvedValue([]);
    });

    it.each(["", "{broken", '{"recipeSlugs":}'])("rejects malformed JSON before database access: %j", async (body) => {
        const response = await POST(new Request("http://localhost/api/favorites/import", { method: "POST", body }));
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ code: "INVALID_JSON", error: "Request body must be valid JSON" });
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it.each([{}, null, [], 1, true, "rice", { recipeSlugs: null }, { recipeSlugs: "rice" }, { recipeSlugs: {} }])(
        "rejects invalid envelopes before database access: %j", async (body) => {
            const response = await POST(request(body));
            expect(response.status).toBe(400);
            expect(await response.json()).toEqual({ code: "VALIDATION_ERROR", error: "Favorite recipe slugs are required" });
            expect(prisma.$transaction).not.toHaveBeenCalled();
        },
    );

    it("imports only existing recipes and tolerates favorites already created by another request", async () => {
        tx.recipe.findMany.mockResolvedValue([{ slug: "rice" }, { slug: "soup" }]);
        tx.favoriteRecipe.findMany.mockResolvedValue([{ recipeSlug: "soup" }, { recipeSlug: "rice" }]);
        const response = await POST(request({ recipeSlugs: [" rice ", "missing", "soup", "rice", "", null] }));
        expect(response.status).toBe(200);
        expect(tx.recipe.findMany).toHaveBeenCalledWith({ where: { slug: { in: ["rice", "missing", "soup"] } }, select: { slug: true } });
        expect(tx.favoriteRecipe.createMany).toHaveBeenCalledWith({ data: [{ recipeSlug: "rice" }, { recipeSlug: "soup" }], skipDuplicates: true });
        expect(tx.favoriteRecipe.findMany).toHaveBeenCalledWith({ orderBy: { id: "asc" }, select: { recipeSlug: true } });
        expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
        expect(await response.json()).toEqual({ favoriteRecipeSlugs: ["soup", "rice"] });
    });

    it("does not write when no requested recipe exists", async () => {
        const response = await POST(request({ recipeSlugs: ["missing", null] }));
        expect(response.status).toBe(200);
        expect(tx.favoriteRecipe.createMany).not.toHaveBeenCalled();
        expect(await response.json()).toEqual({ favoriteRecipeSlugs: [] });
    });
});
