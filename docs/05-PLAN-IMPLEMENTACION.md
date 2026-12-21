# ENTREGABLE 5 — Plan de implementación

> GOAT2CAPS · Versión 0.1 · 2026-12-21 · Cada fase termina con `npm run typecheck && npm test && npm run build` en verde y una guía de prueba manual.

## Requisitos previos (bloqueantes)
1. Aprobación de este diseño y respuestas a los pendientes críticos (P-01, P-02, P-03, P-04, P-08).
2. Repositorio GitHub `goat2caps` creado (pendiente).
3. Clúster Atlas de desarrollo (replica set) con usuario `readWrite` para la API y otro de mantenimiento (`readWrite` + `dbAdmin`). Las credenciales las configura el dueño; no se inventan.
4. Entorno de pruebas/CI con acceso a `fastdl.mongodb.org` (o binario de MongoDB disponible) para `mongodb-memory-server`.
5. Archivos del logotipo (SVG/PNG) y número de WhatsApp.

## Fases

| Fase | Contenido | Depende de | Prioridad | Pruebas mínimas |
|---|---|---|---|---|
| **2.1 Esqueleto** | Workspaces, `tsconfig.base`, Node 24, CI, `.env.example`, `docker-compose` (mongo replSet), Tailwind + tokens, `shared/money`, `env.ts`, logger, `AppError`, error handler, `/health` | — | Alta | env inválido falla; `/health` 200/503; dinero (centavos) |
| **2.2 Base de datos** | `database/connection`, `registry` (validadores/índices requeridos), `migrate` CLI, `counters`, arnés de pruebas con replica set | 2.1 | Alta | arranque falla sin validadores; transacción real funciona; códigos únicos concurrentes |
| **2.3 Identidad y RBAC** | users, roles (catálogo de permisos), sessions, login attempts, CSRF, origin guard, `requirePermission`, `create-admin`/`reset-admin`, auditoría | 2.2 | Alta | login/logout, expiración, CSRF rechazado, 403 sin permiso, **test que recorre todas las rutas admin y exige permiso**, auditoría sin secretos, append-only |
| **2.4 Settings y archivos** | settings versionados, `FileStorage` (GridFS), validación por firma | 2.3 | Media | tipos y tamaño de archivo; comprobante no público |
| **3.1 Catálogo** | Brands, Categories (seed inicial idempotente), Products (fotos, publicación, onDemand) | 2.4 | Alta | slug/código únicos; desactivar marca con productos; disponibilidad derivada |
| **3.2 Inventario** | Inventory, movimientos, entradas, ajustes con motivo | 3.1 | Alta | no negativos; `onHand = available + reserved`; ajuste exige motivo; historial inmutable |
| **3.3 Clientes y proveedores** | Customers, Suppliers | 2.3 | Alta | teléfono normalizado; historial de pedidos |
| **3.4 Pedidos** | Orders + items + máquina de estados + `order-math` | 3.1–3.3 | Alta | cálculo 50 % (incl. centavos impares), snapshot de precios, transiciones inválidas = 409, idempotencia |
| **3.5 Pagos** | Registro, comprobantes, verificar/rechazar, libro financiero | 3.4 | **Crítica** | comprobante ≠ pagado; solo `payments:verify`; inmutabilidad; referencia duplicada; adelanto verificado ⇒ CONFIRMED |
| **3.6 Adquisiciones** | Purchases, ETA, recepción, reservas | 3.5 | **Crítica** | **sin adelanto verificado no hay adquisición**; recepción solo manual; ítem no en dos adquisiciones; trazabilidad completa |
| **3.7 Entregas** | Local/nacional, despacho, cierre | 3.5 | **Crítica** | **no se despacha/cierra con saldo**; SALE_OUT correcto |
| **3.8 Cancelaciones** | Cancelar, liberar stock, resolución negociada, devoluciones manuales | 3.5–3.7 | **Crítica** | sin devolución automática; refunded+retained = adelanto; libro conserva original |
| **3.9 Gastos y finanzas** | Expenses, anulación con reverso, resumen financiero | 3.5 | Media | reverso único; totales del periodo |
| **3.10 Dashboard y reportes** | Agregaciones reales (`$facet`), auditoría consultable | 3.4–3.9 | Media | métricas contra datos sembrados en la prueba (no simulados en producción) |
| **3.11 Panel UI** | Shell, módulos 1–18, formularios con `idempotency` | progresivo con 3.x | Alta | componentes con jsdom; permisos en UI coherentes con API |
| **4 Tienda pública** | Home, catálogo, filtros, ficha, WhatsApp, responsive | 3.1–3.2 | Alta | API pública sin campos sensibles; mensaje de WhatsApp (nombre, código, precio, disponibilidad, URL); filtros/paginación |
| **5 Integración** | Flujo completo E2E (Playwright), seguridad, auditoría, carga básica | todo | Alta | encargo completo, venta de stock, cancelación tras adelanto, concurrencia de última unidad |

