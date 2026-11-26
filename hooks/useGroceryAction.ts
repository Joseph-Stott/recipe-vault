"use client";

import { useState } from "react";
import { getGroceryActionError } from "@/lib/groceryList";

export function useGroceryAction() {
    const [groceryActionError, setGroceryActionError] = useState<string | null>(null);

    function runGroceryAction(action: () => void): boolean {
        try {
            action();
            setGroceryActionError(null);
            return true;
        } catch (error) {
            setGroceryActionError(getGroceryActionError(error));
            return false;
        }
    }

    return { groceryActionError, runGroceryAction };
}
