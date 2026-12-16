-- Centro de costo en compras y gastos (pedido de Angie, 16/12/2026): sin él, el PyG por centro muestra ventas sin sus costos.
-- Va en cada renglón de la compra y pasa al asiento. Lo piden las cuentas de gasto y costo (clases 5, 6 y 7), también
-- en las notas contables. La regla que lo exige ya existe: conta_contabilizar_interno, con conta_cuentas.exige_centro.
-- Requiere 2026-12-15_contabilidad_compras.sql y 2026-12-15_ventas_centro_costo.sql. Se puede correr varias veces.
-- No cambia ninguna compra ni asiento.

-- 1. Las cuentas que lo piden. Solo la primera vez: después manda lo que se marque en Plan de cuentas.
-- «Ajuste al peso» queda libre: son centavos. Inventario y equipos (clase 1) tampoco lo piden: no son gasto todavía.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'conta_compra_lineas' AND column_name = 'centro_costo') THEN
    ALTER TABLE public.conta_compra_lineas ADD COLUMN centro_costo text REFERENCES public.conta_centros_costo(codigo);
    UPDATE public.conta_cuentas SET exige_centro = true WHERE codigo ~ '^[567]' AND acepta_movimiento AND codigo <> '539500';
  END IF;
END $$;

-- 2. Registrar la compra: igual que antes, más el centro de cada renglón.
CREATE OR REPLACE FUNCTION public.conta_registrar_compra(p_datos jsonb, p_lineas jsonb, p_pago jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid := gen_random_uuid();
  v_tercero uuid; v_comp uuid; v_egreso uuid;
  v_fecha date := (p_datos->>'fecha')::date;
  v_factura text := nullif(btrim(p_datos->>'factura'), '');
  v_numero int; v_otra int; v_total numeric; v_pagado numeric; v_mal text; v_resumen text;
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para registrar compras.'; END IF;
  IF v_fecha IS NULL THEN RAISE EXCEPTION 'Escribe la fecha de la compra.'; END IF;
  v_tercero := public.conta_tercero_compra(p_datos);

  CREATE TEMP TABLE IF NOT EXISTS tmp_compra (orden int, cuenta_id uuid, item_id uuid, descripcion text, cantidad numeric, precio numeric, subtotal numeric, centro_costo text) ON COMMIT DROP;
  DELETE FROM tmp_compra WHERE true;
  INSERT INTO tmp_compra
  SELECT n, nullif(e->>'cuenta_id', '')::uuid, nullif(e->>'item_id', '')::uuid,
         coalesce(nullif(btrim(e->>'descripcion'), ''), (SELECT nombre FROM public.items WHERE id = nullif(e->>'item_id', '')::uuid), 'Genérico'),
         coalesce((e->>'cantidad')::numeric, 1), round((e->>'precio')::numeric, 2),
         round(coalesce((e->>'cantidad')::numeric, 1) * round((e->>'precio')::numeric, 2), 2),
         nullif(e->>'centro_costo', '')
    FROM jsonb_array_elements(coalesce(p_lineas, '[]'::jsonb)) WITH ORDINALITY x(e, n);
  IF NOT EXISTS (SELECT 1 FROM tmp_compra) THEN RAISE EXCEPTION 'La compra necesita al menos un renglón.'; END IF;
  IF EXISTS (SELECT 1 FROM tmp_compra WHERE cantidad <= 0 OR subtotal IS NULL OR subtotal <= 0) THEN RAISE EXCEPTION 'Hay renglones sin cantidad o sin valor.'; END IF;
  IF EXISTS (SELECT 1 FROM tmp_compra t LEFT JOIN public.conta_cuentas k ON k.id = t.cuenta_id WHERE k.id IS NULL) THEN RAISE EXCEPTION 'Hay renglones sin cuenta.'; END IF;
  -- costos, gastos o activos (inventario, equipos); nunca bancos, clientes, proveedores ni ingresos
  SELECT string_agg(DISTINCT k.codigo || ' ' || k.nombre, ', ') INTO v_mal
    FROM tmp_compra t JOIN public.conta_cuentas k ON k.id = t.cuenta_id WHERE k.codigo !~ '^([567]|1[24-9])';
  IF v_mal IS NOT NULL THEN RAISE EXCEPTION 'Una compra no puede ir a la cuenta %.', v_mal; END IF;

  IF v_factura IS NOT NULL THEN
    SELECT numero INTO v_otra FROM public.conta_compras WHERE tercero_id = v_tercero AND upper(factura) = upper(v_factura) AND estado = 'contabilizada';
    IF FOUND THEN RAISE EXCEPTION 'La factura % de este proveedor ya está registrada en la CP-%.', v_factura, lpad(v_otra::text, 4, '0'); END IF;
  END IF;

  SELECT sum(subtotal) INTO v_total FROM tmp_compra;
  SELECT descripcion || CASE WHEN (SELECT count(*) FROM tmp_compra) > 1 THEN ' y otros' ELSE '' END INTO v_resumen FROM tmp_compra ORDER BY orden LIMIT 1;
  PERFORM set_config('conta.sistema', '1', true);
  INSERT INTO public.conta_comprobantes (tipo, fecha, concepto, tercero_id, origen, origen_id)
  VALUES ('CP', v_fecha, 'Compra' || coalesce(' factura ' || v_factura, '') || ': ' || v_resumen, v_tercero, 'compra', v_id)
  RETURNING id INTO v_comp;
  PERFORM set_config('conta.sistema', '', true);
  INSERT INTO public.conta_lineas (comprobante_id, orden, cuenta_id, tercero_id, centro_costo, detalle, debito, credito)
  SELECT v_comp, orden, cuenta_id, v_tercero, centro_costo, descripcion, subtotal, 0 FROM tmp_compra
  UNION ALL
  SELECT v_comp, (SELECT max(orden) + 1 FROM tmp_compra), k.id, v_tercero, NULL, NULL, 0, v_total FROM public.conta_cuentas k WHERE k.codigo = '220500';
  v_numero := public.conta_contabilizar_interno(v_comp);

  INSERT INTO public.conta_compras (id, numero, fecha, vence, tercero_id, factura, notas, total, comprobante_id)
  VALUES (v_id, v_numero, v_fecha, greatest(coalesce(nullif(p_datos->>'vence', '')::date, v_fecha), v_fecha), v_tercero, v_factura, nullif(btrim(p_datos->>'notas'), ''), v_total, v_comp);
  INSERT INTO public.conta_compra_lineas (compra_id, orden, cuenta_id, item_id, descripcion, cantidad, precio_unitario, subtotal, centro_costo)
  SELECT v_id, orden, cuenta_id, item_id, descripcion, cantidad, precio, subtotal, centro_costo FROM tmp_compra;

  IF p_pago IS NOT NULL AND jsonb_typeof(p_pago) = 'object' THEN
    v_pagado := coalesce(round((p_pago->>'valor')::numeric, 2), v_total);
    IF v_pagado > v_total THEN RAISE EXCEPTION 'El pago (%) es mayor que la compra (%).', public.conta_pesos(v_pagado), public.conta_pesos(v_total); END IF;
    v_egreso := public.conta_egreso_interno(v_tercero, coalesce(nullif(p_pago->>'fecha', '')::date, v_fecha), nullif(p_pago->>'cuenta_id', '')::uuid, v_pagado,
      jsonb_build_array(jsonb_build_object('compra_id', v_id, 'valor', v_pagado)),
      coalesce(nullif(btrim(p_pago->>'notas'), ''), 'Pago de la CP-' || lpad(v_numero::text, 4, '0')));
  END IF;
  RETURN jsonb_build_object('id', v_id, 'numero', v_numero, 'egreso_id', v_egreso);
END $$;
