import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => ({
    resolve: {
        alias: {
            "@": fileURLToPath(new URL(".", import.meta.url)),
        },
    },
    test: {
        include: mode === "postgres" ? ["integration/**/*.test.ts"] : ["tests/**/*.test.ts"],
        environment: "node",
    },
}));
