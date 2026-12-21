# ENTREGABLE 4 — Flujos de negocio (Etapa 1)

> GOAT2CAPS · Versión 0.1 · 2026-12-21
> Las reglas marcadas **[RN]** vienen del encargo del dueño. Las marcadas **[P-xx]** están pendientes (ver `06-PENDIENTES.md`) y el sistema no las inventa.

## 0. Reglas de negocio de referencia

| ID | Regla |
|---|---|
| RN-01 | Encargo (bajo pedido): adelanto obligatorio del **50 %** del precio de venta; el 50 % restante se cobra cuando el producto llegó y antes de coordinar la entrega o envío. |
| RN-02 | Un pedido bajo encargo no avanza a adquisición sin adelanto **verificado**. |
| RN-03 | No se cierra una entrega con saldo pendiente. |
| RN-04 | Cada pago es un registro independiente: tipo, monto, fecha, referencia bancaria, comprobante, estado de verificación y usuario verificador. |
| RN-05 | Un comprobante enviado no es un pago verificado. |
| RN-06 | Tiempo de adquisición estimado de 7 días, editable por el administrador; no es garantía. |
| RN-07 | Política de pago de productos en stock: **no definida** (configurable después). |
| RN-08 | Cancelaciones negociadas por WhatsApp; sin devolución ni retención automática; todo se registra manualmente y se conserva el movimiento original. |
| RN-09 | Una adquisición no se marca recibida hasta que el administrador confirma la recepción. |
| RN-10 | Trazabilidad Producto → Pedido → Adquisición → Recepción. |

Ejemplo de referencia (RN-01): precio L 1,200.00 → adelanto L 600.00 → saldo L 600.00 → total L 1,200.00. En centavos: 120000 → 60000 + 60000.
Si el total tiene centavos impares (p. ej. L 1,199.99), el reparto exacto es un pendiente (P-03); la propuesta técnica es `adelanto = ceil(total/2)`, `saldo = total − adelanto`, garantizando que sumen exactamente el total.

## 1. Compra bajo pedido (encargo)

```
Cliente (WhatsApp) → Admin confirma disponibilidad/precio/condiciones
 → [1] Registrar pedido (REGISTERED)
 → [2] Registrar adelanto (Payment DEPOSIT, SUBMITTED, con comprobante)
 → [3] Verificar comprobante (VERIFIED) ⇒ pedido CONFIRMED
 → [4] Crear/solicitar adquisición al proveedor ⇒ ítem REQUESTED, pedido IN_ACQUISITION
 → [5] Confirmar recepción ⇒ ítem RECEIVED, stock reservado al pedido ⇒ AWAITING_BALANCE
 → [6] Solicitar saldo (mensaje WhatsApp con monto) → registrar pago BALANCE (SUBMITTED)
 → [7] Verificar saldo ⇒ balanceDue = 0 ⇒ READY_FOR_DELIVERY
 → [8] Crear entrega (local/nacional) → despachar → completar ⇒ DELIVERED
```

