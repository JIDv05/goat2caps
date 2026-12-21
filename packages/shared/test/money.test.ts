import { describe, expect, it } from "vitest";
import { centsToDecimalText, decimalTextToCents, formatLempiras, parseLempirasInput } from "../src/money.js";

describe("dinero en centavos", () => {
  it("convierte texto decimal a centavos sin coma flotante", () => {
    expect(decimalTextToCents("1200")).toBe(120000n);
    expect(decimalTextToCents("0.1")).toBe(10n);
    expect(decimalTextToCents("1199.99")).toBe(119999n);
  });

  it("formatea lempiras", () => {
    expect(formatLempiras(120000n)).toBe("L 1,200.00");
    expect(centsToDecimalText(60000n)).toBe("600.00");
  });

  it("lee montos como se escriben en Honduras y rechaza formatos ambiguos", () => {
    expect(parseLempirasInput("L 1,200.00")).toEqual({ ok: true, cents: 120000n });
    expect(parseLempirasInput("1,50")).toEqual({ ok: false, problem: "comma-decimals" });
    expect(parseLempirasInput("-5")).toEqual({ ok: false, problem: "negative" });
  });
});
