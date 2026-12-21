# ENTREGABLE 2 — Arquitectura propuesta (Etapa 1)

> GOAT2CAPS · Versión 0.1 · 2026-12-21 · Estado: **propuesta, pendiente de aprobación**

## 1. Visión general

```
Cliente (móvil) ──► Tienda pública (SPA) ──► /api/public/* (solo lectura, rate limit)
                         │  botón WhatsApp (wa.me, número desde configuración)
                         ▼
                     WhatsApp del negocio  ──► El administrador registra el pedido

Administrador ──► Panel (/admin, misma SPA) ──► /api/admin/* (sesión + CSRF + permisos)
                                                       │
                                                       ▼
                                   Express (rutas → controladores → servicios → modelos)
                                                       │
                                                       ▼
                                       MongoDB Atlas (replica set, transacciones)
                                       FileStorage (fotos y comprobantes) — proveedor pendiente
```

## 2. Decisiones de arquitectura (ADR)

| ID | Decisión | Justificación | Origen |
|---|---|---|---|
| ADR-01 | Monorepo npm workspaces: `apps/api`, `apps/web`, `packages/shared` | Esquemas compartidos, un CI | Betech ADR-01 |
| ADR-02 | Node 24 LTS, TypeScript estricto, Express 5, ESM | Probado en Betech | Betech ADR-02 |
| ADR-03 | Capas: **ruta → controlador → servicio → modelo**. El controlador solo valida (Zod), arma el contexto del actor y traduce la respuesta | El encargo pide controladores; Betech mezclaba handler y ruta | Nuevo |
| ADR-04 | Mongoose + `$jsonSchema` + índices creados por CLI; la API no ejecuta DDL | Mínimo privilegio | Betech ADR-03 |
| ADR-05 | Sesiones opacas en MongoDB, cookie `httpOnly`/`Secure`/`SameSite`, CSRF doble envío, scrypt | Revocación inmediata | Betech ADR-04 |
| ADR-06 | **RBAC por permisos**: catálogo cerrado de permisos en `shared`, roles en BD con lista de permisos, `requirePermission()` en cada ruta | Centralizado y no dependiente de ocultar botones | Nuevo (Betech solo comparaba rol) |
| ADR-07 | Dinero en **centavos enteros** (`long` en Mongo, `bigint` en TS, texto en JSON) | Sin errores de coma flotante | Betech ADR-06 |
| ADR-08 | Libro de movimientos financieros **solo inserción**; correcciones mediante ajuste/reverso enlazado | Historial financiero conserva originales | Betech |
| ADR-09 | Transacciones para operaciones multidocumento + claves de idempotencia en escrituras | Atomicidad y reintentos seguros | Betech |
| ADR-10 | React 19 + Vite + **Tailwind CSS 4** + **React Router** | Tailwind lo exige el encargo; el número de pantallas justifica un router estándar | Nuevo |
| ADR-11 | Datos del servidor en el frontend con **TanStack Query** | Caché, reintentos e invalidación en un panel con muchas tablas sin escribir lógica propia | Nuevo (propuesta; puede omitirse) |
| ADR-12 | `FileStorage` como interfaz; implementación inicial en MongoDB (GridFS) y proveedor externo cuando se decida | No bloquear el desarrollo por la elección de hosting de imágenes | Nuevo (P-17) |
| ADR-13 | Despliegue portable; referencia Vercel como Betech (pendiente de confirmar) | — | P-18 |

## 3. Estructura de carpetas

