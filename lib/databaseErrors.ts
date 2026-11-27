import { Prisma } from "@/lib/generated/prisma/client";
import { apiErrorResponse, type ApiErrorCode } from "@/lib/apiErrors";

const unavailableCodes = new Set(["P1000", "P1001", "P1002", "P1003", "P1008", "P1010", "P1011", "P1017", "P2024", "P2037"]);

export async function withDatabaseErrors(
    operation: string,
    action: () => Promise<Response>,
    conflicts: Partial<Record<string, ApiErrorCode>> = {},
): Promise<Response> {
    try {
        return await action();
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            const code = conflicts[error.code];
            if (code) return apiErrorResponse(code);
            if (error.code === "P2034") return apiErrorResponse("WRITE_CONFLICT");
            if (unavailableCodes.has(error.code)) {
                console.error(`Failed to ${operation}`, error);
                return apiErrorResponse("DATABASE_UNAVAILABLE");
            }
        }
        console.error(`Failed to ${operation}`, error);
        if (error instanceof Prisma.PrismaClientInitializationError) {
            return apiErrorResponse("DATABASE_UNAVAILABLE");
        }
        return apiErrorResponse("INTERNAL_ERROR");
    }
}
