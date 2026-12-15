-- Centro de costo en las ventas (pedido de Angie, 15/12/2026): ninguna venta se contabiliza sin él.
-- Va en cada producto de la cotización, pasa a la remisión y parte el ingreso del asiento: un crédito por centro.
-- Los centros son los cinco de Odoo FC. OJO: no es el «centro» de la OF, que es el área que fabrica (allá «aluminio»
-- es Poleas, e incluye las de hierro). Requiere las migraciones del 15/12 de contabilidad, ventas e historial.
-- Se puede correr varias veces. No cambia ningún valor: solo dice de qué centro es cada venta.

-- 1. Los centros -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conta_centros_costo (
  codigo TEXT PRIMARY KEY,
  nombre TEXT NOT NULL CHECK (btrim(nombre) <> ''),
  orden  SMALLINT NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT true
);
INSERT INTO public.conta_centros_costo (codigo, nombre, orden) VALUES
  ('construequipos', 'Construequipos', 1), ('repuestos', 'Repuestos', 2), ('mantenimientos', 'Mantenimientos', 3),
  ('fundicionHierro', 'Fundición Hierro', 4), ('aluminio', 'Aluminio', 5)
ON CONFLICT (codigo) DO NOTHING;
ALTER TABLE public.conta_centros_costo ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS conta_centros_costo_ver ON public.conta_centros_costo;
CREATE POLICY conta_centros_costo_ver ON public.conta_centros_costo FOR SELECT USING (public.conta_nivel_minimo('ve') OR public.ventas_nivel_minimo('ve'));
DROP POLICY IF EXISTS conta_centros_costo_escribir ON public.conta_centros_costo;
CREATE POLICY conta_centros_costo_escribir ON public.conta_centros_costo FOR ALL USING (public.conta_nivel_minimo('todo')) WITH CHECK (public.conta_nivel_minimo('todo'));

ALTER TABLE public.ventas_cotizacion_lineas ADD COLUMN IF NOT EXISTS centro_costo text REFERENCES public.conta_centros_costo(codigo);
ALTER TABLE public.ventas_remision_lineas   ADD COLUMN IF NOT EXISTS centro_costo text REFERENCES public.conta_centros_costo(codigo);
ALTER TABLE public.conta_lineas             ADD COLUMN IF NOT EXISTS centro_costo text REFERENCES public.conta_centros_costo(codigo);

-- Las cuentas de ingreso lo piden. Solo la primera vez: después manda lo que se marque en Plan de cuentas.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'conta_cuentas' AND column_name = 'exige_centro') THEN
    ALTER TABLE public.conta_cuentas ADD COLUMN exige_centro boolean NOT NULL DEFAULT false;
    UPDATE public.conta_cuentas SET exige_centro = true WHERE codigo IN ('412000', '425502');
  END IF;
END $$;

-- 2. El centro que se propone para cada producto: {producto: centro}. Se puede cambiar en la cotización. ---------
-- Primero el último que se le puso en una cotización; si no, por el nombre; si no, el área que más lo fabrica en las OF.
CREATE OR REPLACE FUNCTION public.ventas_centros_sugeridos()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH usado AS (
    SELECT DISTINCT ON (l.of_producto_id) l.of_producto_id, l.centro_costo
      FROM ventas_cotizacion_lineas l JOIN ventas_cotizaciones c ON c.id = l.cotizacion_id
     WHERE l.centro_costo IS NOT NULL ORDER BY l.of_producto_id, c.updated_at DESC),
  fabricado AS (
    SELECT DISTINCT ON (producto) producto, centro_costo FROM items_of GROUP BY producto, centro_costo ORDER BY producto, count(*) DESC, centro_costo)
  SELECT coalesce(jsonb_object_agg(x.id, x.centro) FILTER (WHERE x.centro IS NOT NULL), '{}'::jsonb)
    FROM (SELECT p.id, coalesce(u.centro_costo,
                   CASE WHEN p.nombre ~* '^(POLEA|KG )' AND p.nombre ~* 'HIERRO' THEN 'fundicionHierro'
                        WHEN p.nombre ~* '^(POLEA|KG )' AND p.nombre ~* 'ALUMINIO' THEN 'aluminio'
                        WHEN p.nombre ~* '^MANTENIMIENTO' THEN 'mantenimientos'
                        WHEN btrim(p.nombre) ~* '^FLETE$' THEN 'construequipos' END,
                   f.centro_costo) AS centro
            FROM of_productos p LEFT JOIN usado u ON u.of_producto_id = p.id LEFT JOIN fabricado f ON f.producto = p.nombre) x