```
goat2caps/
├─ .github/workflows/ci.yml
├─ .env.example                       # sin secretos reales
├─ .nvmrc  tsconfig.base.json  package.json  docker-compose.yml (mongo --replSet)
├─ docs/                              # estos entregables + BUSINESS_RULES.md (fuente de verdad)
├─ packages/shared/src/
│  ├─ money.ts  phone.ts  ids.ts      # utilidades (money/phone adaptados de Betech)
│  ├─ permissions.ts                  # catálogo de permisos y roles del sistema
│  ├─ enums.ts                        # estados de pedido, pago, entrega, adquisición…
│  ├─ schemas/                        # un archivo Zod por dominio
│  │  auth.ts users.ts roles.ts catalog.ts inventory.ts suppliers.ts purchases.ts
│  │  customers.ts orders.ts payments.ts deliveries.ts expenses.ts settings.ts public.ts
│  ├─ order-math.ts                   # cálculo de adelanto/saldo (único lugar; usado por API y web)
│  └─ index.ts
├─ apps/api/src/
│  ├─ config/env.ts
│  ├─ app.ts  server.ts  logger.ts
│  ├─ errors/app-error.ts
│  ├─ security/password.ts  cookies.ts
│  ├─ middleware/
│  │  authenticate.ts  require-permission.ts  csrf.ts  origin-guard.ts
│  │  rate-limit.ts  request-body.ts  request-logger.ts  validate.ts  error-handler.ts
│  ├─ database/
│  │  connection.ts  registry.ts (validadores e índices requeridos)  transaction.ts
│  ├─ models/                         # un archivo por colección
│  │  user.ts role.ts session.ts login-attempt.ts counter.ts setting.ts audit-log.ts file.ts
│  │  brand.ts category.ts product.ts inventory.ts inventory-movement.ts
│  │  supplier.ts purchase.ts customer.ts order.ts payment.ts delivery.ts
│  │  expense.ts financial-movement.ts
│  ├─ modules/                        # por dominio: routes + controller + service (+ tests)
│  │  auth/ users/ roles/ settings/ audit/
│  │  brands/ categories/ products/ inventory/
│  │  suppliers/ purchases/ customers/ orders/ payments/ deliveries/
│  │  expenses/ finance/ dashboard/ reports/ public-store/ files/
│  │    └─ <dominio>.routes.ts  <dominio>.controller.ts  <dominio>.service.ts
│  └─ cli/ create-admin.ts reset-admin.ts migrate.ts seed-catalog.ts seed-demo.ts
│  └─ test/ support/database.ts  *.test.ts
└─ apps/web/src/
   ├─ main.tsx  router.tsx  index.css (Tailwind + tokens)
   ├─ config.ts                       # VITE_WHATSAPP_NUMBER, VITE_PUBLIC_SITE_URL
   ├─ lib/ api-client.ts (CSRF, errores)  idempotency.ts  format.ts  whatsapp.ts
   ├─ components/ui/                  # Button, Input, Select, Table, Badge, Modal, MoneyInput, EmptyState…
   ├─ store/                          # tienda pública
   │  layout/ (Header, Footer, WhatsAppFab)  pages/ (Home, Catalog, ProductDetail, NotFound)
   │  components/ (ProductCard, ProductGallery, Filters, AvailabilityBadge, CategoryGrid, Hero)
   └─ admin/                          # panel
      layout/ (Shell, Sidebar, Topbar, RequirePermission)
      features/<modulo>/ (pages, components, api.ts, hooks.ts)
```

Regla: ningún archivo concentra un módulo entero; consultas a MongoDB solo en servicios del backend.

## 4. Responsabilidades por módulo (backend)

| Módulo | Responsabilidad |
|---|---|
| auth | Login, logout, sesión actual, cambio de contraseña, límite de intentos |
| users / roles | Usuarios internos; roles y sus permisos (roles de sistema no eliminables) |
| settings | Configuración versionada: WhatsApp, contacto, tiempo de adquisición por defecto, política de pago de stock (cuando se defina) |
| audit | Escritura (interna) y consulta de bitácora |
| brands / categories | CRUD lógico (activar/desactivar, sin borrado físico si tienen productos) |
| products | Modelo comercial: datos, precio, fotos, publicación, configuración de “bajo pedido” |
| inventory | Existencias por producto, entradas, ajustes, reservas, salidas, historial |
| suppliers | Proveedores |
| purchases | Adquisiciones: solicitud, actualización de fecha estimada, recepción confirmada, comprobante |
| customers | Clientes registrados por el administrador, historial |
| orders | Pedidos, ítems, máquina de estados, cancelación negociada |
| payments | Registro de pagos y comprobantes, verificación/rechazo, devoluciones manuales |
| deliveries | Entregas locales/nacionales, regla de saldo cero |
| expenses | Gastos operativos |
| finance | Libro de movimientos financieros (solo lectura para el usuario; lo escriben pagos, devoluciones, gastos y adquisiciones) |
| dashboard / reports | Agregaciones sobre datos reales |
| public-store | Catálogo público sin datos sensibles |
| files | Subida/descarga de fotos y comprobantes con control de acceso |

## 5. Arquitectura backend

**Pipeline de una petición administrativa:**
`requestLogger → json(limit) → validateRequestBody → originGuard → authenticate → requirePasswordChangeComplete → requirePermission(p) → csrf (si escribe) → validate(schema) → controller → service → errorHandler`

