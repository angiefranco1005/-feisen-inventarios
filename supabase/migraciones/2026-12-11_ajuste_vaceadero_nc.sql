-- 2026-12-11 · Ajuste del VACEADERO: se resta el peso de las piezas NC que se sumó dos veces.
-- Pedido de Fundición: el peso de las NC ya está dentro del vaceadero que se pesa y registra completo en cada
-- fundida, y muchas piezas NC están incompletas. Lo que el sistema había sumado aparte:
--   · Calidad, 10 entradas "Vaceadero no conformidad NC-00xx" ........ 44,95 kg
--   · Recogida ORD-MOL-0012 (ENT-JA-0004, piezas NC) ..................... 271,40 kg
--   · Recogida ORD-MOL-0014 (parte NC de ENT-JA-0016) .................... 179,90 kg
--   Total .................................................................. 496,25 kg
-- APLICADO con OK de Angie por 495,9 kg (cifra de Fundición: 316 + 179,9). Los 316 eran 271,4 + 44,95 = 316,35
-- redondeado, así que quedan 0,35 kg sin restar.
-- Desde el 11/12 Calidad ya no suma vaceadero, y la Recogida tampoco desde el 10/12 (cc3c113a).
insert into movimientos (numero, tipo, item_id, bodega_origen_id, bodega_destino_id, cantidad, precio_costo_snapshot,
  centro_costo, usuario_id, referencia, motivo, fecha_movimiento)
values ('SAL-AF-0291', 'salida', 'afc4f062-48c1-47cc-92c2-c9e4536bfff5', 'a0604489-2768-445b-8e68-e450ef8520ed', null,
  495.9, 0, (select nombre from bodegas where id = 'a0604489-2768-445b-8e68-e450ef8520ed'),
  'ef361cdc-5333-4e22-a93e-89d50d2a2e1e', 'AJUSTE VACEADERO NC',
  'Ajuste: se resta el peso de piezas NC sumado al vaceadero (Calidad 44,95 kg + recogida ORD-MOL-0012 271,4 kg + ORD-MOL-0014 179,9 kg); ese peso ya va en el vaceadero de cada fundida',
  '2026-12-11');
