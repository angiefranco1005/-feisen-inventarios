-- Cruce de cuentas entre lo que un tercero nos debe (remisiones) y lo que le debemos (compras). Angie, 21/12/2026.
-- Asiento (CR): Débito 220500 (el tercero) · Crédito 130500 (el mismo tercero). No mueve bancos.
-- Descuenta cada remisión y cada compra; al anularlo todo vuelve a quedar pendiente.
-- Se puede correr más de una vez. Permisos: los de 'contabilidad' ('ve' consulta · 'registra' cruza y anula).
-- De paso: ventas_cartera y conta_por_pagar vuelven a respetar los permisos de quien consulta (security_invoker). Lo
-- habían perdido, y cualquier usuario podía leerlas; no tenían filas.

-- 1. Tablas --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conta_cruces (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero           INTEGER NOT NULL UNIQUE,                  -- el mismo del comprobante CR
  fecha            DATE NOT NULL,
  tercero_id       UUID NOT NULL REFERENCES public.conta_terceros(id),
  valor            NUMERIC(16, 2) NOT NULL CHECK (valor > 0),
  notas            TEXT,
  comprobante_id   UUID NOT NULL UNIQUE REFERENCES public.conta_comprobantes(id),
  estado           TEXT NOT NULL DEFAULT 'contabilizado' CHECK (estado IN ('contabilizado', 'anulado')),
  creado_por       UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id),
  anulado_por      UUID REFERENCES public.profiles(id),
  anulado_at       TIMESTAMPTZ,
  motivo_anulacion TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS conta_cruces_tercero_idx ON public.conta_cruces(tercero_id);

CREATE TABLE IF NOT EXISTS public.conta_cruce_aplicaciones (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cruce_id    UUID NOT NULL REFERENCES public.conta_cruces(id) ON DELETE CASCADE,
  remision_id UUID REFERENCES public.ventas_remisiones(id),
  compra_id   UUID REFERENCES public.conta_compras(id),
  valor       NUMERIC(16, 2) NOT NULL CHECK (valor > 0),
  saldo_antes NUMERIC(16, 2) NOT NULL,                       -- lo que se debía justo antes del cruce (sale en el acta)
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (num_nonnulls(remision_id, compra_id) = 1)
);
CREATE INDEX IF NOT EXISTS conta_cruce_aplicaciones_cruce_idx ON public.conta_cruce_aplicaciones(cruce_id);
CREATE INDEX IF NOT EXISTS conta_cruce_aplicaciones_remision_idx ON public.conta_cruce_aplicaciones(remision_id) WHERE remision_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS conta_cruce_aplicaciones_compra_idx ON public.conta_cruce_aplicaciones(compra_id) WHERE compra_id IS NOT NULL;

INSERT INTO public.conta_tipos_comprobante (codigo, nombre, manual) VALUES ('CR', 'Cruce de cuentas', false) ON CONFLICT (codigo) DO NOTHING;

-- Nadie escribe directo: solo por las funciones. Ventas ve lo que se le abonó a sus remisiones, no las compras.
ALTER TABLE public.conta_cruces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conta_cruce_aplicaciones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS conta_cruces_ver ON public.conta_cruces;
CREATE POLICY conta_cruces_ver ON public.conta_cruces FOR SELECT TO authenticated
  USING ((SELECT public.conta_nivel_minimo('ve')) OR (SELECT public.ventas_nivel_minimo('ve')));
DROP POLICY IF EXISTS conta_cruce_aplicaciones_ver ON public.conta_cruce_aplicaciones;
CREATE POLICY conta_cruce_aplicaciones_ver ON public.conta_cruce_aplicaciones FOR SELECT TO authenticated
  USING ((SELECT public.conta_nivel_minimo('ve')) OR (remision_id IS NOT NULL AND (SELECT public.ventas_nivel_minimo('ve'))));

