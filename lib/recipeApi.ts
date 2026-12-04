import { Recipe } from "@/types/recipe";
import { mapDatabaseRecipeToRecipe } from "@/lib/databaseRecipe";
import { apiFetch, readApiJson } from "@/lib/apiClient";
import { readRecipeImportResult, type RecipeImportResult } from "@/lib/recipeImportResult";

type DatabaseRecipe = Parameters<
    typeof mapDatabaseRecipeToRecipe
>[0];

export async function getDatabaseRecipes(): Promise<Recipe[]> {
    const response = await apiFetch("/api/recipes", "Failed to load recipes");
    const recipes = await readApiJson<DatabaseRecipe[]>(response, "Failed to load recipes");

    return recipes.map(mapDatabaseRecipeToRecipe);
}

export async function createDatabaseRecipe(
    recipe: Recipe
): Promise<Recipe> {
    const response = await apiFetch("/api/recipes", "Failed to create recipe", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(recipe),
    });

    const createdRecipe = await readApiJson<DatabaseRecipe>(response, "Failed to create recipe");

    return mapDatabaseRecipeToRecipe(createdRecipe);
}

export async function importDatabaseRecipes(
    recipes: Recipe[]
): Promise<RecipeImportResult> {
    const response = await apiFetch("/api/recipes/import", "Failed to import recipes", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            recipes,
        }),
    });

    const result = await readApiJson<unknown>(response, "Failed to import recipes");
    return readRecipeImportResult(result, recipes);
}

export async function updateDatabaseRecipe(
    recipe: Recipe
): Promise<Recipe> {
    const response = await apiFetch(`/api/recipes/${recipe.slug}`, "Failed to update recipe", {
        method: "PUT",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(recipe),
    });

    const updatedRecipe = await readApiJson<DatabaseRecipe>(response, "Failed to update recipe");

    return mapDatabaseRecipeToRecipe(updatedRecipe);
}

export async function deleteDatabaseRecipe(slug: string): Promise<void> {
    await apiFetch(`/api/recipes/${slug}`, "Failed to delete recipe", {
        method: "DELETE",
    });

}
