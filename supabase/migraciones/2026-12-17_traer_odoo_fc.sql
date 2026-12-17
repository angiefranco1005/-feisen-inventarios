-- Prueba de la fase 4: traer a Contabilidad TODO el historial de Odoo FC, más las remisiones y compras que
-- siguen pendientes, como prueba que se borra de un golpe (Angie, 17/12/2026).
--
-- Decisiones de Angie:
--   · Todo el historial, asiento por asiento (Odoo FC tiene desde mayo de 2024).
--   · Prueba que se borra: todo queda marcado (origen 'odoo', odoo_id) y conta_borrar_odoo() lo quita.
--   · Las remisiones y compras con saldo pasan como documentos, con su número de Odoo, para Cartera y Por pagar.
--   · Banco de Odoo (111001 Bank) → nueva subcuenta 11100101 «Banco Odoo FC».
--   · Cuentas que el ERP no tiene: 111003 y 111004 → 11100101 · 133003 → 130500 · 233506 → 220500 ·
--     510510 → 720511 · 513504 y 523500 → 733505 · 999999 → 370500.
--   · Todo renglón sin tercero en Odoo va a nombre de FC S.A.S.
-- Los comprobantes traídos son tipo OD («Traído de Odoo»): no gastan los consecutivos de RM, CP, RC ni CE.
-- Se puede correr varias veces.

-- 1. Marcas de lo traído ---------------------------------------------------------------------------
ALTER TABLE public.conta_comprobantes ADD COLUMN IF NOT EXISTS odoo_id int UNIQUE;
ALTER TABLE public.conta_comprobantes ADD COLUMN IF NOT EXISTS odoo_nombre text;
ALTER TABLE public.conta_terceros ADD COLUMN IF NOT EXISTS odoo_id int UNIQUE;
ALTER TABLE public.conta_terceros ADD COLUMN IF NOT EXISTS traido_odoo boolean NOT NULL DEFAULT false;
ALTER TABLE public.ventas_remisiones ADD COLUMN IF NOT EXISTS odoo_nombre text;
ALTER TABLE public.ventas_remisiones ADD COLUMN IF NOT EXISTS odoo_abonado numeric NOT NULL DEFAULT 0;
ALTER TABLE public.ventas_remisiones ALTER COLUMN cotizacion_id DROP NOT NULL;  -- las de Odoo no tienen cotización en el ERP
ALTER TABLE public.conta_compras ADD COLUMN IF NOT EXISTS odoo_nombre text;
ALTER TABLE public.conta_compras ADD COLUMN IF NOT EXISTS odoo_pagado numeric NOT NULL DEFAULT 0;

INSERT INTO public.conta_tipos_comprobante (codigo, nombre, manual) VALUES ('OD', 'Traído de Odoo', false)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO public.conta_cuentas (codigo, nombre, notas)
SELECT '11100101', 'Banco Odoo FC', 'Traída de Odoo FC: la cuenta 111001 «Bank» de Odoo (más 111003 y 111004).'
WHERE NOT EXISTS (SELECT 1 FROM public.conta_cuentas WHERE codigo = '11100101');

-- 2. Cartera y Por pagar cuentan lo que ya se abonó en Odoo -----------------------------------------
CREATE OR REPLACE VIEW public.ventas_cartera AS
SELECT r.id, r.numero, r.fecha, r.vence, r.tercero_id, r.cotizacion_id, r.total,
       r.odoo_abonado + COALESCE(a.abonado, 0) AS abonado,
       r.total - r.odoo_abonado - COALESCE(a.abonado, 0) AS saldo,
       r.odoo_nombre
  FROM public.ventas_remisiones r
  LEFT JOIN (SELECT ap.remision_id, sum(ap.valor) AS abonado
               FROM public.ventas_recibo_aplicaciones ap
               JOIN public.ventas_recibos rc ON rc.id = ap.recibo_id AND rc.estado = 'contabilizado'
              GROUP BY ap.remision_id) a ON a.remision_id = r.id
 WHERE r.estado = 'contabilizada';

