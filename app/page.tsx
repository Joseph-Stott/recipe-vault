"use client";

import SearchBar from "@/components/SearchBar";
import Link from "next/link";
import { useState } from "react";
import { Recipe } from "@/types/recipe";
import FavoriteRecipesSection from "@/components/FavoriteRecipesSection";
import GroceryRecipesSection from "@/components/GroceryRecipesSection";
import RecipeList from "@/components/RecipeList";
import { useHomeRecipeData } from "@/hooks/useHomeRecipeData";
import StatusPanel from "@/components/StatusPanel";
import LegacyRecoveryDownload from "@/components/LegacyRecoveryDownload";
import { useGroceryAction } from "@/hooks/useGroceryAction";
import LegacyGroceryNotice from "@/components/LegacyGroceryNotice";
import FavoriteReloadAction from "@/components/FavoriteReloadAction";

export default function Home() {
  
  const [searchText, setSearchText] = useState("");
  const { groceryActionError, runGroceryAction } = useGroceryAction();

  const {
    allRecipes,
    filteredRecipes,
    groceryRecipes,
    sortedFavoriteRecipes,
    sortedRecipes,
    groceryList,
    databaseRecipesLoaded,
    databaseRecipeLoadError,
    recipeMigrationError,
    favoriteRecipeLoadError,
    favoriteRecipeImportError,
    favoriteRecipeUpdateError,
    favoriteRecipeNeedsReload,
    localRecipesToImport,
    isImportingRecipes,
    importRecipeMessage,
    importLocalRecipes,
    removeGroceryRecipe,
  } = useHomeRecipeData(searchText);

  // Removes a recipe from the grocery list after user confirmation.
  function handleRemoveGroceryRecipe(recipe: Recipe) {
    const confirmed = confirm(
      `Remove "${recipe.title}" from grocery list?`
    );

    if (!confirmed) {
      return;
    }

    runGroceryAction(() => removeGroceryRecipe(recipe));
  }

  const canShowRecipeList =
    allRecipes.length > 0 ||
    (databaseRecipesLoaded && !databaseRecipeLoadError);

  return (
    <main className="flex min-h-svh flex-col items-center justify-start bg-black px-6 pb-28 pt-16 font-sans text-zinc-100">
      {groceryActionError && <p role="alert" className="mb-4 max-w-sm text-center text-sm text-red-300">{groceryActionError}</p>}
      <LegacyGroceryNotice />
      <GroceryRecipesSection
        recipes={groceryRecipes}
        onRemoveRecipe={handleRemoveGroceryRecipe}
      />
      <FavoriteRecipesSection
        recipes={sortedFavoriteRecipes}
        groceryList={groceryList}
      />
      <div className="flex flex-col gap-4">
        <h1 className="text-center text-3xl font-semibold tracking-tight text-zinc-50">
          Recipe Vault
        </h1>
        <p className="mt-4 max-w-md text-center text-lg leading-8 text-zinc-400">
          Store, organize, and search your favorite recipes
        </p>
        <p 
          title="Total recipes available"
          className="text-center text-sm text-zinc-500"
        >
          {allRecipes.length} recipe{allRecipes.length === 1 ? "" : "s"} available
        </p>
        <Link 
          title="View grocery list"
          className="w-full max-w-sm rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-center font-medium text-zinc-100 transition-colors duration-200 hover:border-zinc-500 hover:bg-zinc-800"
          href="/grocery-list"
        >
          View Grocery List
        </Link>
        <a
          title="Download recipe backup"
          className="w-full max-w-sm rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-center font-medium text-zinc-100 transition-colors duration-200 hover:border-zinc-500 hover:bg-zinc-800"
          href="/api/recipes/export"
          download
        >
          Export Backup
        </a>
        <LegacyRecoveryDownload />
        <SearchBar
          searchText={searchText}
          setSearchText={setSearchText}
        />
        {!databaseRecipesLoaded && (
          <StatusPanel title="Loading recipes">
            Connecting to the recipe database...
          </StatusPanel>
        )}
        {databaseRecipeLoadError && (
          <StatusPanel title="Recipes unavailable" tone="error">
            {databaseRecipeLoadError} Check the database connection and refresh the page.
          </StatusPanel>
        )}
        {(favoriteRecipeLoadError ||
          favoriteRecipeImportError ||
          favoriteRecipeUpdateError) && (
          <StatusPanel title="Favorites need attention" tone="warning"
            action={favoriteRecipeNeedsReload ? <FavoriteReloadAction /> : undefined}>
            <p role="alert">{favoriteRecipeUpdateError ||
              favoriteRecipeImportError ||
              favoriteRecipeLoadError}</p>
          </StatusPanel>
        )}
        {recipeMigrationError && (
          <StatusPanel title="Browser cleanup needs attention" tone="warning">
            {recipeMigrationError}
          </StatusPanel>
        )}
        {localRecipesToImport.length > 0 && (
          <section className="flex w-full max-w-sm flex-col gap-2 rounded-lg border border-zinc-700 bg-zinc-900 p-3 text-center text-sm text-zinc-300">
            <p>
              {localRecipesToImport.length} local recipe{localRecipesToImport.length === 1 ? "" : "s"} can be copied into the database.
            </p>
            <button
              title="Import local recipes"
              className="cursor-pointer rounded-lg border border-zinc-600 px-3 py-2 font-medium text-zinc-100 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
              disabled={isImportingRecipes || !databaseRecipesLoaded || Boolean(databaseRecipeLoadError || recipeMigrationError)}
              onClick={importLocalRecipes}
            >
              {isImportingRecipes ? "Importing..." : "Import Local Recipes"}
            </button>
          </section>
        )}
        {importRecipeMessage && (
          <p role="status" className="max-w-sm text-center text-sm text-zinc-400">
            {importRecipeMessage}
          </p>
        )}
        {canShowRecipeList && (
          <RecipeList
            recipes={sortedRecipes}
            groceryList={groceryList}
            searchText={searchText}
            filteredRecipeCount={filteredRecipes.length}
          />
        )}
        <Link 
          title="Create a new recipe"
          href="/add-recipe"
          className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] right-[calc(1.5rem+env(safe-area-inset-right))] cursor-pointer rounded-lg border border-zinc-600 bg-black/80 px-3 py-2 text-center text-sm font-medium text-zinc-100 backdrop-blur hover:bg-zinc-800"
        >
          Add Recipe
        </Link>
      </div>
    </main>
  );
}
