import prisma from "@/lib/prisma";
import { parseImportedRecipeRequest } from "@/lib/recipeRequest";
import { Recipe } from "@/types/recipe";
import { apiErrorResponse } from "@/lib/apiErrors";
import { withDatabaseErrors } from "@/lib/databaseErrors";
import { readJsonRequest } from "@/lib/readJsonRequest";
import { IMPORT_ENTRY_LIMIT } from "@/lib/requestLimits";

export async function POST(request: Request) {
    const input = await readJsonRequest(request, "import");
    if (input.response) return input.response;
    const body = input.body;

    if (typeof body !== "object" || body === null || Array.isArray(body) ||
        !("recipes" in body) || !Array.isArray(body.recipes)) {
        return apiErrorResponse("VALIDATION_ERROR", "Recipes are required");
    }
    if (body.recipes.length > IMPORT_ENTRY_LIMIT) return apiErrorResponse("IMPORT_TOO_LARGE");

    const recipesBySlug = new Map<string, Recipe>();
    let duplicateCount = 0;
    let rejectedCount = 0;
    for (const [index, candidate] of body.recipes.entries()) {
        // Preserve the migration bridge's skip policy for records without an identity.
        if (typeof candidate !== "object" || candidate === null ||
            !("slug" in candidate) || typeof candidate.slug !== "string" || !candidate.slug.trim()) {
            rejectedCount++;
            continue;
        }
        const validation = parseImportedRecipeRequest(candidate);
        if (validation.error !== undefined) {
            return apiErrorResponse("VALIDATION_ERROR", `Import stopped at entry ${index + 1}: ${validation.error}. No recipes were imported.`);
        }
        // Preserve the existing last-entry-wins rule, but account for earlier entries.
        if (recipesBySlug.has(validation.recipe.slug)) duplicateCount++;
        recipesBySlug.set(validation.recipe.slug, validation.recipe);
    }
    const uniqueRecipes = [...recipesBySlug.values()];
    const totalCount = body.recipes.length;

    return withDatabaseErrors("import recipes", async () => {
        const createdRecipes = await prisma.$transaction(async (tx) => {
            const existingRecipes = await tx.recipe.findMany({
                where: {
                    slug: {
                        in: uniqueRecipes.map((recipe) => recipe.slug),
                    },
                },
                select: {
                    slug: true,
                },
            });

            const existingSlugs = new Set(
                existingRecipes.map((recipe) => recipe.slug)
            );

            const recipesToImport = uniqueRecipes.filter(
                (recipe) => !existingSlugs.has(recipe.slug)
            );

            return Promise.all(
                recipesToImport.map((recipe) => {
                    return tx.recipe.create({
                        data: {
                            slug: recipe.slug,
                            title: recipe.title.trim(),
                            timeCategory: recipe.timeCategory,
                            cookBook: recipe.cookBook?.trim() || null,
                            pageNumber: recipe.pageNumber ?? null,
                            cookInstructions: recipe.cookInstructions ?? [],
                            ingredients: {
                                create: recipe.structuredIngredients.map((ingredient) => ({
                                    amount:
                                        ingredient.amount === ""
                                            ? null
                                            : ingredient.amount,
                                    unit: ingredient.unit.trim(),
                                    name: ingredient.name.trim(),
                                })),
                            },
                        },
                        include: {
                            ingredients: true,
                        },
                    });
                })
            );
        });

        return Response.json({
            totalCount,
            importedCount: createdRecipes.length,
            // Keep skippedCount specific to recipes already in the database.
            skippedCount: uniqueRecipes.length - createdRecipes.length,
            duplicateCount,
            rejectedCount,
            recipes: createdRecipes,
        });
    }, { P2002: "IMPORT_CONFLICT" });
}
