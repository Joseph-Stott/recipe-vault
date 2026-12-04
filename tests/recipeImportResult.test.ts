import { expect, it } from "vitest";
import { describeRecipeImport, readRecipeImportResult } from "@/lib/recipeImportResult";

const recipe = { slug: "rice", title: "Rice", timeCategory: "fast" as const, structuredIngredients: [{ amount: 1, unit: "cup", name: "rice" }] };
const databaseRecipe = { ...recipe, ingredients: [{ amount: "1", unit: "cup", name: "rice" }], cookInstructions: [], cookBook: null, pageNumber: null };
const result = { totalCount: 1, importedCount: 1, skippedCount: 0, duplicateCount: 0, rejectedCount: 0, recipes: [databaseRecipe] };

it("accepts a complete, balanced confirmation", () => {
    const parsed = readRecipeImportResult(result, [recipe]);
    expect(parsed.recipes[0]).toMatchObject(recipe);
    expect(describeRecipeImport(parsed)).toBe("Imported 1 recipe.");
});

it("distinguishes existing, duplicate, and unidentified entries", () => {
    const parsed = readRecipeImportResult({ ...result, totalCount: 4, skippedCount: 1, duplicateCount: 1, rejectedCount: 1 },
        [recipe, recipe, { ...recipe, slug: "existing" }, { ...recipe, slug: "" }]);
    expect(describeRecipeImport(parsed)).toBe("Imported 1 recipe. 1 already in the database. 1 earlier duplicate entry was skipped; only the last entry for each recipe was considered for import. 1 entry has no recipe identifier and was not imported. Those browser copies were kept for review.");
});

it.each([
    null, {}, { ...result, totalCount: 2 }, { ...result, importedCount: -1 },
    { ...result, skippedCount: 0.5 }, { ...result, importedCount: "1" },
    { ...result, recipes: [] }, { ...result, skippedCount: 1 },
    { ...result, importedCount: 0, duplicateCount: 1, recipes: [] },
    { ...result, importedCount: 0, rejectedCount: 1, recipes: [] },
    { ...result, recipes: [{ ...databaseRecipe, slug: "unrequested" }] },
    { ...result, recipes: [{ ...databaseRecipe, ingredients: null }] },
    { ...result, recipes: [{ ...databaseRecipe, cookInstructions: "bad" }] },
    { ...result, recipes: [{ ...databaseRecipe, title: 123 }] },
])("rejects an untrustworthy acknowledgement before cleanup: %j", (value) => {
    expect(() => readRecipeImportResult(value, [recipe])).toThrow("Your browser copies were kept");
});

it("rejects repeated confirmations for different submitted recipes", () => {
    expect(() => readRecipeImportResult({ ...result, totalCount: 2, importedCount: 2, recipes: [databaseRecipe, databaseRecipe] },
        [recipe, { ...recipe, slug: "soup" }])).toThrow("The import result could not be confirmed");
});
