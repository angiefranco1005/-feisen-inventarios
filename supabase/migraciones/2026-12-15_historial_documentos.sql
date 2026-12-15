-- Historial de cada documento contable (como el de Odoo): quién hizo qué, cuándo, y qué cambió de qué a qué.
-- Documentos: cotización, remisión, recibo de caja, compra, pago a proveedor y comprobante.
-- Cómo funciona: al terminar cada guardado se toma una "foto" del documento y se compara con la anterior;
-- si algo cambió queda un renglón. Nadie lo puede editar ni borrar desde la app. Se puede correr varias veces.
-- No cambia ni borra ningún dato existente.

CREATE TABLE IF NOT EXISTS public.conta_historial (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  documento     TEXT NOT NULL CHECK (documento IN ('cotizacion', 'remision', 'recibo', 'compra', 'egreso', 'comprobante')),
  documento_id  UUID NOT NULL,
  accion        TEXT NOT NULL,          -- creado · cambio · nota · o el estado nuevo (aprobada, anulada, contabilizado…)
  cambios       JSONB,                  -- [{"campo": "Total", "antes": "$ 100", "despues": "$ 200"}]
  nota          TEXT,
  foto          JSONB,                  -- cómo quedó el documento; sirve para comparar la próxima vez
  usuario_id    UUID REFERENCES public.profiles(id),   -- NULL = el sistema
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS conta_historial_documento_idx ON public.conta_historial(documento, documento_id, id DESC);

-- 1. La foto: {"campos": {nombre: valor}, "renglones": {nombre: valor}} en palabras que se entienden ----------
CREATE OR REPLACE FUNCTION public.conta_historial_foto(p_doc text, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_campos jsonb; v_renglones jsonb;
BEGIN
  IF p_doc = 'cotizacion' THEN
    SELECT jsonb_build_object('Estado', c.estado, 'Cliente', t.nombre, 'Fecha', to_char(c.fecha, 'DD/MM/YYYY'), 'Válida hasta', to_char(c.valida_hasta, 'DD/MM/YYYY'),
                              'Nivel de precio', c.nivel_precio::text, 'Notas', c.notas, 'Total', conta_pesos(c.total))
      INTO v_campos FROM ventas_cotizaciones c LEFT JOIN conta_terceros t ON t.id = c.tercero_id WHERE c.id = p_id;
    SELECT jsonb_object_agg(k, v) INTO v_renglones FROM (
      SELECT descripcion k, string_agg(cantidad::float8 || ' × ' || conta_pesos(precio_unitario) || CASE WHEN descuento > 0 THEN ' − ' || descuento::float8 || ' %' ELSE '' END, ' y ' ORDER BY orden) v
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
      SELECT concat_ws(' · ', k.codigo || ' ' || k.nombre, t.nombre, nullif(btrim(l.detalle), '')) k,
             string_agg(CASE WHEN l.debito > 0 THEN 'débito ' || conta_pesos(l.debito) ELSE 'crédito ' || conta_pesos(l.credito) END, ' y ' ORDER BY l.orden) v
        FROM conta_lineas l JOIN conta_cuentas k ON k.id = l.cuenta_id LEFT JOIN conta_terceros t ON t.id = l.tercero_id
       WHERE l.comprobante_id = p_id GROUP BY 1) x;
  END IF;
  IF v_campos IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('campos', jsonb_strip_nulls(v_campos), 'renglones', coalesce(v_renglones, '{}'::jsonb));
END $$;

-- 2. Compara con la foto anterior y anota lo que cambió ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.conta_historial_anotar(p_doc text, p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_antes jsonb; v_ahora jsonb; v_cambios jsonb; v_accion text := 'cambio';
BEGIN
  v_ahora := conta_historial_foto(p_doc, p_id);
  IF v_ahora IS NULL THEN RETURN; END IF;   -- el documento se borró (un borrador)
  SELECT foto INTO v_antes FROM conta_historial WHERE documento = p_doc AND documento_id = p_id AND foto IS NOT NULL ORDER BY id DESC LIMIT 1;
  IF v_antes IS NULL THEN
    v_accion := 'creado';
    v_cambios := CASE WHEN v_ahora->'campos' ? 'Total' THEN jsonb_build_array(jsonb_build_object('campo', 'Total', 'despues', v_ahora->'campos'->>'Total')) END;
  ELSE
    IF v_antes = v_ahora THEN RETURN; END IF;
    IF v_antes->'campos'->>'Estado' IS DISTINCT FROM v_ahora->'campos'->>'Estado' THEN v_accion := v_ahora->'campos'->>'Estado'; END IF;
    SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('campo', x.campo, 'antes', x.antes, 'despues', x.despues)) ORDER BY x.parte, x.campo)
      INTO v_cambios
      FROM (SELECT 1 parte, campo, v_antes->'campos'->>campo antes, v_ahora->'campos'->>campo despues
              FROM jsonb_object_keys((v_antes->'campos') || (v_ahora->'campos')) campo WHERE campo <> 'Estado'
            UNION ALL
            SELECT 2, campo, v_antes->'renglones'->>campo, v_ahora->'renglones'->>campo
              FROM jsonb_object_keys((v_antes->'renglones') || (v_ahora->'renglones')) campo) x
     WHERE x.antes IS DISTINCT FROM x.despues;
  END IF;
  INSERT INTO conta_historial (documento, documento_id, accion, cambios, foto, usuario_id) VALUES (p_doc, p_id, v_accion, v_cambios, v_ahora, auth.uid());
END $$;

-- 3. Se dispara al final de cada guardado, así un guardado con varios pasos queda en un solo renglón -------------
-- Argumentos: documento y columna que lo identifica. Un pago se anota también en lo que paga.
CREATE OR REPLACE FUNCTION public.conta_historial_disparo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_fila jsonb; v_otro uuid;
BEGIN
  v_fila := to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END);
  PERFORM conta_historial_anotar(TG_ARGV[0], (v_fila->>TG_ARGV[1])::uuid);
  IF TG_TABLE_NAME = 'ventas_recibos' AND TG_OP = 'UPDATE' THEN
    FOR v_otro IN SELECT DISTINCT remision_id FROM ventas_recibo_aplicaciones WHERE recibo_id = NEW.id LOOP PERFORM conta_historial_anotar('remision', v_otro); END LOOP;
  ELSIF TG_TABLE_NAME = 'conta_egresos' AND TG_OP = 'UPDATE' THEN
    FOR v_otro IN SELECT DISTINCT compra_id FROM conta_egreso_aplicaciones WHERE egreso_id = NEW.id LOOP PERFORM conta_historial_anotar('compra', v_otro); END LOOP;
  END IF;
  RETURN NULL;
