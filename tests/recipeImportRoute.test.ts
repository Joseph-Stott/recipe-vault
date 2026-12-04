import { beforeEach, describe, expect, it, vi } from "vitest";

const tx = vi.hoisted(() => ({
    recipe: {
        findMany: vi.fn(),
        create: vi.fn(),
    },
}));

const prisma = vi.hoisted(() => ({
    $transaction: vi.fn((callback) => callback(tx)),
}));

vi.mock("@/lib/prisma", () => ({
    default: prisma,
}));

import { POST } from "@/app/api/recipes/import/route";

function createImportRequest(body: unknown) {
    return new Request(
        "http://localhost:3000/api/recipes/import",
        {
            method: "POST",
            body: JSON.stringify(body),
        }
    );
}

describe("POST /api/recipes/import", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each(["", "{broken", '{"recipes":}'])(
        "returns 400 for malformed JSON: %j", async (body) => {
            const response = await POST(new Request("http://localhost:3000/api/recipes/import", {
                method: "POST",
                body,
            }));
            expect(response.status).toBe(400);
            expect(await response.json()).toMatchObject({ error: "Request body must be valid JSON" });
            expect(prisma.$transaction).not.toHaveBeenCalled();
        }
    );

    it.each([null, [], "recipes", 1, true, { recipes: null }, { recipes: {} }])(
        "rejects invalid request envelopes without starting a transaction: %j", async (body) => {
            const response = await POST(createImportRequest(body));
            expect(response.status).toBe(400);
            expect(await response.json()).toMatchObject({ error: "Recipes are required" });
            expect(prisma.$transaction).not.toHaveBeenCalled();
        }
    );

    it("returns 400 when recipes are missing", async () => {
        const response = await POST(createImportRequest({}));

        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({
            error: "Recipes are required",
        });
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("returns 400 for invalid recipe data", async () => {
        const response = await POST(
            createImportRequest({
                recipes: [
                    {
                        slug: "bad-recipe",
                        title: "",
                        timeCategory: "medium",
                        structuredIngredients: [],
                    },
                ],
            })
        );

        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({
            error:
                'Import stopped at entry 1: Recipe title is required. No recipes were imported.',
        });
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("ignores malformed entries without slugs", async () => {
        tx.recipe.findMany.mockResolvedValue([]);

        const response = await POST(
            createImportRequest({
                recipes: [
                    null,
                    {
                        title: "Missing Slug",
                        timeCategory: "medium",
                        structuredIngredients: [
                            {
                                amount: 1,
                                unit: "cup",
                                name: "rice",
                            },
                        ],
                    },
                ],
            })
        );

        expect(response.status).toBe(200);
        expect(tx.recipe.findMany).toHaveBeenCalledWith({
            where: {
                slug: {
                    in: [],
                },
            },
            select: {
                slug: true,
            },
        });
        expect(tx.recipe.create).not.toHaveBeenCalled();
        expect(await response.json()).toEqual({
            totalCount: 2,
            importedCount: 0,
            skippedCount: 0,
            duplicateCount: 0,
            rejectedCount: 2,
            recipes: [],
        });
    });

    it("imports recipes that are not already in the database", async () => {
        tx.recipe.findMany.mockResolvedValue([
            {
                slug: "already-imported",
            },
        ]);
        tx.recipe.create.mockResolvedValue({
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
        });

        const response = await POST(
            createImportRequest({
                recipes: [
                    {
                        slug: "already-imported",
                        title: "Already Imported",
                        timeCategory: "fast",
                        structuredIngredients: [
                            {
                                amount: 1,
                                unit: "cup",
                                name: "beans",
                            },
                        ],
                    },
                    {
                        slug: "chicken-rice",
                        title: " Chicken Rice ",
                        timeCategory: "medium",
                        structuredIngredients: [
                            {
                                amount: 2,
                                unit: " cups ",
                                name: " rice ",
                            },
                        ],
                        cookInstructions: ["Cook rice"],
                    },
                ],
            })
        );

        expect(response.status).toBe(200);
        expect(tx.recipe.findMany).toHaveBeenCalledWith({
            where: {
                slug: {
                    in: [
                        "already-imported",
                        "chicken-rice",
                    ],
                },
            },
            select: {
                slug: true,
            },
        });
        expect(tx.recipe.create).toHaveBeenCalledTimes(1);
        expect(tx.recipe.create).toHaveBeenCalledWith({
            data: {
                slug: "chicken-rice",
                title: "Chicken Rice",
                timeCategory: "medium",
                cookBook: null,
                pageNumber: null,
                cookInstructions: ["Cook rice"],
                ingredients: {
                    create: [
                        {
                            amount: 2,
                            unit: "cups",
                            name: "rice",
                        },
                    ],
                },
            },
            include: {
                ingredients: true,
            },
        });
        expect(await response.json()).toEqual({
            totalCount: 2,
            importedCount: 1,
            skippedCount: 1,
            duplicateCount: 0,
            rejectedCount: 0,
            recipes: [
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
            ],
        });
    });
});

const validRecipe = { slug: "rice", title: "Rice", timeCategory: "fast", structuredIngredients: [{ amount: 1, unit: "cup", name: "rice" }] };

it("accounts for every entry while preserving database priority and the last duplicate", async () => {
    vi.clearAllMocks();
    tx.recipe.findMany.mockResolvedValue([{ slug: "existing" }]);
    tx.recipe.create.mockImplementation(async ({ data }) => data);
    const response = await POST(createImportRequest({ recipes: [
        validRecipe, null, { ...validRecipe, slug: "existing" },
        { ...validRecipe, title: "Latest rice" }, { ...validRecipe, slug: "" },
        { ...validRecipe, slug: "existing", title: "Never overwrite the database" },
    ] }));
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result).toMatchObject({ totalCount: 6, importedCount: 1, skippedCount: 1, duplicateCount: 2, rejectedCount: 2 });
    expect(result.totalCount).toBe(result.importedCount + result.skippedCount + result.duplicateCount + result.rejectedCount);
    expect(tx.recipe.create).toHaveBeenCalledTimes(1);
    expect(tx.recipe.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ title: "Latest rice", slug: "rice" }) }));
});

it("reports an invalid entry position and never starts a partially valid import", async () => {
    vi.clearAllMocks();
    const response = await POST(createImportRequest({ recipes: [null, validRecipe, { ...validRecipe, title: "" }] }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "Import stopped at entry 3: Recipe title is required. No recipes were imported." });
    expect(prisma.$transaction).not.toHaveBeenCalled();
});

it("accounts for an empty import", async () => {
    vi.clearAllMocks();
    tx.recipe.findMany.mockResolvedValue([]);
    const response = await POST(createImportRequest({ recipes: [] }));
    expect(await response.json()).toEqual({ totalCount: 0, importedCount: 0, skippedCount: 0, duplicateCount: 0, rejectedCount: 0, recipes: [] });
    expect(tx.recipe.create).not.toHaveBeenCalled();
});
