import { IMPORT_ENTRY_LIMIT, IMPORT_REQUEST_BYTES, WRITE_REQUEST_BYTES } from "@/lib/requestLimits";

// Shared public error contract. Keep database diagnostics out of these messages.
export const API_ERRORS = {
    INVALID_JSON: { status: 400, message: "Request body must be valid JSON" },
    VALIDATION_ERROR: { status: 400, message: "Check the submitted details and try again." },
    REQUEST_TOO_LARGE: { status: 413, message: `This request exceeds the ${WRITE_REQUEST_BYTES / 1024} KiB limit. Reduce its size and try again. No changes were saved.` },
    IMPORT_TOO_LARGE: { status: 413, message: `This import exceeds the limit of ${IMPORT_ENTRY_LIMIT} entries or ${IMPORT_REQUEST_BYTES / 1024 / 1024} MiB. Split it into smaller imports. No changes were saved.` },
    RECIPE_NOT_FOUND: { status: 404, message: "Recipe not found" },
    RECIPE_CONFLICT: { status: 409, message: "A recipe with this slug already exists" },
    IMPORT_CONFLICT: { status: 409, message: "Recipes changed during import. Reload to check the collection before importing again." },
    FAVORITE_CONFLICT: { status: 409, message: "Favorites changed in another request. Reload before changing favorites again." },
    WRITE_CONFLICT: { status: 409, message: "The data changed during this request. Check the latest state before trying again." },
    DATABASE_UNAVAILABLE: { status: 503, message: "The database is unavailable. Please try again later." },
    INTERNAL_ERROR: { status: 500, message: "The request could not be completed. Please try again later." },
} as const;

export type ApiErrorCode = keyof typeof API_ERRORS;

export function apiErrorResponse(code: ApiErrorCode, validationMessage?: string) {
    return Response.json({
        code,
        error: code === "VALIDATION_ERROR" && validationMessage ? validationMessage : API_ERRORS[code].message,
    }, { status: API_ERRORS[code].status, headers: { "Cache-Control": "no-store" } });
}
