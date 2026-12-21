# ENTREGABLE 3 — Diseño de base de datos (Etapa 1)

> GOAT2CAPS · Versión 0.1 · 2026-12-21 · MongoDB Atlas (replica set) + Mongoose 8

## 1. Convenciones

| Tema | Regla |
|---|---|
| Identificador técnico | `_id: ObjectId` en todas las colecciones |
| Identificador de negocio | Código legible, único e inmutable, generado con contador atómico: `PRD-000123`, `PED-2026-000045`, `PAG-2026-000210`, `ADQ-2026-000012`, `ENT-2026-000030`, `GAS-2026-000008`, `CLI-000077`, `PRV-000009`. Formato a confirmar (P-15). |
| Dinero | Enteros en **centavos** (`long`), sufijo `Cents`. Moneda: lempira (HNL). Nunca `double`. |
| Fechas | UTC en BD; presentación en `America/Tegucigalpa` |
| Porcentajes | Puntos básicos enteros (`5000` = 50 %) |
| Borrado | Sin borrado físico de registros comerciales: `active`/`status`/`voidedAt` |
| Solo inserción | `audit_logs`, `inventory_movements`, `financial_movements` (hooks Mongoose que rechazan update/delete + usuario de BD sin permisos de borrado, como Betech) |
| Concurrencia | `version`/estado esperado en el filtro de cada transición; `strict:"throw"` |
| Idempotencia | `idempotencyKey` único por colección donde se crea dinero/stock |
| Snapshots | Pedido guarda nombre, código, precio y costo del producto al momento del pedido |
| Auditoría de cambios | `createdBy`, `updatedBy`, `createdAt`, `updatedAt` en entidades editables |

## 2. Mapa de colecciones

| Colección | Entidad | Tipo |
|---|---|---|
| `users` | User | editable |
| `roles` | Role | editable (sistema protegido) |
| `sessions` | Session | TTL |
| `login_attempts` | LoginAttempt | TTL |
| `brands` | Brand | editable |
| `categories` | Category | editable |
| `products` | Product | editable |
| `inventories` | Inventory | saldo derivado, actualizado en transacción |
| `inventory_movements` | InventoryMovement | solo inserción |
| `suppliers` | Supplier | editable |
| `purchases` | Purchase (+ PurchaseItem embebido) | máquina de estados |
| `customers` | Customer | editable |
| `orders` | Order (+ OrderItem embebido, + cancelación embebida) | máquina de estados |
| `payments` | Payment | estado de verificación; importes inmutables |
| `deliveries` | Delivery | máquina de estados |
| `expenses` | Expense | anulación lógica |
| `financial_movements` | FinancialMovement | solo inserción |
| `audit_logs` | AuditLog | solo inserción |
| `files` | FileObject (metadatos; bytes en GridFS o proveedor) | inmutable |
| `settings` | Setting (versionado) | una versión por cambio |
| `counters` | Counter | contadores de códigos |

**Entidades adicionales justificadas**: `FinancialMovement` (el historial financiero debe conservar originales y ajustes; los pagos tienen estado y no sirven como libro), `FileObject` (fotos y comprobantes con control de acceso), `Setting` (WhatsApp y parámetros sin tocar código), `Session`/`LoginAttempt`/`Counter` (infraestructura de Betech).
**No se crean colecciones** para OrderItem, PurchaseItem ni Cancellation: viven embebidos porque siempre se leen y escriben con su documento padre y son acotados en tamaño. **Variantes** no se modelan aún (P-06); se reserva `variantId: null` en Inventory y OrderItem para no migrar después.

## 3. Colecciones

### 3.1 `users`
| Campo | Tipo | Reglas |
|---|---|---|
| name | string | 2–80 |
| email | string | minúsculas, único |
| passwordHash | string | `select:false`, formato scrypt versionado |
| roleId | ObjectId → roles | requerido |
| active | bool | default true |
| mustChangePassword | bool | default true |
| lastLoginAt | date? | |
Índices: `{email:1}` único; `{roleId:1}`.

