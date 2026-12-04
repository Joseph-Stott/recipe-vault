import { expect, it, vi } from "vitest";
import { readJsonRequest } from "@/lib/readJsonRequest";
import { IMPORT_REQUEST_BYTES, WRITE_REQUEST_BYTES } from "@/lib/requestLimits";

const request = (body: string, headers?: HeadersInit) => new Request("http://localhost/api", { method: "POST", body, headers });

it.each([
    ["write", WRITE_REQUEST_BYTES], ["import", IMPORT_REQUEST_BYTES],
] as const)("accepts the exact %s byte limit and rejects one byte more", async (kind, limit) => {
    const exact = JSON.stringify("a".repeat(limit - 2));
    const accepted = await readJsonRequest(request(exact), kind);
    expect(accepted.response).toBeUndefined();
    expect((accepted.body as string).length).toBe(limit - 2);
    const rejected = await readJsonRequest(request(exact + " "), kind);
    expect(rejected.response?.status).toBe(413);
    expect(await rejected.response?.json()).toMatchObject({ code: kind === "import" ? "IMPORT_TOO_LARGE" : "REQUEST_TOO_LARGE" });
});

it.each([undefined, "1", "invalid"])("counts UTF-8 bytes even with Content-Length %s", async (length) => {
    const body = JSON.stringify("é".repeat(WRITE_REQUEST_BYTES / 2));
    expect(body.length).toBeLessThan(WRITE_REQUEST_BYTES);
    const result = await readJsonRequest(request(body, length === undefined ? undefined : { "Content-Length": length }));
    expect(result.response?.status).toBe(413);
});

it("rejects an oversized declared length before reading the body", async () => {
    const input = request("{}", { "Content-Length": String(WRITE_REQUEST_BYTES + 1) });
    const read = vi.spyOn(input.body!, "getReader");
    const result = await readJsonRequest(input);
    expect(result.response?.status).toBe(413);
    expect(read).not.toHaveBeenCalled();
});

function streamed(chunks: Uint8Array[], cancel = vi.fn()) {
    let index = 0;
    const body = new ReadableStream<Uint8Array>({
        pull(controller) {
            if (index < chunks.length) controller.enqueue(chunks[index++]);
            else controller.close();
        }, cancel,
    });
    return new Request("http://localhost/api", { method: "POST", body, duplex: "half" } as RequestInit & { duplex: "half" });
}

it("decodes multibyte characters split between chunks", async () => {
    const bytes = new TextEncoder().encode('{"title":"🍚 café"}');
    const result = await readJsonRequest(streamed([...bytes].map((byte) => new Uint8Array([byte]))));
    expect(result).toEqual({ body: { title: "🍚 café" } });
});

it("cancels an oversized stream and releases the reader", async () => {
    const cancel = vi.fn();
    const input = streamed([new Uint8Array(WRITE_REQUEST_BYTES), new Uint8Array(1), new Uint8Array(100)], cancel);
    expect((await readJsonRequest(input)).response?.status).toBe(413);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(input.body?.locked).toBe(false);
});

it.each(["", "{broken"])("keeps malformed JSON errors distinct: %j", async (body) => {
    const result = await readJsonRequest(request(body));
    expect(result.response?.status).toBe(400);
    expect(await result.response?.json()).toEqual({ code: "INVALID_JSON", error: "Request body must be valid JSON" });
});

it("handles an interrupted request without exposing stream diagnostics", async () => {
    const body = new ReadableStream({ start(controller) { controller.error(new Error("private diagnostic")); } });
    const input = new Request("http://localhost/api", { method: "POST", body, duplex: "half" } as RequestInit & { duplex: "half" });
    expect(await (await readJsonRequest(input)).response?.json()).toEqual({ code: "INVALID_JSON", error: "Request body must be valid JSON" });
    expect(input.body?.locked).toBe(false);
});