Orden crítico: 2.1 → 2.2 → 2.3 → 3.1 → 3.2 → 3.4 → 3.5 → 3.6 → 3.7 → 3.8. El panel se construye por módulo junto a su API.

## Pruebas de reglas comerciales críticas (Vitest + replica set en memoria)

| Prueba | Regla |
|---|---|
| `order-math`: 1,200 → 600/600; 1,199.99 → reparto exacto que suma el total | RN-01, P-03 |
| Crear adquisición para pedido sin adelanto verificado → 409 `DEPOSIT_NOT_VERIFIED` | RN-02 |
| Adelanto con comprobante `SUBMITTED` no confirma el pedido | RN-05 |
| Participante intenta verificar pago → 403 | RN-04, ADR-06 |
| Verificar dos veces el mismo pago → 409; monto no editable | INT-10 |
| Despachar/cerrar entrega con saldo > 0 → 409 `BALANCE_PENDING` | RN-03 |
| Dos reservas simultáneas de la última unidad → solo una gana | INT-06 |
| Adquisición sin `receive` nunca aparece como recibida; `receive` crea movimientos y reserva | RN-09, RN-10 |
| Cancelación: libera stock, no crea devoluciones; resolución exige suma correcta; ingreso original intacto | RN-08 |
| Update/delete sobre `audit_logs`, `financial_movements`, `inventory_movements` → error | INT-09 |
| Toda ruta `/api/admin/*` declara permiso | ADR-06 |
| API pública no devuelve `cost`, `supplier`, `customer` | Seguridad |

## Archivos que se crearán en la Etapa 2 (no se modifica nada existente: el proyecto es nuevo)

Raíz: `package.json`, `package-lock.json`, `tsconfig.base.json`, `.nvmrc`, `.gitignore`, `.env.example`, `docker-compose.yml`, `.github/workflows/ci.yml`, `README.md`, `CLAUDE.md` (convenciones), `docs/BUSINESS_RULES.md`.
`packages/shared`: `package.json`, `tsconfig.json`, `src/{index,money,phone,ids,permissions,enums,order-math}.ts`, `src/schemas/*.ts`.
`apps/api`: `package.json`, `tsconfig.json`, `vitest.config.ts`, `src/{app,server,logger}.ts`, `src/config/env.ts`, `src/errors/app-error.ts`, `src/security/{password,cookies}.ts`, `src/middleware/*.ts`, `src/database/*.ts`, `src/models/*.ts` (fase 2: user, role, session, login-attempt, counter, setting, audit-log, file), `src/modules/{auth,users,roles,settings,audit,files}/*`, `src/cli/{create-admin,reset-admin,migrate}.ts`, `test/support/database.ts`, `test/*.test.ts`.
`apps/web`: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/{main,router}.tsx`, `src/index.css`, `src/config.ts`, `src/lib/*`, `src/components/ui/*`, `src/admin/layout/*`, `src/admin/features/{auth,users,roles}/*`, `test/*`.
