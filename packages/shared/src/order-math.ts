/**
 * Cálculo único de importes de un pedido (lo usan la API, que decide, y la web, que solo
 * muestra una vista previa). Todo en centavos `bigint`.
 *  - D-03/D-04: adelanto = 50 % del precio de las gorras (stock y encargo por igual).
 *  - D-06: el envío nacional se suma al total y se cobra con el saldo; no entra en el 50 %.
 *  - T-23: medio centavo se redondea hacia arriba en el adelanto; adelanto + saldo = total.
 */
export const DEPOSIT_BPS = 5000n;

export interface OrderLineAmount {
  unitPriceCents: bigint;
  quantity: number;
}

export interface OrderTotals {
  subtotalCents: bigint;
  shippingCents: bigint;
  totalCents: bigint;
  depositRequiredCents: bigint;
}

export function lineTotal(line: OrderLineAmount): bigint {
  if (!Number.isInteger(line.quantity) || line.quantity < 1) throw new RangeError("Cantidad inválida");
  return line.unitPriceCents * BigInt(line.quantity);
}

/** Adelanto sobre una base: base × bps / 10 000, redondeado hacia arriba al centavo. */
export function depositFor(baseCents: bigint, bps: bigint = DEPOSIT_BPS): bigint {
  if (baseCents < 0n) throw new RangeError("Base negativa");
  return (baseCents * bps + 9_999n) / 10_000n;
}

export function orderTotals(lines: readonly OrderLineAmount[], shippingCents: bigint = 0n, bps: bigint = DEPOSIT_BPS): OrderTotals {
  if (shippingCents < 0n) throw new RangeError("Envío negativo");
  const subtotalCents = lines.reduce((sum, line) => sum + lineTotal(line), 0n);
  return {
    subtotalCents,
    shippingCents,
    totalCents: subtotalCents + shippingCents,
    depositRequiredCents: depositFor(subtotalCents, bps)
  };
}
