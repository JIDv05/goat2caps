# Reglas de negocio

> Fuente de verdad. El código y las pruebas citan estos identificadores.
> **RN-xx**: regla del dueño (no se cambia sin su decisión). **P-xx**: pendiente (ver `06-PENDIENTES.md`).
> **D-xx**: decisión del dueño que resuelve un pendiente (fecha y respuesta textual).
> **T-xx**: decisión técnica tomada en la implementación; no es una regla comercial y puede revisarse.

Moneda: lempira (L), importes en centavos enteros. Zona horaria: America/Tegucigalpa; fechas en UTC.

## Reglas del dueño

| ID | Regla | Estado |
|---|---|---|
| RN-01 | Encargo: adelanto obligatorio del 50 % del precio de venta; el 50 % restante al llegar el producto y antes de coordinar la entrega o envío. | Implementado en pedidos y pagos (con D-03 a D-06) |
| RN-02 | Un encargo no avanza a adquisición sin adelanto verificado. | Implementado (Adquisiciones) |
| RN-03 | No se cierra una entrega con saldo pendiente. | Implementado: programar, despachar y cerrar exigen saldo cero |
| RN-04 | Cada pago es un registro independiente con tipo, monto, fecha, referencia, comprobante, estado y verificador. | Implementado (Pagos) |
| RN-05 | Un comprobante enviado no es un pago verificado. | Implementado: los abonos quedan «por verificar» y no suman hasta verificarse |
| RN-06 | Tiempo de adquisición estimado de 7 días, editable; no es garantía. | Configuración (`defaultLeadTimeDays = 7`, editable) |
| RN-07 | ~~Política de pago de productos en stock: no definida.~~ | Reemplazada por D-03 |
| RN-08 | Cancelaciones negociadas; sin devolución ni retención automática; se conserva el movimiento original. | Implementado (cancelar + registrar resolución) |
| RN-09 | Una adquisición no se marca recibida sin confirmación del administrador. | Implementado |
| RN-10 | Trazabilidad Producto → Pedido → Adquisición → Recepción. | Implementado (enlaces en ambos sentidos y movimientos de inventario con pedido y adquisición) |
| RN-11 | Roles iniciales: Administrador y Participante. Permisos centralizados en el backend. | Implementado |
| RN-12 | Categorías y marcas administrables sin tocar código. | Implementado (Marcas, Categorías; `npm run seed:catalog` crea las iniciales) |
| RN-13 | El número de WhatsApp se configura, no se escribe en los componentes. | Implementado (Configuración + `VITE_WHATSAPP_NUMBER` de respaldo) |

## Decisiones del dueño

| ID | Resuelve | Decisión | Efecto en el sistema |
|---|---|---|---|
| D-01 | P-01 | 2026-12-22: «en esta empresa no hay participantes, es uno solo». | El negocio opera con un único usuario (Administrador). El rol Participante se conserva sin permisos, como ya estaba (T-01): no se le asignan módulos y no se crean cuentas con él. El control de acceso por permisos se mantiene en el backend por seguridad (RN-11). |
| D-02 | P-03b | 2026-12-22: un pedido puede mezclar productos en stock y por encargo. | Cada línea del pedido indica si sale del stock o se encarga al proveedor; las reglas de adquisición se aplican según la línea. |
| D-03 | P-02, P-02b | 2026-12-22: los productos en stock se pagan «igual que encargos». | Todo pedido, de stock, por encargo o mixto, lleva adelanto del 50 % del precio de venta y el saldo se cobra antes de coordinar la entrega o el envío. No se cierra ninguna entrega con saldo pendiente. Reemplaza RN-07 (política de stock no definida). |
| D-04 | P-03 | 2026-12-22: el 50 % se calcula «solo [sobre] las gorras». | Adelanto = 50 % de la suma de los precios de venta de los productos del pedido. El envío no entra en la base del adelanto. |
| D-05 | P-04 | 2026-12-22: «sí, varios abonos». | El adelanto y el saldo pueden pagarse en varias transferencias. Cada abono es un pago independiente con su comprobante y su verificación. El pedido se confirma cuando la suma de abonos **verificados** alcanza el adelanto, y se libera para entrega cuando alcanza el total. |
| D-06 | P-08 | 2026-12-22: el envío nacional lo paga el cliente, «en el saldo». | El costo del envío nacional se suma al total del pedido y se cobra con el saldo, antes de despachar. No entra en la base del 50 % (D-04). Ejemplo: gorras L 1,200 + envío L 150 → adelanto L 600, saldo L 750, total L 1,350. |

