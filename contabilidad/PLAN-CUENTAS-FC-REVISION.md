# Plan de cuentas de FC para el ERP: revisión grupo por grupo

Fase 1 de Contabilidad. Angie revisa grupo por grupo qué cuentas pasan de Odoo FC al ERP. Pasa solo lo que se va a usar, ya corregido.
Con esta hoja terminada se carga el plan de cuentas en la base.

Datos leídos el 15/12/2026 con la función `contabilidad-plan`, que solo lee de Odoo. "Mov. 2026" = apuntes publicados desde el 1/1/2026. Saldo = saldo de hoy (débito − crédito).

## Lo que muestran los datos

- **Odoo FC tiene 663 cuentas y solo 27 se han movido alguna vez.** Las otras 636 llegaron con la homologación del 13/11/2026 (copiadas de Feisen) y nunca se han usado.
- **Odoo Feisen usa 213 cuentas en 2026.** Sirven de referencia para lo que FC va a necesitar cuando lleve una contabilidad completa en el ERP: varios bancos, nómina con provisiones, retenciones, activos fijos, patrimonio, etc.
- Por eso en cada grupo se muestran **las cuentas que FC usa hoy** y, cuando sirve, **las que usa Feisen y FC podría necesitar**.

## Pantallas pedidas para Contabilidad

- **Pestaña "Plan de cuentas"** (pedido de Angie, 15/12/2026): *"dejar una pestaña como en Odoo FC de plan de cuentas para modificar si es necesario"*. Como en Odoo:
  - lista con buscador, que muestra código, nombre, tipo, cuenta padre y si pide tercero;
  - crear una cuenta o subcuenta nueva (por ejemplo cada banco bajo 111001);
  - cambiar el nombre y los datos de una cuenta;
  - archivar una cuenta. Una cuenta con movimientos no se borra ni cambia de código, solo se archiva, para no romper la historia.

Decisiones posibles por cuenta: **Pasa** · **Pasa con cambio** (nombre o código) · **No pasa**.

---

## Clase 1 · Grupo 11 Disponible: DECIDIDO (15/12/2026)

| Código | Queda como | Decisión |
|---|---|---|
| 110500 | **Efectivo** | Pasa con cambio de nombre |
| 111001 | **Bancos** | Pasa con cambio de nombre. Es cuenta **resumen**: no recibe movimientos directos. Debajo va una subcuenta por cada cuenta bancaria |
| 111003 | n/a | No pasa (su saldo se resuelve en los saldos iniciales) |
| 111004 | n/a | No pasa (su saldo se resuelve en los saldos iniciales) |

**Bancos: varios y muchos.** Palabras de Angie: *"usaré muchos muchos bancos, entonces toca dejar la posibilidad de usarlos todos y resumirlos en esa cuenta"*.
Diseño: cada cuenta bancaria es una subcuenta de 8 dígitos bajo 111001 (11100101, 11100102, …) con banco, tipo (corriente / ahorros / fiducia) y número. El balance muestra 111001 con el total y el auxiliar muestra cada banco por separado. Agregar un banco nuevo = crear una subcuenta desde la pantalla, sin tocar el resto del plan.
**Implica para el modelo de datos:** el plan de cuentas tiene niveles (clase 1, grupo 2, cuenta 4, subcuenta 6, auxiliar 8 dígitos), cada cuenta conoce a su padre y solo las de último nivel reciben movimientos.

### Detalle que se revisó

FC usa hoy:

FC usa hoy:

| Código | Nombre en Odoo FC | Mov. total | Mov. 2026 | Último | Saldo | Propuesta | Decisión |
|---|---|---:|---:|---|---:|---|---|
| 110500 | Caja General | 6.007 | 1.708 | 14/12/2026 | $507.078 | Pasa | |
| 111001 | Bank | 3.467 | 1.261 | 14/12/2026 | $1.645.802.808 | Pasa con cambio: nombre en inglés. Abrir una cuenta por cada cuenta bancaria real | |
| 111003 | Outstanding Receipts | 13 | 0 | 18/05/2024 | $36.551.080 | No pasa: es una cuenta técnica de Odoo (cobros en tránsito), quieta desde 2024 | |
| 111004 | Outstanding Payments | 5 | 0 | 15/05/2024 | −$6.051.500 | No pasa: es una cuenta técnica de Odoo (pagos en tránsito), quieta desde 2024 | |

