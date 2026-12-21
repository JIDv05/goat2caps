# Pendientes de definición (decisiones comerciales y técnicas)

> GOAT2CAPS · 2026-12-21 · Ninguno de estos puntos se ha inventado en el diseño: donde hacía falta un valor, el sistema lo deja **configurable** o marca la propuesta como **a confirmar**.
> Prioridad: 🔴 bloquea la Etapa 3 · 🟠 bloquea un módulo · 🟢 puede esperar.

| ID | Pregunta | Propuesta técnica (solo si el dueño la acepta) | Prioridad |
|---|---|---|---|
| P-01 | ¿Qué puede hacer el rol **Participante**? | Lectura de catálogo/inventario/pedidos, registrar pedidos y pagos (sin verificar), sin finanzas ni usuarios | 🔴 |
| P-02 | **Política de pago de productos en stock**: ¿pago completo antes de entregar, adelanto de X %, o ninguno para reservar? | Configurable en `settings.stockPaymentPolicy`; hasta definirla, el administrador confirma manualmente | 🔴 |
| P-02b | ¿La regla “no cerrar entrega con saldo pendiente” aplica también a ventas de stock? | Sí (aplicarla a toda entrega) | 🔴 |
| P-03 | Base y redondeo del 50 %: ¿sobre el precio de las gorras solamente o también envío? ¿Cómo se reparte un total con centavos impares? | Solo precio de los productos bajo pedido; adelanto = mitad redondeada hacia arriba al centavo | 🔴 |
| P-03b | ¿Puede un pedido mezclar productos de stock y bajo pedido? | Permitirlo, con reglas por línea; o un pedido por modalidad | 🔴 |
| P-04 | ¿Se aceptan abonos parciales del adelanto/saldo? ¿Qué pasa con un sobrepago? | Permitir varios pagos; rechazar montos que excedan el saldo | 🔴 |
| P-05 | ¿Un producto pertenece a una o varias categorías? “New Era” aparece como marca y como categoría: ¿se mantiene así? | Varias categorías; se mantiene tal como lo indicó el dueño | 🟠 |
| P-06 | Variantes (color, talla, diseño, acabado): ¿cada combinación es un producto distinto o una variante con su propio stock? | No implementar; se reserva `variantId` | 🟢 |
| P-07 | ¿Qué es una “colección” en la portada (lanzamientos, drops, temporadas)? ¿La crea el administrador? | Etiquetas en el producto, administrables | 🟠 |
| P-08 | Envío nacional: ¿lo paga el cliente? ¿se suma al total del pedido y al saldo? ¿se cobra contra entrega? | Campo `shippingCents` en el pedido, incluido en el saldo | 🔴 |
| P-09 | ¿Cuándo se paga al proveedor (al solicitar, al recibir)? ¿Se registra como egreso en finanzas? | Registrar `SUPPLIER_PAYMENT_OUT` cuando el administrador marque la adquisición como pagada | 🟠 |
| P-10 | ¿Puede el administrador cambiar el precio en un pedido (precio negociado) o aplicar descuentos? | Permitir con motivo y auditoría | 🟠 |
| P-11 | Métodos de pago aceptados (transferencia, efectivo, depósito, tarjeta en tienda) y bancos | Catálogo configurable | 🟠 |
| P-12 | Producto que llega para un pedido cancelado; devoluciones después de la entrega; cambios | Pasa a stock disponible por decisión del administrador | 🟠 |
| P-13 | ¿El teléfono identifica de forma única a un cliente? | Sí, índice único | 🟢 |
| P-14 | ¿La referencia bancaria es única por banco (para detectar comprobantes repetidos)? | Sí, con aviso | 🟠 |
| P-15 | Formato de códigos (PED-2026-000045, PRD-000123…) | Como se propone | 🟢 |
| P-16 | Categorías de gastos | Lista inicial configurable | 🟢 |
| P-17 | Dónde guardar fotos (MongoDB/GridFS, Cloudinary, S3, Vercel Blob) | GridFS al inicio, interfaz intercambiable | 🟠 |
| P-18 | Hosting (Vercel como Betech, Railway, otro) y dominio | Vercel + Atlas | 🟢 |
| P-19 | Logotipo en vector, tono exacto de rojo, tipografías | Se necesitan archivos del logo | 🟠 |
| P-20 | ¿La tienda muestra la cantidad exacta en stock o solo “Disponible”? | Solo “Disponible” | 🟢 |
| P-21 | Umbral de “existencia baja” | Configurable por producto | 🟢 |
| P-22 | ¿Guardar IP en la auditoría? (privacidad) | Sí, solo para acciones administrativas | 🟢 |
| P-23 | Producto recibido defectuoso o distinto al pedido | Observaciones; flujo formal más adelante | 🟢 |
| P-24 | Definición de métricas: ¿cuándo cuenta una “venta” (pedido confirmado, pagado completo, entregado)? “Productos más solicitados” = ¿pedidos registrados aunque se cancelen? | Venta = pedido entregado; solicitados = todos los pedidos registrados | 🟠 |
| P-25 | “Ganancias estimadas”: ¿precio − costo de adquisición, o también envíos y gastos? | Precio − costo de las líneas (bruta) y, aparte, neta con gastos | 🟠 |
| P-26 | ¿Clientes de otros países (EE. UU.)? Lista oficial de departamentos/municipios de Honduras | Catálogo fijo de Honduras + texto libre | 🟢 |
