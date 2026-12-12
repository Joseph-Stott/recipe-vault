import { expect, it } from "vitest";
import { validateRecipeBackup } from "@/lib/recipeBackupValidation";

const recipe = {
    slug: "rice", title: "Rice", timeCategory: "fast", cookInstructions: ["Cook rice"],
    structuredIngredients: [{ amount: 0.5, unit: "cup", name: "rice" }], cookBook: "Cookbook", pageNumber: 12,
};
const backup = { app: "recipe-vault", formatVersion: 1, exportedAt: "2026-12-10T12:00:00.000Z", recipeCount: 1, recipes: [recipe], favoriteRecipeSlugs: ["rice"] };

it("validates current exports without changing their fields", () => {
    const original = JSON.stringify(backup);
    expect(validateRecipeBackup(backup)).toEqual({ valid: true, legacy: false, backup });
    expect(JSON.stringify(backup)).toBe(original);
});

it("accepts original unversioned exports without rewriting them", () => {
    const { formatVersion, ...legacy } = backup;
    expect(formatVersion).toBe(1);
    expect(validateRecipeBackup(legacy)).toEqual({ valid: true, legacy: true, backup });
    expect(Object.hasOwn(legacy, "formatVersion")).toBe(false);
});

it("accepts an empty collection", () => {
    expect(validateRecipeBackup({ ...backup, recipeCount: 0, recipes: [], favoriteRecipeSlugs: [] }).valid).toBe(true);
});

it("does not impose the import batch limit on a whole-collection backup", () => {
    const recipes = Array.from({ length: 501 }, (_, index) => ({ ...recipe, slug: `rice-${index}` }));
    expect(validateRecipeBackup({ ...backup, recipeCount: recipes.length, recipes, favoriteRecipeSlugs: ["rice-500"] }).valid).toBe(true);
});

it("accepts supported empty amounts and omitted optional fields", () => {
    expect(validateRecipeBackup({ ...backup, recipes: [{ slug: "rice", title: "Rice", timeCategory: "slow", structuredIngredients: [{ amount: "", unit: "", name: "salt" }] }] }).valid).toBe(true);
});

it.each([
    [null, "JSON object"], [[], "JSON object"], [{ ...backup, app: "other" }, "not a Recipe Vault"],
    [{ ...backup, formatVersion: 2 }, "Unsupported backup format"],
    [{ ...backup, formatVersion: "1" }, "Unsupported backup format"],
    [{ ...backup, formatVersion: null }, "Unsupported backup format"],
    [{ ...backup, exportedAt: "invalid" }, "timestamp"],
    [{ ...backup, exportedAt: "2026-02-30T12:00:00.000Z" }, "timestamp"],
    [{ ...backup, recipeCount: 2 }, "Recipe count"],
    [{ ...backup, recipeCount: "1" }, "Recipe count"],
    [{ ...backup, recipes: null }, "Recipe count"],
    [{ ...backup, recipeCount: 2, recipes: [recipe, recipe] }, "Recipe 2 repeats"],
    [{ ...backup, recipes: [{ ...recipe, title: 42 }] }, "Recipe 1: Recipe title"],
    [{ ...backup, recipes: [{ ...recipe, structuredIngredients: [{ amount: "0.5", unit: "cup", name: "rice" }] }] }, "Recipe 1: Ingredients"],
    [{ ...backup, recipes: [{ ...recipe, cookInstructions: [null] }] }, "Recipe 1: Cook instructions"],
    [{ ...backup, favoriteRecipeSlugs: null }, "must be an array"],
    [{ ...backup, favoriteRecipeSlugs: [42] }, "Favorite 1 does not identify"],
    [{ ...backup, favoriteRecipeSlugs: ["missing"] }, "Favorite 1 does not identify"],
    [{ ...backup, favoriteRecipeSlugs: ["rice", "rice"] }, "Favorite 2 repeats"],
])("explains invalid backup data without accepting it: %j", (value, message) => {
    expect(validateRecipeBackup(value)).toEqual({ valid: false, error: expect.stringContaining(message as string) });
});