END $$;

DO $$
DECLARE d text[];
BEGIN
  FOREACH d SLICE 1 IN ARRAY ARRAY[
    ['ventas_cotizaciones', 'cotizacion', 'id'],      ['ventas_cotizacion_lineas', 'cotizacion', 'cotizacion_id'],
    ['ventas_remisiones', 'remision', 'id'],          ['ventas_remisiones', 'cotizacion', 'cotizacion_id'],
    ['ventas_recibos', 'recibo', 'id'],               ['ventas_recibo_aplicaciones', 'recibo', 'recibo_id'],
    ['ventas_recibo_aplicaciones', 'remision', 'remision_id'],
    ['conta_compras', 'compra', 'id'],                ['conta_egresos', 'egreso', 'id'],
    ['conta_egreso_aplicaciones', 'egreso', 'egreso_id'], ['conta_egreso_aplicaciones', 'compra', 'compra_id'],
    ['conta_comprobantes', 'comprobante', 'id'],      ['conta_lineas', 'comprobante', 'comprobante_id']]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'historial_' || d[2], d[1]);
    EXECUTE format('CREATE CONSTRAINT TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conta_historial_disparo(%L, %L)',
                   'historial_' || d[2], d[1], d[2], d[3]);
  END LOOP;
END $$;

-- 4. Quién ve y quién escribe notas -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.conta_historial_puede(p_doc text, p_nivel text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.conta_nivel_minimo(p_nivel) OR (p_doc IN ('cotizacion', 'remision', 'recibo') AND public.ventas_nivel_minimo(p_nivel))
$$;
ALTER TABLE public.conta_historial ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS conta_historial_ver ON public.conta_historial;
CREATE POLICY conta_historial_ver ON public.conta_historial FOR SELECT USING (public.conta_historial_puede(documento, 've'));
-- sin políticas de escribir, cambiar ni borrar: solo entran por estas funciones

CREATE OR REPLACE FUNCTION public.conta_historial_nota(p_doc text, p_id uuid, p_nota text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT coalesce(conta_historial_puede(p_doc, 'registra'), false) THEN RAISE EXCEPTION 'No tienes permiso para escribir notas aquí.'; END IF;
  IF coalesce(btrim(p_nota), '') = '' THEN RAISE EXCEPTION 'Escribe la nota.'; END IF;
  IF conta_historial_foto(p_doc, p_id) IS NULL THEN RAISE EXCEPTION 'No existe el documento.'; END IF;
  INSERT INTO conta_historial (documento, documento_id, accion, nota, usuario_id) VALUES (p_doc, p_id, 'nota', btrim(p_nota), auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.conta_historial_foto(text, uuid), public.conta_historial_anotar(text, uuid), public.conta_historial_disparo() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.conta_historial_nota(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conta_historial_nota(text, uuid, text) TO authenticated;

-- 5. Lo que ya existe arranca con su creación (los cambios anteriores a hoy no se guardaron) ---------------------
INSERT INTO public.conta_historial (documento, documento_id, accion, cambios, foto, usuario_id, created_at)
SELECT x.d, x.id, 'creado', CASE WHEN f.foto->'campos' ? 'Total' THEN jsonb_build_array(jsonb_build_object('campo', 'Total', 'despues', f.foto->'campos'->>'Total')) END, f.foto, x.quien, x.cuando
  FROM (SELECT 'cotizacion' d, id, creado_por quien, created_at cuando FROM public.ventas_cotizaciones
        UNION ALL SELECT 'remision', id, creado_por, created_at FROM public.ventas_remisiones
        UNION ALL SELECT 'recibo', id, creado_por, created_at FROM public.ventas_recibos
        UNION ALL SELECT 'compra', id, creado_por, created_at FROM public.conta_compras
        UNION ALL SELECT 'egreso', id, creado_por, created_at FROM public.conta_egresos
        UNION ALL SELECT 'comprobante', id, creado_por, created_at FROM public.conta_comprobantes) x
  CROSS JOIN LATERAL (SELECT public.conta_historial_foto(x.d, x.id) foto) f
 WHERE NOT EXISTS (SELECT 1 FROM public.conta_historial h WHERE h.documento = x.d AND h.documento_id = x.id)
 ORDER BY x.cuando;