CREATE OR REPLACE VIEW public.conta_por_pagar AS
SELECT c.id, c.numero, c.fecha, c.vence, c.tercero_id, c.factura, c.total,
       c.odoo_pagado + COALESCE(a.pagado, 0) AS pagado,
       c.total - c.odoo_pagado - COALESCE(a.pagado, 0) AS saldo,
       c.odoo_nombre
  FROM public.conta_compras c
  LEFT JOIN (SELECT ap.compra_id, sum(ap.valor) AS pagado
               FROM public.conta_egreso_aplicaciones ap
               JOIN public.conta_egresos e ON e.id = ap.egreso_id AND e.estado = 'contabilizado'
              GROUP BY ap.compra_id) a ON a.compra_id = c.id
 WHERE c.estado = 'contabilizada';

-- 3. Mientras se trae o se borra lo de Odoo: sin fotos de historial y se deja borrar lo traído ----------
CREATE OR REPLACE FUNCTION public.conta_historial_disparo()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_fila jsonb; v_otro uuid;
BEGIN
  IF coalesce(current_setting('conta.odoo', true), '') = '1' THEN RETURN NULL; END IF;  -- traer/borrar Odoo
  v_fila := to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END);
  PERFORM conta_historial_anotar(TG_ARGV[0], (v_fila->>TG_ARGV[1])::uuid);
  IF TG_TABLE_NAME = 'ventas_recibos' AND TG_OP = 'UPDATE' THEN
    FOR v_otro IN SELECT DISTINCT remision_id FROM ventas_recibo_aplicaciones WHERE recibo_id = NEW.id LOOP PERFORM conta_historial_anotar('remision', v_otro); END LOOP;
  ELSIF TG_TABLE_NAME = 'conta_egresos' AND TG_OP = 'UPDATE' THEN
    FOR v_otro IN SELECT DISTINCT compra_id FROM conta_egreso_aplicaciones WHERE egreso_id = NEW.id LOOP PERFORM conta_historial_anotar('compra', v_otro); END LOOP;
  END IF;
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.conta_comprobantes_reglas()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.estado <> 'borrador' AND NOT (OLD.origen = 'odoo' AND coalesce(current_setting('conta.odoo', true), '') = '1') THEN
      RAISE EXCEPTION 'Un comprobante contabilizado no se borra: se anula.';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.estado <> 'borrador' OR NEW.numero IS NOT NULL THEN
      RAISE EXCEPTION 'Los comprobantes nacen en borrador; se contabilizan con conta_contabilizar().';
    END IF;
    IF public.conta_mes_cerrado(NEW.fecha) THEN
      RAISE EXCEPTION 'El mes de % está cerrado.', to_char(NEW.fecha, 'MM/YYYY');
    END IF;
    RETURN NEW;
  END IF;

  NEW.updated_at := NOW();
  IF NEW.estado IS DISTINCT FROM OLD.estado AND coalesce(current_setting('conta.cambio_estado', true), '') <> '1' THEN
    RAISE EXCEPTION 'El estado de un comprobante solo cambia al contabilizarlo o anularlo.';
  END IF;
  IF OLD.estado = 'anulado' THEN
    RAISE EXCEPTION 'Un comprobante anulado ya no se modifica.';
  END IF;
  IF OLD.estado = 'contabilizado' THEN
    IF NEW.estado <> 'anulado'
       OR (NEW.tipo, NEW.numero, NEW.fecha, NEW.concepto, NEW.total, NEW.tercero_id)
          IS DISTINCT FROM (OLD.tipo, OLD.numero, OLD.fecha, OLD.concepto, OLD.total, OLD.tercero_id) THEN
      RAISE EXCEPTION 'El comprobante %-% ya está contabilizado: no se edita. Si está mal, anúlalo y haz otro.', OLD.tipo, lpad(OLD.numero::text, 4, '0');
    END IF;
  END IF;
  IF public.conta_mes_cerrado(OLD.fecha) OR public.conta_mes_cerrado(NEW.fecha) THEN
    RAISE EXCEPTION 'El mes del comprobante está cerrado.';
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.conta_lineas_reglas()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_estado text;
  v_cuenta public.conta_cuentas;
