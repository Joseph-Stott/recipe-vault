import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    addRecipeToGroceryList, clearCheckedGroceryItems, clearGroceryList,
    getGroceryActionError, getGroceryList, getGroceryRecipeSlugs, hasUntrackedGroceryItems, isRecipeInGroceryList,
    removeRecipeFromGroceryList, subscribeToGroceryList, subscribeToGroceryRecipeSlugs,
    toggleGroceryItemsChecked,
} from "@/lib/groceryList";
import { BrowserStorageError, GROCERY_STORAGE_KEY, resetDamagedBrowserEntry } from "@/lib/browserStorage";

const rice = { amount: 1, unit: "cup", name: "rice" };
const milk = { amount: 2, unit: "cups", name: "milk" };
const storage = new Map<string, string>();
const setItem = vi.fn((key: string, value: string) => { storage.set(key, value); });
const removeItem = vi.fn((key: string) => { storage.delete(key); });

beforeEach(() => {
    storage.clear();
    setItem.mockReset().mockImplementation((key, value) => { storage.set(key, value); });
    removeItem.mockClear();
    vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem, removeItem });
});

function seedLegacy() {
    storage.set("grocery-list", JSON.stringify([{ ...rice, checked: true, note: "keep" }]));
    storage.set("grocery-recipe-slugs", '["rice"]');
}

it("returns stable empty snapshots without writing", () => {
    expect(getGroceryList()).toEqual([]);
    expect(getGroceryRecipeSlugs()).toEqual([]);
    expect(getGroceryList()).toBe(getGroceryList());
    expect(getGroceryRecipeSlugs()).toBe(getGroceryRecipeSlugs());
    expect(setItem).not.toHaveBeenCalled();
});

it("migrates on the first successful action, preserving legacy originals and item fields", () => {
    seedLegacy();
    const original = [...storage];
    expect(getGroceryList()).toEqual([{ ...rice, checked: true, note: "keep", id: "legacy-0" }]);
    expect(setItem).not.toHaveBeenCalled();
    addRecipeToGroceryList("milk", [milk]);
    expect(getGroceryList()).toEqual([
        { ...rice, checked: true, note: "keep", id: "legacy-0" },
        expect.objectContaining({ ...milk, checked: false }),
    ]);
    expect(getGroceryRecipeSlugs()).toEqual(["rice", "milk"]);
    for (const [key, raw] of original) expect(storage.get(key)).toBe(raw);
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(removeItem).not.toHaveBeenCalled();
});

it("gives legacy entries distinct stable ids even if their old ids collided", () => {
    storage.set("grocery-list", JSON.stringify([{ ...rice, id: "same" }, { ...rice, id: "same" }]));
    const items = getGroceryList();
    expect(new Set(items.map((item) => item.id)).size).toBe(2);
    toggleGroceryItemsChecked([items[0].id]);
    expect(getGroceryList().map((item) => item.checked)).toEqual([true, false]);
});

it("does not duplicate ingredients or selections when the same recipe is added again", () => {
    addRecipeToGroceryList("rice", [rice]);
    addRecipeToGroceryList("rice", [milk]);
    expect(getGroceryList()).toEqual([expect.objectContaining({ ...rice, checked: false })]);
    expect(getGroceryRecipeSlugs()).toEqual(["rice"]);
    expect(isRecipeInGroceryList("rice")).toBe(true);
    expect(isRecipeInGroceryList("missing")).toBe(false);
    expect(setItem).toHaveBeenCalledTimes(1);
});

it("notifies both subscribers only after items and selections are saved together", () => {
    const observe = () => ({ items: getGroceryList().length, slugs: getGroceryRecipeSlugs() });
    const listListener = vi.fn(observe);
    const slugListener = vi.fn(observe);
    const stopList = subscribeToGroceryList(listListener);
    const stopSlugs = subscribeToGroceryRecipeSlugs(slugListener);
    try {
        addRecipeToGroceryList("rice", [rice]);
        expect(listListener).toHaveReturnedWith({ items: 1, slugs: ["rice"] });
        expect(slugListener).toHaveReturnedWith({ items: 1, slugs: ["rice"] });
    } finally { stopList(); stopSlugs(); }
    clearGroceryList();
    expect(listListener).toHaveBeenCalledTimes(1);
    expect(slugListener).toHaveBeenCalledTimes(1);
});

