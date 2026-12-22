import { describe, expect, it } from "vitest";
import { depositFor, orderTotals } from "../src/order-math.js";

describe("importes del pedido", () => {
  it("ejemplo del dueño: L 1,200 → adelanto 600, saldo 600 (RN-01)", () => {
    const totals = orderTotals([{ unitPriceCents: 120000n, quantity: 1 }]);
    expect(totals).toEqual({ subtotalCents: 120000n, shippingCents: 0n, totalCents: 120000n, depositRequiredCents: 60000n });
  });

  it("el envío se suma al total pero no al 50 % (D-04, D-06)", () => {
    const totals = orderTotals([{ unitPriceCents: 120000n, quantity: 1 }], 15000n);
    expect(totals.depositRequiredCents).toBe(60000n);
    expect(totals.totalCents - totals.depositRequiredCents).toBe(75000n);
  });

  it("medio centavo se redondea hacia arriba y adelanto + saldo = total (T-23)", () => {
    const totals = orderTotals([{ unitPriceCents: 119999n, quantity: 1 }]);
    expect(totals.depositRequiredCents).toBe(60000n);
    expect(totals.totalCents - totals.depositRequiredCents).toBe(59999n);
    expect(depositFor(1n)).toBe(1n);
    expect(depositFor(0n)).toBe(0n);
  });

  it("varias líneas y cantidades", () => {
    const totals = orderTotals([{ unitPriceCents: 65000n, quantity: 2 }, { unitPriceCents: 90050n, quantity: 1 }]);
    expect(totals.subtotalCents).toBe(220050n);
    expect(totals.depositRequiredCents).toBe(110025n);
  });
});