Feisen usa además: 111000 Cta. Cte. Bancolombia No. 10094156651 (2.645 mov.) y 111002 Bank Suspense Account. Feisen tiene **una cuenta por cada cuenta bancaria**, con el número en el nombre.

Preguntas para Angie:
1. ¿Qué cuentas bancarias tiene FC (banco, tipo y número)? Cada una queda como 1110xx.
2. ¿FC maneja caja menor aparte de la caja general? ¿Tiene fiducias?
3. Los saldos de 111003 y 111004 ($36,6 M y −$6,1 M) no pasan como cuentas. Se resuelven al cargar los saldos iniciales.

---

## Clase 1 · Grupo 13 Deudores: DECIDIDO (15/12/2026)

| Código | Queda como | Decisión |
|---|---|---|
| 130500 | Cuentas por Cobrar a Clientes | Pasa. Siempre con el cliente como tercero |
| 133003 | n/a | **No pasa.** Angie: *"eso es algo informativo para Odoo Feisen, acá no aplica"* |
| 136500 | Préstamo a trabajadores | Pasa, con el trabajador como tercero |

Las cuentas que usa Feisen y se ofrecieron para FC (anticipos a proveedores, anticipo de nómina, retenciones que nos practican, cartera de difícil cobro, consignaciones sin identificar) **no se crean por ahora**: solo pasa lo que se usa. Si hacen falta, se crean después desde la pantalla.

---

## Clase 2 · Pasivo: DECIDIDO (15/12/2026)

| Código | Queda como | Decisión |
|---|---|---|
| 220500 | Cuentas por pagar a Proveedores | Pasa. Siempre con el proveedor como tercero |
| 233506 | n/a | No pasa (socios: igual que la 133003) |

No se crean por ahora cuentas de obligaciones financieras, retenciones por pagar ni nómina (aportes y prestaciones). Se preguntó y Angie no las pidió. Si FC empieza a tener créditos, la idea es la misma de los bancos: 2105 como cuenta resumen con una subcuenta por crédito.

---

## Clase 4 · Ingresos: DECIDIDO (15/12/2026)

| Código | Queda como | Decisión |
|---|---|---|
| 412000 | Ingresos operacionales | Pasa tal cual. Es la cuenta de las remisiones |
| 425502 | Ingresos no operacionales | Pasa tal cual, **sin separar**. Angie: *"no vamos a separar los no operacionales"* |

Se propuso dividir la 425502 en chatarra y otros (casi todo es venta de chatarra y viruta a Orlando Hierro, $71,9 M de $89,4 M) y moverla de código porque la 4255 es de indemnizaciones en el PUC. Angie prefirió dejarla como está.

---

## Clase 5 · Gastos: DECIDIDO (15/12/2026), tal cual la propuesta

| Código | Nombre en Odoo FC | Mov. total | Mov. 2026 | Saldo | Qué tiene | Decisión |
|---|---|---:|---:|---:|---|---|
| 510500 | Sueldos | 444 | 149 | $2.290.320.195 | $1.901 M sin tercero; el resto Angie Franco, Alfonso Franco, Aportes en Línea y trabajadores | Pasa, en 5105, con tercero obligatorio de aquí en adelante (se preguntó si la nómina de planta debía ir a 7205; Angie aprobó dejarla aquí) |
| 510510 | Dotación y suministro a trabajadores | 1 | 1 | $27.500 | Ferredepósito La Grandeza | No pasa: la dotación ya tiene la 720511 (47 mov.) |
| 513504 | Transporte fletes y acarreos | 2 | 2 | $2.401.500 | Erika Robayo, José Over Loto | No pasa: los transportes ya van en la 523500 (1.366 mov.) |
| 513505 | Servicios Técnicos | 4 | 1 | $590.000 | Buenaventura Pinzón, Fabriequipos Manizales | Pasa |
| 519506 | Otros gastos | 1.033 | 280 | $204.095.923 | Hidaly Sánchez, María Tienda, Valentina Hoyos, Luis Casas, supermercado, Dotaesmart, AC Sistemas… | Pasa |
| 523500 | Transportes fletes y acarreos | 1.366 | 486 | $138.659.693 | | Pasa |
| 523501 | Publicidad propaganda y promoción | 23 | 6 | $4.178.002 | | Pasa |
| 525500 | Gastos de Viajes | 12 | 5 | $8.375.459 | | Pasa |
| 529500 | Comisiones | 278 | 53 | $111.267.327 | | Pasa |
| 539500 | Ajuste al peso | 1 | 1 | $220 | | Pasa: hace falta para los redondeos |