it("removes only one recipe contribution and selection", () => {
    addRecipeToGroceryList("rice", [rice]);
    addRecipeToGroceryList("dinner", [rice, milk]);
    removeRecipeFromGroceryList("rice");
    expect(getGroceryList().map(({ name }) => name)).toEqual(["rice", "milk"]);
    expect(getGroceryRecipeSlugs()).toEqual(["dinner"]);
    const saved = storage.get(GROCERY_STORAGE_KEY);
    removeRecipeFromGroceryList("rice");
    expect(storage.get(GROCERY_STORAGE_KEY)).toBe(saved);
});

it("checks a combined row together, leaves other items alone, and unchecks together", () => {
    addRecipeToGroceryList("dinner", [rice, rice, milk]);
    const ids = getGroceryList().slice(0, 2).map(({ id }) => id);
    toggleGroceryItemsChecked([ids[0]]);
    toggleGroceryItemsChecked(ids);
    expect(getGroceryList().map(({ checked }) => checked)).toEqual([true, true, false]);
    toggleGroceryItemsChecked(ids);
    expect(getGroceryList().every(({ checked }) => !checked)).toBe(true);
});

it("clears purchased items while retaining unchecked items and recipe selections", () => {
    addRecipeToGroceryList("dinner", [rice, milk]);
    const original = getGroceryList();
    clearCheckedGroceryItems();
    expect(getGroceryList()).toEqual(original);
    toggleGroceryItemsChecked([original[0].id]);
    clearCheckedGroceryItems();
    expect(getGroceryList()).toEqual([expect.objectContaining(milk)]);
    expect(getGroceryRecipeSlugs()).toEqual(["dinner"]);
});

it("clear writes an empty record so retained legacy items and selections cannot reappear", () => {
    seedLegacy();
    clearGroceryList();
    expect(getGroceryList()).toEqual([]);
    expect(getGroceryRecipeSlugs()).toEqual([]);
    expect(JSON.parse(storage.get(GROCERY_STORAGE_KEY)!)).toEqual({ version: 1, items: [], recipeSlugs: [] });
    expect(storage.get("grocery-recipe-slugs")).toBe('["rice"]');
    storage.set("grocery-list", "damaged old entry");
    expect(getGroceryList()).toEqual([]);
});

describe.each(["legacy", "current"])("failed writes with %s data", (format) => {
    it.each(["add", "remove", "check", "clear purchased", "clear all"])("preserves all data and snapshots after failed %s, then allows retry", (action) => {
        seedLegacy();
        if (format === "current") addRecipeToGroceryList("milk", [milk]);
        const items = getGroceryList();
        const slugs = getGroceryRecipeSlugs();
        const original = [...storage];
        const actions: Record<string, () => void> = {
            add: () => addRecipeToGroceryList("new", [rice]),
            remove: () => removeRecipeFromGroceryList("rice"),
            check: () => toggleGroceryItemsChecked([items[0].id]),
            "clear purchased": clearCheckedGroceryItems,
            "clear all": clearGroceryList,
        };
        const listener = vi.fn();
        const stop = subscribeToGroceryList(listener);
        try {
            setItem.mockImplementationOnce(() => { throw new DOMException("Full", "QuotaExceededError"); });
            expect(actions[action]).toThrow("was not saved because browser storage is full");
            expect([...storage]).toEqual(original);
            expect(getGroceryList()).toBe(items);
            expect(getGroceryRecipeSlugs()).toBe(slugs);
            expect(listener).not.toHaveBeenCalled();
            actions[action]();
            expect(listener).toHaveBeenCalledTimes(1);
            expect([...storage]).not.toEqual(original);
        } finally { stop(); }
    });
});

