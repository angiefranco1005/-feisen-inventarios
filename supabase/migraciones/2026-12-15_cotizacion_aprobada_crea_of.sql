-- ============================================================
-- Aprobar la cotización crea su orden de fabricación (OF)
-- Fecha: 2026-12-15 — re-ejecutable. No cambia ninguna OF ni cotización existente.
-- ============================================================
-- Aprobar y crear la OF van juntos: si algo falla, no queda ni lo uno ni lo otro.
-- Lo que ya está hecho también entra en la OF, con su fabricación registrada: queda "Listo para despacho".
-- Al volver a aprobar una cotización que ya tenía OF:
--   · si la planta no ha registrado nada, la OF se pone igual a la cotización;
--   · si ya hay algo fabricado o despachado, la OF no se toca (se avisa en pantalla).

-- 1. La OF sabe de qué cotización salió; una cotización tiene una sola OF viva ------------
ALTER TABLE public.ordenes_fabricacion ADD COLUMN IF NOT EXISTS cotizacion_id uuid REFERENCES public.ventas_cotizaciones(id);
CREATE UNIQUE INDEX IF NOT EXISTS ordenes_fabricacion_cotizacion_viva_idx
  ON public.ordenes_fabricacion(cotizacion_id) WHERE cotizacion_id IS NOT NULL AND NOT cancelada;

