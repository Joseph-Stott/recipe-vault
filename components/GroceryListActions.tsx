"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import {
    addRecipeToGroceryList, isRecipeInGroceryList,
    removeRecipeFromGroceryList, subscribeToGroceryRecipeSlugs,
} from "@/lib/groceryList";
import { useGroceryAction } from "@/hooks/useGroceryAction";
import type { Ingredient } from "@/types/recipe";
import LegacyGroceryNotice from "@/components/LegacyGroceryNotice";

export default function GroceryListActions({ slug, ingredients }: { slug: string; ingredients: Ingredient[] }) {
    const router = useRouter();
    const { groceryActionError, runGroceryAction } = useGroceryAction();
    const isInGroceryList = useSyncExternalStore(
        subscribeToGroceryRecipeSlugs, () => isRecipeInGroceryList(slug), () => false,
    );
    const buttonClass = "cursor-pointer rounded-lg border border-zinc-600 px-3 py-2 text-sm font-medium text-zinc-100 hover:bg-zinc-800";

    function changeSelection() {
        if (!confirm(isInGroceryList ? "Remove from Grocery List?" : "Add to Grocery List?")) return;
        const saved = runGroceryAction(() => {
            if (isInGroceryList) removeRecipeFromGroceryList(slug);
            else addRecipeToGroceryList(slug, ingredients);
        });
        if (saved) router.push("/");
    }

    return (
        <section className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
                <button className={buttonClass} onClick={changeSelection}>
                    {isInGroceryList ? "Remove from Grocery List" : "Add to Grocery List"}
                </button>
                <Link className={buttonClass} href="/grocery-list">View Grocery List</Link>
            </div>
            {groceryActionError && <p role="alert" className="text-sm text-red-300">{groceryActionError}</p>}
            {isInGroceryList && (
                <p className="text-sm text-zinc-400">
                    Recipe edits do not change items already on your grocery list.
                    {" "}Remove and add this recipe again to use its latest ingredients.
                </p>
            )}
            <LegacyGroceryNotice />
        </section>
    );
}
