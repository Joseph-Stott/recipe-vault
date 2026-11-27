import prisma from "@/lib/prisma";
import { mapDatabaseRecipeToRecipe } from "@/lib/databaseRecipe";
import { withDatabaseErrors } from "@/lib/databaseErrors";

export async function GET() {
    return withDatabaseErrors("export recipes", async () => {
        const [databaseRecipes, favorites] = await Promise.all([
            prisma.recipe.findMany({
                orderBy: {
                    title: "asc",
                },
                include: {
                    ingredients: true,
                },
            }),
            prisma.favoriteRecipe.findMany({
                orderBy: {
                    id: "asc",
                },
                select: {
                    recipeSlug: true,
                },
            }),
        ]);

        const recipes = databaseRecipes.map((recipe) =>
            mapDatabaseRecipeToRecipe({
                ...recipe,
                ingredients: recipe.ingredients.map((ingredient) => ({
                    amount: ingredient.amount?.toString() ?? null,
                    unit: ingredient.unit,
                    name: ingredient.name,
                })),
            })
        );

        const backup = {
            app: "recipe-vault",
            exportedAt: new Date().toISOString(),
            recipeCount: recipes.length,
            favoriteRecipeSlugs: favorites.map(
                (favorite) => favorite.recipeSlug
            ),
            recipes,
        };

        const filenameDate = new Date()
            .toISOString()
            .slice(0, 10);

        return Response.json(backup, {
            headers: {
                "Cache-Control": "no-store",
                "Content-Disposition":
                    `attachment; filename="recipe-vault-backup-${filenameDate}.json"`,
            },
        });
    });
}
