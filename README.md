# GOAT2CAPS

Plataforma e-commerce y de gestión para la venta de gorras: tienda pública + panel administrativo.

**Estado:** Etapa 3 (panel administrativo) completa. Ya funcionan:
- Base: monorepo, MongoDB con migraciones, sesiones seguras, roles y permisos, auditoría y configuración versionada.
- Panel: Inicio con dashboard (día y mes, con cifras reales y rotuladas), Pedidos (stock, encargo o mixtos, con adelanto del 50 % y saldo, cancelación negociada), Pagos (abonos con
  comprobante, verificación), Adquisiciones (a proveedores, con recepción confirmada), Entregas (locales y nacionales),
  Productos (con fotos y venta bajo pedido), Inventario (entradas, ajustes, historial), Marcas, Categorías,
  Proveedores, Clientes, Gastos, Finanzas (caja del periodo y libro de movimientos; pagos a proveedores),
  Reportes de ventas, Usuarios, Roles y permisos, Auditoría y Configuración.

Sigue la tienda pública (Etapa 4). Las métricas usan definiciones provisionales (T-42) hasta resolver P-24, P-25 y P-27.

## Requisitos

- Node.js 24 (`.nvmrc`; funciona desde 22.12) y **npm 11** (npm 10 falla al instalar este árbol de dependencias).
- MongoDB en **replica set** (las transacciones lo exigen): Atlas, o local con `docker compose up -d` y
  `docker compose exec mongo mongosh --eval "rs.initiate()"`.

## Puesta en marcha

```bash
npm ci
cp .env.example .env              # completa MONGODB_URI (sin subir .env a Git)
npm run db:migrate                # colecciones, validadores, índices, roles y configuración inicial
npm run create-admin              # primer administrador (pide la contraseña sin mostrarla)
npm run seed:catalog              # categorías y marcas iniciales (solo crea las que falten)
npm run dev:api                   # API en http://127.0.0.1:3000
npm run dev:web                   # web en http://127.0.0.1:5173 (panel en /admin)
```

`db:migrate` y `create-admin` necesitan un usuario de MongoDB con `readWrite` + `dbAdmin`.
La API en ejecución solo necesita `readWrite` y **no arranca** si la base no está migrada.
Si pierdes el acceso: `npm run reset-admin` (contraseña temporal; obliga a cambiarla).

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run typecheck` | Tipos de API y web |
| `npm test` | Pruebas de shared, API (MongoDB real en memoria) y web |
| `npm run build` | Compila shared, API y web |

Las pruebas de la API descargan MongoDB la primera vez desde `fastdl.mongodb.org`.

## Documentación

| Documento | Contenido |
|---|---|
| [docs/01-INFORME-AUDITORIA.md](docs/01-INFORME-AUDITORIA.md) | Auditoría de GOAT2CAPS y Betech |
| [docs/02-ARQUITECTURA.md](docs/02-ARQUITECTURA.md) | Arquitectura, carpetas, seguridad, endpoints |
| [docs/03-BASE-DE-DATOS.md](docs/03-BASE-DE-DATOS.md) | Colecciones, índices, integridad |
| [docs/04-FLUJOS-DE-NEGOCIO.md](docs/04-FLUJOS-DE-NEGOCIO.md) | Encargo, stock, pagos, adquisición, entrega, cancelación |
| [docs/05-PLAN-IMPLEMENTACION.md](docs/05-PLAN-IMPLEMENTACION.md) | Fases, dependencias y pruebas |
| [docs/06-PENDIENTES.md](docs/06-PENDIENTES.md) | Decisiones comerciales por definir |
| [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md) | Reglas de negocio vigentes (fuente de verdad) |

Referencia técnica: Betech (`JIDv05/betech`), usada solo como lectura.
