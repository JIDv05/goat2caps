import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // En desarrollo la web y la API comparten origen a través del proxy: cookies sin CORS.
    proxy: { "/api": "http://127.0.0.1:3000", "/health": "http://127.0.0.1:3000" }
  },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.{ts,tsx}"],
    setupFiles: ["test/setup.ts"]
  }
});