- **Controlador**: `parse` con Zod de `shared`, construye `actor = { userId, roleId, requestId, ip }`, llama al servicio y serializa (bigint → texto).
- **Servicio**: reglas de negocio, `inTransaction(session => …)`, actualizaciones condicionales por estado esperado, `writeAudit(…, session)` dentro de la misma transacción, idempotencia.
- **Transacciones**: `readConcern: snapshot`, `writeConcern: majority`, reintento de `TransientTransactionError` (patrón `withTransaction` de Betech).
- **Errores**: `AppError(status, code, mensajeEnEspañol, details?)`. Códigos de negocio, por ejemplo `DEPOSIT_NOT_VERIFIED`, `BALANCE_PENDING`, `INSUFFICIENT_STOCK`, `INVALID_STATE_TRANSITION`, `PAYMENT_ALREADY_VERIFIED`.
- **Respuesta**: `{ data, meta? }`; listas con paginación por cursor o `page/limit` (máx. 100).
- **Arranque**: valida entorno → conecta → verifica validadores e índices registrados → escucha.

## 6. Arquitectura frontend

- **Una SPA, dos zonas**: `/` (tienda pública) y `/admin/*` (panel con `RequireAuth` y `RequirePermission`). El panel se carga con *lazy loading* para no penalizar la tienda.
- **Tokens de diseño (Tailwind `@theme`)**:
  `--color-ink: #0A0A0A` (negro principal), `--color-surface: #1A1A1A` / `#242424` (gris oscuro), `--color-paper: #FFFFFF`, `--color-accent: #E10600` (rojo; tono exacto a confirmar con el logo, P-19), `--color-muted: #A3A3A3`. Tipografía: display condensada para títulos (p. ej. *Anton* / *Bebas Neue*) + sans legible para texto (*Inter*); a confirmar.
- **Tienda**: fondo negro, fotos grandes (relación 1:1 o 4:5), tarjetas con hover sutil, chip de disponibilidad (“Disponible ya” / “Bajo pedido · ~7 días”), botón flotante de WhatsApp, filtros en drawer en móvil, `prefers-reduced-motion` respetado.
- **Panel**: misma paleta con superficies gris oscuro, tablas densas, badges de estado por color, acciones peligrosas con confirmación y motivo.
- **WhatsApp**: `lib/whatsapp.ts` construye el mensaje (nombre, código, precio, disponibilidad, URL de la ficha). El número viene de `settings` (API pública) con respaldo en `VITE_WHATSAPP_NUMBER`; nunca literal en componentes.
- **El frontend no decide reglas**: muestra adelanto/saldo calculados con `shared/order-math.ts` solo como vista previa; el backend recalcula y es la fuente de verdad. No existe en la UI un control que marque un pago como verificado sin pasar por el endpoint protegido.

## 7. Seguridad

| Control | Implementación |
|---|---|
| Contraseñas | scrypt (N=2^17, r=8, p=1), sal 16 B, comparación en tiempo constante, mínimo 12 caracteres (Betech) |
| Sesiones | Token opaco 32 B; en BD solo SHA-256; inactividad 30 min, absoluta 7 días (configurables); TTL; revocación en logout/cambio de contraseña/desactivación |
| CSRF | Doble envío ligado a la sesión + guardia de origen (lista blanca) en métodos no seguros |
| Autorización | `requirePermission` en **todas** las rutas admin; pruebas que recorren la tabla de rutas y verifican que ninguna quede sin permiso |
| Validación | Zod `.strict()` en entrada; Mongoose `strict:"throw"`; `$jsonSchema` en colecciones financieras e inventario |
| Datos sensibles | API pública sin costos, proveedores, clientes ni stock exacto (P-20: ¿mostrar cantidad?) |
| Finanzas | Pagos verificables solo con `payments:verify`; devoluciones/retenciones solo con `payments:refund` + motivo; nada se borra |
| Auditoría | Toda escritura administrativa registra actor, acción, entidad, antes/después saneados, `requestId`, IP |
| Archivos | Tipos permitidos por firma (JPEG/PNG/WebP/PDF), tamaño máximo, comprobantes nunca públicos |
| Cabeceras | `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'` (ampliar CSP en Etapa 4) |
| Límites | Rate limit login y API pública; cuerpo JSON 100 KB |
| Secretos | Solo variables de entorno; `.env` fuera de Git; logs sin mensajes de error internos ni datos personales |

### 7.1 Catálogo de permisos (propuesta)

`dashboard:view` · `catalog:read` · `catalog:write` (productos, marcas, categorías) · `inventory:read` · `inventory:adjust` · `suppliers:read` · `suppliers:write` · `purchases:read` · `purchases:write` · `purchases:receive` · `customers:read` · `customers:write` · `orders:read` · `orders:write` · `orders:cancel` · `payments:read` · `payments:register` · `payments:verify` · `payments:refund` · `deliveries:read` · `deliveries:write` · `expenses:read` · `expenses:write` · `finance:read` · `reports:view` · `users:manage` · `roles:manage` · `audit:read` · `settings:manage`

