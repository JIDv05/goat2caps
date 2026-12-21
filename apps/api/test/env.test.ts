import { describe, expect, it } from "vitest";
import { EnvironmentValidationError, loadEnvironment } from "../src/config/env.js";

describe("variables de entorno", () => {
  it("exige MONGODB_URI y solo informa el nombre de la variable", () => {
    expect(() => loadEnvironment({})).toThrow(EnvironmentValidationError);
    try {
      loadEnvironment({});
    } catch (error) {
      expect((error as EnvironmentValidationError).invalidVariables).toEqual(["MONGODB_URI"]);
    }
  });

  it("en producción las cookies son Secure por defecto y no se permite desactivarlas", () => {
    const production = loadEnvironment({ MONGODB_URI: "mongodb://x", NODE_ENV: "production" });
    expect(production.SESSION_COOKIE_SECURE).toBe(true);
    expect(() => loadEnvironment({ MONGODB_URI: "mongodb://x", NODE_ENV: "production", SESSION_COOKIE_SECURE: "false" }))
      .toThrow(EnvironmentValidationError);
  });

  it("rechaza orígenes con ruta", () => {
    expect(() => loadEnvironment({ MONGODB_URI: "mongodb://x", ALLOWED_ORIGINS: "http://a.com/path" }))
      .toThrow(EnvironmentValidationError);
  });
});