| Paso | Endpoint | Validaciones del backend | Efectos (en una transacción) |
|---|---|---|---|
| 1 | `POST /orders` | Cliente existe; productos activos con `onDemand.enabled` para líneas ON_DEMAND; precio tomado del sistema (si el admin cambia el precio negociado: P-10); `Idempotency-Key` | Crea `order` con código, snapshots, `paymentPlan` (50 % según `settings.onDemandDepositBps`), `balanceDueCents = total`; auditoría `order.created` |
| 2 | `POST /orders/:id/payments` (`type: DEPOSIT`) | Pedido `REGISTERED`; monto > 0; referencia bancaria si es transferencia; archivo de comprobante válido | Crea `payment` `SUBMITTED`; `pendingVerificationCents += monto`; **no** cambia `paidVerifiedCents`; auditoría |
| 3 | `POST /payments/:id/verify` | Permiso `payments:verify`; pago `SUBMITTED`; referencia no duplicada; el monto verificado acumulado ≥ `depositRequiredCents` para confirmar (si es menor, el pago se verifica pero el pedido sigue `REGISTERED` — abonos parciales: P-04) | Pago `VERIFIED` (+ `verifiedBy/At`), `financial_movement CUSTOMER_PAYMENT_IN`, recálculo de saldos; si se alcanza el adelanto → `CONFIRMED`, `depositVerifiedAt`; auditoría |
| 4 | `POST /purchases` + `POST /purchases/:id/request` | **RN-02**: cada `orderItemId` pertenece a un pedido `CONFIRMED`/`IN_ACQUISITION` con `depositVerifiedAt`; el ítem no está en otra adquisición activa; proveedor activo | `purchase REQUESTED`, `requestedAt`, `estimatedArrivalAt = requestedAt + leadTimeDays`; ítem `procurementStatus = REQUESTED`, `purchaseId`, `estimatedArrivalAt`; pedido `IN_ACQUISITION`; auditoría |
| 4b | `PATCH /purchases/:id/eta` | Motivo obligatorio | Actualiza ETA en adquisición e ítems; `etaHistory`; auditoría (RN-06) |
| 5 | `POST /purchases/:id/receive` | Permiso `purchases:receive`; adquisición `REQUESTED`/`PARTIALLY_RECEIVED`; cantidades ≤ pendientes | Movimiento `PURCHASE_RECEIPT` (+onHand) y `RESERVE` al pedido (no queda libre para otros); ítem `RECEIVED`, `receivedAt`; adquisición `RECEIVED` o `PARTIALLY_RECEIVED`; si todos los ítems del pedido están listos → `AWAITING_BALANCE` (o `READY_FOR_DELIVERY` si ya no hay saldo) |
| 6–7 | `POST /orders/:id/payments` (`BALANCE`) + `verify` | Igual que 2–3 | Al llegar `balanceDueCents = 0` → `READY_FOR_DELIVERY`, `fullyPaidAt` |
| 8 | `POST /orders/:id/deliveries`, `/dispatch`, `/complete` | **RN-03**: `balanceDueCents == 0` sobre pagos verificados en despacho y cierre; pedido `READY_FOR_DELIVERY`/`IN_DELIVERY` | Entrega `IN_TRANSIT` → `DELIVERED`; movimiento `SALE_OUT` (reserved −q); pedido `DELIVERED`; auditoría |

## 2. Venta de producto disponible (stock)

La política de pago está **pendiente (RN-07 / P-02)**. El diseño deja el punto de decisión aislado en `orderPaymentPolicy(order, settings)`:

```
[1] Registrar pedido con líneas STOCK (REGISTERED)
[2] Confirmar pedido → RESERVA condicional de unidades (available −q, reserved +q)
      · Condición para confirmar: la que defina P-02 (p. ej. pago completo, adelanto X %, o ninguna).
      · Mientras P-02 no esté definido: settings.stockPaymentPolicy = null ⇒ el administrador
        confirma manualmente (acción explícita, auditada) sin regla automática de adelanto.
[3] Registrar y verificar pagos (mismo flujo que §1, pasos 2–3)
[4] Entrega: requiere balanceDue = 0 (RN-03 aplicada a toda entrega — confirmar en P-02b)
[5] Completar entrega → SALE_OUT, pedido DELIVERED
```
Protección contra sobreventa: si dos pedidos intentan reservar la última unidad, solo una actualización condicional coincide; la otra recibe 409 `INSUFFICIENT_STOCK` y no se crea nada.
**Pedido mixto** (líneas STOCK + ON_DEMAND en el mismo pedido): P-03b. Propuesta técnica: permitirlo, aplicando el 50 % sobre las líneas ON_DEMAND y la política de stock sobre las demás; alternativa más simple: un pedido por modalidad.

## 3. Adelanto (detalle)

1. Cálculo único en `shared/order-math.ts`: `depositRequired = ceil(Σ líneas ON_DEMAND × 5000 / 10000)` (base y redondeo según P-03). El backend lo recalcula al crear y nunca confía en el valor enviado por el cliente.
2. Se registra el pago con comprobante → `SUBMITTED`.
3. El verificador compara el comprobante con el estado de cuenta bancario (fuera del sistema) y pulsa **Verificar**, o **Rechazar** con motivo (p. ej. referencia inexistente). Un pago rechazado no cuenta y queda en el historial.
4. Al verificar, si `paidVerified ≥ depositRequired` → pedido `CONFIRMED`; desde ese momento se habilita **Solicitar adquisición**.

## 4. Pago restante (saldo)

