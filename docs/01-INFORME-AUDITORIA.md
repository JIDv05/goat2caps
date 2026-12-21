# ENTREGABLE 1 — Informe de auditoría técnica (Etapa 0)

> GOAT2CAPS · Versión 0.1 · 2026-12-21 · Estado: **borrador para revisión del dueño**

## 1. Alcance de la inspección

| Elemento | Qué se hizo | Resultado |
|---|---|---|
| Repositorio GOAT2CAPS | Búsqueda en las cuentas de GitHub accesibles (`goat`) y revisión del directorio de trabajo | **No existe repositorio ni código previo.** Proyecto nuevo. Se creó una carpeta local `goat2caps/` (git local sin commits) solo con esta documentación. |
| Betech (`JIDv05/betech`) | Agregado en **solo lectura**, clonado aparte (`/home/user/betech`, commit `2ae8468`, 2026-12-07). Lectura de código, docs, configuración, scripts y pruebas | Inspeccionado. **No se modificó** (árbol de trabajo limpio; `node_modules` está en `.gitignore`). |
| Ejecución de Betech | `npm ci`, `npm run typecheck`, `npm test` | Ver §4. |
| Instagram `@goat2caps` | No se inspeccionó: requiere sesión y el contenido no es accesible de forma fiable sin ella. | La identidad visual se basa en la descripción del encargo. **Faltan los archivos del logotipo** (pendiente). |

## 2. Estado del repositorio GOAT2CAPS

- Proyecto nuevo: no hay código, dependencias, configuración, scripts ni pruebas que conservar.
- No hay riesgo de romper funcionalidad existente; el riesgo está en copiar de más desde Betech.
- La creación del repositorio remoto queda **pendiente** (la herramienta prevista para ofrecerlo no estuvo disponible en esta sesión). Nada se ha subido a GitHub.

## 3. Betech: estructura y tecnologías encontradas

### 3.1 Estructura

```
betech/
├─ apps/api        (@betech/api)   Express 5 + Mongoose 8, TS estricto, ESM
│  ├─ src/config/env.ts            Variables de entorno validadas con Zod
│  ├─ src/errors/app-error.ts      AppError(status, code, message, details)
│  ├─ src/middleware/              authentication, error-handler, origin-guard, rate-limit,
│  │                               request-body, request-logger
│  ├─ src/security/                cookies.ts (cookies + CSRF doble envío), password.ts (scrypt)
│  ├─ src/routes/*.ts              Routers por dominio (contienen el "controlador")
│  ├─ src/services/*.ts            Lógica de negocio, transacciones, auditoría
│  ├─ src/models.ts                TODOS los modelos Mongoose en un archivo (1 167 líneas)
│  ├─ src/cli/*.ts                 create-admin, reset-admin, migrate, backup/restore, init…
│  └─ test/*.test.ts               Vitest + Supertest + mongodb-memory-server (replica set)
├─ apps/web        (@betech/web)   React 19 + Vite 6, CSS propio, enrutador propio
├─ packages/shared (@betech/shared) Esquemas Zod, tipos, dinero (centavos/bigint)
├─ api/index.mjs, vercel.json, railway.json, docker-compose.yml (Mongo replica set)
├─ .github/workflows/ci.yml        npm ci → typecheck → test → build → git diff --check
└─ docs/                           ARCHITECTURE, BUSINESS_RULES, DATABASE_DESIGN, REQUIREMENTS…
```

### 3.2 Dependencias

