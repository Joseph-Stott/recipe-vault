import type { Ingredient } from "@/types/recipe";
import {
    BrowserStorageError,
    GROCERY_STORAGE_KEY,
    isStoredGroceryList,
    isStoredGroceryState,
    isStoredSlugList,
    parseBrowserValue,
    readBrowserValue,
} from "@/lib/browserStorage";

export type GroceryListItem = Ingredient & {
    id: string;
    checked: boolean;
    sourceRecipeSlug?: string;
};
type GroceryState = { version: 1; items: GroceryListItem[]; recipeSlugs: string[] };

let cachedKey: string | undefined;
let cachedState: GroceryState;
const listeners = new Set<() => void>();

export function subscribeToGroceryList(listener: () => void) {
    listeners.add(listener);
    const onStorage = (event: StorageEvent) => {
        if (event.storageArea === localStorage && (event.key === null ||
            [GROCERY_STORAGE_KEY, "grocery-list", "grocery-recipe-slugs"].includes(event.key))) listener();
    };
    if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
    return () => {
        listeners.delete(listener);
        if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
    };
}

export const subscribeToGroceryRecipeSlugs = subscribeToGroceryList;

function getGroceryState(): GroceryState {
    const raw = readBrowserValue(GROCERY_STORAGE_KEY);
    if (raw !== null) {
        const key = `current:${raw}`;
        if (key === cachedKey) return cachedState;
        const state = parseBrowserValue<GroceryState>(GROCERY_STORAGE_KEY, raw, isStoredGroceryState);
        cachedState = state;
        cachedKey = key;
        return state;
    }

    // Read-only compatibility: a successful user action performs the migration.
    // Retain the original entries untouched; never merge them into a current record.
    const itemsRaw = readBrowserValue("grocery-list");
    const slugsRaw = readBrowserValue("grocery-recipe-slugs");
    const key = `legacy:${JSON.stringify([itemsRaw, slugsRaw])}`;
    if (key === cachedKey) return cachedState;
    const items = itemsRaw === null ? [] : parseBrowserValue<(Ingredient & { id?: string; checked?: boolean })[]>(
        "grocery-list", itemsRaw, isStoredGroceryList);
    const slugs = slugsRaw === null ? [] : parseBrowserValue<string[]>(
        "grocery-recipe-slugs", slugsRaw, isStoredSlugList);
    const state: GroceryState = {
        version: 1,
        items: items.map((item, index) => ({
            ...item,
            // Old ids are not guaranteed unique. Stable migration ids prevent a
            // checkbox from accidentally selecting another older item.
            id: `legacy-${index}`,
            checked: item.checked ?? false,
            // Older storage never recorded reliable recipe ownership.
            sourceRecipeSlug: undefined,
        })),
        recipeSlugs: [...new Set(slugs)],
    };
    cachedState = state;
    cachedKey = key;
    return state;
}

class GroceryWriteError extends Error {
    constructor(error: unknown) {
        const quota = error instanceof Error && error.name === "QuotaExceededError";
        super(quota
            ? "Your grocery change was not saved because browser storage is full. Free space for this site, then try the action again."
            : "Your grocery change was not saved. Allow browser storage for this site, then try the action again.");
    }
}

export function getGroceryActionError(error: unknown): string {
    if (error instanceof BrowserStorageError) {
        return error.reason === "invalid"
            ? "Your grocery data could not be read. Nothing was changed. Reload to open data recovery."
            : "Browser storage could not be accessed. Nothing was changed. Allow storage for this site, then try again.";
    }
    return error instanceof GroceryWriteError ? error.message : "The grocery action could not be completed. Please reload and try again.";
}

function saveGroceryState(state: GroceryState) {
    try {
        // Ingredients and selections commit together in one storage operation.
        // Keep an empty record on clear so retained legacy entries stay inactive.
        localStorage.setItem(GROCERY_STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
        throw new GroceryWriteError(error);
    }
    listeners.forEach((listener) => listener());
}

export function getGroceryList(): GroceryListItem[] {
    return getGroceryState().items;
}

export function getGroceryRecipeSlugs(): string[] {
    return getGroceryState().recipeSlugs;
}

export function isRecipeInGroceryList(slug: string) {
    return getGroceryRecipeSlugs().includes(slug);
}

export function hasUntrackedGroceryItems() {
    return getGroceryList().some((item) => item.sourceRecipeSlug === undefined);
}

export function addRecipeToGroceryList(slug: string, ingredients: Ingredient[]) {
    const state = getGroceryState();
    if (state.recipeSlugs.includes(slug)) return;
    saveGroceryState({
        ...state,
        items: [...state.items, ...ingredients.map((ingredient) => ({
            ...ingredient, id: crypto.randomUUID(), checked: false, sourceRecipeSlug: slug,
        }))],
        recipeSlugs: [...state.recipeSlugs, slug],
    });
}

export function removeRecipeFromGroceryList(slug: string) {
    const state = getGroceryState();
    if (!state.recipeSlugs.includes(slug)) return;
    // Use the contribution saved at add time, independent of later recipe edits.
    // Untracked older items remain available for explicit check-off/clear actions.
    const items = state.items.filter((item) => item.sourceRecipeSlug !== slug);
    saveGroceryState({ ...state, items, recipeSlugs: state.recipeSlugs.filter((value) => value !== slug) });
}

export function toggleGroceryItemsChecked(ids: string[]) {
    const state = getGroceryState();
    const selected = new Set(ids);
    const checked = state.items.some((item) => selected.has(item.id) && !item.checked);
    const items = state.items.map((item) => selected.has(item.id) ? { ...item, checked } : item);
    saveGroceryState({ ...state, items });
    return items;
}

export function clearCheckedGroceryItems() {
    const state = getGroceryState();
    const items = state.items.filter((item) => !item.checked);
    saveGroceryState({ ...state, items });
    return items;
}

export function clearGroceryList() {
    // Validate/read first: damaged data requires explicit recovery confirmation.
    getGroceryState();
    saveGroceryState({ version: 1, items: [], recipeSlugs: [] });
}