BEGIN
  IF TG_OP = 'DELETE' AND coalesce(current_setting('conta.odoo', true), '') = '1' THEN RETURN OLD; END IF;  -- borrar lo traído de Odoo
  SELECT estado INTO v_estado FROM public.conta_comprobantes
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.comprobante_id ELSE NEW.comprobante_id END;
  IF v_estado IS NOT NULL AND v_estado <> 'borrador' THEN
    RAISE EXCEPTION 'Las líneas de un comprobante contabilizado no se tocan.';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;

  SELECT * INTO v_cuenta FROM public.conta_cuentas WHERE id = NEW.cuenta_id;
  IF NOT v_cuenta.acepta_movimiento THEN
    RAISE EXCEPTION 'La cuenta % % es una cuenta resumen: usa una de sus subcuentas.', v_cuenta.codigo, v_cuenta.nombre;
  END IF;
  IF NOT v_cuenta.activa THEN
    RAISE EXCEPTION 'La cuenta % % está archivada.', v_cuenta.codigo, v_cuenta.nombre;
  END IF;
  RETURN NEW;
END $function$;

-- 4. Equivalencias -----------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.conta_cuenta_odoo(p_codigo text)
 RETURNS text LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE p_codigo
    WHEN '111001' THEN '11100101' WHEN '111003' THEN '11100101' WHEN '111004' THEN '11100101'
    WHEN '133003' THEN '130500'   WHEN '233506' THEN '220500'   WHEN '510510' THEN '720511'
    WHEN '513504' THEN '733505'   WHEN '523500' THEN '733505'   WHEN '999999' THEN '370500'
    ELSE p_codigo END
$$;

CREATE OR REPLACE FUNCTION public.conta_centro_odoo(p_analitica text)
 RETURNS text LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE p_analitica WHEN '1' THEN 'construequipos' WHEN '2' THEN 'fundicionHierro' WHEN '3' THEN 'aluminio'
                          WHEN '4' THEN 'mantenimientos' WHEN '5' THEN 'repuestos' END
$$;

