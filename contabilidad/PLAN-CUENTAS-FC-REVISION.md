# Plan de cuentas de FC para el ERP: revisión grupo por grupo

Fase 1 de Contabilidad. Angie revisa grupo por grupo qué cuentas pasan de Odoo FC al ERP. Pasa solo lo que se va a usar, ya corregido.
Con esta hoja terminada se carga el plan de cuentas en la base.

Datos leídos el 15/12/2026 con la función `contabilidad-plan`, que solo lee de Odoo. "Mov. 2026" = apuntes publicados desde el 1/1/2026. Saldo = saldo de hoy (débito − crédito).

## Lo que muestran los datos

- **Odoo FC tiene 663 cuentas y solo 27 se han movido alguna vez.** Las otras 636 llegaron con la homologación del 13/11/2026 (copiadas de Feisen) y nunca se han usado.
- **Odoo Feisen usa 213 cuentas en 2026.** Sirven de referencia para lo que FC va a necesitar cuando lleve una contabilidad completa en el ERP: varios bancos, nómina con provisiones, retenciones, activos fijos, patrimonio, etc.
- Por eso en cada grupo se muestran **las cuentas que FC usa hoy** y, cuando sirve, **las que usa Feisen y FC podría necesitar**.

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

## Clase 4 · Ingresos (en revisión)

| Código | Nombre en Odoo FC | Mov. total | Mov. 2026 | Último | Saldo | Propuesta |
|---|---|---:|---:|---|---:|---|
| 412000 | Ingresos operacionales | 6.595 | 2.011 | 14/12/2026 | −$7.730.191.886 | Pasa. La 4120 es la de industrias manufactureras en el PUC y es la que le corresponde a FC. Es la cuenta de las remisiones |
| 425502 | Ingresos NO operacionales | 140 | 47 | 02/12/2026 | −$89.373.000 | Pasa con cambio. Ver abajo |

**Qué tiene la 425502** (leído con `finanzas-cuenta`): casi todo es **venta de chatarra y viruta a ORLANDO HIERRO**, $71,9 M de los $89,4 M, en facturas con concepto "CHATARRA" o "VIRUTA". El resto son ventas sueltas (Agroequipos del Llano, Maquitierra, Julián Jiménez…) y un ajuste AC-0527 de $5,78 M sin tercero (9/3/2026).
El código está mal ubicado: la 4255 es la de indemnizaciones en el PUC. Propuesta:
- **429505 Venta de chatarra y viruta**, para lo de Orlando Hierro y similares
- **429595 Otros ingresos no operacionales**, para lo demás

---

## Pendientes por revisar (lo que FC usa hoy)

| Grupo | Cuentas de FC con movimiento |
|---|---|
| 51 Gastos de administración | 510500 Sueldos (444) · 510510 Dotación (1) · 513504 Transporte (2) · 513505 Servicios técnicos (4) · 519506 Otros gastos (1.033) |
| 52 Gastos de ventas | 523500 Transportes (1.366) · 523501 Publicidad (23) · 525500 Gastos de viajes (12) · 529500 Comisiones (278) |
| 53 No operacionales | 539500 Ajuste al peso (1) |
| 61 Costo de ventas | 613500 Materia prima (2.035) |
| 72 / 73 Costos de producción | 720511 Dotación (47) · 734500 Mantenimiento de equipos (547) · 737001 Insumos de producción gravados (446) |
| 99 Transitorias | 999997 Movimientos transitorios (157 mov., $527,7 M) · 999999 Saldos iniciales (39, $47,7 M) |

Grupos sin ninguna cuenta usada en FC: 12, 14, 15, 16, 17, 21, 24, 25, 26, 28, toda la clase 3 (patrimonio) y la clase 8.
