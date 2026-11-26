"use client";

import { useSyncExternalStore } from "react";
import { hasUntrackedGroceryItems, subscribeToGroceryList } from "@/lib/groceryList";

export default function LegacyGroceryNotice() {
    const hasOlderItems = useSyncExternalStore(subscribeToGroceryList, hasUntrackedGroceryItems, () => false);
    if (!hasOlderItems) return null;

    return (
        <p className="mx-auto max-w-sm rounded-lg border border-amber-800 bg-amber-950/30 p-3 text-sm text-amber-200">
            Some older grocery items have no recipe link. Removing a recipe keeps those items.
            {" "}Check them off and clear purchased items from the grocery list, or clear the whole list.
        </p>
    );
}