### 3.2 `roles`
| Campo | Tipo | Reglas |
|---|---|---|
| key | string | único (`admin`, `participant`, …) |
| name | string | “Administrador”, “Participante” |
| permissions | string[] | cada valor ∈ catálogo de `shared/permissions.ts` |
| system | bool | roles de sistema: no se eliminan; `admin` siempre conserva todos los permisos |
| active | bool | |
Índices: `{key:1}` único. Regla: no se puede dejar el sistema sin un usuario activo con rol `admin`.

### 3.3 `sessions`, `login_attempts`
Idénticas a Betech: `tokenHash` único `select:false`, `csrfToken`, `expiresAt` (TTL), `absoluteExpiresAt`; `login_attempts` con `{keyHash, bucketStart}` único + TTL.

### 3.4 `brands` y `categories`
| Campo | Tipo | Reglas |
|---|---|---|
| name | string | 2–60, único sin distinguir mayúsculas (collation `es`, strength 2) |
| slug | string | único, generado |
| description | string? | ≤ 500 |
| logoFileId / imageFileId | ObjectId? → files | |
| sortOrder | int | para el menú |
| active | bool | desactivar en vez de borrar si tiene productos |
Índices: `{slug:1}` único; `{name:1}` único con collation; `{active:1, sortOrder:1}`.
Datos iniciales (script `seed-catalog`, idempotente): categorías *New Era, Gorras deportivas, Trucker, Snapback*; marcas *New Era, Goorin Bros., Dandy Hats, Barbas Hats*. (“New Era” existe como marca y como categoría según el encargo — P-05.)

### 3.5 `products` (modelo comercial publicado)
| Campo | Tipo | Reglas |
|---|---|---|
| code | string | `PRD-000123`, único, inmutable |
| slug | string | único, para la URL pública |
| name | string | 2–120 |
| description | string | ≤ 4 000 |
| brandId | ObjectId → brands | requerido |
| categoryIds | ObjectId[] → categories | ≥ 1 (¿una o varias? P-05) |
| collectionTags | string[] | “colecciones” de la portada (P-07) |
| priceCents | long | > 0 — precio de venta |
| photos | [{fileId, alt, sortOrder}] | ≤ 10 |
| published | bool | visible en tienda |
| featured | bool | portada |
| stockSaleEnabled | bool | se puede vender desde existencias |
| onDemand | { enabled: bool, leadTimeDays: int (1–120, default desde settings = 7), defaultSupplierId?: ObjectId, referenceCostCents?: long } | configuración “bajo pedido” |
| attributes | { color?, material?, closure?, fit? } | libres y opcionales; **no** son variantes (P-06) |
| active | bool | archivado lógico |
| searchText | string | normalizado (sin tildes) para búsqueda |
Índices: `{code:1}` único; `{slug:1}` único; `{published:1, active:1, brandId:1, priceCents:1}`; `{published:1, categoryIds:1, priceCents:1}`; `{published:1, featured:1}`; `{published:1, createdAt:-1}`; índice de texto en `searchText` (o Atlas Search más adelante).

**Disponibilidad derivada (no se guarda como texto libre)**:
- `IN_STOCK` si `stockSaleEnabled` y `inventory.available > 0`;
- `ON_DEMAND` si no hay stock disponible y `onDemand.enabled`;
- `UNAVAILABLE` en otro caso.
Un mismo producto puede tener stock **y** aceptar encargos: la ficha muestra ambos (“Disponible ya” y “También bajo pedido · ~N días”). Publicar ≠ tener unidades.

### 3.6 `inventories` (una por producto; por variante en el futuro)
| Campo | Tipo | Reglas |
|---|---|---|
| productId | ObjectId → products | |
| variantId | ObjectId? | siempre `null` hasta definir variantes |
| available | int ≥ 0 | unidades libres para vender |
| reserved | int ≥ 0 | apartadas para pedidos confirmados (stock o encargos recibidos) |
| onHand | int | = available + reserved (validado en `$jsonSchema`/servicio) |
| lowStockThreshold | int? | P-21 |
| version | int | |
Índices: `{productId:1, variantId:1}` único; `{available:1}`.
**Protección contra sobreventa**: reservar = `updateOne({productId, available:{$gte:q}}, {$inc:{available:-q, reserved:q}})` dentro de la transacción; si `matchedCount = 0` → 409 `INSUFFICIENT_STOCK`. `$jsonSchema` impide negativos.

