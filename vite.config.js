import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
    plugins: [react()],
    test: { environment: "jsdom", setupFiles: "./src/test/setup.ts" },
    build: {
        rollupOptions: {
            input: { sidepanel: resolve(__dirname, "sidepanel.html"), background: resolve(__dirname, "src/background/index.ts") },
            output: { entryFileNames: function (chunk) { return chunk.name === "background" ? "background.js" : "assets/[name]-[hash].js"; } },
        },
    },
});
