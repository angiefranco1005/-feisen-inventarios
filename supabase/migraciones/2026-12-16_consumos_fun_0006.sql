-- 2026-12-16 · Consumos que faltaban de la FUN-0006 (fundida del 04/12/2026), tabla de Fundición.
-- APLICADO el 17/12/2026 con OK de Angie: salida SAL-AF-0306 (5 líneas) y fundidas.ladrillos = 140 en la FUN-0006. El hierro, coke, caliza, ferromolido y slax ya salieron con SAL-JA-0122.
-- Todo o nada; si ya hay una salida de alguno con la referencia FUN-0006, no inserta ni cambia nada.
with lineas(item_id, cantidad, horno) as (values
  ('7314b94c-385c-4c22-b0f8-04861fbc644e'::uuid,  650::numeric, false), -- CARBÓN MOLIDO   900 → 250 kg
  ('b76de963-c435-4bd3-a3a4-37d70d0138bd',        750,          false), -- BENTONITA       850 → 100 kg
  ('42e85303-28e2-41c3-8b7c-3ef0dc6ef0b9',        275,          false), -- CAOLIN ROJO     500 → 225 kg
  ('fc0e96f2-c547-42d3-926f-64c2e0b2bdc5',        140,          true),  -- LADRILLO        205 → 65 und
  ('afc4f062-48c1-47cc-92c2-c9e4536bfff5',        1415.35,      true)   -- VACEADERO  3.193,35 → 1.778 kg
), libre as (
  select not exists (select 1 from movimientos m join lineas l on l.item_id = m.item_id
    where m.referencia like '%FUN-0006' and m.tipo = 'salida' and not m.revertido) ok
), num as (
  select 'SAL-AF-' || lpad((max(substring(numero from 8)::int) + 1)::text, 4, '0') n from movimientos where numero ~ '^SAL-AF-\d+$'
), ins as (
  insert into movimientos (numero, tipo, item_id, bodega_origen_id, cantidad, precio_costo_snapshot, centro_costo, usuario_id, referencia, motivo, fecha_movimiento)
  select num.n, 'salida', l.item_id, b.id, l.cantidad, 0, b.nombre, 'ef361cdc-5333-4e22-a93e-89d50d2a2e1e', 'FUN-0006',
    case when l.horno then 'Consumo horno fundición' else 'Consumo moldeo' end || ' · fundida del 04/12/2026 (registrado el 16/12/2026 con la tabla de Fundición)',
    '2026-12-04'::date
  from lineas l cross join num cross join libre join bodegas b on b.id = 'a0604489-2768-445b-8e68-e450ef8520ed'
  where libre.ok
  returning numero, item_id, cantidad
), upd as (
  update fundidas set ladrillos = 140 where numero = 6 and (select ok from libre) returning numero
)
select (select count(*) from ins) lineas, (select min(numero) from ins) salida, (select count(*) from upd) fundida;
