import { afterEach, expect, it, vi } from "vitest";
import { API_ERRORS } from "@/lib/apiErrors";
import { apiFetch, ApiRequestError, getApiErrorMessage, readApiJson } from "@/lib/apiClient";
import { createDatabaseRecipe, deleteDatabaseRecipe, getDatabaseRecipes, importDatabaseRecipes, updateDatabaseRecipe } from "@/lib/recipeApi";
import { getDatabaseFavoriteRecipeSlugs, importDatabaseFavoriteRecipeSlugs, toggleDatabaseFavoriteRecipe } from "@/lib/favoriteApi";

afterEach(() => vi.restoreAllMocks());
const recipe = { slug: "rice", title: "Rice", timeCategory: "fast" as const, structuredIngredients: [{ amount: 1, unit: "cup", name: "rice" }] };

it.each(Object.entries(API_ERRORS))("recognizes %s only with its matching HTTP status", async (code, { status, message }) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ code, error: "private server diagnostic" }, { status }));
    const pending = apiFetch("/api/test", "Failed to save");
    await expect(pending).rejects.toMatchObject({ name: "ApiRequestError", status, code });
    if (code !== "VALIDATION_ERROR") await expect(pending).rejects.not.toThrow("private server diagnostic");
    if (!["VALIDATION_ERROR", "RECIPE_NOT_FOUND", "RECIPE_CONFLICT", "FAVORITE_CONFLICT"].includes(code)) await expect(pending).rejects.toThrow(message);
});

it("preserves public validation messages", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ code: "VALIDATION_ERROR", error: "Page number must be a positive integer" }, { status: 400 }));
    await expect(apiFetch("/api/test", "Failed")).rejects.toThrow("Page number must be a positive integer");
});

it.each(["", " ", null, 42, {}, "x".repeat(1001), "unexpected\ntrace"])("uses a safe fallback for an invalid validation message: %j", async (error) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ code: "VALIDATION_ERROR", error }, { status: 400 }));
    await expect(apiFetch("/api/test", "Failed")).rejects.toThrow(API_ERRORS.VALIDATION_ERROR.message);
});

it.each([
    new Response("<html>private proxy error</html>", { status: 502 }),
    new Response(null, { status: 500 }),
    Response.json({ error: "private database string" }, { status: 500 }),
    Response.json({ code: "UNKNOWN", error: "private" }, { status: 400 }),
    Response.json({ code: "VALIDATION_ERROR", error: "private" }, { status: 500 }),
    Response.json({ code: "constructor", error: "private" }, { status: 400 }),
    Response.json(null, { status: 500 }),
])("falls back safely for unrecognized error responses", async (response) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(response);
    const pending = apiFetch("/api/test", "Failed to save");
    await expect(pending).rejects.toMatchObject({ code: "REQUEST_FAILED", status: response.status });
    await expect(pending).rejects.toThrow("Failed to save");
    await expect(pending).rejects.not.toThrow("private");
});

it("does not retry or expose network diagnostics when a write response is lost", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("private network details"));
    const pending = apiFetch("/api/test", "Failed to save", { method: "POST" });
    await expect(pending).rejects.toMatchObject({ code: "NETWORK_ERROR", status: null });
    await expect(pending).rejects.toThrow("check the current state before retrying");
    expect(fetch).toHaveBeenCalledTimes(1);
});

it("handles unreadable successful JSON without exposing parsing diagnostics", async () => {
    await expect(readApiJson(new Response("<html>private</html>"), "Failed to load")).rejects.toMatchObject({ code: "INVALID_RESPONSE", status: 200 });
});

it("only exposes messages from the trusted client error type", () => {
    expect(getApiErrorMessage(new Error("private"), "Fallback")).toBe("Fallback");
    expect(getApiErrorMessage(new ApiRequestError("Public", 400, "VALIDATION_ERROR"), "Fallback")).toBe("Public");
});

it.each([
    () => getDatabaseRecipes(), () => createDatabaseRecipe(recipe), () => updateDatabaseRecipe(recipe),
    () => deleteDatabaseRecipe("rice"), () => importDatabaseRecipes([recipe]),
    () => getDatabaseFavoriteRecipeSlugs(), () => toggleDatabaseFavoriteRecipe("rice"), () => importDatabaseFavoriteRecipeSlugs(["rice"]),
])("preserves structured errors through each recipe/favorite client", async (call) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ code: "DATABASE_UNAVAILABLE", error: "ignored" }, { status: 503 }));
    await expect(call()).rejects.toMatchObject({ code: "DATABASE_UNAVAILABLE", status: 503, message: API_ERRORS.DATABASE_UNAVAILABLE.message });
});

it.each([null, {}, { favoriteRecipeSlugs: [42] }, { favoriteRecipeSlugs: "rice" }])("rejects malformed favorite success data: %j", async (body) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(body));
    await expect(toggleDatabaseFavoriteRecipe("rice")).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
});
