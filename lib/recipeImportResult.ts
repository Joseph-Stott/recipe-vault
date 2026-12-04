import { ApiRequestError } from "@/lib/apiClient";
import { mapDatabaseRecipeToRecipe } from "@/lib/databaseRecipe";
import { parseCreateRecipeRequest } from "@/lib/recipeRequest";
import type { Recipe } from "@/types/recipe";

export type RecipeImportResult = {
    totalCount: number;
    importedCount: number;
    skippedCount: number;
    duplicateCount: number;
    rejectedCount: number;
    recipes: Recipe[];
};

export function readRecipeImportResult(value: unknown, submitted: Recipe[]): RecipeImportResult {
    try {
        if (!value || typeof value !== "object") throw new Error("Missing result");
        const result = value as RecipeImportResult;
        const { totalCount, importedCount, skippedCount, duplicateCount, rejectedCount } = result;
        if (![totalCount, importedCount, skippedCount, duplicateCount, rejectedCount].every(
            (count) => Number.isSafeInteger(count) && count >= 0
        ) || totalCount !== submitted.length ||
            totalCount !== importedCount + skippedCount + duplicateCount + rejectedCount ||
            !Array.isArray(result.recipes) || result.recipes.length !== importedCount) {
            throw new Error("Unbalanced import counts");
        }
        const identified = submitted.filter((recipe) => recipe.slug.trim());
        const submittedSlugs = new Set(identified.map((recipe) => recipe.slug));
        if (rejectedCount !== submitted.length - identified.length ||
            duplicateCount !== identified.length - submittedSlugs.size) throw new Error("Incorrect classifications");

        const rawRecipes = result.recipes as unknown as Parameters<typeof mapDatabaseRecipeToRecipe>[0][];
        const recipes = rawRecipes.map((raw) => {
            if (!Array.isArray(raw.cookInstructions) || !raw.cookInstructions.every((step) => typeof step === "string") ||
                !Array.isArray(raw.ingredients) || !raw.ingredients.every((ingredient) => ingredient &&
                    (ingredient.amount === null || (typeof ingredient.amount === "string" && ingredient.amount.trim() !== "")))) {
                throw new Error("Invalid recipe fields");
            }
            const recipe = mapDatabaseRecipeToRecipe(raw);
            if (parseCreateRecipeRequest(recipe).error || !submittedSlugs.has(recipe.slug)) {
                throw new Error("Unconfirmed recipe");
            }
            return recipe;
        });
        if (new Set(recipes.map((recipe) => recipe.slug)).size !== recipes.length) throw new Error("Repeated confirmation");
        return { totalCount, importedCount, skippedCount, duplicateCount, rejectedCount, recipes };
    } catch {
        throw new ApiRequestError("The import result could not be confirmed. Your browser copies were kept. Reload to check which recipes were saved before importing again.", 200, "INVALID_RESPONSE");
    }
}

export function describeRecipeImport(result: RecipeImportResult): string {
    let message = `Imported ${result.importedCount} recipe${result.importedCount === 1 ? "" : "s"}.`;
    if (result.skippedCount) message += ` ${result.skippedCount} already in the database.`;
    if (result.duplicateCount) message += ` ${result.duplicateCount} earlier duplicate ${result.duplicateCount === 1 ? "entry was" : "entries were"} skipped; only the last entry for each recipe was considered for import.`;
    if (result.rejectedCount) message += ` ${result.rejectedCount} ${result.rejectedCount === 1 ? "entry has" : "entries have"} no recipe identifier and ${result.rejectedCount === 1 ? "was" : "were"} not imported. Those browser copies were kept for review.`;
    return message;
}
