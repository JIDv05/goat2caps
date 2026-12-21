# CLAUDE.md — GOAT2CAPS

E-commerce y gestión de gorras (Honduras, lempiras). Monorepo npm workspaces:
`packages/shared` (Zod, permisos, dinero) → `apps/api` (Express 5, Mongoose, MongoDB replica set) →
`apps/web` (React 19, Vite, Tailwind 4, React Router 7, TanStack Query). Vitest en los tres.

## Comandos
`npm ci` (npm 11) · `npm run typecheck` · `npm test` · `npm run build` · `npm run db:migrate` ·
`npm run create-admin` · `npm run reset-admin` · `npm run dev:api` / `dev:web`.
Al cerrar cada bloque: `npm run typecheck && npm test && npm run build`, commits pequeños por tema.

## Reglas
- `docs/BUSINESS_RULES.md` es la fuente de verdad. No inventar reglas comerciales: lo no definido
  va a `docs/06-PENDIENTES.md`.
- Betech (`JIDv05/betech`) es solo referencia de lectura. Nunca modificarlo.
- No leer ni mostrar `.env` ni secretos (tampoco en logs ni commits).

## Convenciones
- Capas en la API: `modules/<dominio>/<dominio>.routes.ts` → `.controller.ts` (valida con Zod de
  shared, arma el actor) → `.service.ts` (reglas, transacción, auditoría) → `models/<entidad>.ts`.
- Toda ruta nueva de `/api/admin` va en `modules/admin.ts` con `requirePermission(...)`; la prueba
  `admin-permissions.test.ts` falla si una ruta no declara permiso.
- Permisos: catálogo cerrado en `packages/shared/src/permissions.ts`. La web solo oculta; la API decide.
- Dinero en centavos enteros (`bigint` en TS, `long` en Mongo, texto en JSON). Nunca `float`.
- Operaciones multidocumento con `inTransaction`; auditoría con `writeAudit(actor, …, session)` en la misma transacción.
- Colecciones de historial (auditoría, movimientos) son de solo inserción (`appendOnly`).
- Nada de DDL en runtime: colecciones, validadores e índices nuevos se registran en
  `database/registry.ts` y se aplican con `db:migrate`.
- Interfaz, errores al usuario y documentación en español; código en inglés.
- Sin datos simulados en funcionalidades terminadas.
