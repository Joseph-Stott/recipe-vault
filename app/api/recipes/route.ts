import prisma from "@/lib/prisma";
import { parseCreateRecipeRequest } from "@/lib/recipeRequest";
import { apiErrorResponse } from "@/lib/apiErrors";
import { withDatabaseErrors } from "@/lib/databaseErrors";
import { readJsonRequest } from "@/lib/readJsonRequest";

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
    const input = await readJsonRequest(request);
    if (input.response) return input.response;
    const validation = parseCreateRecipeRequest(input.body);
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
