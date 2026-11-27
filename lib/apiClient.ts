import { API_ERRORS, type ApiErrorCode } from "@/lib/apiErrors";

type RequestErrorCode = ApiErrorCode | "NETWORK_ERROR" | "INVALID_RESPONSE" | "REQUEST_FAILED";

export class ApiRequestError extends Error {
    constructor(message: string, public readonly status: number | null, public readonly code: RequestErrorCode) {
        super(message);
        this.name = "ApiRequestError";
    }
}

export function getApiErrorMessage(error: unknown, fallback: string) {
    return error instanceof ApiRequestError ? error.message : fallback;
}

function publicMessage(code: ApiErrorCode, body: Record<string, unknown>): string {
    if (code === "VALIDATION_ERROR" && typeof body.error === "string" &&
        body.error.trim() && body.error.length <= 1000 && !/[\u0000-\u001f\u007f]/.test(body.error)) {
        return body.error.trim();
    }
    if (code === "RECIPE_CONFLICT") return `${API_ERRORS[code].message}. Use a different title, or edit the existing recipe.`;
    if (code === "RECIPE_NOT_FOUND") return "This recipe no longer exists. Return to Recipes and reload the collection.";
    // Only validation errors carry variable public text. Never display raw server diagnostics.
    return API_ERRORS[code].message;
}

export async function apiFetch(url: string, fallback: string, options?: RequestInit): Promise<Response> {
    let response: Response;
    try {
        response = await (options === undefined ? fetch(url) : fetch(url, options));
    } catch {
        throw new ApiRequestError(`${fallback}. Check your connection. If this was a change, check the current state before retrying.`, null, "NETWORK_ERROR");
    }
    if (response.ok) return response;

    let body: unknown;
    try { body = await response.json(); } catch { /* HTML, empty, or unreadable error responses use the safe fallback. */ }
    if (body && typeof body === "object" && !Array.isArray(body) && "code" in body &&
        typeof body.code === "string" && Object.hasOwn(API_ERRORS, body.code)) {
        const code = body.code as ApiErrorCode;
        if (API_ERRORS[code].status === response.status) {
            throw new ApiRequestError(publicMessage(code, body as Record<string, unknown>), response.status, code);
        }
    }
    throw new ApiRequestError(`${fallback}. The result could not be confirmed. Please check the current state before retrying.`, response.status, "REQUEST_FAILED");
}

export async function readApiJson<T>(response: Response, fallback: string): Promise<T> {
    try {
        return await response.json() as T;
    } catch {
        throw new ApiRequestError(`${fallback}. The server returned an unreadable response. Check the current state before retrying.`, response.status, "INVALID_RESPONSE");
    }
}
