import prisma from "@/lib/prisma";
import { parseCreateRecipeRequest } from "@/lib/recipeRequest";
import { apiErrorResponse } from "@/lib/apiErrors";
import { withDatabaseErrors } from "@/lib/databaseErrors";

export async function GET() {
    return withDatabaseErrors("load recipes", async () => {
        const recipes = await prisma.recipe.findMany({
            include: {
                ingredients: true,
            },
        });

        return Response.json(recipes);
    });
}

export async function POST(request: Request) {
    let input: unknown;
    try {
        input = await request.json();
    } catch {
        return apiErrorResponse("INVALID_JSON");
    }
    const validation = parseCreateRecipeRequest(input);
    if (validation.error !== undefined) {
        return apiErrorResponse("VALIDATION_ERROR", validation.error);
    }
    const body = validation.recipe;

    return withDatabaseErrors("create recipe", async () => {
        const recipe = await prisma.recipe.create({
            data: {
                slug: body.slug,
                title: body.title.trim(),
                timeCategory: body.timeCategory,
                cookBook: body.cookBook,
                pageNumber: body.pageNumber,
                cookInstructions: body.cookInstructions ?? [],
                ingredients: {
                    create: body.structuredIngredients.map((ingredient) => ({
                        amount:
                            ingredient.amount === ""
                                ? null
                                : ingredient.amount,
                        unit: ingredient.unit,
                        name: ingredient.name,
                    })),
                },
            },
            include: {
                ingredients: true,
            },
        });

        return Response.json(recipe, { status: 201 });
    }, { P2002: "RECIPE_CONFLICT" });
}