-- 2. Saldos: descuentan recibos o pagos, y cruces --------------------------------
CREATE OR REPLACE VIEW public.ventas_cartera WITH (security_invoker = true) AS
  SELECT r.id, r.numero, r.fecha, r.vence, r.tercero_id, r.cotizacion_id, r.total,
         r.odoo_abonado + coalesce(a.abonado, 0) + coalesce(x.cruzado, 0) AS abonado,
         r.total - r.odoo_abonado - coalesce(a.abonado, 0) - coalesce(x.cruzado, 0) AS saldo, r.odoo_nombre
    FROM public.ventas_remisiones r
    LEFT JOIN (SELECT ap.remision_id, sum(ap.valor) AS abonado FROM public.ventas_recibo_aplicaciones ap
                 JOIN public.ventas_recibos rc ON rc.id = ap.recibo_id AND rc.estado = 'contabilizado' GROUP BY ap.remision_id) a ON a.remision_id = r.id
    LEFT JOIN (SELECT ap.remision_id, sum(ap.valor) AS cruzado FROM public.conta_cruce_aplicaciones ap
                 JOIN public.conta_cruces cr ON cr.id = ap.cruce_id AND cr.estado = 'contabilizado' GROUP BY ap.remision_id) x ON x.remision_id = r.id
   WHERE r.estado = 'contabilizada';

CREATE OR REPLACE VIEW public.conta_por_pagar WITH (security_invoker = true) AS
  SELECT c.id, c.numero, c.fecha, c.vence, c.tercero_id, c.factura, c.total,
         c.odoo_pagado + coalesce(a.pagado, 0) + coalesce(x.cruzado, 0) AS pagado,
         c.total - c.odoo_pagado - coalesce(a.pagado, 0) - coalesce(x.cruzado, 0) AS saldo, c.odoo_nombre
    FROM public.conta_compras c
    LEFT JOIN (SELECT ap.compra_id, sum(ap.valor) AS pagado FROM public.conta_egreso_aplicaciones ap
                 JOIN public.conta_egresos e ON e.id = ap.egreso_id AND e.estado = 'contabilizado' GROUP BY ap.compra_id) a ON a.compra_id = c.id
    LEFT JOIN (SELECT ap.compra_id, sum(ap.valor) AS cruzado FROM public.conta_cruce_aplicaciones ap
                 JOIN public.conta_cruces cr ON cr.id = ap.cruce_id AND cr.estado = 'contabilizado' GROUP BY ap.compra_id) x ON x.compra_id = c.id
   WHERE c.estado = 'contabilizada';

