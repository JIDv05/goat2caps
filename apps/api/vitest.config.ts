import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // Cada archivo levanta su propio replica set en memoria: tiempos holgados.
    testTimeout: 60_000,
    hookTimeout: 180_000,
    fileParallelism: false
  }
});