-- 2. Aprobar + OF -------------------------------------------------------------------------
-- p_of:     {fecha_promesa, transporte, nombre_transportadora, valor_flete, ciudad, direccion, contacto, notas}
-- p_lineas: [{linea_id, color, centro_costo, motor, motor_item_id, detalle, hecho}]
--           Producto y cantidad salen de la cotización, no de aquí. "hecho" = unidades que ya están hechas.
-- Devuelve  {id, numero, accion}: creada | actualizada | sin_cambios
CREATE OR REPLACE FUNCTION public.ventas_aprobar_con_of(p_cotizacion uuid, p_of jsonb, p_lineas jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cot public.ventas_cotizaciones;
  v_orden public.ordenes_fabricacion;
  v_ct text; v_cliente text; v_accion text; v_item uuid; v_hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
  v_n int := 0; r record;
BEGIN
  IF NOT coalesce(public.ventas_nivel_minimo('registra'), false) THEN RAISE EXCEPTION 'No tienes permiso para aprobar cotizaciones.'; END IF;
  IF NOT coalesce(public.of_puede_crear(), false) THEN RAISE EXCEPTION 'No tienes permiso para crear órdenes de fabricación.'; END IF;

  SELECT * INTO v_cot FROM ventas_cotizaciones WHERE id = p_cotizacion FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la cotización.'; END IF;
  IF v_cot.estado <> 'abierta' THEN RAISE EXCEPTION 'La cotización ya no está abierta: vuelve a cargar la pantalla.'; END IF;
  v_ct := 'CT-' || lpad(v_cot.numero::text, 4, '0');

  UPDATE ventas_cotizaciones SET estado = 'aprobada' WHERE id = p_cotizacion;

  SELECT * INTO v_orden FROM ordenes_fabricacion WHERE cotizacion_id = p_cotizacion AND NOT cancelada FOR UPDATE;
  IF FOUND AND (NOT public.of_puedo_editar_orden(v_orden.id)
                OR EXISTS (SELECT 1 FROM items_of i WHERE i.orden_id = v_orden.id
                             AND (i.producido > 0 OR i.entregado > 0
                                  OR EXISTS (SELECT 1 FROM of_producciones p WHERE p.item_id = i.id)
                                  OR EXISTS (SELECT 1 FROM of_entregas e WHERE e.item_id = i.id)))) THEN
    v_accion := 'sin_cambios';
  ELSE
    IF nullif(p_of->>'fecha_promesa', '') IS NULL THEN RAISE EXCEPTION 'Falta la fecha de promesa.'; END IF;
    IF (p_of->>'fecha_promesa')::date < v_hoy THEN RAISE EXCEPTION 'La fecha de promesa ya pasó.'; END IF;
    IF nullif(btrim(p_of->>'ciudad'), '') IS NULL THEN RAISE EXCEPTION 'Falta la ciudad de destino.'; END IF;
    IF nullif(p_of->>'transporte', '') IS NULL THEN RAISE EXCEPTION 'Falta el tipo de transporte.'; END IF;

    -- El nombre del cliente va como está en Órdenes de fabricación; si no estaba allá, se agrega
    SELECT coalesce(k.nombre, btrim(t.nombre)) INTO v_cliente
      FROM conta_terceros t LEFT JOIN of_clientes k ON k.id = t.of_cliente_id WHERE t.id = v_cot.tercero_id;
    INSERT INTO of_clientes (nombre, creado_por) VALUES (v_cliente, auth.uid()) ON CONFLICT (nombre) DO NOTHING;

    IF v_orden.id IS NULL THEN
      v_accion := 'creada';
      INSERT INTO ordenes_fabricacion (cliente, fecha_orden, fecha_promesa, ciudad, direccion, contacto, transporte, nombre_transportadora, valor_flete,
                                       notas, numero_cotizacion, cotizacion_id, creado_por)
      VALUES (v_cliente, v_hoy, (p_of->>'fecha_promesa')::date, btrim(p_of->>'ciudad'), nullif(btrim(p_of->>'direccion'), ''), nullif(btrim(p_of->>'contacto'), ''),
              p_of->>'transporte', nullif(btrim(p_of->>'nombre_transportadora'), ''), nullif(p_of->>'valor_flete', '')::numeric,
              nullif(btrim(p_of->>'notas'), ''), v_ct, p_cotizacion, auth.uid())
      RETURNING * INTO v_orden;
    ELSE
      v_accion := 'actualizada';
      UPDATE ordenes_fabricacion
         SET cliente = v_cliente, fecha_promesa = (p_of->>'fecha_promesa')::date, ciudad = btrim(p_of->>'ciudad'), direccion = nullif(btrim(p_of->>'direccion'), ''),
             contacto = nullif(btrim(p_of->>'contacto'), ''), transporte = p_of->>'transporte', nombre_transportadora = nullif(btrim(p_of->>'nombre_transportadora'), ''),
             valor_flete = nullif(p_of->>'valor_flete', '')::numeric, notas = nullif(btrim(p_of->>'notas'), '')
       WHERE id = v_orden.id;
      DELETE FROM items_of WHERE orden_id = v_orden.id;
    END IF;

    -- El flete cotizado va en el valor del flete de la OF, no como algo por fabricar
    FOR r IN SELECT l.cantidad, pr.nombre, x.d
               FROM ventas_cotizacion_lineas l
               JOIN of_productos pr ON pr.id = l.of_producto_id
               LEFT JOIN LATERAL (SELECT e.d FROM jsonb_array_elements(coalesce(p_lineas, '[]'::jsonb)) e(d) WHERE (e.d->>'linea_id')::uuid = l.id LIMIT 1) x ON true
              WHERE l.cotizacion_id = p_cotizacion AND upper(btrim(pr.nombre)) <> 'FLETE'
              ORDER BY l.orden LOOP
      IF nullif(r.d->>'centro_costo', '') IS NULL THEN RAISE EXCEPTION 'Falta el centro de costo de %.', r.nombre; END IF;
      IF nullif(r.d->>'motor', '') IS NULL THEN RAISE EXCEPTION 'Indica si % lleva motor.', r.nombre; END IF;
      IF r.d->>'motor' = 'feisen' AND nullif(r.d->>'motor_item_id', '') IS NULL THEN RAISE EXCEPTION 'Elige cuál motor de Feisen lleva %.', r.nombre; END IF;
      IF coalesce(nullif(r.d->>'hecho', '')::numeric, 0) NOT BETWEEN 0 AND r.cantidad THEN
        RAISE EXCEPTION 'De % hay más unidades hechas que cotizadas.', r.nombre;
      END IF;
      INSERT INTO items_of (orden_id, producto, color, cantidad, centro_costo, detalle, motor, motor_item_id)
      VALUES (v_orden.id, r.nombre, coalesce(nullif(btrim(r.d->>'color'), ''), '-'), r.cantidad, r.d->>'centro_costo', nullif(btrim(r.d->>'detalle'), ''),
              r.d->>'motor', CASE WHEN r.d->>'motor' = 'feisen' THEN (r.d->>'motor_item_id')::uuid END)
      RETURNING id INTO v_item;
      IF coalesce(nullif(r.d->>'hecho', '')::numeric, 0) > 0 THEN   -- el trigger de siempre suma lo producido
        INSERT INTO of_producciones (item_id, fecha, cantidad, motivo, registrado_por)
        VALUES (v_item, v_hoy, (r.d->>'hecho')::numeric, 'Ya estaba hecho al aprobar ' || v_ct, auth.uid());
      END IF;
      v_n := v_n + 1;
    END LOOP;
    IF v_n = 0 THEN RAISE EXCEPTION 'La cotización no tiene productos para la orden de fabricación.'; END IF;
  END IF;

  INSERT INTO conta_historial (documento, documento_id, accion, nota, usuario_id)
  VALUES ('cotizacion', p_cotizacion, 'nota',
          CASE v_accion WHEN 'creada' THEN 'Se creó la OF-' WHEN 'actualizada' THEN 'Se actualizó la OF-' ELSE 'Aprobada de nuevo sin cambiar la OF-' END
          || lpad(v_orden.numero::text, 4, '0'), auth.uid());
  RETURN jsonb_build_object('id', v_orden.id, 'numero', v_orden.numero, 'accion', v_accion);
END $$;
REVOKE ALL ON FUNCTION public.ventas_aprobar_con_of(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ventas_aprobar_con_of(uuid, jsonb, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