it.each(["grocery-list", "grocery-recipe-slugs", GROCERY_STORAGE_KEY])("refuses to overwrite damaged %s, including on clear", (key) => {
    storage.set(key, "{broken");
    expect(() => addRecipeToGroceryList("rice", [rice])).toThrow(BrowserStorageError);
    expect(clearGroceryList).toThrow(BrowserStorageError);
    expect(setItem).not.toHaveBeenCalled();
    expect(storage.get(key)).toBe("{broken");
});

it.each([
    { version: 2, items: [], recipeSlugs: [] },
    { version: 1, items: [{ ...rice }], recipeSlugs: [] },
    { version: 1, items: [{ ...rice, id: "x", checked: false }, { ...milk, id: "x", checked: true }], recipeSlugs: [] },
    { version: 1, items: [], recipeSlugs: ["rice", "rice"] },
])("rejects unsupported or unsafe combined data without falling back to old entries: %j", (value) => {
    seedLegacy();
    const raw = JSON.stringify(value);
    storage.set(GROCERY_STORAGE_KEY, raw);
    for (let i = 0; i < 2; i++) {
        expect(getGroceryList).toThrow(BrowserStorageError);
        expect(getGroceryRecipeSlugs).toThrow(BrowserStorageError);
    }
    expect(storage.get(GROCERY_STORAGE_KEY)).toBe(raw);
    expect(setItem).not.toHaveBeenCalled();
});

it("reads the latest stored record before applying an action", () => {
    addRecipeToGroceryList("rice", [rice]);
    const otherTab = { version: 1, items: [{ ...milk, id: "other", checked: false }], recipeSlugs: ["milk"] };
    storage.set(GROCERY_STORAGE_KEY, JSON.stringify(otherTab));
    addRecipeToGroceryList("rice", [rice]);
    expect(getGroceryRecipeSlugs()).toEqual(["milk", "rice"]);
    expect(getGroceryList().map(({ name }) => name)).toEqual(["milk", "rice"]);
});

it("reset of the combined entry does not resurrect legacy data or touch unrelated entries", () => {
    seedLegacy();
    storage.set("saved-recipes", "[]");
    const original = [...storage];
    storage.set(GROCERY_STORAGE_KEY, "{broken");
    const error = new BrowserStorageError(GROCERY_STORAGE_KEY, "invalid", "{broken");
    setItem.mockImplementationOnce(() => { throw new Error("Blocked"); });
    expect(() => resetDamagedBrowserEntry(error)).toThrow("was not reset");
    expect(storage.get(GROCERY_STORAGE_KEY)).toBe("{broken");
    resetDamagedBrowserEntry(error);
    expect(getGroceryList()).toEqual([]);
    expect(getGroceryRecipeSlugs()).toEqual([]);
    for (const [key, raw] of original) expect(storage.get(key)).toBe(raw);
    expect(() => resetDamagedBrowserEntry(error)).toThrow("data changed");
});

it("shows actionable messages for blocked writes and damaged reads without exposing raw error text", () => {
    setItem.mockImplementationOnce(() => { throw new DOMException("internal", "SecurityError"); });
    try { addRecipeToGroceryList("rice", [rice]); } catch (error) {
        expect(getGroceryActionError(error)).toContain("Allow browser storage");
        expect(getGroceryActionError(error)).not.toContain("internal");
    }
    expect(getGroceryActionError(new BrowserStorageError(GROCERY_STORAGE_KEY, "invalid", "secret"))).toContain("Reload to open data recovery");
    expect(getGroceryActionError(new BrowserStorageError(GROCERY_STORAGE_KEY, "unavailable"))).toContain("Nothing was changed");
});

it("removes the correct owner even when identical ingredients have different purchased states", () => {
    addRecipeToGroceryList("dinner", [rice, milk]);
    const dinnerItems = getGroceryList();
    toggleGroceryItemsChecked([dinnerItems[0].id]);
    addRecipeToGroceryList("rice", [rice]);
    removeRecipeFromGroceryList("rice");
    expect(getGroceryList()).toEqual([
        { ...dinnerItems[0], checked: true }, dinnerItems[1],
    ]);
    expect(getGroceryRecipeSlugs()).toEqual(["dinner"]);
});

