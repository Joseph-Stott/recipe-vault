import prisma from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/apiErrors";
import { withDatabaseErrors } from "@/lib/databaseErrors";
import { getFavoriteRecipeSlugs } from "@/lib/favoriteQueries";
import { readJsonRequest } from "@/lib/readJsonRequest";
import { IMPORT_ENTRY_LIMIT } from "@/lib/requestLimits";

export async function POST(request: Request) {
    const input = await readJsonRequest(request, "import");
    if (input.response) return input.response;
    const body = input.body;
    if (typeof body !== "object" || body === null || Array.isArray(body) ||
        !("recipeSlugs" in body) || !Array.isArray(body.recipeSlugs)) {
        return apiErrorResponse("VALIDATION_ERROR", "Favorite recipe slugs are required");
    }
    if (body.recipeSlugs.length > IMPORT_ENTRY_LIMIT) return apiErrorResponse("IMPORT_TOO_LARGE");
    const uniqueRecipeSlugs = [...new Set(body.recipeSlugs
        .filter((slug): slug is string => typeof slug === "string" && slug.trim() !== "")
        .map((slug) => slug.trim()))];

    return withDatabaseErrors("import favorites", async () => {
        const slugs = await prisma.$transaction(async (tx) => {
            const recipes = await tx.recipe.findMany({
                where: { slug: { in: uniqueRecipeSlugs } }, select: { slug: true },
            });
            if (recipes.length > 0) {
                // Let the unique constraint handle duplicates, including concurrent imports.
                await tx.favoriteRecipe.createMany({
                    data: recipes.map(({ slug }) => ({ recipeSlug: slug })),
                    skipDuplicates: true,
                });
            }
            return getFavoriteRecipeSlugs(tx);
        }, { isolationLevel: "Serializable" });
        return Response.json({ favoriteRecipeSlugs: slugs });
    }, { P2002: "IMPORT_CONFLICT", P2003: "IMPORT_CONFLICT", P2034: "IMPORT_CONFLICT" });
}
