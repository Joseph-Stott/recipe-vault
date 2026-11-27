"use client";
import { getApiErrorMessage, logUnexpectedApiError } from "@/lib/apiClient";

import {
    useState,
    useSyncExternalStore,
} from "react";
import { IngredientDraft, Recipe } from "@/types/recipe";
import { useParams, useRouter } from "next/navigation";
import {
    deleteSavedRecipe,
    getSavedRecipes,
    retireSavedRecipes,
    subscribeToSavedRecipes,
    updateSavedRecipe,
} from "@/lib/recipeStorage";
import RecipeForm from "@/components/RecipeForm";
import {
    buildRecipeFromForm,
    getAllRecipes,
} from "@/lib/recipeService";
import { validateRecipeForm } from "@/lib/recipeValidation";
import {
    deleteDatabaseRecipe,
    updateDatabaseRecipe,
} from "@/lib/recipeApi";
import StatusPanel from "@/components/StatusPanel";
import { useDatabaseRecipes } from "@/hooks/useDatabaseRecipes";
import { getFavoriteRecipeSlugs, retireFavoriteRecipes } from "@/lib/favorites";
import { preserveLegacyData } from "@/lib/legacyRecovery";
import BackButton from "@/components/BackButton";

const EMPTY_SAVED_RECIPES: ReturnType<typeof getSavedRecipes> = [];

type EditRecipeFormProps = {
    recipe: Recipe;
    allRecipes: Recipe[];
    isDatabaseRecipe: boolean;
};

export default function EditRecipePage() {
    const params = useParams();

    const savedRecipes = useSyncExternalStore(
        subscribeToSavedRecipes,
        getSavedRecipes,
        () => EMPTY_SAVED_RECIPES
    );

    const {
        databaseRecipes, databaseRecipesLoaded, databaseRecipeLoadError, recipeMigrationError,
    } = useDatabaseRecipes();



    const combinedSavedRecipes = Array.from(
        new Map(
            [...savedRecipes, ...databaseRecipes].map((recipe) => [
                recipe.slug,
                recipe,
            ])
        ).values()
    );

    const allRecipes = getAllRecipes(combinedSavedRecipes);

    const recipe = allRecipes.find(
        (recipe) => recipe.slug === params.slug
    );

    const isDatabaseRecipe = databaseRecipes.some(
        (databaseRecipe) => databaseRecipe.slug === recipe?.slug
    );

    if (!databaseRecipesLoaded) {
        return (
            <main className="flex min-h-screen flex-col items-center justify-start bg-black px-6 py-16 font-sans text-zinc-100">
                <StatusPanel title="Loading recipe">
                    Connecting to the recipe database...
                </StatusPanel>
            </main>
        );
    }

    if (databaseRecipeLoadError) {
        return (
            <main className="flex min-h-screen flex-col items-center justify-start bg-black px-6 py-16 font-sans text-zinc-100">
                <StatusPanel
                    title="Recipe unavailable"
                    tone="error"
                    action={<BackButton />}
                >
                    {databaseRecipeLoadError} Check the database connection and try again.
                </StatusPanel>
            </main>
        );
    }

    if (recipeMigrationError) {
        return (
            <main className="flex min-h-screen flex-col items-center bg-black px-6 py-16 text-zinc-100">
                <StatusPanel title="Browser cleanup needs attention" tone="warning" action={<BackButton />}>
                    {recipeMigrationError}
                </StatusPanel>
            </main>
        );
    }

    if (!recipe) {
        return (
            <main className="flex min-h-screen flex-col items-center justify-start bg-black px-6 py-16 font-sans text-zinc-100">
                <StatusPanel
                    title="Recipe not found"
                    tone="warning"
                    action={<BackButton />}
                >
                    This recipe is not available in the current collection.
                </StatusPanel>
            </main>
        );
    }

    return (
        <EditRecipeForm
            key={recipe.slug}
            recipe={recipe}
            allRecipes={allRecipes}
            isDatabaseRecipe={isDatabaseRecipe}
        />
    );
}