---

## Clases 6 y 7 · Costos: DECIDIDO (15/12/2026), tal cual la propuesta

| Código | Nombre en Odoo FC | Mov. total | Mov. 2026 | Saldo | Propuesta |
|---|---|---:|---:|---:|---|
| 613500 | Materia prima | 2.035 | 657 | $2.578.079.637 | Pasa |
| 720511 | Dotación y suministro a trabajadores | 47 | 15 | $21.016.528 | Pasa. Aquí va toda la dotación (la 510510 no pasó) |
| 734500 | Mantenimiento de Equipos | 547 | 119 | $195.609.331 | Pasa |
| 737001 | Insumos de Producción Gravados | 446 | 107 | $89.587.348 | Pasa con cambio de nombre: **Insumos de producción** |

## Clase 9 · Transitorias: DECIDIDO (15/12/2026)

| Código | Nombre en Odoo FC | Mov. total | Mov. 2026 | Saldo | Propuesta |
|---|---|---:|---:|---:|---|
| 999997 | Movimientos transitorios | 157 | 37 | $527.710.555 | **Pasa con cambio de nombre: "Movimientos transitorios Feisen".** Angie: *"los vamos a necesitar cuando hacemos movimientos entre factura y remisión"*. Es la cuenta puente entre Feisen (factura) y FC (remisión) |
| 999999 | Saldos iniciales | 39 | 0 | $47.692.837 | No pasa (decisión tomada con la propuesta). En el ERP los saldos de arranque entran con un comprobante de apertura contra las cuentas reales |

## Clase 3 · Patrimonio: DECIDIDO (15/12/2026), tal cual la propuesta

FC no usa ninguna. Pero para cerrar el año, el ERP necesita dónde dejar el resultado. Propuesta mínima:
- 360500 Utilidad del ejercicio
- 361000 Pérdida del ejercicio
- 370500 Utilidades acumuladas

---

## PLAN FINAL DE FC (cerrado el 15/12/2026)

| Código | Nombre | Recibe movimientos | Tercero |
|---|---|---|---|
| 110500 | Efectivo | Sí | n/a |
| 111001 | Bancos | **No: es la cuenta resumen** | n/a |
| 111001xx | (una por cada cuenta bancaria: banco, tipo, número) | Sí | n/a |
| 130500 | Cuentas por Cobrar a Clientes | Sí | Obligatorio (cliente) |
| 136500 | Préstamo a trabajadores | Sí | Obligatorio (trabajador) |
| 220500 | Cuentas por pagar a Proveedores | Sí | Obligatorio (proveedor) |
| 360500 | Utilidad del ejercicio | Sí | n/a |
| 361000 | Pérdida del ejercicio | Sí | n/a |
| 370500 | Utilidades acumuladas | Sí | n/a |
| 412000 | Ingresos operacionales | Sí | Cliente |
| 425502 | Ingresos no operacionales | Sí | Tercero |
| 510500 | Sueldos | Sí | Obligatorio (trabajador) |
| 513505 | Servicios Técnicos | Sí | Proveedor |
| 519506 | Otros gastos | Sí | Tercero |
| 523500 | Transportes fletes y acarreos | Sí | Proveedor |
| 523501 | Publicidad propaganda y promoción | Sí | Proveedor |
| 525500 | Gastos de Viajes | Sí | Tercero |
| 529500 | Comisiones | Sí | Tercero |
| 539500 | Ajuste al peso | Sí | n/a |
| 613500 | Materia prima | Sí | Proveedor |
| 720511 | Dotación y suministro a trabajadores | Sí | Proveedor |
| 734500 | Mantenimiento de Equipos | Sí | Proveedor |
| 737001 | Insumos de producción | Sí | Proveedor |
| 999997 | Movimientos transitorios Feisen | Sí | n/a |

22 cuentas de movimiento, más la cuenta resumen de Bancos con sus subcuentas. Las cuentas padre (clase, grupo, cuenta) se crean solas para que el balance de prueba se pueda leer por niveles. Todo se puede cambiar después desde la pestaña Plan de cuentas.
**Por confirmar al hacer las tablas:** en qué cuentas el tercero es obligatorio y en cuáles solo se permite. La columna Tercero de arriba es una propuesta.

---

Grupos sin ninguna cuenta usada en FC (no se crean): 12, 14, 15, 16, 17, 21, 24, 25, 26, 28 y la clase 8.
