-- 2026-12-05 · Mecanizados: una sola categoría de aluminio (pedido de Angie, con su OK al SQL).
-- "ALUMINIO SIN MECANIZAR - MECANIZADOS" pasa a llamarse "ALUMINIO - MECANIZADOS" y recibe los 49
-- "… - MECANIZADO" de "ALUMINIO MECANIZADO - MECANIZADOS", que se borra. Se puede volver a correr.
-- Lo mecanizado se distingue por el sufijo " - MECANIZADO" del nombre (ver bodegasCatalogo.js).
begin;
update categorias set nombre = 'ALUMINIO - MECANIZADOS'
 where id = '120db66d-2005-4f29-b54a-271daf3fb2ec';
update items set categoria_id = '120db66d-2005-4f29-b54a-271daf3fb2ec'
 where categoria_id = '447d16ee-b2b8-4526-ba88-6c9878e5d379';
delete from categorias where id = '447d16ee-b2b8-4526-ba88-6c9878e5d379';
commit;
