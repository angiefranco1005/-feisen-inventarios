-- 2026-12-15 · Ladrillos y vaceadero consumido en la fundida (pedido de Angie). APLICADO con su OK.
-- Columna para los ladrillos. El vaceadero usa la que ya existe (peso_vaceadero).
-- Correr ANTES de subir el código: Registrar fundida ya envía esta columna.
alter table public.fundidas add column if not exists ladrillos numeric check (ladrillos >= 0);
-- FUN-0006 (04/12) anotó 1.415,35 kg de vaceadero que no salieron del stock: Angie decidió NO descontarlos aquí (15/12/2026).
-- Actualización 17/12/2026: con la tabla de consumos de Fundición sí se descontaron (SAL-AF-0306, ver 2026-12-16_consumos_fun_0006.sql).
