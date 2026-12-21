import { describe, expect, it } from "vitest";
import { normalizePhone, phoneProblem } from "../src/phone.js";

describe("teléfonos", () => {
  it("acepta números de Honduras y los normaliza con 504", () => {
    expect(phoneProblem("9999-9999")).toBe("");
    expect(normalizePhone("9999-9999")).toBe("50499999999");
    expect(normalizePhone("+504 9999 9999")).toBe("50499999999");
  });

  it("acepta EE. UU. y números internacionales con +", () => {
    expect(normalizePhone("(305) 555-1234")).toBe("13055551234");
    expect(phoneProblem("+34 600 000 000")).toBe("");
  });

  it("rechaza números inválidos o con más de 15 dígitos", () => {
    expect(phoneProblem("123")).not.toBe("");
    expect(phoneProblem("+1234567890123456")).not.toBe("");
    expect(phoneProblem("abc")).not.toBe("");
  });
});
