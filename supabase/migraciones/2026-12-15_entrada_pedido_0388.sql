-- PED-0388 (OC-0231, Mecanizados) se recibió completo el 15/12/2026 pero "sin entrada de inventario".
-- Crea la entrada que habría creado la app con "Recibido + entrada". El stock lo suma trg_actualizar_stock.
-- Se puede repetir: si el pedido ya tiene una entrada vigente, no hace nada.
do $$
declare
  v_pedido uuid := '4afb47a9-9bfe-4484-830f-64b6a3d8b0dc';
  v_william uuid := 'c65606ca-3ec8-4d2b-896b-eea74a2caacc';
  v_num text;
  v_lineas int;
begin
  perform 1 from pedidos where id = v_pedido and numero = 'PED-0388' and estado = 'recibido' for update;
  if not found then raise exception 'PED-0388 no está como recibido'; end if;
  if exists (select 1 from movimientos where pedido_id = v_pedido and tipo = 'entrada' and not coalesce(revertido, false)) then
    raise notice 'PED-0388 ya tiene entrada: no se hace nada';
    return;
  end if;

  select 'MOV-WA-' || lpad((coalesce(max(substring(numero from '^MOV-WA-(\d+)$')::int), 0) + 1)::text, 4, '0')
    into v_num from movimientos where numero like 'MOV-WA-%';

  insert into movimientos (numero, tipo, item_id, bodega_destino_id, cantidad, precio_costo_snapshot,
                           centro_costo, usuario_id, pedido_id, fecha_movimiento)
  select v_num, 'entrada', pi.item_id, i.bodega_id, pi.cantidad_recibida, coalesce(i.precio_costo, 0),
         b.nombre, v_william, v_pedido, date '2026-12-15'
  from pedido_items pi
  join items i on i.id = pi.item_id
  join bodegas b on b.id = i.bodega_id
  where pi.pedido_id = v_pedido and pi.cantidad_recibida > 0;
  get diagnostics v_lineas = row_count;
  if v_lineas <> 22 then raise exception 'Se esperaban 22 líneas y salieron %', v_lineas; end if;

  update pedido_historial
     set detalle = 'Recibido completo con entrada de inventario · Movimiento ' || v_num
                   || ' (entrada agregada después por administración)'
   where pedido_id = v_pedido and accion = 'recibido'
     and detalle = 'Recibido completo sin entrada de inventario';
end $$;