-- 3. Cruzar ----------------------------------------------------------------------
-- p_remisiones y p_compras: [{"id": "...", "valor": 100000}]. Los dos lados deben sumar lo mismo.
CREATE OR REPLACE FUNCTION public.conta_registrar_cruce(p_tercero uuid, p_fecha date, p_remisiones jsonb, p_compras jsonb, p_notas text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid := gen_random_uuid(); v_comp uuid; v_numero int; v_a record; v_rem public.ventas_remisiones; v_c public.conta_compras;
  v_saldo numeric; v_rm numeric := 0; v_cp numeric := 0; v_filas jsonb := '[]'::jsonb;
BEGIN
  IF NOT coalesce(public.conta_nivel_minimo('registra'), false) THEN RAISE EXCEPTION 'No tienes permiso para cruzar cuentas.'; END IF;
  IF p_tercero IS NULL THEN RAISE EXCEPTION 'Escoge con quién se cruza.'; END IF;
  IF p_fecha IS NULL THEN RAISE EXCEPTION 'Escribe la fecha del cruce.'; END IF;
  IF p_fecha > (now() AT TIME ZONE 'America/Bogota')::date THEN RAISE EXCEPTION 'La fecha del cruce no puede ser futura.'; END IF;

  FOR v_a IN SELECT (e->>'id')::uuid AS id, round(sum((e->>'valor')::numeric), 2) AS valor, bool_or(coalesce((e->>'valor')::numeric, -1) < 0) AS malo
               FROM jsonb_array_elements(coalesce(p_remisiones, '[]'::jsonb)) e GROUP BY 1 ORDER BY 1 LOOP
    IF v_a.malo THEN RAISE EXCEPTION 'Hay valores inválidos.'; END IF;
    CONTINUE WHEN v_a.valor = 0;
    SELECT * INTO v_rem FROM public.ventas_remisiones WHERE id = v_a.id FOR UPDATE;
    IF NOT FOUND OR v_rem.estado <> 'contabilizada' THEN RAISE EXCEPTION 'Una de las remisiones no existe o está anulada.'; END IF;
    IF v_rem.tercero_id <> p_tercero THEN RAISE EXCEPTION 'La remisión RM-% es de otro cliente.', lpad(v_rem.numero::text, 4, '0'); END IF;
    IF v_rem.fecha > p_fecha THEN RAISE EXCEPTION 'El cruce no puede ser anterior a la RM-% (%).', lpad(v_rem.numero::text, 4, '0'), to_char(v_rem.fecha, 'DD/MM/YYYY'); END IF;
    SELECT saldo INTO v_saldo FROM public.ventas_cartera WHERE id = v_rem.id;
    IF v_a.valor > v_saldo THEN RAISE EXCEPTION 'A la RM-% solo le faltan % por pagar.', lpad(v_rem.numero::text, 4, '0'), public.conta_pesos(v_saldo); END IF;
    v_rm := v_rm + v_a.valor;
    v_filas := v_filas || jsonb_build_object('remision', v_rem.id, 'valor', v_a.valor, 'saldo', v_saldo);
  END LOOP;

  FOR v_a IN SELECT (e->>'id')::uuid AS id, round(sum((e->>'valor')::numeric), 2) AS valor, bool_or(coalesce((e->>'valor')::numeric, -1) < 0) AS malo
               FROM jsonb_array_elements(coalesce(p_compras, '[]'::jsonb)) e GROUP BY 1 ORDER BY 1 LOOP
    IF v_a.malo THEN RAISE EXCEPTION 'Hay valores inválidos.'; END IF;
    CONTINUE WHEN v_a.valor = 0;
    SELECT * INTO v_c FROM public.conta_compras WHERE id = v_a.id FOR UPDATE;
    IF NOT FOUND OR v_c.estado <> 'contabilizada' THEN RAISE EXCEPTION 'Una de las compras no existe o está anulada.'; END IF;
    IF v_c.tercero_id <> p_tercero THEN RAISE EXCEPTION 'La compra CP-% es de otro proveedor.', lpad(v_c.numero::text, 4, '0'); END IF;
    IF v_c.fecha > p_fecha THEN RAISE EXCEPTION 'El cruce no puede ser anterior a la CP-% (%).', lpad(v_c.numero::text, 4, '0'), to_char(v_c.fecha, 'DD/MM/YYYY'); END IF;
    SELECT saldo INTO v_saldo FROM public.conta_por_pagar WHERE id = v_c.id;
    IF v_a.valor > v_saldo THEN RAISE EXCEPTION 'A la CP-% solo le faltan % por pagar.', lpad(v_c.numero::text, 4, '0'), public.conta_pesos(v_saldo); END IF;
    v_cp := v_cp + v_a.valor;
    v_filas := v_filas || jsonb_build_object('compra', v_c.id, 'valor', v_a.valor, 'saldo', v_saldo);
  END LOOP;

  IF v_rm = 0 OR v_cp = 0 THEN RAISE EXCEPTION 'Escoge al menos una remisión y una compra.'; END IF;
  IF v_rm <> v_cp THEN RAISE EXCEPTION 'Los dos lados deben sumar lo mismo: remisiones %, compras %.', public.conta_pesos(v_rm), public.conta_pesos(v_cp); END IF;

  PERFORM set_config('conta.sistema', '1', true);
  INSERT INTO public.conta_comprobantes (tipo, fecha, concepto, tercero_id, origen, origen_id)
  VALUES ('CR', p_fecha, coalesce(nullif(btrim(p_notas), ''), 'Cruce de cuentas'), p_tercero, 'cruce', v_id) RETURNING id INTO v_comp;
  PERFORM set_config('conta.sistema', '', true);
  INSERT INTO public.conta_lineas (comprobante_id, orden, cuenta_id, tercero_id, debito, credito) VALUES
    (v_comp, 1, (SELECT id FROM public.conta_cuentas WHERE codigo = '220500'), p_tercero, v_rm, 0),
    (v_comp, 2, (SELECT id FROM public.conta_cuentas WHERE codigo = '130500'), p_tercero, 0, v_rm);
  v_numero := public.conta_contabilizar_interno(v_comp);

  INSERT INTO public.conta_cruces (id, numero, fecha, tercero_id, valor, notas, comprobante_id)
  VALUES (v_id, v_numero, p_fecha, p_tercero, v_rm, nullif(btrim(p_notas), ''), v_comp);
  INSERT INTO public.conta_cruce_aplicaciones (cruce_id, remision_id, compra_id, valor, saldo_antes)
  SELECT v_id, (f->>'remision')::uuid, (f->>'compra')::uuid, (f->>'valor')::numeric, (f->>'saldo')::numeric FROM jsonb_array_elements(v_filas) f;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.conta_anular_cruce(p_cruce uuid, p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cr public.conta_cruces;
BEGIN
  IF NOT coalesce(public.conta_nivel_minimo('registra'), false) THEN RAISE EXCEPTION 'No tienes permiso para anular cruces.'; END IF;
  SELECT * INTO v_cr FROM public.conta_cruces WHERE id = p_cruce FOR UPDATE;
  IF NOT FOUND OR v_cr.estado <> 'contabilizado' THEN RAISE EXCEPTION 'El cruce no existe o ya está anulado.'; END IF;
  PERFORM public.conta_anular_interno(v_cr.comprobante_id, p_motivo);
  UPDATE public.conta_cruces SET estado = 'anulado', anulado_por = auth.uid(), anulado_at = NOW(), motivo_anulacion = btrim(p_motivo) WHERE id = p_cruce;
END $$;
REVOKE ALL ON FUNCTION public.conta_registrar_cruce(uuid, date, jsonb, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.conta_anular_cruce(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conta_registrar_cruce(uuid, date, jsonb, jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.conta_anular_cruce(uuid, text) TO authenticated;

-- 4. Lo que ya existía, ahora con cruces (mismas funciones, solo se agrega lo del cruce) ---
CREATE OR REPLACE FUNCTION public.ventas_aplicar_interno(p_recibo uuid, p_aplicaciones jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_rc public.ventas_recibos; v_a record; v_rem public.ventas_remisiones; v_saldo numeric; v_disponible numeric;
BEGIN
  SELECT * INTO v_rc FROM public.ventas_recibos WHERE id = p_recibo FOR UPDATE;
  IF NOT FOUND OR v_rc.estado <> 'contabilizado' THEN RAISE EXCEPTION 'El recibo no existe o está anulado.'; END IF;
  SELECT v_rc.valor - coalesce(sum(valor), 0) INTO v_disponible FROM public.ventas_recibo_aplicaciones WHERE recibo_id = p_recibo;

  FOR v_a IN SELECT (e->>'remision_id')::uuid AS remision_id, sum((e->>'valor')::numeric) AS valor
               FROM jsonb_array_elements(coalesce(p_aplicaciones, '[]'::jsonb)) e GROUP BY 1 ORDER BY 1 LOOP
    IF v_a.valor IS NULL OR v_a.valor < 0 THEN RAISE EXCEPTION 'Hay valores inválidos.'; END IF;
    CONTINUE WHEN v_a.valor = 0;
    SELECT * INTO v_rem FROM public.ventas_remisiones WHERE id = v_a.remision_id FOR UPDATE;
    IF NOT FOUND OR v_rem.estado <> 'contabilizada' THEN RAISE EXCEPTION 'Una de las remisiones no existe o está anulada.'; END IF;
    IF v_rem.tercero_id <> v_rc.tercero_id THEN RAISE EXCEPTION 'La remisión RM-% es de otro cliente.', lpad(v_rem.numero::text, 4, '0'); END IF;
    SELECT saldo INTO v_saldo FROM public.ventas_cartera WHERE id = v_rem.id;   -- ya descuenta recibos y cruces
    IF v_a.valor > v_saldo THEN
      RAISE EXCEPTION 'A la RM-% solo le faltan % por pagar.', lpad(v_rem.numero::text, 4, '0'), public.conta_pesos(v_saldo);
    END IF;
    v_disponible := v_disponible - v_a.valor;
    IF v_disponible < 0 THEN RAISE EXCEPTION 'Se está aplicando más de lo que vale el recibo.'; END IF;
    INSERT INTO public.ventas_recibo_aplicaciones (recibo_id, remision_id, valor) VALUES (p_recibo, v_rem.id, v_a.valor);
  END LOOP;
END $function$;

CREATE OR REPLACE FUNCTION public.conta_aplicar_egreso_interno(p_egreso uuid, p_aplicaciones jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_e public.conta_egresos; v_a record; v_c public.conta_compras; v_saldo numeric; v_disponible numeric;
BEGIN
  SELECT * INTO v_e FROM public.conta_egresos WHERE id = p_egreso FOR UPDATE;
  IF NOT FOUND OR v_e.estado <> 'contabilizado' THEN RAISE EXCEPTION 'El pago no existe o está anulado.'; END IF;
  SELECT v_e.valor - coalesce(sum(valor), 0) INTO v_disponible FROM public.conta_egreso_aplicaciones WHERE egreso_id = p_egreso;

  FOR v_a IN SELECT (e->>'compra_id')::uuid AS compra_id, sum((e->>'valor')::numeric) AS valor
               FROM jsonb_array_elements(coalesce(p_aplicaciones, '[]'::jsonb)) e GROUP BY 1 ORDER BY 1 LOOP
    IF v_a.valor IS NULL OR v_a.valor < 0 THEN RAISE EXCEPTION 'Hay valores inválidos.'; END IF;
    CONTINUE WHEN v_a.valor = 0;
    SELECT * INTO v_c FROM public.conta_compras WHERE id = v_a.compra_id FOR UPDATE;
    IF NOT FOUND OR v_c.estado <> 'contabilizada' THEN RAISE EXCEPTION 'Una de las compras no existe o está anulada.'; END IF;
    IF v_c.tercero_id <> v_e.tercero_id THEN RAISE EXCEPTION 'La compra CP-% es de otro proveedor.', lpad(v_c.numero::text, 4, '0'); END IF;
    SELECT saldo INTO v_saldo FROM public.conta_por_pagar WHERE id = v_c.id;   -- ya descuenta pagos y cruces
    IF v_a.valor > v_saldo THEN
      RAISE EXCEPTION 'A la CP-% solo le faltan % por pagar.', lpad(v_c.numero::text, 4, '0'), public.conta_pesos(v_saldo);
    END IF;
    v_disponible := v_disponible - v_a.valor;
    IF v_disponible < 0 THEN RAISE EXCEPTION 'Se está aplicando más de lo que vale el pago.'; END IF;
    INSERT INTO public.conta_egreso_aplicaciones (egreso_id, compra_id, valor) VALUES (p_egreso, v_c.id, v_a.valor);
  END LOOP;
END $function$;

CREATE OR REPLACE FUNCTION public.ventas_anular_remision(p_remision uuid, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_r public.ventas_remisiones; v_cr int;
BEGIN
  IF NOT (public.ventas_nivel_minimo('todo') OR public.conta_nivel_minimo('registra')) THEN
    RAISE EXCEPTION 'No tienes permiso para anular remisiones.';
  END IF;
  SELECT * INTO v_r FROM public.ventas_remisiones WHERE id = p_remision FOR UPDATE;
  IF NOT FOUND OR v_r.estado <> 'contabilizada' THEN RAISE EXCEPTION 'La remisión no existe o ya está anulada.'; END IF;
  IF EXISTS (SELECT 1 FROM public.ventas_recibo_aplicaciones a JOIN public.ventas_recibos rc ON rc.id = a.recibo_id
              WHERE a.remision_id = p_remision AND rc.estado = 'contabilizado') THEN
    RAISE EXCEPTION 'La remisión ya tiene pagos: anula primero el recibo de caja.';
  END IF;
  SELECT cr.numero INTO v_cr FROM public.conta_cruce_aplicaciones a JOIN public.conta_cruces cr ON cr.id = a.cruce_id
   WHERE a.remision_id = p_remision AND cr.estado = 'contabilizado' ORDER BY cr.numero LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'La remisión está en un cruce de cuentas: anula primero el CR-%.', lpad(v_cr::text, 4, '0'); END IF;
  PERFORM public.conta_anular_interno(v_r.comprobante_id, p_motivo);
  UPDATE public.ventas_remisiones
     SET estado = 'anulada', anulada_por = auth.uid(), anulada_at = NOW(), motivo_anulacion = btrim(p_motivo)
   WHERE id = p_remision;
END $function$;

CREATE OR REPLACE FUNCTION public.conta_anular_compra(p_compra uuid, p_motivo text, p_anular_pagos boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_c public.conta_compras; v_e record; v_cr int;
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para anular compras.'; END IF;
  SELECT * INTO v_c FROM public.conta_compras WHERE id = p_compra FOR UPDATE;
  IF NOT FOUND OR v_c.estado <> 'contabilizada' THEN RAISE EXCEPTION 'La compra no existe o ya está anulada.'; END IF;
  SELECT cr.numero INTO v_cr FROM public.conta_cruce_aplicaciones a JOIN public.conta_cruces cr ON cr.id = a.cruce_id
   WHERE a.compra_id = p_compra AND cr.estado = 'contabilizado' ORDER BY cr.numero LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'La compra está en un cruce de cuentas: anula primero el CR-%.', lpad(v_cr::text, 4, '0'); END IF;
  FOR v_e IN SELECT e.id, e.numero, e.valor, sum(a.valor) AS de_esta
               FROM public.conta_egreso_aplicaciones a JOIN public.conta_egresos e ON e.id = a.egreso_id
              WHERE a.compra_id = p_compra AND e.estado = 'contabilizado' GROUP BY e.id ORDER BY e.numero LOOP
    IF NOT coalesce(p_anular_pagos, false) THEN
      RAISE EXCEPTION 'La compra ya tiene pagos: anula primero el CE-%.', lpad(v_e.numero::text, 4, '0');
    END IF;
    IF v_e.de_esta <> v_e.valor THEN
      RAISE EXCEPTION 'El pago CE-% también tiene dinero de otras compras o de anticipo: anúlalo aparte.', lpad(v_e.numero::text, 4, '0');
    END IF;
    PERFORM public.conta_anular_egreso_interno(v_e.id, p_motivo);
  END LOOP;
  PERFORM public.conta_anular_interno(v_c.comprobante_id, p_motivo);
  UPDATE public.conta_compras
     SET estado = 'anulada', anulada_por = auth.uid(), anulada_at = NOW(), motivo_anulacion = btrim(p_motivo)
   WHERE id = p_compra;
END $function$;

CREATE OR REPLACE FUNCTION public.conta_anular(p_comprobante uuid, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_origen text;
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para anular.'; END IF;
  SELECT origen INTO v_origen FROM public.conta_comprobantes WHERE id = p_comprobante;
  IF v_origen = 'remision' THEN RAISE EXCEPTION 'Este comprobante es de una remisión: anula la remisión y él se anula solo.'; END IF;
  IF v_origen = 'recibo' THEN RAISE EXCEPTION 'Este comprobante es de un recibo de caja: anula el recibo y él se anula solo.'; END IF;
  IF v_origen = 'compra' THEN RAISE EXCEPTION 'Este comprobante es de una compra: anula la compra y él se anula solo.'; END IF;
  IF v_origen = 'egreso' THEN RAISE EXCEPTION 'Este comprobante es de un pago a proveedor: anula el pago y él se anula solo.'; END IF;
  IF v_origen = 'cruce' THEN RAISE EXCEPTION 'Este comprobante es de un cruce de cuentas: anula el cruce y él se anula solo.'; END IF;
  PERFORM public.conta_anular_interno(p_comprobante, p_motivo);
END $function$;

CREATE OR REPLACE FUNCTION public.conta_historial_disparo()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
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
  ELSIF TG_TABLE_NAME = 'conta_cruces' AND TG_OP = 'UPDATE' THEN
    FOR v_otro IN SELECT DISTINCT remision_id FROM conta_cruce_aplicaciones WHERE cruce_id = NEW.id AND remision_id IS NOT NULL LOOP PERFORM conta_historial_anotar('remision', v_otro); END LOOP;
    FOR v_otro IN SELECT DISTINCT compra_id FROM conta_cruce_aplicaciones WHERE cruce_id = NEW.id AND compra_id IS NOT NULL LOOP PERFORM conta_historial_anotar('compra', v_otro); END LOOP;
  END IF;
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.conta_historial_foto(p_doc text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
        FROM ventas_recibo_aplicaciones a JOIN ventas_recibos rc ON rc.id = a.recibo_id AND rc.estado = 'contabilizado' WHERE a.remision_id = p_id GROUP BY rc.numero
      UNION ALL
      SELECT 'Cruce CR-' || lpad(cr.numero::text, 4, '0'), conta_pesos(sum(a.valor))
        FROM conta_cruce_aplicaciones a JOIN conta_cruces cr ON cr.id = a.cruce_id AND cr.estado = 'contabilizado' WHERE a.remision_id = p_id GROUP BY cr.numero) x;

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
        FROM conta_egreso_aplicaciones a JOIN conta_egresos e ON e.id = a.egreso_id AND e.estado = 'contabilizado' WHERE a.compra_id = p_id GROUP BY e.numero
      UNION ALL
      SELECT 'Cruce CR-' || lpad(cr.numero::text, 4, '0'), conta_pesos(sum(a.valor))
        FROM conta_cruce_aplicaciones a JOIN conta_cruces cr ON cr.id = a.cruce_id AND cr.estado = 'contabilizado' WHERE a.compra_id = p_id GROUP BY cr.numero) x;

  ELSIF p_doc = 'egreso' THEN
    SELECT jsonb_build_object('Estado', e.estado, 'Fecha', to_char(e.fecha, 'DD/MM/YYYY'), 'Notas', e.notas, 'Total', conta_pesos(e.valor), 'Motivo', e.motivo_anulacion)
      INTO v_campos FROM conta_egresos e WHERE e.id = p_id;
    SELECT jsonb_object_agg(k, v) INTO v_renglones FROM (
      SELECT 'Aplicado a CP-' || lpad(c.numero::text, 4, '0') k, conta_pesos(sum(a.valor)) v
        FROM conta_egreso_aplicaciones a JOIN conta_compras c ON c.id = a.compra_id WHERE a.egreso_id = p_id GROUP BY c.numero) x;

  ELSIF p_doc = 'cruce' THEN
    SELECT jsonb_build_object('Estado', c.estado, 'Fecha', to_char(c.fecha, 'DD/MM/YYYY'), 'Notas', c.notas, 'Total', conta_pesos(c.valor), 'Motivo', c.motivo_anulacion)
      INTO v_campos FROM conta_cruces c WHERE c.id = p_id;
    SELECT jsonb_object_agg(k, v) INTO v_renglones FROM (
      SELECT coalesce('Cruza RM-' || lpad(rm.numero::text, 4, '0'), 'Cruza CP-' || lpad(cp.numero::text, 4, '0')) k, conta_pesos(sum(a.valor)) v
        FROM conta_cruce_aplicaciones a LEFT JOIN ventas_remisiones rm ON rm.id = a.remision_id LEFT JOIN conta_compras cp ON cp.id = a.compra_id
       WHERE a.cruce_id = p_id GROUP BY 1) x;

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
END $function$;

-- 5. Historial del cruce ----------------------------------------------------------
ALTER TABLE public.conta_historial DROP CONSTRAINT IF EXISTS conta_historial_documento_check;
ALTER TABLE public.conta_historial ADD CONSTRAINT conta_historial_documento_check
  CHECK (documento IN ('cotizacion', 'remision', 'recibo', 'compra', 'egreso', 'comprobante', 'cruce'));
DROP TRIGGER IF EXISTS historial_cruce ON public.conta_cruces;
CREATE CONSTRAINT TRIGGER historial_cruce AFTER INSERT OR UPDATE OR DELETE ON public.conta_cruces DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conta_historial_disparo('cruce', 'id');
DROP TRIGGER IF EXISTS historial_remision ON public.conta_cruce_aplicaciones;
CREATE CONSTRAINT TRIGGER historial_remision AFTER INSERT OR UPDATE OR DELETE ON public.conta_cruce_aplicaciones DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conta_historial_disparo('remision', 'remision_id');
DROP TRIGGER IF EXISTS historial_compra ON public.conta_cruce_aplicaciones;
CREATE CONSTRAINT TRIGGER historial_compra AFTER INSERT OR UPDATE OR DELETE ON public.conta_cruce_aplicaciones DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.conta_historial_disparo('compra', 'compra_id');
