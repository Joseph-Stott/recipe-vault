import { apiErrorResponse } from "@/lib/apiErrors";
import { IMPORT_REQUEST_BYTES, WRITE_REQUEST_BYTES } from "@/lib/requestLimits";

type JsonRequestResult = { body: unknown; response?: never } | { response: Response; body?: never };

export async function readJsonRequest(request: Request, kind: "write" | "import" = "write"): Promise<JsonRequestResult> {
    const limit = kind === "import" ? IMPORT_REQUEST_BYTES : WRITE_REQUEST_BYTES;
    const tooLarge = () => ({ response: apiErrorResponse(kind === "import" ? "IMPORT_TOO_LARGE" : "REQUEST_TOO_LARGE") });
    const declaredLength = request.headers.get("Content-Length")?.trim();
    if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > limit) {
        await request.body?.cancel().catch(() => undefined);
        return tooLarge();
    }

    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
        reader = request.body?.getReader();
        if (!reader) return { response: apiErrorResponse("INVALID_JSON") };
        let bytes = 0;
        let text = "";
        const decoder = new TextDecoder();
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            bytes += value.byteLength;
            // Count actual bytes, even when Content-Length is absent or incorrect.
            if (bytes > limit) {
                await reader.cancel().catch(() => undefined);
                return tooLarge();
            }
            text += decoder.decode(value, { stream: true });
        }
        text += decoder.decode();
        return { body: JSON.parse(text) as unknown };
    } catch {
        return { response: apiErrorResponse("INVALID_JSON") };
    } finally {
        reader?.releaseLock();
    }
}
