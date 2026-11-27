import { apiFetch, ApiRequestError, readApiJson } from "@/lib/apiClient";

async function readFavoriteSlugs(response: Response): Promise<string[]> {
    const result = await readApiJson<unknown>(response, "Favorites could not be confirmed");
    if (!result || typeof result !== "object" || !("favoriteRecipeSlugs" in result) ||
        !Array.isArray(result.favoriteRecipeSlugs) || !result.favoriteRecipeSlugs.every((slug) => typeof slug === "string")) {
        throw new ApiRequestError("Favorites could not be confirmed. Reload to check the current state.", response.status, "INVALID_RESPONSE");
    }
    return result.favoriteRecipeSlugs;
}

export async function getDatabaseFavoriteRecipeSlugs(): Promise<string[]> {
    const response = await apiFetch("/api/favorites", "Failed to load favorites");
    return readFavoriteSlugs(response);
}

export async function toggleDatabaseFavoriteRecipe(
    recipeSlug: string
): Promise<string[]> {
    const response = await apiFetch("/api/favorites", "Failed to update favorite", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            recipeSlug,
        }),
    });

    return readFavoriteSlugs(response);
}

export async function importDatabaseFavoriteRecipeSlugs(
    recipeSlugs: string[]
): Promise<string[]> {
    const response = await apiFetch("/api/favorites/import", "Failed to import favorites", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            recipeSlugs,
        }),
    });

    return readFavoriteSlugs(response);
}
