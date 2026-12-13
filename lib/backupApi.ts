import { apiFetch, ApiRequestError } from "@/lib/apiClient";
import { isBackupTimestamp, validateRecipeBackup } from "@/lib/recipeBackupValidation";

export type BackupDownload = { contents: string; filename: string; warning?: string };

export async function getRecipeBackup(): Promise<BackupDownload> {
    const response = await apiFetch("/api/recipes/export", "Failed to export backup", { cache: "no-store" });
    try {
        // Reject invalid UTF-8 and preserve any byte order mark in the download.
        const contents = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await response.arrayBuffer());
        const backup: unknown = JSON.parse(contents.replace(/^\uFEFF/, ""));
        // Only recognizable exports can be offered for manual recovery.
        if (!backup || typeof backup !== "object" || "error" in backup ||
            !("app" in backup) || backup.app !== "recipe-vault" ||
            !("exportedAt" in backup) || !isBackupTimestamp(backup.exportedAt) ||
            !("recipeCount" in backup) ||
            !("recipes" in backup) || !Array.isArray(backup.recipes) ||
            !("favoriteRecipeSlugs" in backup) || !Array.isArray(backup.favoriteRecipeSlugs)) {
            throw new Error("Invalid backup envelope");
        }
        const date = backup.exportedAt.slice(0, 10);
        const result = validateRecipeBackup(backup);
        if (!result.valid) {
            return { contents, filename: `recipe-vault-recovery-${date}.json`, warning: result.error };
        }
        return { contents, filename: `recipe-vault-backup-${date}.json` };
    } catch {
        throw new ApiRequestError("The server did not return a readable recipe backup. No file was downloaded. Please try again.", response.status, "INVALID_RESPONSE");
    }
}