- Se habilita solo cuando todos los ítems están disponibles (recibidos o reservados de stock): estado `AWAITING_BALANCE`.
- El panel muestra el saldo exacto y un botón “Enviar recordatorio por WhatsApp” (enlace `wa.me` al número del cliente con el monto; no hay envío automático).
- Registro y verificación iguales al adelanto, tipo `BALANCE`.
- `balanceDueCents = 0` ⇒ `READY_FOR_DELIVERY`. Sobrepagos o pagos que exceden el saldo: P-04 (por defecto se rechazan con 409 `AMOUNT_EXCEEDS_BALANCE`).

## 5. Adquisición

- Una adquisición agrupa ítems de **un proveedor**; puede mezclar líneas de varios pedidos y líneas de reposición de stock (sin pedido).
- Estados: `DRAFT` (armando) → `REQUESTED` (pedido al proveedor) → `PARTIALLY_RECEIVED` / `RECEIVED`; `CANCELLED` solo antes de recibir.
- Costos: `unitCostCents` por línea; `totalCostCents` calculado. Se guarda el comprobante del proveedor. El momento en que el pago al proveedor se registra como salida de dinero es P-09 (`SUPPLIER_PAYMENT_OUT`).
- La fecha estimada sale de `product.onDemand.leadTimeDays` (o del proveedor, o 7 por defecto) y es editable con motivo.

## 6. Recepción

- Acción explícita **Confirmar recepción** (permiso `purchases:receive`) con cantidades recibidas por línea y fecha real.
- Línea con pedido → `PURCHASE_RECEIPT` + `RESERVE` para ese pedido.
  Línea de reposición → `PURCHASE_RECEIPT` a disponible.
- Si el pedido asociado fue **cancelado** mientras tanto: la unidad entra como disponible (no reservada) — a confirmar en P-12.
- Producto defectuoso o distinto al solicitado: P-23 (no se modela todavía; se registra en observaciones).

## 7. Entrega

- **Local**: destinatario, teléfono, dirección y/o punto de encuentro, fecha/hora, estado.
- **Nacional**: destinatario, departamento, municipio, dirección, empresa de transporte, número de guía, costo, estado.
- `dispatch` (IN_TRANSIT) y `complete` (DELIVERED) exigen saldo cero verificado (RN-03). Un intento con saldo devuelve 409 `BALANCE_PENDING` con el monto adeudado.
- `FAILED` permite reprogramar sin perder historial. Quién paga el envío nacional y si se suma al total del pedido: P-08.

## 8. Cancelación

```
[1] POST /orders/:id/cancel  { reason }           (permiso orders:cancel)
      · Pedido pasa a CANCELLED; se guarda statusAtCancellation y advancePaidCents (pagos verificados).
      · Stock reservado → RELEASE (vuelve a disponible), en la misma transacción.
      · Ítems de adquisición REQUESTED: la adquisición NO se cancela sola; se marca la línea
        "pedido cancelado" para que el administrador decida (P-12).
      · Pagos SUBMITTED pendientes: quedan pendientes; el administrador los verifica o rechaza.
      · resolution = PENDING_NEGOTIATION. No se mueve dinero.
[2] Negociación por WhatsApp (fuera del sistema).
[3] POST /orders/:id/cancellation/resolve          (permiso payments:refund)
      { resolution, refundedCents, retainedCents, notes }
      · Valida refunded + retained = advancePaid (INT-11).
      · Si refundedCents > 0: se registra un Payment REFUND (OUT) con referencia/comprobante
        de la transferencia al cliente y un financial_movement CUSTOMER_REFUND_OUT.
      · Lo retenido no genera salida; el ingreso original permanece intacto en el libro.
      · Auditoría order.cancellation_resolved con administrador responsable.
```
Nunca hay devoluciones automáticas. Un pedido `DELIVERED` no se cancela; devoluciones posteriores a la entrega: P-12.

## 9. Diagrama de dinero de un encargo

| Momento | Pago | Libro | paidVerified | balanceDue |
|---|---|---|---|---|
| Pedido registrado (L 1,200) | — | — | 0 | 1,200 |
| Comprobante de adelanto recibido | DEPOSIT 600 SUBMITTED | — | 0 | 1,200 |
| Adelanto verificado | DEPOSIT 600 VERIFIED | IN 600 | 600 | 600 |
| Producto recibido | — | — | 600 | 600 |
| Saldo verificado | BALANCE 600 VERIFIED | IN 600 | 1,200 | 0 |
| Entrega completada | — | — | 1,200 | 0 |
| *Alternativa*: cancelado tras adelanto, se negocia devolver 300 | REFUND 300 VERIFIED | OUT 300 | 300 neto | — (retenido 300) |