$$;

-- 3. No se aprueba una cotización con productos sin centro -------------------------
CREATE OR REPLACE FUNCTION public.ventas_cotizaciones_centro()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_falta text;
BEGIN
  SELECT string_agg(descripcion, ', ' ORDER BY orden) INTO v_falta FROM ventas_cotizacion_lineas WHERE cotizacion_id = NEW.id AND centro_costo IS NULL;
  IF v_falta IS NOT NULL THEN RAISE EXCEPTION 'Falta el centro de costo de: %.', v_falta; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ventas_cotizaciones_centro ON public.ventas_cotizaciones;
CREATE TRIGGER ventas_cotizaciones_centro BEFORE UPDATE ON public.ventas_cotizaciones
  FOR EACH ROW WHEN (NEW.estado = 'aprobada' AND OLD.estado IS DISTINCT FROM 'aprobada') EXECUTE FUNCTION public.ventas_cotizaciones_centro();

-- 4. Las funciones que ya existían, ahora con el centro ------------------------------
-- Contabilizar: igual que antes, y además no deja pasar una cuenta que pide centro y no lo tiene
CREATE OR REPLACE FUNCTION public.conta_contabilizar_interno(p_comprobante uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_c public.conta_comprobantes;
  v_debitos numeric; v_creditos numeric; v_lineas int;
  v_falta text;
  v_numero int;
BEGIN
  SELECT * INTO v_c FROM public.conta_comprobantes WHERE id = p_comprobante FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe el comprobante.'; END IF;
  IF v_c.estado <> 'borrador' THEN RAISE EXCEPTION 'El comprobante ya no está en borrador.'; END IF;
  IF public.conta_mes_cerrado(v_c.fecha) THEN
    RAISE EXCEPTION 'El mes de % está cerrado.', to_char(v_c.fecha, 'MM/YYYY');
  END IF;

  SELECT coalesce(sum(debito), 0), coalesce(sum(credito), 0), count(*)
    INTO v_debitos, v_creditos, v_lineas
    FROM public.conta_lineas WHERE comprobante_id = p_comprobante;
  IF v_lineas < 2 THEN RAISE EXCEPTION 'El comprobante necesita al menos dos líneas.'; END IF;
  IF v_debitos <> v_creditos THEN
    RAISE EXCEPTION 'No cuadra: débitos % y créditos % (diferencia %).',
      public.conta_pesos(v_debitos), public.conta_pesos(v_creditos), public.conta_pesos(v_debitos - v_creditos);
  END IF;

  SELECT string_agg(DISTINCT k.codigo || ' ' || k.nombre, ', ') INTO v_falta
    FROM public.conta_lineas l JOIN public.conta_cuentas k ON k.id = l.cuenta_id
   WHERE l.comprobante_id = p_comprobante AND k.exige_tercero AND l.tercero_id IS NULL;
  IF v_falta IS NOT NULL THEN RAISE EXCEPTION 'Estas cuentas piden tercero: %.', v_falta; END IF;

  SELECT string_agg(DISTINCT k.codigo || ' ' || k.nombre, ', ') INTO v_falta
    FROM public.conta_lineas l JOIN public.conta_cuentas k ON k.id = l.cuenta_id
   WHERE l.comprobante_id = p_comprobante AND k.exige_centro AND l.centro_costo IS NULL;
  IF v_falta IS NOT NULL THEN RAISE EXCEPTION 'Estas cuentas piden centro de costo: %.', v_falta; END IF;

  PERFORM set_config('conta.cambio_estado', '1', true);
  UPDATE public.conta_tipos_comprobante SET siguiente = siguiente + 1
   WHERE codigo = v_c.tipo RETURNING siguiente - 1 INTO v_numero;
  UPDATE public.conta_comprobantes
     SET estado = 'contabilizado', numero = v_numero, total = v_debitos,
         contabilizado_por = auth.uid(), contabilizado_at = NOW()
   WHERE id = p_comprobante;
  PERFORM set_config('conta.cambio_estado', '', true);
  RETURN v_numero;
END $$;

-- Guardar cotización: igual que antes, con el centro de cada producto
CREATE OR REPLACE FUNCTION public.ventas_guardar_cotizacion(p_id uuid, p_datos jsonb, p_lineas jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_id uuid := p_id;
BEGIN
  IF v_id IS NULL THEN
    INSERT INTO public.ventas_cotizaciones (fecha, valida_hasta, tercero_id, nivel_precio, notas)
    VALUES ((p_datos->>'fecha')::date, nullif(p_datos->>'valida_hasta', '')::date, (p_datos->>'tercero_id')::uuid,
            (p_datos->>'nivel_precio')::smallint, nullif(btrim(p_datos->>'notas'), ''))
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.ventas_cotizaciones
       SET fecha = (p_datos->>'fecha')::date, valida_hasta = nullif(p_datos->>'valida_hasta', '')::date,
           tercero_id = (p_datos->>'tercero_id')::uuid, nivel_precio = (p_datos->>'nivel_precio')::smallint,
           notas = nullif(btrim(p_datos->>'notas'), '')
     WHERE id = v_id AND estado = 'abierta';
    IF NOT FOUND THEN RAISE EXCEPTION 'La cotización no está abierta o no tienes permiso para cambiarla.'; END IF;
    DELETE FROM public.ventas_cotizacion_lineas WHERE cotizacion_id = v_id;
  END IF;

  INSERT INTO public.ventas_cotizacion_lineas
         (cotizacion_id, orden, of_producto_id, motor_id, descripcion, cantidad, precio_lista, precio_unitario, descuento, no_operacional, centro_costo)
  SELECT v_id, t.n, (t.l->>'of_producto_id')::uuid, nullif(t.l->>'motor_id', '')::uuid, t.l->>'descripcion',
         (t.l->>'cantidad')::numeric, nullif(t.l->>'precio_lista', '')::numeric, (t.l->>'precio_unitario')::numeric,
         coalesce(nullif(t.l->>'descuento', '')::numeric, 0), coalesce((t.l->>'no_operacional')::boolean, false),
         nullif(t.l->>'centro_costo', '')
    FROM jsonb_array_elements(coalesce(p_lineas, '[]'::jsonb)) WITH ORDINALITY t(l, n);

  UPDATE public.ventas_cotizaciones SET updated_at = NOW() WHERE id = v_id;   -- el trigger recalcula el total
  RETURN v_id;
END $$;

-- Remisionar: igual que antes, pero el ingreso queda repartido por centro
CREATE OR REPLACE FUNCTION public.ventas_remisionar(p_cotizacion uuid, p_fecha date, p_vence date, p_lineas jsonb, p_notas text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cot public.ventas_cotizaciones;
  v_rem uuid := gen_random_uuid();
  v_comp uuid;
  v_numero int;
  v_total numeric;
  v_mal text;
BEGIN
  IF NOT public.ventas_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para hacer remisiones.'; END IF;
  SELECT * INTO v_cot FROM public.ventas_cotizaciones WHERE id = p_cotizacion FOR UPDATE;   -- dos personas a la vez no despachan lo mismo
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la cotización.'; END IF;
  IF v_cot.estado <> 'aprobada' THEN RAISE EXCEPTION 'Primero aprueba la cotización.'; END IF;

  CREATE TEMP TABLE IF NOT EXISTS tmp_despacho (linea_id uuid, cantidad numeric) ON COMMIT DROP;
  DELETE FROM tmp_despacho WHERE true;
  INSERT INTO tmp_despacho
  SELECT (e->>'linea_id')::uuid, sum((e->>'cantidad')::numeric)
    FROM jsonb_array_elements(coalesce(p_lineas, '[]'::jsonb)) e GROUP BY 1;
  IF EXISTS (SELECT 1 FROM tmp_despacho WHERE cantidad IS NULL OR cantidad < 0) THEN RAISE EXCEPTION 'Hay cantidades inválidas.'; END IF;
  DELETE FROM tmp_despacho WHERE cantidad = 0;
  IF NOT EXISTS (SELECT 1 FROM tmp_despacho) THEN RAISE EXCEPTION 'Escribe qué cantidad se despacha.'; END IF;
  IF EXISTS (SELECT 1 FROM tmp_despacho d LEFT JOIN public.ventas_cotizacion_lineas l
               ON l.id = d.linea_id AND l.cotizacion_id = p_cotizacion WHERE l.id IS NULL) THEN
    RAISE EXCEPTION 'Hay productos que no son de esta cotización.';
  END IF;

  SELECT string_agg(l.descripcion, ', ') INTO v_mal
    FROM tmp_despacho d JOIN public.ventas_cotizacion_lineas l ON l.id = d.linea_id
   WHERE d.cantidad > l.cantidad - coalesce((SELECT sum(rl.cantidad) FROM public.ventas_remision_lineas rl
           JOIN public.ventas_remisiones r ON r.id = rl.remision_id AND r.estado = 'contabilizada'
          WHERE rl.cotizacion_linea_id = l.id), 0);
  IF v_mal IS NOT NULL THEN RAISE EXCEPTION 'Se está despachando más de lo que falta por entregar: %.', v_mal; END IF;

  SELECT string_agg(l.descripcion, ', ') INTO v_mal
    FROM tmp_despacho d JOIN public.ventas_cotizacion_lineas l ON l.id = d.linea_id WHERE l.centro_costo IS NULL;
  IF v_mal IS NOT NULL THEN RAISE EXCEPTION 'Falta el centro de costo de: %.', v_mal; END IF;

  SELECT sum(round(d.cantidad * l.precio_unitario * (1 - l.descuento / 100), 2)) INTO v_total
    FROM tmp_despacho d JOIN public.ventas_cotizacion_lineas l ON l.id = d.linea_id;
  IF v_total <= 0 THEN RAISE EXCEPTION 'La remisión no tiene valor.'; END IF;

  PERFORM set_config('conta.sistema', '1', true);
  INSERT INTO public.conta_comprobantes (tipo, fecha, concepto, tercero_id, origen, origen_id)
  VALUES ('RM', p_fecha, 'Remisión de la cotización CT-' || lpad(v_cot.numero::text, 4, '0'), v_cot.tercero_id, 'remision', v_rem)
  RETURNING id INTO v_comp;
  PERFORM set_config('conta.sistema', '', true);

  -- Un débito al cliente y un crédito por cada cuenta de ingreso y centro de costo
  INSERT INTO public.conta_lineas (comprobante_id, orden, cuenta_id, tercero_id, centro_costo, debito, credito)
  SELECT v_comp, 1, k.id, v_cot.tercero_id, NULL, v_total, 0 FROM public.conta_cuentas k WHERE k.codigo = '130500'
  UNION ALL
  SELECT v_comp, 1 + row_number() OVER (ORDER BY x.codigo, c.orden), k.id, v_cot.tercero_id, x.centro_costo, 0, x.valor
    FROM (SELECT CASE WHEN l.no_operacional THEN '425502' ELSE '412000' END AS codigo, l.centro_costo,
                 sum(round(d.cantidad * l.precio_unitario * (1 - l.descuento / 100), 2)) AS valor
            FROM tmp_despacho d JOIN public.ventas_cotizacion_lineas l ON l.id = d.linea_id GROUP BY 1, 2) x
    JOIN public.conta_cuentas k ON k.codigo = x.codigo
    JOIN public.conta_centros_costo c ON c.codigo = x.centro_costo
   WHERE x.valor > 0;
  v_numero := public.conta_contabilizar_interno(v_comp);

  INSERT INTO public.ventas_remisiones (id, numero, fecha, vence, tercero_id, cotizacion_id, comprobante_id, notas, total)
  VALUES (v_rem, v_numero, p_fecha, coalesce(p_vence, p_fecha), v_cot.tercero_id, p_cotizacion, v_comp, nullif(btrim(p_notas), ''), v_total);
  INSERT INTO public.ventas_remision_lineas
         (remision_id, cotizacion_linea_id, orden, descripcion, cantidad, precio_unitario, descuento, no_operacional, centro_costo, subtotal)
  SELECT v_rem, l.id, l.orden, l.descripcion, d.cantidad, l.precio_unitario, l.descuento, l.no_operacional, l.centro_costo,
         round(d.cantidad * l.precio_unitario * (1 - l.descuento / 100), 2)
    FROM tmp_despacho d JOIN public.ventas_cotizacion_lineas l ON l.id = d.linea_id;
  RETURN v_rem;
END $$;

-- Historial: el centro también se ve en los cambios
CREATE OR REPLACE FUNCTION public.conta_historial_foto(p_doc text, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_campos jsonb; v_renglones jsonb;
BEGIN
  IF p_doc = 'cotizacion' THEN
    SELECT jsonb_build_object('Estado', c.estado, 'Cliente', t.nombre, 'Fecha', to_char(c.fecha, 'DD/MM/YYYY'), 'Válida hasta', to_char(c.valida_hasta, 'DD/MM/YYYY'),
                              'Nivel de precio', c.nivel_precio::text, 'Notas', c.notas, 'Total', conta_pesos(c.total))
      INTO v_campos FROM ventas_cotizaciones c LEFT JOIN conta_terceros t ON t.id = c.tercero_id WHERE c.id = p_id;
    SELECT jsonb_object_agg(k, v) INTO v_renglones FROM (
      SELECT descripcion k, string_agg(cantidad::float8 || ' × ' || conta_pesos(precio_unitario) || CASE WHEN descuento > 0 THEN ' − ' || descuento::float8 || ' %' ELSE '' END
                                        || coalesce(' · ' || (SELECT nombre FROM conta_centros_costo WHERE codigo = centro_costo), ''), ' y ' ORDER BY orden) v
        FROM ventas_cotizacion_lineas WHERE cotizacion_id = p_id GROUP BY descripcion
      UNION ALL
      SELECT 'Remisión RM-' || lpad(numero::text, 4, '0'), conta_pesos(total) FROM ventas_remisiones WHERE cotizacion_id = p_id AND estado = 'contabilizada') x;

  ELSIF p_doc = 'remision' THEN
    SELECT jsonb_build_object('Estado', r.estado, 'Fecha', to_char(r.fecha, 'DD/MM/YYYY'), 'Vence', to_char(r.vence, 'DD/MM/YYYY'), 'Notas', r.notas, 'Total', conta_pesos(r.total), 'Motivo', r.motivo_anulacion)
      INTO v_campos FROM ventas_remisiones r WHERE r.id = p_id;
    SELECT jsonb_object_agg(k, v) INTO v_renglones FROM (
      SELECT 'Pago RC-' || lpad(rc.numero::text, 4, '0') k, conta_pesos(sum(a.valor)) v
        FROM ventas_recibo_aplicaciones a JOIN ventas_recibos rc ON rc.id = a.recibo_id AND rc.estado = 'contabilizado' WHERE a.remision_id = p_id GROUP BY rc.numero) x;

  ELSIF p_doc = 'recibo' THEN
    SELECT jsonb_build_object('Estado', r.estado, 'Fecha', to_char(r.fecha, 'DD/MM/YYYY'), 'Notas', r.notas, 'Total', conta_pesos(r.valor), 'Motivo', r.motivo_anulacion)
      INTO v_campos FROM ventas_recibos r WHERE r.id = p_id;
    SELECT jsonb_object_agg(k, v) INTO v_renglones FROM (
      SELECT 'Aplicado a RM-' || lpad(rm.numero::text, 4, '0') k, conta_pesos(sum(a.valor)) v
        FROM ventas_recibo_aplicaciones a JOIN ventas_remisiones rm ON rm.id = a.remision_id WHERE a.recibo_id = p_id GROUP BY rm.numero) x;

  ELSIF p_doc = 'compra' THEN
    SELECT jsonb_build_object('Estado', c.estado, 'Fecha', to_char(c.fecha, 'DD/MM/YYYY'), 'Vence', to_char(c.vence, 'DD/MM/YYYY'), 'Factura', c.factura, 'Notas', c.notas,
                              'Total', conta_pesos(c.total), 'Soporte', regexp_replace(c.soporte_path, '^.*/', ''), 'Motivo', c.motivo_anulacion)
      INTO v_campos FROM conta_compras c WHERE c.id = p_id;
    SELECT jsonb_object_agg(k, v) INTO v_renglones FROM (
      SELECT 'Pago CE-' || lpad(e.numero::text, 4, '0') k, conta_pesos(sum(a.valor)) v
        FROM conta_egreso_aplicaciones a JOIN conta_egresos e ON e.id = a.egreso_id AND e.estado = 'contabilizado' WHERE a.compra_id = p_id GROUP BY e.numero) x;

  ELSIF p_doc = 'egreso' THEN
    SELECT jsonb_build_object('Estado', e.estado, 'Fecha', to_char(e.fecha, 'DD/MM/YYYY'), 'Notas', e.notas, 'Total', conta_pesos(e.valor), 'Motivo', e.motivo_anulacion)
      INTO v_campos FROM conta_egresos e WHERE e.id = p_id;
    SELECT jsonb_object_agg(k, v) INTO v_renglones FROM (
      SELECT 'Aplicado a CP-' || lpad(c.numero::text, 4, '0') k, conta_pesos(sum(a.valor)) v
        FROM conta_egreso_aplicaciones a JOIN conta_compras c ON c.id = a.compra_id WHERE a.egreso_id = p_id GROUP BY c.numero) x;

  ELSIF p_doc = 'comprobante' THEN
    SELECT jsonb_build_object('Estado', c.estado, 'Tipo', c.tipo, 'Fecha', to_char(c.fecha, 'DD/MM/YYYY'), 'Concepto', c.concepto, 'Tercero', t.nombre,
                              'Total', CASE WHEN c.estado <> 'borrador' THEN conta_pesos(c.total) END, 'Motivo', c.motivo_anulacion)
      INTO v_campos FROM conta_comprobantes c LEFT JOIN conta_terceros t ON t.id = c.tercero_id WHERE c.id = p_id;
    SELECT jsonb_object_agg(k, v) INTO v_renglones FROM (
      SELECT concat_ws(' · ', k.codigo || ' ' || k.nombre, (SELECT nombre FROM conta_centros_costo WHERE codigo = l.centro_costo), t.nombre, nullif(btrim(l.detalle), '')) k,
             string_agg(CASE WHEN l.debito > 0 THEN 'débito ' || conta_pesos(l.debito) ELSE 'crédito ' || conta_pesos(l.credito) END, ' y ' ORDER BY l.orden) v
        FROM conta_lineas l JOIN conta_cuentas k ON k.id = l.cuenta_id LEFT JOIN conta_terceros t ON t.id = l.tercero_id
       WHERE l.comprobante_id = p_id GROUP BY 1) x;
  END IF;
  IF v_campos IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('campos', jsonb_strip_nulls(v_campos), 'renglones', coalesce(v_renglones, '{}'::jsonb));
END $$;

-- 5. Ventas por centro de costo (notas contables incluidas) ----------------------------
CREATE OR REPLACE FUNCTION public.conta_ventas_por_centro(p_desde date, p_hasta date)
RETURNS TABLE (centro text, nombre text, cuenta_id uuid, cuenta text, cuenta_nombre text, valor numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT l.centro_costo, coalesce(c.nombre, 'Sin centro'), k.id, k.codigo, k.nombre, sum(l.credito - l.debito)
    FROM conta_lineas l
    JOIN conta_comprobantes m ON m.id = l.comprobante_id AND m.estado = 'contabilizado' AND m.fecha BETWEEN p_desde AND p_hasta
    JOIN conta_cuentas k ON k.id = l.cuenta_id AND k.codigo LIKE '4%'
    LEFT JOIN conta_centros_costo c ON c.codigo = l.centro_costo
   GROUP BY l.centro_costo, c.nombre, c.orden, k.id, k.codigo, k.nombre ORDER BY c.orden NULLS LAST, k.codigo
$$;
REVOKE ALL ON FUNCTION public.conta_ventas_por_centro(date, date), public.ventas_centros_sugeridos() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conta_ventas_por_centro(date, date), public.ventas_centros_sugeridos() TO authenticated;

-- 6. Lo que ya estaba hecho (CT-0001 y RM-0001) ------------------------------------------
-- Se le pone el centro propuesto a lo que no lo tiene. En el asiento, solo si toda la remisión es de un mismo centro.
-- Los candados de lo aprobado y lo contabilizado se quitan solo para esto y se vuelven a poner; no se toca ningún valor.
ALTER TABLE public.ventas_cotizacion_lineas DISABLE TRIGGER ventas_cotizacion_lineas_reglas;
ALTER TABLE public.conta_lineas DISABLE TRIGGER conta_lineas_reglas;
UPDATE public.ventas_cotizacion_lineas l SET centro_costo = s.m->>(l.of_producto_id::text)
  FROM (SELECT public.ventas_centros_sugeridos() m) s WHERE l.centro_costo IS NULL AND s.m ? l.of_producto_id::text;
UPDATE public.ventas_remision_lineas r SET centro_costo = l.centro_costo
  FROM public.ventas_cotizacion_lineas l WHERE l.id = r.cotizacion_linea_id AND r.centro_costo IS NULL AND l.centro_costo IS NOT NULL;
UPDATE public.conta_lineas a SET centro_costo = x.centro
  FROM (SELECT r.comprobante_id, min(rl.centro_costo) AS centro FROM public.ventas_remisiones r JOIN public.ventas_remision_lineas rl ON rl.remision_id = r.id
         GROUP BY r.comprobante_id HAVING count(DISTINCT rl.centro_costo) = 1 AND count(*) = count(rl.centro_costo)) x, public.conta_cuentas k
 WHERE a.comprobante_id = x.comprobante_id AND k.id = a.cuenta_id AND k.codigo LIKE '4%' AND a.centro_costo IS NULL;
SET CONSTRAINTS ALL IMMEDIATE;   -- deja anotado el cambio en el historial antes de volver a poner los candados
ALTER TABLE public.ventas_cotizacion_lineas ENABLE TRIGGER ventas_cotizacion_lineas_reglas;
ALTER TABLE public.conta_lineas ENABLE TRIGGER conta_lineas_reglas;

NOTIFY pgrst, 'reload schema';
