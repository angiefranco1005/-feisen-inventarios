-- Precios de costo de las piezas de aluminio de Almacén (lista de precios que pasó Angie, 2026-12-07).
-- Solo cambia precio_costo de estos 10 artículos. Re-ejecutable.
-- POLEA 18X1 AL toma el precio de la 18X1B (la lista no trae 18X1A). Las dos zapatas AL
-- (grande y pequeña) quedan con el mismo precio de "ZAPATAS" por decisión de Angie.
update items set precio_costo = v.precio, updated_at = now()
from (values
  ('5d3287b4-7672-45a0-802b-dd5e42f87dcb'::uuid, 36225),  -- POLEA 10X1 AL
  ('a71f568d-7e04-4bcf-995e-a6fac47b83d4', 43930),        -- POLEA 10X2 AL
  ('669075ac-b3d2-4030-8744-4db85face6b4', 52325),        -- POLEA 12X2 AL
  ('9a6089f7-3d6a-4ab2-b751-86480d1c6971', 40250),        -- POLEA 14X1 AL
  ('b5bc92eb-eaff-41f9-9d9d-c30e0f51c567', 62905),        -- POLEA 18X1 AL
  ('d4eaac96-fdd0-4f90-a022-78b4abbe303d', 84065),        -- POLEA 18X2 AL
  ('6ee1023f-2617-4da8-a921-4db103ad1935', 241500),       -- TAMBOR GRANDE AL
  ('90665b04-1fd7-4335-aa17-5b276a5e7a02', 195500),       -- TAMBOR PEQUEÑO AL
  ('1e1e102c-1b27-4816-8497-7ec0318b62f8', 17250),        -- ZAPATA GRANDE AL
  ('9fc283b0-ad1d-4064-aa3a-08014ed0ffc2', 17250)         -- ZAPATA PEQUEÑA AL
) as v(id, precio)
where items.id = v.id;