function EditRecipeForm({
    recipe,
    allRecipes,
    isDatabaseRecipe,
}: EditRecipeFormProps) {
    const router = useRouter();

    const [title, setTitle] = useState(recipe.title);

    const [timeCategory, setTimeCategory] =
        useState<Recipe["timeCategory"]>(recipe.timeCategory);

    const [structuredIngredients, setStructuredIngredients] =
        useState<IngredientDraft[]>(
            recipe.structuredIngredients || []
        );

    const [cookInstructionsText, setCookInstructionsText] =
        useState(
            recipe.cookInstructions
                ? recipe.cookInstructions.join("\n")
                : ""
        );

    const [cookBook, setCookBook] = useState(
        recipe.cookBook || ""
    );

    const [pageNumber, setPageNumber] = useState(
        recipe.pageNumber
            ? recipe.pageNumber.toString()
            : ""
    );

    const [errorMessages, setErrorMessages] =
        useState<string[]>([]);

    const [isSaving, setIsSaving] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);

    return (
        <main className="flex min-h-screen flex-col items-center justify-start bg-black px-6 py-16 font-sans text-zinc-100">
            <div className="relative flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-zinc-700 bg-zinc-900 p-4 text-center text-zinc-100">
                <h1 className="flex items-center justify-center">
                    Edit a Recipe
                </h1>

                <button
                    title="Delete recipe"
                    aria-label="Delete recipe"
                    className={`
                        absolute right-4 top-4 cursor-pointer text-base
                        transition-all duration-300
                        hover:scale-125
                        disabled:cursor-not-allowed disabled:opacity-40
                    `}
                    disabled={isDeleting || isSaving}
                    onClick={async () => {
                        const confirmed = confirm(
                            "Delete this recipe? This action cannot be undone."
                        );

                        if (!confirmed) {
                            return;
                        }

                        setIsDeleting(true);
                        setErrorMessages([]);
                        let deleted = false;

                        try {
                            // Preserve pending favorites before deleting their recipe. Do not
                            // retire them unless deletion actually succeeds.
                            preserveLegacyData([], getFavoriteRecipeSlugs().filter((slug) => slug.trim() === recipe.slug));
                            if (isDatabaseRecipe) {
                                // Also catch a copy written by another tab since this page loaded.
                                retireSavedRecipes([recipe.slug]);
                                await deleteDatabaseRecipe(recipe.slug);
                            } else {
                                deleteSavedRecipe(recipe.slug);
                            }
                            deleted = true;
                            retireFavoriteRecipes([recipe.slug]);

                            router.refresh();
                            router.push("/");
                        } catch (error) {
                            logUnexpectedApiError(
                                "Failed to delete recipe",
                                error
                            );
                            setErrorMessages([
                                deleted
                                    ? "Recipe was deleted, but browser favorite cleanup could not finish. Check browser storage and return to Recipes."
                                    : getApiErrorMessage(error, "Deletion could not be confirmed. Check the connection and browser storage, then reload before trying again."),
                            ]);
                        } finally {
                            setIsDeleting(false);
                        }
                    }}
                >
                    🗑️
                </button>

                <RecipeForm
                    title={title}
                    setTitle={setTitle}
                    timeCategory={timeCategory}
                    setTimeCategory={setTimeCategory}
                    structuredIngredients={structuredIngredients}
                    setStructuredIngredients={
                        setStructuredIngredients
                    }
                    cookInstructionsText={cookInstructionsText}
                    setCookInstructionsText={
                        setCookInstructionsText
                    }
                    cookBook={cookBook}
                    setCookBook={setCookBook}
                    pageNumber={pageNumber}
                    setPageNumber={setPageNumber}
                    submitButtonText="Update Recipe"
                    onSubmit={async () => {
                        const existingSlugs = allRecipes.map(
                            (recipe) => recipe.slug
                        );

                        const validation = validateRecipeForm({
                            title,
                            structuredIngredients,
                            existingSlugs,
                            currentSlug: recipe.slug,
                            pageNumber,
                        });

                        if (!validation.valid) {
                            setErrorMessages(
                                validation.messages
                            );
                            return;
                        }

                        const newRecipe = buildRecipeFromForm({
                            slug: recipe.slug,
                            title,
                            timeCategory,
                            structuredIngredients:
                                validation.filteredIngredients,
                            cookInstructionsText,
                            cookBook,
                            pageNumber,
                        });

                        const confirmed = confirm(
                            "Save changes to this recipe?"
                        );

                        if (!confirmed) {
                            return;
                        }

                        setIsSaving(true);
                        setErrorMessages([]);

                        try {
                            if (isDatabaseRecipe) {
                                await updateDatabaseRecipe(newRecipe);
                            } else {
                                updateSavedRecipe(newRecipe);
                            }

                            router.refresh();
                            router.push("/");
                        } catch (error) {
                            logUnexpectedApiError(
                                "Failed to update recipe",
                                error
                            );
                            setErrorMessages([
                                getApiErrorMessage(error, "Failed to update recipe. Please try again."),
                            ]);
                        } finally {
                            setIsSaving(false);
                        }
                    }}
                    errorMessages={errorMessages}
                    setErrorMessages={setErrorMessages}
                    submitDisabled={isSaving || isDeleting}
                />
            </div>
        </main>
    );
}