### 3.7 `inventory_movements` (solo inserción)
| Campo | Tipo | Reglas |
|---|---|---|
| productId, variantId | ObjectId | |
| type | enum | `ENTRY` (entrada manual/compra de stock), `PURCHASE_RECEIPT` (recepción de adquisición), `RESERVE`, `RELEASE`, `SALE_OUT` (entrega), `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `RETURN_IN` (P-12) |
| quantity | int > 0 | |
| availableBefore/After, reservedBefore/After | int | |
| orderId?, orderItemId?, purchaseId? | ObjectId | trazabilidad |
| reason | string? | obligatorio en ajustes |
| unitCostCents? | long | en entradas |
| idempotencyKey | string | único con `recordedBy` |
| recordedBy | ObjectId → users | |
| createdAt | date | |
Índices: `{productId:1, createdAt:-1}`; `{orderId:1}`; `{purchaseId:1}`; `{recordedBy:1, idempotencyKey:1}` único.

### 3.8 `suppliers`
`code` (único), `tradeName`, `contactName?`, `phone?`, `whatsapp?`, `address?`, `notes?`, `defaultLeadTimeDays?`, `status` (`ACTIVE`/`INACTIVE`). Índices: `{code:1}` único; `{tradeName:1}` (collation); `{status:1}`.

### 3.9 `purchases` (adquisiciones)
| Campo | Tipo | Reglas |
|---|---|---|
| code | string | `ADQ-2026-000012` único |
| supplierId | ObjectId → suppliers | |
| status | enum | `DRAFT → REQUESTED → (PARTIALLY_RECEIVED) → RECEIVED`; `CANCELLED` |
| items | [PurchaseItem] | ≥ 1 |
| totalCostCents | long | = Σ items (calculado por el servicio) |
| requestedAt | date? | al pasar a `REQUESTED` |
| estimatedArrivalAt | date? | requestedAt + leadTimeDays; editable con motivo |
| etaHistory | [{from, to, reason, by, at}] | |
| receivedAt | date? | solo al confirmar recepción |
| receivedBy | ObjectId? | |
| proofFileIds | ObjectId[] | comprobante(s) del proveedor |
| supplierPayment | { status: `UNPAID`/`PAID`, paidAt?, amountCents?, reference? } | cuándo se paga al proveedor: P-09 |
| notes | string? | |
**PurchaseItem**: `_id`, `productId`, `productSnapshot{code,name}`, `quantity`, `unitCostCents`, `lineTotalCents`, `receivedQuantity` (0..quantity), `orderId?`, `orderItemId?` (vacío = reposición de stock).
Índices: `{code:1}` único; `{status:1, estimatedArrivalAt:1}`; `{supplierId:1, createdAt:-1}`; `{"items.orderId":1}`; `{"items.orderItemId":1}`.
Reglas: un ítem con `orderItemId` solo puede crearse si el pedido está `CONFIRMED` (adelanto verificado); un `orderItemId` no puede estar en dos adquisiciones activas (verificado en el servicio dentro de la transacción). Nunca pasa a `RECEIVED` sin la acción `receive` de un usuario.

### 3.10 `customers`
`code`, `name`, `phone` (normalizado, validación de Betech D-45), `whatsapp?`, `department?`, `municipality?`, `address?`, `notes?`, `active`. Historial = consulta de `orders` por `customerId`.
Índices: `{code:1}` único; `{phone:1}` (único: P-13); `{name:1}` collation.

### 3.11 `orders`
| Campo | Tipo | Reglas |
|---|---|---|
| code | string | `PED-2026-000045` |
| customerId | ObjectId | + `customerSnapshot{name, phone}` |
| channel | enum | `WHATSAPP` (default), `IN_PERSON`, `INSTAGRAM` |
| status | enum | ver §4 |
| items | [OrderItem] | ≥ 1 |
| subtotalCents | long | Σ líneas |
| discountCents | long | 0 por defecto (¿se permiten descuentos? P-10) |
| shippingCents | long | ¿se cobra al cliente? P-08 |
| totalCents | long | subtotal − descuento + envío |
| paymentPlan | { policy: `DEPOSIT_PERCENT` \| `FULL_BEFORE_DELIVERY` \| `CUSTOM_PENDING`, depositBps?: int, depositRequiredCents: long, appliesTo: `ON_DEMAND_ITEMS` \| `ORDER_TOTAL` } | **snapshot** de la política vigente al registrar |
| paidVerifiedCents | long | Σ pagos `VERIFIED` − devoluciones (actualizado en la misma transacción que la verificación) |
| pendingVerificationCents | long | Σ pagos `SUBMITTED` (informativo, **no cuenta como pagado**) |
| balanceDueCents | long | totalCents − paidVerifiedCents (derivado; recalculado en cada transacción) |
| depositVerifiedAt | date? | |
| fullyPaidAt | date? | |
| cancellation | Cancellation? | ver abajo |
| notes | string? | |
| statusHistory | [{from, to, by, at, reason?}] | |
| idempotencyKey | string | único |
| version | int | |
**OrderItem**: `_id`, `productId`, `variantId:null`, `productSnapshot{code, name, brandName}`, `fulfillment` (`STOCK` \| `ON_DEMAND`), `quantity`, `unitPriceCents`, `unitCostCents?` (snapshot para ganancia estimada), `lineTotalCents`, `procurementStatus` (solo ON_DEMAND: `PENDING → REQUESTED → RECEIVED`; `CANCELLED`), `purchaseId?`, `estimatedArrivalAt?`, `receivedAt?`, `stockReserved` (bool).
**Cancellation** (embebida, una por pedido): `cancelledAt`, `cancelledBy`, `reason` (obligatorio), `statusAtCancellation`, `advancePaidCents` (snapshot de `paidVerifiedCents`), `resolution` (`PENDING_NEGOTIATION` \| `FULL_REFUND` \| `PARTIAL_REFUND` \| `FULL_RETENTION` — solo describe lo negociado), `refundedCents`, `retainedCents` (= advancePaid − refunded), `notes`, `resolvedBy`, `resolvedAt`.
Índices: `{code:1}` único; `{idempotencyKey:1}` único; `{status:1, createdAt:-1}`; `{customerId:1, createdAt:-1}`; `{"items.productId":1, createdAt:-1}` (más vendidos/solicitados); `{"items.purchaseId":1}`; `{balanceDueCents:1, status:1}`.

### 3.12 `payments`
| Campo | Tipo | Reglas |
|---|---|---|
| code | string | `PAG-2026-000210` |
| orderId | ObjectId | |
| type | enum | `DEPOSIT` (adelanto), `BALANCE` (saldo), `FULL` (pago único), `REFUND` (devolución, salida) |
| direction | enum | `IN` / `OUT` (REFUND = OUT) |
| amountCents | long | > 0, **inmutable** |
| method | enum | `BANK_TRANSFER`, `CASH`, `OTHER` (P-11) |
| paidAt | date | fecha declarada del pago |
| bankReference | string? | obligatorio en transferencias; único por banco (P-14) |
| bankName | string? | |
| proofFileIds | ObjectId[] | comprobante enviado por el cliente |
| status | enum | `SUBMITTED` (comprobante recibido, **no** verificado) → `VERIFIED` \| `REJECTED` |
| registeredBy, registeredAt | | quién lo capturó |
| verifiedBy, verifiedAt | | **solo** vía `POST /payments/:id/verify` con `payments:verify` |
| rejectionReason | string? | obligatorio al rechazar |
| financialMovementId | ObjectId? | movimiento creado al verificar |
| idempotencyKey | string | único |
Índices: `{code:1}` único; `{idempotencyKey:1}` único; `{orderId:1, createdAt:1}`; `{status:1, createdAt:-1}`; `{bankName:1, bankReference:1}` único parcial (si existe referencia) para detectar comprobantes duplicados.
Reglas: un pago `VERIFIED`/`REJECTED` no cambia de estado ni de monto; una corrección es un nuevo movimiento de ajuste. `REFUND` requiere pedido cancelado (o P-12) y `payments:refund`; nunca se genera automáticamente.

### 3.13 `deliveries`
| Campo | Tipo | Reglas |
|---|---|---|
| code | string | `ENT-2026-000030` |
| orderId | ObjectId | |
| type | enum | `LOCAL` \| `NATIONAL` |
| recipientName, recipientPhone | string | |
| LOCAL: address?, meetingPoint?, scheduledAt | | |
| NATIONAL: department, municipality, address, carrier, trackingNumber?, shippingCostCents, shippingPaidBy (P-08) | | |
| status | enum | `PENDING → SCHEDULED → IN_TRANSIT → DELIVERED`; `FAILED`, `CANCELLED` |
| dispatchedAt, deliveredAt | date? | |
| deliveredBy / confirmedBy | ObjectId? | |
| notes | string? | |
Índices: `{code:1}` único; `{orderId:1}`; `{status:1, scheduledAt:1}`; `{trackingNumber:1}` parcial.
Regla dura: `dispatch` y `complete` exigen `order.balanceDueCents == 0` calculado sobre pagos **verificados** (409 `BALANCE_PENDING`).

### 3.14 `expenses`
`code`, `category` (catálogo editable en settings: P-16), `description`, `amountCents`, `spentAt`, `paymentMethod`, `reference?`, `proofFileIds`, `supplierId?`, `purchaseId?`, `status` (`ACTIVE`/`VOIDED`), `voidReason?`, `voidedBy?`, `financialMovementId`, `createdBy`. Anular crea un movimiento de reverso; no se borra.
Índices: `{code:1}` único; `{spentAt:-1}`; `{category:1, spentAt:-1}`.

### 3.15 `financial_movements` (libro, solo inserción)
| Campo | Tipo | Reglas |
|---|---|---|
| type | enum | `CUSTOMER_PAYMENT_IN`, `CUSTOMER_REFUND_OUT`, `SUPPLIER_PAYMENT_OUT`, `EXPENSE_OUT`, `REVERSAL` |
| direction | `IN`/`OUT` | |
| amountCents | long > 0 | |
| occurredAt | date | |
| orderId?, paymentId?, purchaseId?, expenseId? | ObjectId | |
| reversesMovementId? | ObjectId | único (no se revierte dos veces) |
| description | string | |
| recordedBy | ObjectId | |
| idempotencyKey | string | único |
Índices: `{occurredAt:-1}`; `{orderId:1}`; `{paymentId:1}` único parcial; `{reversesMovementId:1}` único parcial; `{type:1, occurredAt:-1}`.
Cancelaciones: el adelanto original (`CUSTOMER_PAYMENT_IN`) **permanece**; lo devuelto se registra como `CUSTOMER_REFUND_OUT`; lo retenido no genera movimiento (ya está ingresado) y queda documentado en `order.cancellation.retainedCents`.

### 3.16 `audit_logs` (solo inserción)
`occurredAt`, `actorId`, `actorRoleKey`, `action` (p. ej. `payment.verified`, `order.cancelled`, `inventory.adjusted`), `entity`, `entityId`, `before`, `after` (saneados), `reason?`, `requestId`, `ip?` (P-22: ¿guardar IP?).
Índices: `{entity:1, entityId:1, occurredAt:-1}`; `{actorId:1, occurredAt:-1}`; `{action:1, occurredAt:-1}`.

### 3.17 `files`
`kind` (`PRODUCT_PHOTO`, `PAYMENT_PROOF`, `PURCHASE_PROOF`, `EXPENSE_PROOF`, `BRAND_LOGO`), `contentType` (detectado por firma), `sizeBytes`, `sha256`, `storage` (`GRIDFS` \| proveedor), `storageKey`, `public` (solo fotos de producto), `uploadedBy`, `createdAt`. Índices: `{sha256:1, kind:1}`; `{kind:1, createdAt:-1}`.

### 3.18 `settings` (versionado) y `counters`
`settings`: `version` (único), `whatsappNumber?`, `contact{instagram, address, hours}`, `defaultLeadTimeDays` (7), `onDemandDepositBps` (5000 — regla del dueño), `stockPaymentPolicy` (**null hasta P-02**), `expenseCategories[]`, `createdBy`, `createdAt`. Se lee la versión más alta.
`counters`: `{_id: "order:2026", seq}` con `findOneAndUpdate($inc, upsert)` dentro de la transacción.

## 4. Máquinas de estado

**Pedido (`orders.status`)**
```
REGISTERED ──(adelanto/pago requerido VERIFICADO)──► CONFIRMED
CONFIRMED ──(ítems ON_DEMAND en adquisición)──► IN_ACQUISITION
IN_ACQUISITION ──(todos los ítems recibidos)──► AWAITING_BALANCE   (si balanceDue > 0)
CONFIRMED/IN_ACQUISITION ──(todo disponible y balanceDue = 0)──► READY_FOR_DELIVERY
AWAITING_BALANCE ──(saldo VERIFICADO, balanceDue = 0)──► READY_FOR_DELIVERY
READY_FOR_DELIVERY ──(entrega despachada)──► IN_DELIVERY ──(entrega completada)──► DELIVERED
cualquiera excepto DELIVERED ──(cancelar, motivo)──► CANCELLED
```
Transiciones solo mediante servicios; cada una con filtro `{_id, status: esperado, version}`.

**Pago**: `SUBMITTED → VERIFIED | REJECTED` (terminales).
**Adquisición**: `DRAFT → REQUESTED → PARTIALLY_RECEIVED → RECEIVED`; `DRAFT/REQUESTED → CANCELLED`.
**Entrega**: `PENDING → SCHEDULED → IN_TRANSIT → DELIVERED`; `→ FAILED` (reprogramable); `→ CANCELLED`.

## 5. Relaciones y trazabilidad

```
Brand 1─* Product *─* Category
Product 1─1 Inventory 1─* InventoryMovement
Supplier 1─* Purchase 1─* PurchaseItem ─(orderItemId)─► OrderItem
Customer 1─* Order 1─* OrderItem ─(productId)─► Product
Order 1─* Payment ─(financialMovementId)─► FinancialMovement
Order 1─* Delivery
Expense ─► FinancialMovement
Todo ─► AuditLog (entity, entityId)
```
Trazabilidad exigida **Producto → Pedido → Adquisición → Recepción**: `OrderItem.productId` → `OrderItem.purchaseId` / `PurchaseItem.orderItemId` → `Purchase.receivedAt` + `InventoryMovement(PURCHASE_RECEIPT, orderItemId)`.

## 6. Reglas de integridad (resumen verificable por pruebas)

| ID | Regla | Dónde se aplica |
|---|---|---|
| INT-01 | Un ítem ON_DEMAND no entra en una adquisición si el pedido no tiene el adelanto verificado | `purchases.service` (transacción) |
| INT-02 | Adelanto requerido = 50 % del precio de venta de los ítems bajo pedido (base exacta: P-03) | `shared/order-math.ts` + servicio |
| INT-03 | Un comprobante (`SUBMITTED`) no suma a `paidVerifiedCents` | `payments.service` |
| INT-04 | Solo `payments:verify` cambia a `VERIFIED`; queda `verifiedBy/At` | middleware + servicio |
| INT-05 | No se despacha ni se cierra una entrega con `balanceDueCents > 0` | `deliveries.service` |
| INT-06 | No se reserva más stock del disponible | actualización condicional |
| INT-07 | Una adquisición no se marca recibida sin acción `receive` | `purchases.service` |
| INT-08 | Ninguna devolución automática; `REFUND` requiere permiso, motivo y pedido cancelado | `payments.service` |
| INT-09 | Libro, movimientos de inventario y auditoría: sin update/delete | hooks + permisos de BD |
| INT-10 | Pagos verificados/rechazados son inmutables | filtro por estado |
| INT-11 | `refunded + retained = advancePaid` en la resolución de cancelación | servicio + `$jsonSchema` |
| INT-12 | Suma de pagos verificados no puede superar el total sin confirmación explícita (sobrepago: P-04) | servicio |
| INT-13 | `onHand = available + reserved`, ninguno negativo | `$jsonSchema` |

## 7. Validación en tres capas
1. **HTTP**: Zod de `shared` (`.strict()`, montos como texto decimal → centavos).
2. **Modelo**: Mongoose (`required`, `enum`, `min`, `strict:"throw"`).
3. **Base de datos**: `$jsonSchema` versionado por título (`G2COrderV1`, `G2CPaymentV1`, `G2CInventoryV1`, `G2CFinancialMovementV1`) en colecciones de dinero e inventario; la API no arranca si faltan.
