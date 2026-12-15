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

## Clase 1 · Grupo 11 Disponible (en revisión)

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

## Pendientes por revisar (lo que FC usa hoy)

| Grupo | Cuentas de FC con movimiento |
|---|---|
| 13 Deudores | 130500 Cuentas por Cobrar a Clientes (6.154 mov., $69,4 M) · 133003 Cuentas por cobrar a socios Alfonso (33, $0, quieta desde 2024) · 136500 Préstamo a trabajadores (1, $100.000, de 2024) |
| 22 Proveedores | 220500 Cuentas por pagar a Proveedores (11.970 mov., −$146,3 M) |
| 23 Cuentas por pagar | 233506 Cuentas por pagar a socios Angie (3, −$25.000, de 2024) |
| 41 / 42 Ingresos | 412000 Ingresos operacionales (6.595 mov.) · 425502 Ingresos NO operacionales (140) |
| 51 Gastos de administración | 510500 Sueldos (444) · 510510 Dotación (1) · 513504 Transporte (2) · 513505 Servicios técnicos (4) · 519506 Otros gastos (1.033) |
| 52 Gastos de ventas | 523500 Transportes (1.366) · 523501 Publicidad (23) · 525500 Gastos de viajes (12) · 529500 Comisiones (278) |
| 53 No operacionales | 539500 Ajuste al peso (1) |
| 61 Costo de ventas | 613500 Materia prima (2.035) |
| 72 / 73 Costos de producción | 720511 Dotación (47) · 734500 Mantenimiento de equipos (547) · 737001 Insumos de producción gravados (446) |
| 99 Transitorias | 999997 Movimientos transitorios (157 mov., $527,7 M) · 999999 Saldos iniciales (39, $47,7 M) |

Grupos sin ninguna cuenta usada en FC: 12, 14, 15, 16, 17, 21, 24, 25, 26, 28, toda la clase 3 (patrimonio) y la clase 8.
