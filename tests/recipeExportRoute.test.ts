import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tx = vi.hoisted(() => ({
    recipe: {
        findMany: vi.fn(),
    },
    favoriteRecipe: {
        findMany: vi.fn(),
    },
}));
const prisma = vi.hoisted(() => ({ $transaction: vi.fn() }));

vi.mock("@/lib/prisma", () => ({
    default: prisma,
}));

import { GET } from "@/app/api/recipes/export/route";
import { validateRecipeBackup } from "@/lib/recipeBackupValidation";

describe("GET /api/recipes/export", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        prisma.$transaction.mockImplementation((callback) => callback(tx));
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-09-11T12:34:56.000Z"));
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("exports recipes and favorite slugs as a portable backup", async () => {
        tx.recipe.findMany.mockResolvedValue([
            {
                id: 12,
                slug: "chicken-rice",
                title: "Chicken Rice",
                timeCategory: "medium",
                cookBook: null,
                pageNumber: null,
                cookInstructions: ["Cook rice"],
                ingredients: [
                    {
                        id: 34,
                        amount: "2",
                        unit: "cups",
                        name: "rice",
                        recipeId: 12,
                    },
                ],
            },
        ]);
        tx.favoriteRecipe.findMany.mockResolvedValue([
            {
                recipeSlug: "chicken-rice",
            },
        ]);

        const response = await GET();

        expect(response.status).toBe(200);
        expect(prisma.$transaction).toHaveBeenCalledExactlyOnceWith(expect.any(Function), { isolationLevel: "RepeatableRead" });
        expect(tx.recipe.findMany).toHaveBeenCalledWith({
            orderBy: [{ title: "asc" }, { slug: "asc" }],
            include: {
                ingredients: { orderBy: { id: "asc" } },
            },
        });
        expect(tx.favoriteRecipe.findMany).toHaveBeenCalledWith({
            orderBy: {
                id: "asc",
            },
            select: {
                recipeSlug: true,
            },
        });
        expect(response.headers.get("Content-Disposition")).toBe(
            'attachment; filename="recipe-vault-backup-2026-09-11.json"'
        );
        expect(response.headers.get("Cache-Control")).toBe("no-store");
        const backup = await response.json();
        expect(validateRecipeBackup(backup)).toMatchObject({ valid: true, legacy: false });
        expect(backup).toEqual({
            app: "recipe-vault",
            formatVersion: 1,
            exportedAt: "2026-09-11T12:34:56.000Z",
            recipeCount: 1,
            favoriteRecipeSlugs: ["chicken-rice"],
            recipes: [
                {
                    slug: "chicken-rice",
                    title: "Chicken Rice",
                    timeCategory: "medium",
                    structuredIngredients: [
                        {
                            amount: 2,
                            unit: "cups",
                            name: "rice",
                        },
                    ],
                    cookInstructions: ["Cook rice"],
                    cookBook: undefined,
                    pageNumber: undefined,
                },
            ],
        });
    });

    it("does not return a partial download if the second snapshot read fails", async () => {
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        tx.recipe.findMany.mockResolvedValue([]);
        tx.favoriteRecipe.findMany.mockRejectedValue(new Error("private database detail"));
        let rejected = false;
        prisma.$transaction.mockImplementation(async (callback) => {
            try { return await callback(tx); }
            catch (error) { rejected = true; throw error; }
        });
        const response = await GET();
        expect(rejected).toBe(true);
        expect(response.status).toBe(500);
        expect(response.headers.has("Content-Disposition")).toBe(false);
        expect(await response.json()).toEqual({ code: "INTERNAL_ERROR", error: "The request could not be completed. Please try again later." });
    });

    it("does not create an attachment if the transaction cannot finish", async () => {
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        tx.recipe.findMany.mockResolvedValue([]);
        tx.favoriteRecipe.findMany.mockResolvedValue([]);
        prisma.$transaction.mockImplementation(async (callback) => {
            await callback(tx);
            throw new Error("commit connection lost");
        });
        const response = await GET();
        expect(response.status).toBe(500);
        expect(response.headers.has("Content-Disposition")).toBe(false);
    });

    it("uses the export timestamp for the filename even across midnight", async () => {
        tx.recipe.findMany.mockResolvedValue([]);
        tx.favoriteRecipe.findMany.mockResolvedValue([]);
        vi.spyOn(Date.prototype, "toISOString")
            .mockReturnValueOnce("2026-12-10T23:59:59.999Z")
            .mockReturnValue("2026-12-11T00:00:00.001Z");
        const response = await GET();
        const backup = await response.json();
        expect(backup.exportedAt).toBe("2026-12-10T23:59:59.999Z");
        expect(response.headers.get("Content-Disposition")).toBe(`attachment; filename="recipe-vault-backup-${backup.exportedAt.slice(0, 10)}.json"`);
    });
});
