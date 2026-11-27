import { apiFetch, ApiRequestError } from "@/lib/apiClient";

export async function getRecipeBackup(): Promise<{ contents: string; filename: string }> {
    const response = await apiFetch("/api/recipes/export", "Failed to export backup", { cache: "no-store" });
    try {
        const contents = await response.text();
        const backup: unknown = JSON.parse(contents);
        // Check the export envelope before downloading. Full restore validation is a separate concern.
        if (!backup || typeof backup !== "object" || Array.isArray(backup) ||
            !("app" in backup) || backup.app !== "recipe-vault" ||
            !("exportedAt" in backup) || typeof backup.exportedAt !== "string" ||
            new Date(backup.exportedAt).toISOString() !== backup.exportedAt ||
            !("recipes" in backup) || !Array.isArray(backup.recipes) ||
            !backup.recipes.every((recipe) => recipe && typeof recipe === "object" && !Array.isArray(recipe)) ||
            !("recipeCount" in backup) || backup.recipeCount !== backup.recipes.length ||
            !("favoriteRecipeSlugs" in backup) || !Array.isArray(backup.favoriteRecipeSlugs) ||
            !backup.favoriteRecipeSlugs.every((slug) => typeof slug === "string" && slug.trim())) {
            throw new Error("Invalid backup envelope");
        }
        return { contents, filename: `recipe-vault-backup-${backup.exportedAt.slice(0, 10)}.json` };
    } catch {
        throw new ApiRequestError("The server did not return a readable recipe backup. No file was downloaded. Please try again.", response.status, "INVALID_RESPONSE");
    }
}
