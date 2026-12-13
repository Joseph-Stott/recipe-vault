import { parseCreateRecipeRequest } from "./recipeRequest";
import type { Recipe } from "../types/recipe";

export const BACKUP_FORMAT_VERSION = 1;

type RecipeBackup = {
    app: "recipe-vault";
    formatVersion: typeof BACKUP_FORMAT_VERSION;
    exportedAt: string;
    recipeCount: number;
    recipes: Recipe[];
    favoriteRecipeSlugs: string[];
};

type BackupValidationResult =
    | { valid: true; backup: RecipeBackup; legacy: boolean }
    | { valid: false; error: string };

export function isBackupTimestamp(value: unknown): value is string {
    return typeof value === "string" && Number.isFinite(Date.parse(value)) &&
        new Date(value).toISOString() === value;
}

export function validateRecipeBackup(value: unknown): BackupValidationResult {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        return { valid: false, error: "Backup must be a JSON object." };
    }
    const input = value as Record<string, unknown>;
    if (input.app !== "recipe-vault") return { valid: false, error: "This is not a Recipe Vault database backup." };
    const legacy = !Object.hasOwn(input, "formatVersion");
    if (!legacy && input.formatVersion !== BACKUP_FORMAT_VERSION) {
        return { valid: false, error: "Unsupported backup format version. This checker supports version 1." };
    }
    if (!isBackupTimestamp(input.exportedAt)) {
        return { valid: false, error: "Backup timestamp must be a valid UTC export timestamp." };
    }
    if (!Array.isArray(input.recipes) || input.recipeCount !== input.recipes.length) {
        return { valid: false, error: "Recipe count must match the recipes array." };
    }

    const recipes: Recipe[] = [];
    const slugs = new Set<string>();
    for (const [index, candidate] of input.recipes.entries()) {
        const parsed = parseCreateRecipeRequest(candidate);
        if (parsed.error !== undefined) return { valid: false, error: `Recipe ${index + 1}: ${parsed.error}.` };
        if (slugs.has(parsed.recipe.slug)) return { valid: false, error: `Recipe ${index + 1} repeats an earlier recipe identifier.` };
        slugs.add(parsed.recipe.slug);
        recipes.push(parsed.recipe);
    }
    if (!Array.isArray(input.favoriteRecipeSlugs)) return { valid: false, error: "Favorite recipe identifiers must be an array." };
    const favorites = new Set<string>();
    for (const [index, slug] of input.favoriteRecipeSlugs.entries()) {
        if (typeof slug !== "string" || !slugs.has(slug)) {
            return { valid: false, error: `Favorite ${index + 1} does not identify a recipe in this backup.` };
        }
        if (favorites.has(slug)) return { valid: false, error: `Favorite ${index + 1} repeats an earlier favorite.` };
        favorites.add(slug);
    }
    return { valid: true, legacy, backup: {
        app: "recipe-vault", formatVersion: BACKUP_FORMAT_VERSION, exportedAt: input.exportedAt,
        recipeCount: recipes.length, recipes, favoriteRecipeSlugs: [...favorites],
    } };
}