- **Administrador**: todos.
- **Participante**: **por definir (P-01)**. Propuesta inicial mínima para revisión: `dashboard:view`, `catalog:read`, `inventory:read`, `customers:read`, `orders:read`, `orders:write`, `payments:read`, `payments:register`, `deliveries:read`. Sin `payments:verify`, `payments:refund`, `finance:read`, `users:manage`, `roles:manage`.

## 8. Endpoints API

Prefijos: `/api/public` (sin sesión), `/api/auth`, `/api/admin` (sesión + permiso; escrituras con CSRF e `Idempotency-Key` donde mueven dinero o stock).

### Públicos
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/public/settings` | WhatsApp, contacto, redes |
| GET | `/api/public/home` | Destacados, recientes, categorías, colecciones |
| GET | `/api/public/products` | Catálogo: `q`, `brand`, `category`, `minPrice`, `maxPrice`, `availability`, `sort`, `page` |
| GET | `/api/public/products/:slug` | Ficha |
| GET | `/api/public/brands`, `/categories` | Activas |
| GET | `/api/public/files/:id` | Solo fotos públicas de producto |

### Autenticación
`POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me` · `POST /api/auth/change-password` · `GET /api/auth/csrf`

### Administración (permiso entre corchetes)
| Recurso | Endpoints |
|---|---|
| Usuarios [users:manage] | `GET/POST /users`, `GET/PATCH /users/:id`, `POST /users/:id/deactivate`, `POST /users/:id/reset-password` |
| Roles [roles:manage] | `GET /permissions`, `GET/POST /roles`, `PATCH /roles/:id` |
| Marcas/Categorías [catalog:*] | `GET/POST /brands`, `PATCH /brands/:id`, `POST /brands/:id/(de)activate` (igual para `/categories`) |
| Productos [catalog:*] | `GET/POST /products`, `GET/PATCH /products/:id`, `POST /products/:id/publish`, `/unpublish`, `PUT /products/:id/photos`, `PATCH /products/:id/sourcing` |
| Inventario [inventory:*] | `GET /inventory`, `GET /inventory/:productId`, `POST /inventory/:productId/entries`, `POST /inventory/:productId/adjustments`, `GET /inventory/:productId/movements` |
| Proveedores [suppliers:*] | `GET/POST /suppliers`, `GET/PATCH /suppliers/:id`, `POST /suppliers/:id/(de)activate` |
| Adquisiciones [purchases:*] | `GET/POST /purchases`, `GET/PATCH /purchases/:id`, `POST /purchases/:id/request` (enviar al proveedor), `PATCH /purchases/:id/eta`, `POST /purchases/:id/receive` [purchases:receive], `POST /purchases/:id/cancel`, `PUT /purchases/:id/proof` |
| Clientes [customers:*] | `GET/POST /customers`, `GET/PATCH /customers/:id`, `GET /customers/:id/orders` |
| Pedidos [orders:*] | `GET/POST /orders`, `GET /orders/:id`, `PATCH /orders/:id` (solo en `REGISTERED`), `POST /orders/:id/cancel` [orders:cancel], `POST /orders/:id/cancellation/resolve` [payments:refund], `GET /orders/:id/timeline` |
| Pagos [payments:*] | `GET /payments`, `POST /orders/:id/payments` [register], `PUT /payments/:id/proof`, `POST /payments/:id/verify` [verify], `POST /payments/:id/reject` [verify], `POST /orders/:id/refunds` [refund] |
| Entregas [deliveries:*] | `GET /deliveries`, `POST /orders/:id/deliveries`, `PATCH /deliveries/:id`, `POST /deliveries/:id/dispatch`, `POST /deliveries/:id/complete`, `POST /deliveries/:id/fail` |
| Gastos [expenses:*] | `GET/POST /expenses`, `GET /expenses/:id`, `POST /expenses/:id/void` |
| Finanzas [finance:read] | `GET /finance/movements`, `GET /finance/summary?from&to` |
| Dashboard [dashboard:view] | `GET /dashboard` |
| Reportes [reports:view] | `GET /reports/sales`, `/reports/products`, `/reports/orders`, `/reports/payments`, `/reports/purchases`, `/reports/cancellations` |
| Auditoría [audit:read] | `GET /audit?entity&entityId&actor&from&to` |
| Configuración [settings:manage] | `GET /settings`, `PUT /settings` (nueva versión) |
| Archivos | `POST /files` (multipart / binario), `GET /files/:id` (con permiso del recurso dueño) |
