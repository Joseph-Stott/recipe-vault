import prisma from "@/lib/prisma";
import { mapDatabaseRecipeToRecipe } from "@/lib/databaseRecipe";
import { withDatabaseErrors } from "@/lib/databaseErrors";
import { BACKUP_FORMAT_VERSION } from "@/lib/recipeBackupValidation";

export async function GET() {
    return withDatabaseErrors("export recipes", async () => {
        // PostgreSQL's default Read Committed isolation can give each query a
        // different snapshot. Keep recipes, ingredients, and favorites together.
        const [databaseRecipes, favorites] = await prisma.$transaction(async (tx) => {
            const recipes = await tx.recipe.findMany({
                orderBy: [{ title: "asc" }, { slug: "asc" }],
                include: {
                    ingredients: { orderBy: { id: "asc" } },
                },
            });
            const favorites = await tx.favoriteRecipe.findMany({
                orderBy: {
                    id: "asc",
                },
                select: {
                    recipeSlug: true,
                },
            });
            return [recipes, favorites] as const;
        }, { isolationLevel: "RepeatableRead" });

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
            formatVersion: BACKUP_FORMAT_VERSION,
            exportedAt: new Date().toISOString(),
            recipeCount: recipes.length,
            favoriteRecipeSlugs: favorites.map(
                (favorite) => favorite.recipeSlug
            ),
            recipes,
        };

        const filenameDate = backup.exportedAt.slice(0, 10);

        return Response.json(backup, {
            headers: {
                "Cache-Control": "no-store",
                "Content-Disposition":
                    `attachment; filename="recipe-vault-backup-${filenameDate}.json"`,
            },
        });
    });
}