-- 5. Terceros: se ligan por documento o por nombre igual; los demás se crean marcados -------------------
-- p_terceros: [{ id, nombre, documento, empresa, cliente, proveedor, email, telefono, ciudad, es_fc }]
CREATE OR REPLACE FUNCTION public.conta_traer_terceros_odoo(p_terceros jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE e jsonb; v_id uuid; v_doc text; v_nombre text; v_ligados int := 0; v_creados int := 0;
BEGIN
  IF NOT public.conta_nivel_minimo('todo') THEN RAISE EXCEPTION 'Solo quien administra Contabilidad puede traer lo de Odoo.'; END IF;
  PERFORM set_config('conta.odoo', '1', true);
  FOR e IN SELECT * FROM jsonb_array_elements(p_terceros) LOOP
    IF EXISTS (SELECT 1 FROM conta_terceros WHERE odoo_id = (e->>'id')::int) THEN CONTINUE; END IF;
    v_doc := nullif(split_part(regexp_replace(coalesce(e->>'documento', ''), '[^0-9-]', '', 'g'), '-', 1), '');
    v_nombre := upper(btrim(regexp_replace(e->>'nombre', '\s+', ' ', 'g')));
    v_id := NULL;
    IF v_doc IS NOT NULL THEN
      SELECT id INTO v_id FROM conta_terceros WHERE numero_documento = v_doc AND odoo_id IS NULL LIMIT 1;
    END IF;
    IF v_id IS NULL THEN
      SELECT min(id::text)::uuid INTO v_id FROM conta_terceros
       WHERE upper(btrim(regexp_replace(nombre, '\s+', ' ', 'g'))) = v_nombre AND odoo_id IS NULL
      HAVING count(*) = 1;
    END IF;
    IF v_id IS NOT NULL THEN
      UPDATE conta_terceros SET odoo_id = (e->>'id')::int WHERE id = v_id;
      v_ligados := v_ligados + 1;
    ELSE
      INSERT INTO conta_terceros (tipo_documento, numero_documento, nombre, es_cliente, es_proveedor, email, telefono, ciudad, odoo_id, traido_odoo)
      VALUES (CASE WHEN v_doc IS NULL THEN 'OTRO' WHEN (e->>'empresa')::boolean THEN 'NIT' ELSE 'CC' END, v_doc,
              btrim(e->>'nombre'), coalesce((e->>'cliente')::boolean, false), coalesce((e->>'proveedor')::boolean, false),
              e->>'email', e->>'telefono', e->>'ciudad', (e->>'id')::int, true);
      v_creados := v_creados + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('ligados', v_ligados, 'creados', v_creados);
END $$;

-- 6. Asientos: cada uno entra como comprobante OD ya contabilizado, con las mismas reglas de siempre -----
-- p_asientos: [{ id, nombre, ref, fecha, tipo, lineas: [{ cuenta, tercero, detalle, debito, credito, analitica }] }]
-- p_fc: id de Odoo del contacto de FC S.A.S. (renglones sin tercero).
CREATE OR REPLACE FUNCTION public.conta_traer_asientos_odoo(p_asientos jsonb, p_fc int)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  a jsonb; l jsonb; v_comp uuid; v_fc uuid; v_orden int; v_cuenta public.conta_cuentas; v_tercero uuid;
  v_valor numeric; v_resto numeric; v_parte numeric; v_k text; v_pct numeric; v_n int; v_i int;
  v_traidos int := 0; v_saltados int := 0; v_vacios jsonb := '[]';
BEGIN
  IF NOT public.conta_nivel_minimo('todo') THEN RAISE EXCEPTION 'Solo quien administra Contabilidad puede traer lo de Odoo.'; END IF;
  SELECT id INTO v_fc FROM conta_terceros WHERE odoo_id = p_fc;
  IF v_fc IS NULL THEN RAISE EXCEPTION 'Primero hay que traer los terceros (falta FC S.A.S.).'; END IF;
  PERFORM set_config('conta.odoo', '1', true);

  FOR a IN SELECT * FROM jsonb_array_elements(p_asientos) LOOP
    IF EXISTS (SELECT 1 FROM conta_comprobantes WHERE odoo_id = (a->>'id')::int) THEN v_saltados := v_saltados + 1; CONTINUE; END IF;
    -- Renglones con valor (Odoo trae renglones en cero o sin cuenta: títulos y notas)
    IF (SELECT count(*) FROM jsonb_array_elements(a->'lineas') x WHERE (x->>'debito')::numeric > 0 OR (x->>'credito')::numeric > 0) < 2 THEN
      v_vacios := v_vacios || to_jsonb(a->>'nombre'); CONTINUE;
    END IF;

    PERFORM set_config('conta.sistema', '1', true);
    INSERT INTO conta_comprobantes (tipo, fecha, concepto, tercero_id, origen, odoo_id, odoo_nombre)
    VALUES ('OD', (a->>'fecha')::date, left(a->>'nombre' || coalesce(' · ' || nullif(btrim(a->>'ref'), ''), ''), 300),
            (SELECT id FROM conta_terceros WHERE odoo_id = (a->>'tercero')::int), 'odoo', (a->>'id')::int, a->>'nombre')
    RETURNING id INTO v_comp;
    PERFORM set_config('conta.sistema', '', true);

    v_orden := 0;
    FOR l IN SELECT * FROM jsonb_array_elements(a->'lineas') LOOP
      v_valor := round(greatest((l->>'debito')::numeric, (l->>'credito')::numeric), 2);
      CONTINUE WHEN v_valor <= 0;
      IF l->>'cuenta' IS NULL THEN RAISE EXCEPTION 'El asiento % tiene un renglón con valor y sin cuenta.', a->>'nombre'; END IF;
      SELECT * INTO v_cuenta FROM conta_cuentas WHERE codigo = conta_cuenta_odoo(l->>'cuenta');
      IF NOT FOUND THEN RAISE EXCEPTION 'La cuenta % de Odoo (asiento %) no existe en el ERP.', l->>'cuenta', a->>'nombre'; END IF;
      v_tercero := coalesce((SELECT id FROM conta_terceros WHERE odoo_id = (l->>'tercero')::int), v_fc);

      IF v_cuenta.exige_centro AND jsonb_typeof(l->'analitica') = 'object' THEN
        -- Reparto por centro como en Odoo (p. ej. {"1": 60, "2": 40}); el redondeo queda en el último
        v_n := (SELECT count(*) FROM jsonb_object_keys(l->'analitica')); v_i := 0; v_resto := v_valor;
        FOR v_k, v_pct IN SELECT key, value::numeric FROM jsonb_each_text(l->'analitica') ORDER BY key LOOP
          v_i := v_i + 1;
          v_parte := CASE WHEN v_i = v_n THEN v_resto ELSE round(v_valor * v_pct / 100, 2) END;
          v_resto := v_resto - v_parte;
          CONTINUE WHEN v_parte <= 0;
          v_orden := v_orden + 1;
          INSERT INTO conta_lineas (comprobante_id, orden, cuenta_id, tercero_id, centro_costo, detalle, debito, credito)
          VALUES (v_comp, v_orden, v_cuenta.id, v_tercero, conta_centro_odoo(v_k), left(l->>'detalle', 300),
                  CASE WHEN (l->>'debito')::numeric > 0 THEN v_parte ELSE 0 END, CASE WHEN (l->>'debito')::numeric > 0 THEN 0 ELSE v_parte END);
        END LOOP;
      ELSE
        v_orden := v_orden + 1;
        INSERT INTO conta_lineas (comprobante_id, orden, cuenta_id, tercero_id, centro_costo, detalle, debito, credito)
        VALUES (v_comp, v_orden, v_cuenta.id, v_tercero, NULL, left(l->>'detalle', 300),
                CASE WHEN (l->>'debito')::numeric > 0 THEN v_valor ELSE 0 END, CASE WHEN (l->>'debito')::numeric > 0 THEN 0 ELSE v_valor END);
      END IF;
    END LOOP;

    BEGIN
      PERFORM conta_contabilizar_interno(v_comp);
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Asiento % de Odoo: %', a->>'nombre', SQLERRM;
    END;
    v_traidos := v_traidos + 1;
  END LOOP;
  RETURN jsonb_build_object('traidos', v_traidos, 'ya_estaban', v_saltados, 'vacios', v_vacios);
END $$;

-- 7. Pendientes: remisiones y compras con saldo, ligadas a su asiento ya traído -------------------------
-- p_pendientes: [{ id, nombre, ref, fecha, vence, tipo: out_invoice|in_invoice, total, saldo }]
CREATE OR REPLACE FUNCTION public.conta_traer_pendientes_odoo(p_pendientes jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE e jsonb; v_comp public.conta_comprobantes; v_rem int := 0; v_com int := 0;
BEGIN
  IF NOT public.conta_nivel_minimo('todo') THEN RAISE EXCEPTION 'Solo quien administra Contabilidad puede traer lo de Odoo.'; END IF;
  PERFORM set_config('conta.odoo', '1', true);
  FOR e IN SELECT * FROM jsonb_array_elements(p_pendientes) LOOP
    CONTINUE WHEN (e->>'saldo')::numeric <= 0 OR e->>'tipo' NOT IN ('out_invoice', 'in_invoice');
    SELECT * INTO v_comp FROM conta_comprobantes WHERE odoo_id = (e->>'id')::int;
    IF NOT FOUND THEN RAISE EXCEPTION 'Falta traer el asiento de %.', e->>'nombre'; END IF;
    IF e->>'tipo' = 'out_invoice' THEN
      CONTINUE WHEN EXISTS (SELECT 1 FROM ventas_remisiones WHERE comprobante_id = v_comp.id);
      INSERT INTO ventas_remisiones (numero, fecha, vence, tercero_id, cotizacion_id, comprobante_id, notas, total, odoo_nombre, odoo_abonado)
      VALUES (-(e->>'id')::int, (e->>'fecha')::date, greatest((e->>'vence')::date, (e->>'fecha')::date), v_comp.tercero_id, NULL, v_comp.id,
              'Traída de Odoo FC', (e->>'total')::numeric, e->>'nombre', (e->>'total')::numeric - (e->>'saldo')::numeric);
      v_rem := v_rem + 1;
    ELSE
      CONTINUE WHEN EXISTS (SELECT 1 FROM conta_compras WHERE comprobante_id = v_comp.id);
      INSERT INTO conta_compras (numero, fecha, vence, tercero_id, factura, notas, total, comprobante_id, odoo_nombre, odoo_pagado)
      VALUES (-(e->>'id')::int, (e->>'fecha')::date, greatest((e->>'vence')::date, (e->>'fecha')::date), v_comp.tercero_id,
              nullif(btrim(e->>'ref'), ''), 'Traída de Odoo FC', (e->>'total')::numeric, v_comp.id, e->>'nombre', (e->>'total')::numeric - (e->>'saldo')::numeric);
      v_com := v_com + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('remisiones', v_rem, 'compras', v_com);
END $$;

-- 8. Borrar la prueba de un golpe --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.conta_borrar_odoo()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_comp int; v_ter int; v_id uuid;
BEGIN
  IF NOT public.conta_nivel_minimo('todo') THEN RAISE EXCEPTION 'Solo quien administra Contabilidad puede borrar lo traído de Odoo.'; END IF;
  IF EXISTS (SELECT 1 FROM ventas_recibo_aplicaciones ap JOIN ventas_remisiones r ON r.id = ap.remision_id WHERE r.odoo_nombre IS NOT NULL)
     OR EXISTS (SELECT 1 FROM conta_egreso_aplicaciones ap JOIN conta_compras c ON c.id = ap.compra_id WHERE c.odoo_nombre IS NOT NULL) THEN
    RAISE EXCEPTION 'Hay recibos o pagos del ERP abonados a documentos de Odoo: anúlalos antes de borrar la prueba.';
  END IF;
  PERFORM set_config('conta.odoo', '1', true);
  DELETE FROM ventas_remisiones WHERE odoo_nombre IS NOT NULL;
  DELETE FROM conta_compras WHERE odoo_nombre IS NOT NULL;
  DELETE FROM conta_comprobantes WHERE origen = 'odoo';
  GET DIAGNOSTICS v_comp = ROW_COUNT;
  -- Los terceros creados por la prueba se borran, salvo los que ya se usaron en algo del ERP
  v_ter := 0;
  FOR v_id IN SELECT id FROM conta_terceros WHERE traido_odoo LOOP
    BEGIN
      DELETE FROM conta_terceros WHERE id = v_id;
      v_ter := v_ter + 1;
    EXCEPTION WHEN foreign_key_violation THEN
      UPDATE conta_terceros SET traido_odoo = false, odoo_id = NULL WHERE id = v_id;
    END;
  END LOOP;
  UPDATE conta_terceros SET odoo_id = NULL WHERE odoo_id IS NOT NULL AND NOT traido_odoo;
  UPDATE conta_tipos_comprobante SET siguiente = 1 WHERE codigo = 'OD';
  RETURN jsonb_build_object('comprobantes', v_comp, 'terceros', v_ter);
END $$;

REVOKE ALL ON FUNCTION public.conta_traer_terceros_odoo(jsonb), public.conta_traer_asientos_odoo(jsonb, int),
  public.conta_traer_pendientes_odoo(jsonb), public.conta_borrar_odoo() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.conta_traer_terceros_odoo(jsonb), public.conta_traer_asientos_odoo(jsonb, int),
  public.conta_traer_pendientes_odoo(jsonb), public.conta_borrar_odoo() TO authenticated;
