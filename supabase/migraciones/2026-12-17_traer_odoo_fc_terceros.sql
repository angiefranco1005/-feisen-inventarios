-- Arreglo de la prueba de traer Odoo FC (17/12/2026): en Odoo hay contactos repetidos con el mismo NIT, y la base
-- no deja dos terceros con el mismo documento. En vez de una columna odoo_id en conta_terceros (uno a uno), una
-- tabla que liga cada contacto de Odoo a un tercero del ERP: varios contactos de Odoo pueden caer en el mismo.
-- Se puede correr varias veces.

CREATE TABLE IF NOT EXISTS public.conta_odoo_terceros (
  odoo_id    int PRIMARY KEY,
  tercero_id uuid NOT NULL REFERENCES public.conta_terceros(id) ON DELETE CASCADE
);
ALTER TABLE public.conta_odoo_terceros ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS conta_odoo_terceros_ver ON public.conta_odoo_terceros;
CREATE POLICY conta_odoo_terceros_ver ON public.conta_odoo_terceros FOR SELECT TO authenticated USING (public.conta_nivel_minimo('todo'));

ALTER TABLE public.conta_terceros DROP COLUMN IF EXISTS odoo_id;   -- vacía: se cambió por la tabla de arriba

CREATE OR REPLACE FUNCTION public.conta_tercero_de_odoo(p_odoo int)
 RETURNS uuid LANGUAGE sql STABLE SET search_path TO 'public'
AS $$ SELECT tercero_id FROM conta_odoo_terceros WHERE odoo_id = p_odoo $$;

CREATE OR REPLACE FUNCTION public.conta_traer_terceros_odoo(p_terceros jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE e jsonb; v_id uuid; v_doc text; v_nombre text; v_ligados int := 0; v_creados int := 0;
BEGIN
  IF NOT public.conta_nivel_minimo('todo') THEN RAISE EXCEPTION 'Solo quien administra Contabilidad puede traer lo de Odoo.'; END IF;
  PERFORM set_config('conta.odoo', '1', true);
  FOR e IN SELECT * FROM jsonb_array_elements(p_terceros) LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM conta_odoo_terceros WHERE odoo_id = (e->>'id')::int);
    v_doc := nullif(split_part(regexp_replace(coalesce(e->>'documento', ''), '[^0-9-]', '', 'g'), '-', 1), '');
    v_nombre := upper(btrim(regexp_replace(e->>'nombre', '\s+', ' ', 'g')));
    v_id := NULL;
    IF v_doc IS NOT NULL THEN   -- mismo documento: el mismo tercero, aunque ya esté ligado a otro contacto de Odoo
      SELECT id INTO v_id FROM conta_terceros WHERE numero_documento = v_doc ORDER BY traido_odoo, created_at LIMIT 1;
    END IF;
    IF v_id IS NULL THEN        -- mismo nombre, si solo hay uno
      SELECT min(id::text)::uuid INTO v_id FROM conta_terceros
       WHERE upper(btrim(regexp_replace(nombre, '\s+', ' ', 'g'))) = v_nombre HAVING count(*) = 1;
    END IF;
    IF v_id IS NOT NULL THEN
      v_ligados := v_ligados + 1;
    ELSE
      INSERT INTO conta_terceros (tipo_documento, numero_documento, nombre, es_cliente, es_proveedor, email, telefono, ciudad, traido_odoo)
      VALUES (CASE WHEN v_doc IS NULL THEN 'OTRO' WHEN (e->>'empresa')::boolean THEN 'NIT' ELSE 'CC' END, v_doc,
              btrim(e->>'nombre'), coalesce((e->>'cliente')::boolean, false), coalesce((e->>'proveedor')::boolean, false),
              e->>'email', e->>'telefono', e->>'ciudad', true)
      RETURNING id INTO v_id;
      v_creados := v_creados + 1;
    END IF;
    INSERT INTO conta_odoo_terceros (odoo_id, tercero_id) VALUES ((e->>'id')::int, v_id);
  END LOOP;
  RETURN jsonb_build_object('ligados', v_ligados, 'creados', v_creados);
END $$;

CREATE OR REPLACE FUNCTION public.conta_traer_asientos_odoo(p_asientos jsonb, p_fc int)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  a jsonb; l jsonb; v_comp uuid; v_fc uuid; v_orden int; v_cuenta public.conta_cuentas; v_tercero uuid;
  v_valor numeric; v_resto numeric; v_parte numeric; v_k text; v_pct numeric; v_n int; v_i int;
  v_traidos int := 0; v_saltados int := 0; v_vacios jsonb := '[]';
