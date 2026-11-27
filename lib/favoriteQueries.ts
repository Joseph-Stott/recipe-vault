import type { Prisma } from "@/lib/generated/prisma/client";

export async function getFavoriteRecipeSlugs(db: Pick<Prisma.TransactionClient, "favoriteRecipe">) {
    const favorites = await db.favoriteRecipe.findMany({
        orderBy: { id: "asc" },
        select: { recipeSlug: true },
    });
    return favorites.map((favorite) => favorite.recipeSlug);
}
