"use client";
import { 
    addRecipeToGroceryList,
    isRecipeInGroceryList,
    removeRecipeFromGroceryList,
    subscribeToGroceryRecipeSlugs,
 } from "@/lib/groceryList";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { Ingredient } from "@/types/recipe";
import { useGroceryAction } from "@/hooks/useGroceryAction";

type GroceryListButtonProps = {
    slug: string;
    ingredients: Ingredient[];
}

export default function GroceryListButton(props: GroceryListButtonProps) {
    const router  = useRouter();
    const { groceryActionError, runGroceryAction } = useGroceryAction();

    const isInGroceryList = useSyncExternalStore(
        subscribeToGroceryRecipeSlugs,
        () => isRecipeInGroceryList(props.slug),
        () => false
    );

    return (
        <>
        <button
            className="cursor-pointer rounded-lg border border-zinc-600 px-3 py-2 text-sm font-medium text-zinc-100 hover:bg-zinc-800"
            onClick={() => {
                if(isInGroceryList) {
                    const confirmed = confirm("Remove from Grocery List?");

                    if (!confirmed) {
                        return;
                    } 

                    if (runGroceryAction(() => removeRecipeFromGroceryList(props.slug, props.ingredients))) router.push("/");
                    return;
                }

                const confirmed = confirm("Add to Grocery List?");
                if (!confirmed) {
                    return;
                } 
                
                if (runGroceryAction(() => addRecipeToGroceryList(props.slug, props.ingredients))) router.push("/");
            }}
        >
            {isInGroceryList ? "Remove from Grocery List" : "Add to Grocery List"}
        </button>
        {groceryActionError && <p role="alert" className="text-sm text-red-300">{groceryActionError}</p>}
        </>
    );
}