## Decisiones técnicas de la Etapa 2 (revisables)

| ID | Decisión |
|---|---|
| T-01 | El rol **Participante** se crea **sin permisos** hasta definir P-01; el administrador se los asigna en Roles y permisos. Volver a migrar no borra lo asignado. |
| T-02 | El rol **Administrador** siempre tiene todos los permisos; no se desactiva. Los roles de sistema no se desactivan. |
| T-03 | Debe quedar al menos un usuario activo con rol Administrador. Nadie puede cambiar su propio rol ni desactivarse. |
| T-04 | Desactivar un usuario, cambiar su rol o desactivar su rol cierra sus sesiones. Cambiar permisos de un rol aplica en la siguiente petición sin cerrar sesiones. |
| T-05 | Los usuarios no se eliminan: se desactivan. |
| T-06 | Contraseñas de 12 a 128 caracteres; las creadas por un administrador son temporales y deben cambiarse al entrar. Cambiar la contraseña cierra las demás sesiones. |
| T-07 | Login: 5 intentos fallidos por correo + IP en 15 minutos (configurable) antes de bloquear temporalmente. Sesión: 30 min de inactividad, 7 días máximo (configurables). |
| T-08 | La configuración es versionada: cada cambio crea una versión nueva y queda en la auditoría. |
| T-09 | La auditoría guarda actor, acción, entidad, valores antes/después sin secretos, identificador de petición e IP (P-22: confirmar si se desea guardar la IP). |
| T-10 | Códigos de negocio legibles con contador atómico (formato propuesto en P-15). |

## Decisiones técnicas de la Etapa 3 — catálogo e inventario (revisables)

| ID | Decisión |
|---|---|
| T-11 | Marcas y categorías no se borran: se desactivan. Su nombre es único sin distinguir mayúsculas ni tildes. Renombrar conserva el slug para no romper enlaces. |
| T-12 | Un producto puede estar en 1 a 5 categorías (propuesta de P-05, a confirmar). "New Era" existe como marca y como categoría, tal como lo indicó el dueño. |
| T-13 | Disponibilidad derivada, nunca escrita a mano: **Disponible** si hay unidades libres; si no, **Bajo pedido** si el producto acepta encargos; si no, **No disponible**. Publicar no crea unidades. |
| T-14 | El tiempo de adquisición de un producto es opcional; vacío = el de Configuración (7 días). |
| T-15 | Las existencias solo cambian con movimientos (entrada, ajuste con motivo obligatorio, reserva, liberación, salida, recepción). El historial no se modifica ni se borra. Nunca hay existencias negativas. |
| T-16 | Archivar un producto lo despublica; su historial se conserva. |
| T-17 | Fotos de producto: JPG, PNG o WebP de hasta 3 MB, validadas por su contenido. Se guardan en MongoDB (GridFS) mientras se decide P-17; una foto idéntica no se duplica. |
| T-18 | Color, material, cierre y ajuste son datos descriptivos opcionales del producto, no variantes con stock propio (P-06 sigue pendiente). |

## Decisiones técnicas de la Etapa 3 — proveedores y clientes (revisables)

| ID | Decisión |
|---|---|
| T-19 | Proveedores con código `PRV-`, nombre comercial único (sin distinguir mayúsculas ni tildes); se desactivan, no se borran. El tiempo habitual de entrega del proveedor es informativo. |
| T-20 | Clientes con código `CLI-`, teléfono obligatorio y WhatsApp opcional (si está vacío se usa el teléfono). Teléfonos guardados con código de país. |
| T-21 | P-13 sigue abierto: un teléfono repetido **no** se rechaza ni se acepta en silencio. El sistema muestra a qué cliente pertenece y el administrador confirma si es otra persona. |
| T-22 | Departamento: lista oficial de los 18 departamentos de Honduras; municipio en texto libre (P-26). |

## Decisiones técnicas de pedidos y pagos (revisables)

