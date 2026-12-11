-- 2026-12-11 · Consumos de las fundidas del 4 y del 20 de noviembre de 2026 (tabla enviada por Fundición). APLICADO con OK de Angie.
-- Se registran como salidas de la bodega FUNDICIÓN con la fecha de cada fundida, para dejar el inventario
-- al día antes de empezar a registrar las fundidas en el módulo. No crea filas en `fundidas`, porque faltan
-- los horneros, las horas, etc.
-- · Los materiales del horno llevan el motivo "Consumo horno fundición…", así el Balance de hierro los cuenta como horno.
-- · ARENA GRUESA = ARENA 730 (en el catálogo no hay ARENA GRUESA).
-- · ARENA FINA del 20/11: 1.049,9 kg. Los otros 0,1 kg ya se habían descontado en la ORD-MOL-0012.
-- · Los productos en cero se omiten (ferro silicio el 20/11, plombagina el 4/11).
with base as (
  select 'a0604489-2768-445b-8e68-e450ef8520ed'::uuid bodega, 'ef361cdc-5333-4e22-a93e-89d50d2a2e1e'::uuid usuario
), lineas(numero, fecha, item_id, cantidad, horno) as (values
  -- Fundida 04/11/2026
  ('SAL-AF-0289','2026-11-04'::date,'7314b94c-385c-4c22-b0f8-04861fbc644e'::uuid,  100::numeric, false), -- CARBÓN MOLIDO
  ('SAL-AF-0289','2026-11-04','5da86ba8-87cb-4010-b226-15db5a2e62e7',  150, false), -- ARENA FINA
  ('SAL-AF-0289','2026-11-04','42fbd8f2-2b60-4b17-8bcb-dce42e970953',   50, false), -- ARENA 730 (gruesa)
  ('SAL-AF-0289','2026-11-04','b76de963-c435-4bd3-a3a4-37d70d0138bd',  100, false), -- BENTONITA
  ('SAL-AF-0289','2026-11-04','42e85303-28e2-41c3-8b7c-3ef0dc6ef0b9',  175, false), -- CAOLIN ROJO
  ('SAL-AF-0289','2026-11-04','00045c40-1632-4c82-99e0-2448fe127b58', 2415, true),  -- CARBON COKE
  ('SAL-AF-0289','2026-11-04','8dac18cd-3909-4ea5-ace5-316a2cf6a894',  700, true),  -- CALIZA
  ('SAL-AF-0289','2026-11-04','55974f24-8892-475f-8658-eb57f5f496cc',   20, true),  -- SLAX
  ('SAL-AF-0289','2026-11-04','8a13934b-6d19-4ef1-975f-8b36f3429abd',   25, true),  -- FERROMOLIDO
  ('SAL-AF-0289','2026-11-04','cc99b70b-ab08-438e-8564-d9f1a16fadba',    5, true),  -- COVERAT
  ('SAL-AF-0289','2026-11-04','916f345b-68b2-4dbc-b0eb-75a49f7072ae',   10, true),  -- FERRO SILICIO - PIEDRA
  ('SAL-AF-0289','2026-11-04','fc0e96f2-c547-42d3-926f-64c2e0b2bdc5',   55, true),  -- LADRILLO (und)
  ('SAL-AF-0289','2026-11-04','afc4f062-48c1-47cc-92c2-c9e4536bfff5', 2619, true),  -- VACEADERO
  ('SAL-AF-0289','2026-11-04','52546e1a-dd2b-46c6-8857-9895497f228a', 8740, true),  -- HIERRO COLADO
  -- Fundida 20/11/2026
  ('SAL-AF-0290','2026-11-20','7314b94c-385c-4c22-b0f8-04861fbc644e',  600, false), -- CARBÓN MOLIDO
  ('SAL-AF-0290','2026-11-20','5da86ba8-87cb-4010-b226-15db5a2e62e7', 1049.9, false), -- ARENA FINA (1050 − 0,1 de ORD-MOL-0012)
  ('SAL-AF-0290','2026-11-20','42fbd8f2-2b60-4b17-8bcb-dce42e970953',  150, false), -- ARENA 730 (gruesa)
  ('SAL-AF-0290','2026-11-20','b76de963-c435-4bd3-a3a4-37d70d0138bd',  700, false), -- BENTONITA
  ('SAL-AF-0290','2026-11-20','42e85303-28e2-41c3-8b7c-3ef0dc6ef0b9',  350, false), -- CAOLIN ROJO
  ('SAL-AF-0290','2026-11-20','00045c40-1632-4c82-99e0-2448fe127b58', 1555, true),  -- CARBON COKE
  ('SAL-AF-0290','2026-11-20','8dac18cd-3909-4ea5-ace5-316a2cf6a894',  200, true),  -- CALIZA
  ('SAL-AF-0290','2026-11-20','55974f24-8892-475f-8658-eb57f5f496cc',   10, true),  -- SLAX
  ('SAL-AF-0290','2026-11-20','8a13934b-6d19-4ef1-975f-8b36f3429abd',   10, true),  -- FERROMOLIDO
  ('SAL-AF-0290','2026-11-20','cc99b70b-ab08-438e-8564-d9f1a16fadba',    5, true),  -- COVERAT
  ('SAL-AF-0290','2026-11-20','7acbb6a7-f250-482e-b3da-d1f64040b3c1',    5, true),  -- PLOMBAGINA
  ('SAL-AF-0290','2026-11-20','fc0e96f2-c547-42d3-926f-64c2e0b2bdc5',  300, true),  -- LADRILLO (und)
  ('SAL-AF-0290','2026-11-20','afc4f062-48c1-47cc-92c2-c9e4536bfff5', 2453, true),  -- VACEADERO
  ('SAL-AF-0290','2026-11-20','52546e1a-dd2b-46c6-8857-9895497f228a', 5265.5, true) -- HIERRO COLADO
)
insert into movimientos (numero, tipo, item_id, bodega_origen_id, bodega_destino_id, cantidad, precio_costo_snapshot,
  centro_costo, usuario_id, referencia, motivo, fecha_movimiento)
select l.numero, 'salida', l.item_id, b.bodega, null, l.cantidad, 0,
  (select nombre from bodegas where id = b.bodega), b.usuario,
  'FUNDIDA ' || to_char(l.fecha, 'DD/MM/YYYY'),
  case when l.horno then 'Consumo horno fundición' else 'Consumo moldeo' end
    || ' · fundida del ' || to_char(l.fecha, 'DD/MM/YYYY') || ' (registrada el 11/12/2026 con la tabla de Fundición)',
  l.fecha
from lineas l cross join base b;
