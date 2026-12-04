import prisma from "@/lib/prisma";
import { parseUpdateRecipeRequest } from "@/lib/recipeRequest";
import { apiErrorResponse } from "@/lib/apiErrors";
import { withDatabaseErrors } from "@/lib/databaseErrors";
import { readJsonRequest } from "@/lib/readJsonRequest";

type RecipeRouteContext = {
    params: Promise<{
        slug: string;
    }>;
};

export async function PUT(
    request: Request,
    context: RecipeRouteContext
) {
    const { slug } = await context.params;
    const input = await readJsonRequest(request);
    if (input.response) return input.response;
    const validation = parseUpdateRecipeRequest(input.body, slug);
    if (validation.error !== undefined) {
        return apiErrorResponse("VALIDATION_ERROR", validation.error);
    }

    const body = validation.recipe;

    return withDatabaseErrors("update recipe", async () => {
        const existingRecipe = await prisma.recipe.findUnique({
            where: {
                slug,
            },
            select: {
                id: true,
            },
        });

        if (!existingRecipe) {
            return apiErrorResponse("RECIPE_NOT_FOUND");
        }

        const recipe = await prisma.recipe.update({
            where: {
                slug,
            },
            data: {
                title: body.title.trim(),
                timeCategory: body.timeCategory,
                cookBook: body.cookBook?.trim() || null,
                pageNumber: body.pageNumber ?? null,
                cookInstructions: body.cookInstructions ?? [],
                ingredients: {
                    deleteMany: {},
                    create: body.structuredIngredients.map((ingredient) => ({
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

        return Response.json(recipe);
    }, { P2025: "RECIPE_NOT_FOUND", P2002: "RECIPE_CONFLICT" });
}

export async function DELETE(
    _request: Request,
    context: RecipeRouteContext
) {
    const { slug } = await context.params;

    return withDatabaseErrors("delete recipe", async () => {
        const existingRecipe = await prisma.recipe.findUnique({
            where: {
                slug,
            },
            select: {
                id: true,
            },
        });

        if (!existingRecipe) {
            return apiErrorResponse("RECIPE_NOT_FOUND");
        }

        await prisma.recipe.delete({
            where: {
                slug,
            },
        });

        return Response.json({
            success: true,
        });
    }, { P2025: "RECIPE_NOT_FOUND" });
}