| ID | Decisión |
|---|---|
| T-23 | Si el 50 % de un total da medio centavo (p. ej. L 1,199.99), el adelanto se redondea **hacia arriba** al centavo y el saldo es el resto, así adelanto + saldo = total exacto. Con precios en lempiras enteras o en .50 no hay redondeo. |
| T-24 | Un abono que haría superar el total del pedido se rechaza con un aviso del saldo pendiente exacto. Si el cliente pagó de más, la diferencia se registra como devolución manual. |
| T-25 | Las gorras de **stock** se apartan al **registrar** el pedido (no al verificar el adelanto): así nadie más las vende mientras el cliente transfiere. Si no hay unidades suficientes, el pedido no se registra. Se liberan al cancelar (próximo módulo). |
| T-26 | Los precios de un pedido salen del catálogo y quedan fijados en el pedido; cambiar después el precio del producto no altera pedidos ya registrados. Precios negociados o descuentos siguen pendientes (P-10). |
| T-27 | Mientras el adelanto no esté verificado, todo abono se clasifica como **adelanto**; después, como **saldo**. |
| T-28 | Una referencia bancaria ya registrada (mismo banco y número, ignorando espacios y guiones) no se acepta otra vez, salvo que el abono anterior haya sido rechazado. |
| T-29 | Métodos de pago disponibles por ahora: transferencia (exige referencia y comprobante), efectivo y otro (P-11). |

## Decisiones técnicas de adquisiciones, entregas y cancelaciones (revisables)

| ID | Decisión |
|---|---|
| T-30 | Una adquisición nace **solicitada** (no hay borrador): se registra cuando ya se le pidió al proveedor. Llegada estimada = días indicados, o los del proveedor, o los de Configuración (7). |
| T-31 | Una línea de encargo debe coincidir en producto y cantidad con la línea del pedido, y no puede estar en dos adquisiciones activas. |
| T-32 | La recepción puede ser parcial. Un encargo pasa a «recibido» cuando llegan todas sus unidades; lo recibido queda apartado para el cliente y su costo real se guarda en el pedido. |
| T-33 | Una adquisición solo se cancela si aún no se recibió nada; sus encargos vuelven a «por encargar». |
| T-34 | ~~El pago al proveedor no se registra en finanzas~~ — reemplazada por T-39. |
| T-35 | La entrega se programa solo con el pedido pagado por completo («antes de coordinar su entrega»). Hay una sola entrega activa por pedido; una fallida se puede volver a despachar. |
| T-36 | En una entrega nacional, el costo indicado actualiza el envío del pedido (D-06). Si eso deja saldo, el cambio se guarda pero la entrega no se programa hasta cobrarlo. |
| T-37 | Cancelar libera lo apartado (stock y encargos recibidos). Lo encargado que llegue después de cancelar queda disponible en stock. No se cancela un pedido entregado ni uno con entrega activa. |
| T-38 | Un abono enviado antes de cancelar puede verificarse después y entra en la negociación. La resolución se registra una vez: devuelto + retenido = pagado y verificado. Una devolución exige indicar cómo y cuándo se hizo, y genera un egreso en el libro; el ingreso original no se toca. |

## Decisiones técnicas de finanzas, dashboard y reportes (revisables)

| ID | Decisión |
|---|---|
| T-39 | Pagos al proveedor (P-09 abierto): se anotan en la adquisición cuando ocurren, en uno o varios pagos, con fecha, método, referencia y comprobante. La suma no supera el costo de la adquisición. Cada pago es un egreso `SUPPLIER_PAYMENT_OUT`; uno mal anotado se anula con un movimiento contrario. |
| T-40 | Gastos: categoría de texto libre (P-16) con sugerencias de las usadas. Cada gasto genera su egreso `EXPENSE_OUT`; no se borra ni se edita: se anula con motivo y queda el registro. |
| T-41 | Caja (Finanzas) = libro de movimientos del periodo. Un abono cuenta el día que se verifica; un gasto o pago al proveedor, en la fecha declarada (días de Honduras). Una anulación resta del tipo que anula. «Pendiente hoy» es una foto del momento: saldos de pedidos activos, comprobantes sin verificar y lo que falta pagar a proveedores. |
| T-42 | Métricas (P-24/P-25 abiertos), rotuladas en pantalla: venta = pedido entregado, por la fecha en que pasó a entregado; «más solicitados» = unidades en pedidos registrados, incluidos los cancelados; margen bruto estimado = precio − costo conocido de cada línea entregada. Las líneas sin costo no se suman y se informa cuántas son (P-27). No se muestra una «ganancia neta». |
| T-43 | Escrituras de dinero (gastos, pagos a proveedor) exigen `Idempotency-Key`: un reintento devuelve lo ya registrado. |

