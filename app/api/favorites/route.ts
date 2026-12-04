import prisma from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/apiErrors";
import { withDatabaseErrors } from "@/lib/databaseErrors";
import { getFavoriteRecipeSlugs } from "@/lib/favoriteQueries";
import { readJsonRequest } from "@/lib/readJsonRequest";

export async function GET() {
    return withDatabaseErrors("load favorites", async () => Response.json({
        favoriteRecipeSlugs: await getFavoriteRecipeSlugs(prisma),
    }));
}

export async function POST(request: Request) {
    const input = await readJsonRequest(request);
    if (input.response) return input.response;
    const body = input.body;
    const recipeSlug = typeof body === "object" && body !== null && !Array.isArray(body) &&
        "recipeSlug" in body && typeof body.recipeSlug === "string"
        ? body.recipeSlug.trim() : "";
    if (!recipeSlug) return apiErrorResponse("VALIDATION_ERROR", "Recipe slug is required");

    return withDatabaseErrors("update favorite", async () => {
        // The write and confirmation read must succeed together. Do not retry a
        // toggle automatically: replaying a successful toggle reverses its result.
        const slugs = await prisma.$transaction(async (tx) => {
            const recipe = await tx.recipe.findUnique({ where: { slug: recipeSlug }, select: { slug: true } });
            if (!recipe) return null;
            const favorite = await tx.favoriteRecipe.findUnique({ where: { recipeSlug }, select: { id: true } });
            if (favorite) await tx.favoriteRecipe.delete({ where: { recipeSlug } });
            else await tx.favoriteRecipe.create({ data: { recipeSlug } });
            return getFavoriteRecipeSlugs(tx);
        }, { isolationLevel: "Serializable" });
        return slugs === null ? apiErrorResponse("RECIPE_NOT_FOUND") : Response.json({ favoriteRecipeSlugs: slugs });
    }, {
        P2002: "FAVORITE_CONFLICT", P2025: "FAVORITE_CONFLICT",
        P2034: "FAVORITE_CONFLICT", P2003: "RECIPE_NOT_FOUND",
    });
}
