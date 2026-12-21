# GOAT2CAPS

Plataforma e-commerce y de gestión para la venta de gorras (tienda pública + panel administrativo).
Estado: **Etapa 0 y Etapa 1 (documentación)**. Todavía no hay código.

| Documento | Contenido |
|---|---|
| [docs/01-INFORME-AUDITORIA.md](docs/01-INFORME-AUDITORIA.md) | Entregable 1: auditoría de GOAT2CAPS y Betech |
| [docs/02-ARQUITECTURA.md](docs/02-ARQUITECTURA.md) | Entregable 2: arquitectura, carpetas, seguridad, endpoints |
| [docs/03-BASE-DE-DATOS.md](docs/03-BASE-DE-DATOS.md) | Entregable 3: colecciones, índices, integridad |
| [docs/04-FLUJOS-DE-NEGOCIO.md](docs/04-FLUJOS-DE-NEGOCIO.md) | Entregable 4: encargo, stock, pagos, adquisición, entrega, cancelación |
| [docs/05-PLAN-IMPLEMENTACION.md](docs/05-PLAN-IMPLEMENTACION.md) | Entregable 5: fases, dependencias y pruebas |
| [docs/06-PENDIENTES.md](docs/06-PENDIENTES.md) | Decisiones comerciales por definir |

## Para aprobar y pasar a la Etapa 2

1. Aprobar o corregir las decisiones ADR-01 a ADR-13 (`docs/02-ARQUITECTURA.md` §2). ADR-11 (TanStack Query), ADR-12 (almacenamiento de archivos) y ADR-13 (hosting) son opcionales o están abiertas.
2. Responder los pendientes 🔴 de `docs/06-PENDIENTES.md`: P-01, P-02, P-02b, P-03, P-03b, P-04 y P-08. La Etapa 2 (base, identidad, permisos y auditoría) puede empezar sin ellos. La Etapa 3 (pedidos y pagos) no.
3. Entregar el logo (SVG/PNG) y el número de WhatsApp (P-19).
4. Crear el repositorio `goat2caps` y un clúster de Atlas de desarrollo. Las credenciales las configura el dueño.

Referencia técnica: Betech (`JIDv05/betech`), usada en solo lectura.