| Paquete | Versión | Uso |
|---|---|---|
| Node / npm | 24.22.3 / 11.19.1 (fijados en `.nvmrc` y `engines`) | Runtime |
| TypeScript | ^5.8.3 | `tsconfig.base.json` con `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `NodeNext` |
| express | ^5.1.0 | API (errores asíncronos propagados de forma nativa) |
| mongoose | ^8.15.1 | ODM; `autoIndex`/`autoCreate` desactivados en runtime |
| zod | ^4.6.7 | Validación compartida |
| nodemailer | ^10.6.4 | Códigos de contraseña por correo |
| react / react-dom | ^19.1.0 | SPA |
| vite | ^6.3.5 | Build web |
| vitest / supertest / mongodb-memory-server / jsdom | 4.1.12 / 7 / 10 / 31 | Pruebas |
| read-excel-file | ^9 | Importación de inventario (específico de Betech) |

Betech **no usa Tailwind**, ni React Router, ni librerías de UI. Política `allowScripts` limitada a `esbuild` y `mongodb-memory-server`.

## 4. Verificación ejecutada sobre Betech

| Comando | Resultado | Observación |
|---|---|---|
| `npm ci` | OK (253 paquetes) | Aviso `EBADENGINE`: el contenedor tiene Node 22.23.5 / npm 10.9.9; Betech exige Node 24. |
| `npm run typecheck` | **OK** (api + web) | — |
| `npm test` (web) | **23/23 archivos, 182/182 pruebas OK** | — |
| `npm test` (api) | 8/36 archivos OK; 62 pruebas OK, 192 omitidas | **No es un fallo del código**: `mongodb-memory-server` no pudo descargar el binario de MongoDB (`fastdl.mongodb.org` bloqueado por la política de red de este entorno). Las pruebas de integración no pudieron ejecutarse aquí. |

Consecuencia para GOAT2CAPS: el mismo patrón de pruebas necesitará acceso a `fastdl.mongodb.org` (o un binario de MongoDB en caché / Docker) en el entorno de desarrollo y en CI.

## 5. Análisis de los 18 componentes solicitados

| # | Componente | Cómo lo hace Betech | Decisión para GOAT2CAPS |
|---|---|---|---|
| 1 | Arquitectura general | Monorepo npm workspaces; ruta → servicio → modelo | **Reutilizar** la estructura; añadir capa de controladores y dividir modelos por archivo. |
| 2 | TypeScript | Base estricta compartida, ESM `NodeNext`; web con `Bundler` | **Reutilizar** `tsconfig.base.json` tal cual. |
| 3 | Configuración MongoDB | `mongoose.connect(uri, { autoIndex:false, autoCreate:false })`; usuario `readWrite` para la API y usuario de mantenimiento `dbAdmin` para DDL | **Reutilizar** el patrón (DDL solo desde CLI). |
| 4 | Conexión y validación BD | Al arrancar verifica que existan validadores `$jsonSchema` e índices críticos; `/health` depende de `readyState` | **Reutilizar**; generalizar en un registro de colecciones (`database/registry.ts`). |
| 5 | Modelos Mongoose | Un archivo gigante; `strict:"throw"`; hooks que impiden `update`/`delete` en colecciones de solo inserción (auditoría, movimientos) | **Reutilizar los hooks append-only y `strict:"throw"`**; un archivo por modelo. No copiar modelos de teléfonos. |
| 6 | Validaciones Zod | En `packages/shared`, `.strict()`; las rutas traducen `ZodError` a `AppError` 400 | **Reutilizar**; middleware genérico `validate(schema)` en vez de repetir `invalid()` por router. |
| 7 | Autenticación | Login con email/contraseña, sesiones opacas | **Reutilizar** casi íntegro. |
| 8 | Sesiones | Token aleatorio en cookie `httpOnly`; en BD solo su SHA-256; expiración por inactividad y absoluta; índice TTL; revocación en cambio de contraseña/desactivación | **Reutilizar** íntegro. |
| 9 | Roles y permisos | Dos roles (`Administrador`, `Participante`); **no hay matriz de permisos**: `requireAdministrator` compara el rol | **Rediseñar**: catálogo de permisos centralizado en `shared` + `requirePermission()`; roles con permisos. |
| 10 | Middleware de autorización | `createAuthentication`, `requireAdministrator`, CSRF doble envío ligado a la sesión, guardia de origen | **Reutilizar** autenticación, CSRF y origen; sustituir `requireAdministrator` por `requirePermission`. |
| 11 | Auditoría | `writeAudit()` con `before/after` saneados (quita campos tipo password/token), colección append-only, escrita dentro de la transacción | **Reutilizar** íntegro, ampliando con `requestId`, `ip` y `reason`. |
| 12 | Manejo de errores | `AppError` + `errorHandler` central; logs sin mensajes internos, con `requestId`; mapeo a códigos seguros | **Reutilizar** íntegro. |
| 13 | Servicios | Funciones por dominio; `inTransaction()`; actualizaciones condicionales (`stock: {$gte: q}`); claves de idempotencia únicas | **Reutilizar** patrones (transacción, condición, idempotencia). |
| 14 | Rutas API | `/api/...` con routers por dominio; autenticación global tras rutas públicas; rate limit en memoria para la tienda | **Reutilizar**; separar `/api/public` y `/api/admin`. |
| 15 | Componentes frontend | CSS propio con variables; archivos de 1 800–2 400 líneas (`screens.tsx`, `store.tsx`, `inventory.tsx`) | **No reutilizar** la UI. Reutilizar ideas: `idempotency.ts`, `money-input`, mensaje de WhatsApp, cliente API con CSRF. |
| 16 | Panel administrativo | Shell con menú lateral, tablas y formularios propios; estética verde/clara | **No reutilizar** el diseño (identidad GOAT2CAPS negra/roja). Reutilizar la idea de shell + rutas protegidas. |
| 17 | Scripts de inicialización | `create-admin` (solo si no hay admin, pide contraseña interactiva), `reset-admin`, `db:migrate`, backup/restore Extended JSON, `seed:demo` bloqueado en producción | **Reutilizar** `create-admin`, `reset-admin`, `db:migrate` y la protección del seed. Backup/restore en fase posterior. |
| 18 | Pruebas | Vitest; integración con `mongodb-memory-server` en replica set (transacciones reales); Supertest; jsdom en web | **Reutilizar** el arnés (`test/support/database.ts`). |

## 6. Componentes reutilizables (adaptados, no copiados a ciegas)

1. `tsconfig.base.json`, estructura de workspaces, CI de GitHub Actions.
2. `config/env.ts` (validación Zod del entorno), con nombres `goat2caps_*`.
3. `errors/app-error.ts`, `middleware/error-handler.ts`, `logger.ts`, `request-logger.ts`.
4. `security/password.ts` (scrypt con cola de concurrencia), `security/cookies.ts` (cookies + CSRF).
5. `middleware/authentication.ts` (sesiones), `origin-guard.ts`, `rate-limit.ts`, `request-body.ts`.
6. `services/audit.ts` (`writeAudit`, `inTransaction`, saneo de secretos).
7. `services/login-attempts.ts` (límite de intentos de login).
8. `packages/shared/src/money.ts` (centavos `bigint`, `formatLempiras`, `parseLempirasInput`) y `customer-phone.ts` (teléfonos de Honduras/EE. UU.).
9. Patrón de validadores `$jsonSchema` versionados + verificación al arrancar.
10. CLI `create-admin` / `reset-admin` / `migrate`.
11. Arnés de pruebas con replica set en memoria.
12. Frontend: `idempotency.ts`, idea de `store-whatsapp.ts`, configuración de WhatsApp por BD con respaldo en variable de entorno (D-37 de Betech).

## 7. Lo que NO se reutiliza (específico de Betech)

IMEI, inspecciones técnicas, batería, garantías y reclamos, reparaciones, permutas, participantes como dueños económicos, cuentas de capital personales/“por liquidar”, comisiones, importación desde Excel, buscador de teléfonos (almacenamiento, grado), modelos `telefonos`, `inspecciones_tecnicas`, `movimientos_inventario` (por teléfono), `accesorios`, `pedidos` de Betech, contrato de garantía.

## 8. Módulos a desarrollar desde cero para GOAT2CAPS

Catálogo (Product, Brand, Category), Inventario por cantidades con reservas, Proveedores, Adquisiciones ligadas a pedidos, Pedidos con dos modalidades (stock / bajo pedido), Pagos con verificación de comprobantes y regla del 50 %, Cancelaciones negociadas, Entregas locales y nacionales, Gastos, Finanzas (libro de movimientos), Dashboard con métricas reales, Reportes, Roles con matriz de permisos, tienda pública con identidad streetwear y Tailwind.

## 9. Diferencias principales respecto a Betech

| Tema | Betech | GOAT2CAPS |
|---|---|---|
| Unidad de inventario | Un documento por teléfono (IMEI) | Cantidades por producto (y en el futuro por variante) |
| Disponibilidad | Teléfono disponible / vendido | Producto puede estar **en stock** y **bajo pedido** a la vez |
| Pagos | Venta “pagó completo” o “pagaré”; sin comprobantes | Pagos independientes con comprobante y verificación; adelanto 50 % obligatorio en encargos |
| Adquisiciones | Compra al registrar el teléfono | Adquisición a proveedor posterior al adelanto verificado, con recepción confirmada |
| Permisos | Comparación de rol | Matriz de permisos centralizada |
| Frontend | CSS propio, verde/claro, enrutador propio | Tailwind, negro/blanco/rojo, React Router |
| Entregas | No existen | Locales y nacionales |
| Cancelaciones | Anulación de venta con reverso automático | Resolución negociada y registrada manualmente; sin devoluciones automáticas |

## 10. Riesgos técnicos

| # | Riesgo | Impacto | Mitigación |
|---|---|---|---|
| R1 | Transacciones requieren replica set | Sin él fallan operaciones atómicas | Atlas (siempre replica set) y Docker `--replSet` en local; las pruebas usan `MongoMemoryReplSet`. |
| R2 | Pruebas de integración necesitan descargar MongoDB | CI/entornos con red restringida no prueban la lógica crítica | Permitir `fastdl.mongodb.org` o usar `MONGOMS_SYSTEM_BINARY` / servicio `mongo` en CI. |
| R3 | Versión de Node (24) distinta a la del entorno (22) | Diferencias sutiles / avisos `EBADENGINE` | Fijar Node 24 en `.nvmrc`, CI y hosting. |
| R4 | Rate limit en memoria no se comparte entre instancias serverless | Límites eludibles en Vercel | Aceptable al inicio; documentar; evaluar almacén compartido después. |
| R5 | Fotos grandes en MongoDB (Betech limita a 600 KB) | Tamaño de BD y rendimiento del catálogo | Abstracción `FileStorage`; decidir proveedor (pendiente P-17). |
| R6 | Reglas comerciales sin definir (pago en stock, pedidos mixtos, redondeo, envío) | Retrabajo o reglas inventadas | Lista de pendientes (`05-PENDIENTES.md`); la lógica queda parametrizable. |
| R7 | Copiar archivos gigantes de UI de Betech | Mantenimiento difícil | Componentes pequeños por feature; límite orientativo de ~300 líneas por archivo. |
| R8 | Confundir comprobante con pago verificado | Riesgo financiero | Estados de pago explícitos; solo `payments:verify` en backend cambia a `VERIFIED`. |
| R9 | Sobreventa por concurrencia | Inventario negativo | Actualización condicional `available >= qty` dentro de transacción. |
| R10 | Datos personales de clientes (teléfono, dirección) | Privacidad | Acceso por permiso; la API pública nunca expone clientes, costos ni proveedores. |
