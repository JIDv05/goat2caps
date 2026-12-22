# Pendientes de definición (decisiones comerciales y técnicas)

> GOAT2CAPS · 2026-12-21 · Ninguno de estos puntos se ha inventado en el diseño: donde hacía falta un valor, el sistema lo deja **configurable** o marca la propuesta como **a confirmar**.
> Prioridad: 🔴 bloquea la Etapa 3 · 🟠 bloquea un módulo · 🟢 puede esperar.

| ID | Pregunta | Propuesta técnica (solo si el dueño la acepta) | Prioridad |
|---|---|---|---|
| ~~P-01~~ | ~~¿Qué puede hacer el rol Participante?~~ | **Resuelto (dueño, 2026-12-22): en la empresa no hay participantes, solo un usuario.** Ver D-01. | ✅ |
| ~~P-02~~ | ~~Política de pago de productos en stock~~ | **Resuelto (dueño, 2026-12-22): igual que los encargos.** Ver D-03. | ✅ |
| ~~P-02b~~ | ~~¿La regla de saldo pendiente aplica también a ventas de stock?~~ | **Resuelto (dueño, 2026-12-22): igual que los encargos.** Ver D-03. | ✅ |
| ~~P-03~~ | ~~Base y redondeo del 50 %~~ | **Resuelto (dueño, 2026-12-22): solo sobre el precio de las gorras, sin el envío.** Ver D-04. El redondeo de centavos impares queda como decisión técnica T-23. | ✅ |
| ~~P-03b~~ | ~~¿Puede un pedido mezclar productos de stock y bajo pedido?~~ | **Resuelto (dueño, 2026-12-22): sí.** Ver D-02. | ✅ |
| ~~P-04~~ | ~~¿Abonos parciales? ¿Sobrepagos?~~ | **Resuelto (dueño, 2026-12-22): sí, se aceptan varios abonos.** Ver D-05. Los montos mayores al saldo quedan como decisión técnica T-24. | ✅ |
| P-05 | ¿Un producto pertenece a una o varias categorías? “New Era” aparece como marca y como categoría: ¿se mantiene así? | Varias categorías; se mantiene tal como lo indicó el dueño | 🟠 |
| P-06 | Variantes (color, talla, diseño, acabado): ¿cada combinación es un producto distinto o una variante con su propio stock? | No implementar; se reserva `variantId` | 🟢 |
| P-07 | ¿Qué es una “colección” en la portada (lanzamientos, drops, temporadas)? ¿La crea el administrador? | Etiquetas en el producto, administrables | 🟠 |
| ~~P-08~~ | ~~¿Quién paga el envío nacional?~~ | **Resuelto (dueño, 2026-12-22): el cliente, sumado al saldo.** Ver D-06. | ✅ |
| P-09 | ¿Cuándo se paga al proveedor (al solicitar, al recibir)? ¿Se registra como egreso en finanzas? | Registrar `SUPPLIER_PAYMENT_OUT` cuando el administrador marque la adquisición como pagada. **Provisional (T-39):** el dueño anota cada pago cuando ocurre, en partes, sin imponer un momento | 🟠 |
| P-10 | ¿Puede el administrador cambiar el precio en un pedido (precio negociado) o aplicar descuentos? | Permitir con motivo y auditoría | 🟠 |
| P-11 | Métodos de pago aceptados (transferencia, efectivo, depósito, tarjeta en tienda) y bancos | Catálogo configurable | 🟠 |
| P-12 | Producto que llega para un pedido cancelado; devoluciones después de la entrega; cambios | Implementado provisionalmente: lo que llega para un pedido cancelado queda en stock disponible (T-37). Devoluciones después de entregar: sin definir | 🟠 |
| P-13 | ¿El teléfono identifica de forma única a un cliente? | Sí, índice único | 🟢 |
| P-14 | ¿La referencia bancaria es única por banco (para detectar comprobantes repetidos)? | Sí, con aviso | 🟠 |
| P-15 | Formato de códigos (PED-2026-000045, PRD-000123…) | Como se propone | 🟢 |
| P-16 | Categorías de gastos | Lista inicial configurable. **Provisional (T-40):** texto libre con sugerencias de las ya usadas | 🟢 |
| P-17 | Dónde guardar fotos (MongoDB/GridFS, Cloudinary, S3, Vercel Blob) | GridFS al inicio, interfaz intercambiable | 🟠 |
| P-18 | Hosting (Vercel como Betech, Railway, otro) y dominio | Vercel + Atlas | 🟢 |
| P-19 | Logotipo en vector, tono exacto de rojo, tipografías | Se necesitan archivos del logo | 🟠 |
| P-20 | ¿La tienda muestra la cantidad exacta en stock o solo “Disponible”? | Solo “Disponible” | 🟢 |
| P-21 | Umbral de “existencia baja” | Configurable por producto | 🟢 |
| P-22 | ¿Guardar IP en la auditoría? (privacidad) | Sí, solo para acciones administrativas | 🟢 |
| P-23 | Producto recibido defectuoso o distinto al pedido | Observaciones; flujo formal más adelante | 🟢 |
| P-24 | Definición de métricas: ¿cuándo cuenta una “venta” (pedido confirmado, pagado completo, entregado)? “Productos más solicitados” = ¿pedidos registrados aunque se cancelen? | Venta = pedido entregado; solicitados = todos los pedidos registrados. **Provisional (T-42):** así se calcula y así se rotula en pantalla | 🟠 |
| P-25 | “Ganancias estimadas”: ¿precio − costo de adquisición, o también envíos y gastos? | Precio − costo de las líneas (bruta) y, aparte, neta con gastos. **Provisional (T-42):** solo margen bruto estimado con el costo conocido; los gastos se ven en Finanzas, no se calcula una «ganancia neta» | 🟠 |
| P-26 | ¿Clientes de otros países (EE. UU.)? Lista oficial de departamentos/municipios de Honduras | Catálogo fijo de Honduras + texto libre | 🟢 |
| P-27 | ¿Qué costo tiene una gorra vendida de stock (último costo de entrada, costo promedio, el de su adquisición)? Hoy una línea de stock solo lleva costo si el producto tiene costo de referencia; si no, queda fuera del margen y se avisa en pantalla | Costo promedio ponderado de las entradas | 🟠 |