BEGIN
  IF NOT public.conta_nivel_minimo('todo') THEN RAISE EXCEPTION 'Solo quien administra Contabilidad puede traer lo de Odoo.'; END IF;
  v_fc := conta_tercero_de_odoo(p_fc);
  IF v_fc IS NULL THEN RAISE EXCEPTION 'Primero hay que traer los terceros (falta FC S.A.S.).'; END IF;
  PERFORM set_config('conta.odoo', '1', true);
  FOR a IN SELECT * FROM jsonb_array_elements(p_asientos) LOOP
    IF EXISTS (SELECT 1 FROM conta_comprobantes WHERE odoo_id = (a->>'id')::int) THEN v_saltados := v_saltados + 1; CONTINUE; END IF;
    IF (SELECT count(*) FROM jsonb_array_elements(a->'lineas') x WHERE (x->>'debito')::numeric > 0 OR (x->>'credito')::numeric > 0) < 2 THEN
      v_vacios := v_vacios || to_jsonb(a->>'nombre'); CONTINUE;
    END IF;
    PERFORM set_config('conta.sistema', '1', true);
    INSERT INTO conta_comprobantes (tipo, fecha, concepto, tercero_id, origen, odoo_id, odoo_nombre)
    VALUES ('OD', (a->>'fecha')::date, left(a->>'nombre' || coalesce(' · ' || nullif(btrim(a->>'ref'), ''), ''), 300),
            conta_tercero_de_odoo((a->>'tercero')::int), 'odoo', (a->>'id')::int, a->>'nombre')
    RETURNING id INTO v_comp;
    PERFORM set_config('conta.sistema', '', true);
    v_orden := 0;
    FOR l IN SELECT * FROM jsonb_array_elements(a->'lineas') LOOP
      v_valor := round(greatest((l->>'debito')::numeric, (l->>'credito')::numeric), 2);
      CONTINUE WHEN v_valor <= 0;
      IF l->>'cuenta' IS NULL THEN RAISE EXCEPTION 'El asiento % tiene un renglón con valor y sin cuenta.', a->>'nombre'; END IF;
      SELECT * INTO v_cuenta FROM conta_cuentas WHERE codigo = conta_cuenta_odoo(l->>'cuenta');
      IF NOT FOUND THEN RAISE EXCEPTION 'La cuenta % de Odoo (asiento %) no existe en el ERP.', l->>'cuenta', a->>'nombre'; END IF;
      v_tercero := coalesce(conta_tercero_de_odoo((l->>'tercero')::int), v_fc);
      IF v_cuenta.exige_centro AND jsonb_typeof(l->'analitica') = 'object' THEN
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

CREATE OR REPLACE FUNCTION public.conta_borrar_odoo()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_comp int; v_ter int := 0; v_id uuid;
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
  DELETE FROM conta_odoo_terceros;
  -- Los terceros creados por la prueba se borran, salvo los que ya se usaron en algo del ERP
  FOR v_id IN SELECT id FROM conta_terceros WHERE traido_odoo LOOP
    BEGIN
      DELETE FROM conta_terceros WHERE id = v_id; v_ter := v_ter + 1;
    EXCEPTION WHEN foreign_key_violation THEN
      UPDATE conta_terceros SET traido_odoo = false WHERE id = v_id;
    END;
  END LOOP;
  UPDATE conta_tipos_comprobante SET siguiente = 1 WHERE codigo = 'OD';
  RETURN jsonb_build_object('comprobantes', v_comp, 'terceros', v_ter);
END $$;

-- Lo pendiente sale con el tercero del renglón de cartera (13) o de proveedores (22-23): el mismo del auxiliar.
-- La cabecera en Odoo a veces trae un contacto que no aparece en ningún renglón y por eso no se trajo.
CREATE OR REPLACE FUNCTION public.conta_traer_pendientes_odoo(p_pendientes jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE e jsonb; v_comp public.conta_comprobantes; v_tercero uuid; v_rem int := 0; v_com int := 0;
BEGIN
  IF NOT public.conta_nivel_minimo('todo') THEN RAISE EXCEPTION 'Solo quien administra Contabilidad puede traer lo de Odoo.'; END IF;
  PERFORM set_config('conta.odoo', '1', true);
  FOR e IN SELECT * FROM jsonb_array_elements(p_pendientes) LOOP
    CONTINUE WHEN (e->>'saldo')::numeric <= 0 OR e->>'tipo' NOT IN ('out_invoice', 'in_invoice');
    SELECT * INTO v_comp FROM conta_comprobantes WHERE odoo_id = (e->>'id')::int;
    IF NOT FOUND THEN RAISE EXCEPTION 'Falta traer el asiento de %.', e->>'nombre'; END IF;
    SELECT l.tercero_id INTO v_tercero FROM conta_lineas l JOIN conta_cuentas k ON k.id = l.cuenta_id
     WHERE l.comprobante_id = v_comp.id
       AND (CASE WHEN e->>'tipo' = 'out_invoice' THEN k.codigo LIKE '13%' ELSE k.codigo LIKE '22%' OR k.codigo LIKE '23%' END)
     ORDER BY l.orden LIMIT 1;
    v_tercero := coalesce(v_tercero, v_comp.tercero_id);
    IF v_tercero IS NULL THEN RAISE EXCEPTION 'No se encontró el tercero de %.', e->>'nombre'; END IF;
    IF e->>'tipo' = 'out_invoice' THEN
      CONTINUE WHEN EXISTS (SELECT 1 FROM ventas_remisiones WHERE comprobante_id = v_comp.id);
      INSERT INTO ventas_remisiones (numero, fecha, vence, tercero_id, cotizacion_id, comprobante_id, notas, total, odoo_nombre, odoo_abonado)
      VALUES (-(e->>'id')::int, (e->>'fecha')::date, greatest((e->>'vence')::date, (e->>'fecha')::date), v_tercero, NULL, v_comp.id,
              'Traída de Odoo FC', (e->>'total')::numeric, e->>'nombre', (e->>'total')::numeric - (e->>'saldo')::numeric);
      v_rem := v_rem + 1;
    ELSE
      CONTINUE WHEN EXISTS (SELECT 1 FROM conta_compras WHERE comprobante_id = v_comp.id);
      INSERT INTO conta_compras (numero, fecha, vence, tercero_id, factura, notas, total, comprobante_id, odoo_nombre, odoo_pagado)
      VALUES (-(e->>'id')::int, (e->>'fecha')::date, greatest((e->>'vence')::date, (e->>'fecha')::date), v_tercero,
              nullif(btrim(e->>'ref'), ''), 'Traída de Odoo FC', (e->>'total')::numeric, v_comp.id, e->>'nombre', (e->>'total')::numeric - (e->>'saldo')::numeric);
      v_com := v_com + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('remisiones', v_rem, 'compras', v_com);
END $$;