it("keeps an ingredient snapshot after recipe edits and uses new values only after re-adding", () => {
    const ingredients = [{ ...rice }];
    addRecipeToGroceryList("rice", ingredients);
    ingredients[0].amount = 4;
    ingredients[0].name = "oats";
    addRecipeToGroceryList("rice", ingredients);
    expect(getGroceryList()).toEqual([expect.objectContaining({ ...rice, sourceRecipeSlug: "rice" })]);
    removeRecipeFromGroceryList("rice");
    expect(getGroceryList()).toEqual([]);
    addRecipeToGroceryList("rice", ingredients);
    expect(getGroceryList()).toEqual([expect.objectContaining({ amount: 4, name: "oats", sourceRecipeSlug: "rice" })]);
});

it("does not remove another recipe's ingredient after the original contribution was purchased and cleared", () => {
    addRecipeToGroceryList("rice", [rice]);
    toggleGroceryItemsChecked([getGroceryList()[0].id]);
    clearCheckedGroceryItems();
    addRecipeToGroceryList("dinner", [rice]);
    const dinnerItems = getGroceryList();
    removeRecipeFromGroceryList("rice");
    expect(getGroceryList()).toEqual(dinnerItems);
    expect(getGroceryRecipeSlugs()).toEqual(["dinner"]);
});

it("keeps untracked older items when removing and re-adding the same recipe", () => {
    seedLegacy();
    expect(hasUntrackedGroceryItems()).toBe(true);
    const original = getGroceryList();
    removeRecipeFromGroceryList("rice");
    expect(getGroceryList()).toEqual(original);
    expect(getGroceryRecipeSlugs()).toEqual([]);
    addRecipeToGroceryList("rice", [rice]);
    expect(getGroceryList()).toHaveLength(2);
    removeRecipeFromGroceryList("rice");
    expect(getGroceryList()).toEqual(original);
    clearCheckedGroceryItems();
    expect(hasUntrackedGroceryItems()).toBe(false);
    expect(getGroceryList()).toEqual([]);
});

it("preserves untracked items from combined records saved before ownership tracking", () => {
    storage.set(GROCERY_STORAGE_KEY, JSON.stringify({ version: 1, items: [{ ...rice, id: "older", checked: false }], recipeSlugs: ["rice"] }));
    removeRecipeFromGroceryList("rice");
    expect(getGroceryList()).toEqual([{ ...rice, id: "older", checked: false }]);
    expect(hasUntrackedGroceryItems()).toBe(true);
});

it("does not infer ownership from extra fields in old storage", () => {
    storage.set("grocery-list", JSON.stringify([{ ...rice, sourceRecipeSlug: "rice" }]));
    storage.set("grocery-recipe-slugs", '["rice"]');
    removeRecipeFromGroceryList("rice");
    expect(getGroceryList()).toHaveLength(1);
    expect(hasUntrackedGroceryItems()).toBe(true);
});

it.each([42, null, {}, "unselected"])("rejects invalid or orphaned ingredient ownership: %j", (sourceRecipeSlug) => {
    const raw = JSON.stringify({ version: 1, items: [{ ...rice, id: "one", checked: false, sourceRecipeSlug }], recipeSlugs: ["rice"] });
    storage.set(GROCERY_STORAGE_KEY, raw);
    expect(getGroceryList).toThrow(BrowserStorageError);
    expect(storage.get(GROCERY_STORAGE_KEY)).toBe(raw);
});

it("allows a recipe with no ingredients to be selected and removed", () => {
    addRecipeToGroceryList("instructions-only", []);
    expect(getGroceryRecipeSlugs()).toEqual(["instructions-only"]);
    expect(hasUntrackedGroceryItems()).toBe(false);
    removeRecipeFromGroceryList("instructions-only");
    expect(getGroceryRecipeSlugs()).toEqual([]);
});
