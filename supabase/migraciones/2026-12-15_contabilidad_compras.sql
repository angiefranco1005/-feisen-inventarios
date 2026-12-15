-- Contabilidad de FC, fase 3: compras a proveedores y pagos (comprobantes de egreso).
-- Decidido con Angie el 15/12/2026:
--   · cada compra lleva renglones con producto, cantidad y precio, o un renglón "Genérico" con cuenta y valor
--     (por ahora se permite genérico; más adelante cambiará)
--   · va separada de las órdenes de compra de Logística y no mueve inventario
--   · el soporte (foto o PDF de la factura) es opcional; la pantalla avisa cuáles no lo tienen
-- Asientos:
--   compra (CP): Débito cada cuenta de costo o gasto · Crédito 220500 (proveedor)
--   pago   (CE): Débito 220500 (proveedor)           · Crédito efectivo o banco
-- Lo pagado que no se aplica a una compra queda como anticipo del proveedor y se aplica después.
-- Se puede correr más de una vez. Requiere 2026-12-15_contabilidad_base.sql y 2026-12-15_ventas_cotizacion_remision.sql.
-- Permisos: los del módulo 'contabilidad' ('ve' consulta · 'registra' compra, paga y anula).

-- 1. Compras -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conta_compras (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero           INTEGER NOT NULL UNIQUE,                  -- el mismo del comprobante CP
  fecha            DATE NOT NULL,
  vence            DATE NOT NULL,
  tercero_id       UUID NOT NULL REFERENCES public.conta_terceros(id),
  factura          TEXT,                                     -- número de la factura del proveedor, si la dio
  notas            TEXT,
  total            NUMERIC(16, 2) NOT NULL CHECK (total > 0),
  soporte_path     TEXT,                                     -- archivo en el bucket 'contabilidad'
  comprobante_id   UUID NOT NULL UNIQUE REFERENCES public.conta_comprobantes(id),
  estado           TEXT NOT NULL DEFAULT 'contabilizada' CHECK (estado IN ('contabilizada', 'anulada')),
  creado_por       UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id),
  anulada_por      UUID REFERENCES public.profiles(id),
  anulada_at       TIMESTAMPTZ,
  motivo_anulacion TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS conta_compras_tercero_idx ON public.conta_compras(tercero_id);
CREATE INDEX IF NOT EXISTS conta_compras_fecha_idx ON public.conta_compras(fecha);
-- La misma factura del mismo proveedor no entra dos veces
CREATE UNIQUE INDEX IF NOT EXISTS conta_compras_factura_uq
  ON public.conta_compras(tercero_id, upper(factura)) WHERE factura IS NOT NULL AND estado = 'contabilizada';

CREATE TABLE IF NOT EXISTS public.conta_compra_lineas (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  compra_id       UUID NOT NULL REFERENCES public.conta_compras(id) ON DELETE CASCADE,
  orden           SMALLINT NOT NULL DEFAULT 0,
  cuenta_id       UUID NOT NULL REFERENCES public.conta_cuentas(id),
  item_id         UUID REFERENCES public.items(id) ON DELETE SET NULL,   -- producto del inventario; NULL = genérico o escrito a mano
  descripcion     TEXT NOT NULL CHECK (btrim(descripcion) <> ''),
  cantidad        NUMERIC(12, 3) NOT NULL DEFAULT 1 CHECK (cantidad > 0),
  precio_unitario NUMERIC(14, 2) NOT NULL CHECK (precio_unitario > 0),
  subtotal        NUMERIC(16, 2) NOT NULL CHECK (subtotal > 0)
);
CREATE INDEX IF NOT EXISTS conta_compra_lineas_compra_idx ON public.conta_compra_lineas(compra_id);
CREATE INDEX IF NOT EXISTS conta_compra_lineas_item_idx ON public.conta_compra_lineas(item_id) WHERE item_id IS NOT NULL;

-- 2. Pagos a proveedores (comprobantes de egreso) ------------------------------
CREATE TABLE IF NOT EXISTS public.conta_egresos (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero           INTEGER NOT NULL UNIQUE,                  -- el mismo del comprobante CE
  fecha            DATE NOT NULL,
  tercero_id       UUID NOT NULL REFERENCES public.conta_terceros(id),
  cuenta_id        UUID NOT NULL REFERENCES public.conta_cuentas(id),   -- efectivo o un banco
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
CREATE INDEX IF NOT EXISTS conta_egresos_tercero_idx ON public.conta_egresos(tercero_id);

CREATE TABLE IF NOT EXISTS public.conta_egreso_aplicaciones (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  egreso_id  UUID NOT NULL REFERENCES public.conta_egresos(id) ON DELETE CASCADE,
  compra_id  UUID NOT NULL REFERENCES public.conta_compras(id),
  valor      NUMERIC(16, 2) NOT NULL CHECK (valor > 0),
  creado_por UUID DEFAULT auth.uid() REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS conta_egreso_aplicaciones_egreso_idx ON public.conta_egreso_aplicaciones(egreso_id);
CREATE INDEX IF NOT EXISTS conta_egreso_aplicaciones_compra_idx ON public.conta_egreso_aplicaciones(compra_id);

INSERT INTO public.conta_tipos_comprobante (codigo, nombre, manual) VALUES
  ('CP', 'Compra', false),
  ('CE', 'Comprobante de egreso', false)
ON CONFLICT (codigo) DO NOTHING;

-- 3. Saldos (respetan los permisos de quien consulta) --------------------------
CREATE OR REPLACE VIEW public.conta_por_pagar WITH (security_invoker = true) AS
  SELECT c.id, c.numero, c.fecha, c.vence, c.tercero_id, c.factura, c.total,
         coalesce(a.pagado, 0) AS pagado, c.total - coalesce(a.pagado, 0) AS saldo
    FROM public.conta_compras c
    LEFT JOIN (SELECT ap.compra_id, sum(ap.valor) AS pagado
                 FROM public.conta_egreso_aplicaciones ap
                 JOIN public.conta_egresos e ON e.id = ap.egreso_id AND e.estado = 'contabilizado'
                GROUP BY ap.compra_id) a ON a.compra_id = c.id
   WHERE c.estado = 'contabilizada';

CREATE OR REPLACE VIEW public.conta_anticipos WITH (security_invoker = true) AS
  SELECT e.id, e.numero, e.fecha, e.tercero_id, e.valor, e.valor - coalesce(sum(ap.valor), 0) AS disponible
    FROM public.conta_egresos e
    LEFT JOIN public.conta_egreso_aplicaciones ap ON ap.egreso_id = e.id
   WHERE e.estado = 'contabilizado'
   GROUP BY e.id
  HAVING e.valor - coalesce(sum(ap.valor), 0) > 0;

-- 4. Proveedor del ERP → tercero contable --------------------------------------
-- La primera vez que se le compra a un proveedor se crea su tercero; si ya existe uno con ese documento
-- (por ejemplo porque también es cliente), se usa ese y queda marcado como proveedor.
CREATE OR REPLACE FUNCTION public.conta_tercero_de_proveedor(p_proveedor uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_p public.proveedores; v_id uuid; v_doc text; v_dv text; v_nit text;
BEGIN
  SELECT * INTO v_p FROM public.proveedores WHERE id = p_proveedor FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe el proveedor.'; END IF;
  SELECT id INTO v_id FROM public.conta_terceros WHERE proveedor_id = p_proveedor ORDER BY created_at LIMIT 1;
  IF v_id IS NULL THEN
    v_nit := regexp_replace(coalesce(v_p.nit, ''), '[^0-9-]', '', 'g');
    v_doc := nullif(split_part(v_nit, '-', 1), '');
    v_dv := nullif(split_part(v_nit, '-', 2), '');
    IF v_doc IS NOT NULL THEN
      SELECT id INTO v_id FROM public.conta_terceros WHERE numero_documento = v_doc ORDER BY created_at LIMIT 1;
    END IF;
    IF v_id IS NULL THEN
      INSERT INTO public.conta_terceros (tipo_documento, numero_documento, dv, nombre, es_proveedor, proveedor_id, direccion, ciudad, telefono, email)
      VALUES (CASE WHEN v_doc IS NULL OR v_dv IS NOT NULL OR v_doc ~ '^[89][0-9]{8}$' THEN 'NIT' ELSE 'CC' END,
              v_doc, v_dv, btrim(v_p.nombre), true, p_proveedor, v_p.direccion, v_p.ciudad, v_p.telefono, v_p.email)
      RETURNING id INTO v_id;
    ELSE
      UPDATE public.conta_terceros SET proveedor_id = coalesce(proveedor_id, p_proveedor) WHERE id = v_id;
    END IF;
  END IF;
  RETURN v_id;
END $$;

-- p_datos con tercero_id o proveedor_id → tercero, marcado como proveedor
CREATE OR REPLACE FUNCTION public.conta_tercero_compra(p_datos jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF nullif(p_datos->>'tercero_id', '') IS NOT NULL THEN
    v_id := (p_datos->>'tercero_id')::uuid;
  ELSIF nullif(p_datos->>'proveedor_id', '') IS NOT NULL THEN
    v_id := public.conta_tercero_de_proveedor((p_datos->>'proveedor_id')::uuid);
  ELSE
    RAISE EXCEPTION 'Escoge el proveedor.';
  END IF;
  UPDATE public.conta_terceros SET es_proveedor = true WHERE id = v_id AND NOT es_proveedor;
  RETURN v_id;
END $$;

-- 5. Pagar ---------------------------------------------------------------------
-- p_aplicaciones: [{"compra_id": "...", "valor": 100000}]
CREATE OR REPLACE FUNCTION public.conta_aplicar_egreso_interno(p_egreso uuid, p_aplicaciones jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
    SELECT v_c.total - coalesce(sum(a.valor), 0) INTO v_saldo
      FROM public.conta_egreso_aplicaciones a JOIN public.conta_egresos e ON e.id = a.egreso_id AND e.estado = 'contabilizado'
     WHERE a.compra_id = v_c.id;
    IF v_a.valor > v_saldo THEN
      RAISE EXCEPTION 'A la CP-% solo le faltan % por pagar.', lpad(v_c.numero::text, 4, '0'), public.conta_pesos(v_saldo);
    END IF;
    v_disponible := v_disponible - v_a.valor;
    IF v_disponible < 0 THEN RAISE EXCEPTION 'Se está aplicando más de lo que vale el pago.'; END IF;
    INSERT INTO public.conta_egreso_aplicaciones (egreso_id, compra_id, valor) VALUES (p_egreso, v_c.id, v_a.valor);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.conta_egreso_interno(p_tercero uuid, p_fecha date, p_cuenta uuid, p_valor numeric, p_aplicaciones jsonb, p_notas text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid := gen_random_uuid(); v_comp uuid; v_numero int; v_codigo text;
BEGIN
  IF p_fecha IS NULL THEN RAISE EXCEPTION 'Escribe la fecha del pago.'; END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN RAISE EXCEPTION 'Escribe el valor pagado.'; END IF;
  SELECT codigo INTO v_codigo FROM public.conta_cuentas WHERE id = p_cuenta;
  IF v_codigo IS NULL OR v_codigo !~ '^11' THEN RAISE EXCEPTION 'El dinero sale de efectivo o de un banco (cuentas 11).'; END IF;

  PERFORM set_config('conta.sistema', '1', true);
  INSERT INTO public.conta_comprobantes (tipo, fecha, concepto, tercero_id, origen, origen_id)
  VALUES ('CE', p_fecha, coalesce(nullif(btrim(p_notas), ''), 'Pago a proveedor'), p_tercero, 'egreso', v_id)
  RETURNING id INTO v_comp;
  PERFORM set_config('conta.sistema', '', true);
  INSERT INTO public.conta_lineas (comprobante_id, orden, cuenta_id, tercero_id, debito, credito) VALUES
    (v_comp, 1, (SELECT id FROM public.conta_cuentas WHERE codigo = '220500'), p_tercero, p_valor, 0),
    (v_comp, 2, p_cuenta, p_tercero, 0, p_valor);
  v_numero := public.conta_contabilizar_interno(v_comp);

  INSERT INTO public.conta_egresos (id, numero, fecha, tercero_id, cuenta_id, valor, notas, comprobante_id)
  VALUES (v_id, v_numero, p_fecha, p_tercero, p_cuenta, p_valor, nullif(btrim(p_notas), ''), v_comp);
  PERFORM public.conta_aplicar_egreso_interno(v_id, p_aplicaciones);
  RETURN v_id;
END $$;

-- p_datos: { tercero_id | proveedor_id, fecha, cuenta_id, valor, notas }
CREATE OR REPLACE FUNCTION public.conta_registrar_egreso(p_datos jsonb, p_aplicaciones jsonb DEFAULT '[]'::jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para registrar pagos.'; END IF;
  RETURN public.conta_egreso_interno(public.conta_tercero_compra(p_datos), (p_datos->>'fecha')::date, nullif(p_datos->>'cuenta_id', '')::uuid,
                                     round((p_datos->>'valor')::numeric, 2), p_aplicaciones, p_datos->>'notas');
END $$;

-- Aplica después un anticipo. No mueve contabilidad: la 220500 del proveedor ya tiene el pago.
CREATE OR REPLACE FUNCTION public.conta_aplicar_egreso(p_egreso uuid, p_aplicaciones jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para aplicar pagos.'; END IF;
  PERFORM public.conta_aplicar_egreso_interno(p_egreso, p_aplicaciones);
END $$;

-- 6. Registrar la compra (y su pago, si se pagó de una vez) --------------------
-- p_datos:  { tercero_id | proveedor_id, fecha, vence, factura, notas }
-- p_lineas: [{ cuenta_id, item_id, descripcion, cantidad, precio }]
-- p_pago:   null = queda debiendo · { cuenta_id, valor, fecha, notas } (sin valor = todo; sin fecha = la de la compra)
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

  CREATE TEMP TABLE IF NOT EXISTS tmp_compra (orden int, cuenta_id uuid, item_id uuid, descripcion text, cantidad numeric, precio numeric, subtotal numeric) ON COMMIT DROP;
  DELETE FROM tmp_compra WHERE true;
  INSERT INTO tmp_compra
  SELECT n, nullif(e->>'cuenta_id', '')::uuid, nullif(e->>'item_id', '')::uuid,
         coalesce(nullif(btrim(e->>'descripcion'), ''), (SELECT nombre FROM public.items WHERE id = nullif(e->>'item_id', '')::uuid), 'Genérico'),
         coalesce((e->>'cantidad')::numeric, 1), round((e->>'precio')::numeric, 2),
         round(coalesce((e->>'cantidad')::numeric, 1) * round((e->>'precio')::numeric, 2), 2)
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
  INSERT INTO public.conta_lineas (comprobante_id, orden, cuenta_id, tercero_id, detalle, debito, credito)
  SELECT v_comp, orden, cuenta_id, v_tercero, descripcion, subtotal, 0 FROM tmp_compra
  UNION ALL
  SELECT v_comp, (SELECT max(orden) + 1 FROM tmp_compra), k.id, v_tercero, NULL, 0, v_total FROM public.conta_cuentas k WHERE k.codigo = '220500';
  v_numero := public.conta_contabilizar_interno(v_comp);

  INSERT INTO public.conta_compras (id, numero, fecha, vence, tercero_id, factura, notas, total, comprobante_id)
  VALUES (v_id, v_numero, v_fecha, greatest(coalesce(nullif(p_datos->>'vence', '')::date, v_fecha), v_fecha), v_tercero, v_factura, nullif(btrim(p_datos->>'notas'), ''), v_total, v_comp);
  INSERT INTO public.conta_compra_lineas (compra_id, orden, cuenta_id, item_id, descripcion, cantidad, precio_unitario, subtotal)
  SELECT v_id, orden, cuenta_id, item_id, descripcion, cantidad, precio, subtotal FROM tmp_compra;

  IF p_pago IS NOT NULL AND jsonb_typeof(p_pago) = 'object' THEN
    v_pagado := coalesce(round((p_pago->>'valor')::numeric, 2), v_total);
    IF v_pagado > v_total THEN RAISE EXCEPTION 'El pago (%) es mayor que la compra (%).', public.conta_pesos(v_pagado), public.conta_pesos(v_total); END IF;
    v_egreso := public.conta_egreso_interno(v_tercero, coalesce(nullif(p_pago->>'fecha', '')::date, v_fecha), nullif(p_pago->>'cuenta_id', '')::uuid, v_pagado,
      jsonb_build_array(jsonb_build_object('compra_id', v_id, 'valor', v_pagado)),
      coalesce(nullif(btrim(p_pago->>'notas'), ''), 'Pago de la CP-' || lpad(v_numero::text, 4, '0')));
  END IF;
  RETURN jsonb_build_object('id', v_id, 'numero', v_numero, 'egreso_id', v_egreso);
END $$;

-- El soporte se puede poner o cambiar después: no toca el asiento
CREATE OR REPLACE FUNCTION public.conta_soporte_compra(p_compra uuid, p_path text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para adjuntar soportes.'; END IF;
  IF p_path IS NULL OR p_path NOT LIKE 'compras/' || p_compra::text || '/%' THEN RAISE EXCEPTION 'El archivo no corresponde a esta compra.'; END IF;
  UPDATE public.conta_compras SET soporte_path = p_path WHERE id = p_compra;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la compra.'; END IF;
END $$;

-- 7. Anular --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.conta_anular_egreso_interno(p_egreso uuid, p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_e public.conta_egresos;
BEGIN
  SELECT * INTO v_e FROM public.conta_egresos WHERE id = p_egreso FOR UPDATE;
  IF NOT FOUND OR v_e.estado <> 'contabilizado' THEN RAISE EXCEPTION 'El pago no existe o ya está anulado.'; END IF;
  PERFORM public.conta_anular_interno(v_e.comprobante_id, p_motivo);
  UPDATE public.conta_egresos
     SET estado = 'anulado', anulado_por = auth.uid(), anulado_at = NOW(), motivo_anulacion = btrim(p_motivo)
   WHERE id = p_egreso;
END $$;

CREATE OR REPLACE FUNCTION public.conta_anular_egreso(p_egreso uuid, p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para anular pagos.'; END IF;
  PERFORM public.conta_anular_egreso_interno(p_egreso, p_motivo);
END $$;

-- Si la compra ya se pagó: con p_anular_pagos = true se anulan también los pagos que eran solo de ella
-- (lo normal cuando se pagó al registrarla). Un pago repartido entre varias compras se anula aparte.
CREATE OR REPLACE FUNCTION public.conta_anular_compra(p_compra uuid, p_motivo text, p_anular_pagos boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_c public.conta_compras; v_e record;
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para anular compras.'; END IF;
  SELECT * INTO v_c FROM public.conta_compras WHERE id = p_compra FOR UPDATE;
  IF NOT FOUND OR v_c.estado <> 'contabilizada' THEN RAISE EXCEPTION 'La compra no existe o ya está anulada.'; END IF;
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
END $$;

-- La misma de la fase 2, que ahora tampoco deja anular por su cuenta el asiento de una compra o de un pago
CREATE OR REPLACE FUNCTION public.conta_anular(p_comprobante uuid, p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_origen text;
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para anular.'; END IF;
  SELECT origen INTO v_origen FROM public.conta_comprobantes WHERE id = p_comprobante;
  IF v_origen = 'remision' THEN RAISE EXCEPTION 'Este comprobante es de una remisión: anula la remisión y él se anula solo.'; END IF;
  IF v_origen = 'recibo' THEN RAISE EXCEPTION 'Este comprobante es de un recibo de caja: anula el recibo y él se anula solo.'; END IF;
  IF v_origen = 'compra' THEN RAISE EXCEPTION 'Este comprobante es de una compra: anula la compra y él se anula solo.'; END IF;
  IF v_origen = 'egreso' THEN RAISE EXCEPTION 'Este comprobante es de un pago a proveedor: anula el pago y él se anula solo.'; END IF;
  PERFORM public.conta_anular_interno(p_comprobante, p_motivo);
END $$;

-- Las partes internas no se pueden llamar desde la app
REVOKE ALL ON FUNCTION public.conta_tercero_de_proveedor(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.conta_tercero_compra(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.conta_aplicar_egreso_interno(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.conta_egreso_interno(uuid, date, uuid, numeric, jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.conta_anular_egreso_interno(uuid, text) FROM PUBLIC, anon, authenticated;

-- 8. Quién ve ------------------------------------------------------------------
-- Nadie escribe directo en estas tablas: solo por las funciones.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['conta_compras','conta_compra_lineas','conta_egresos','conta_egreso_aplicaciones'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %1$s_ver ON public.%1$s', t);
    EXECUTE format('CREATE POLICY %1$s_ver ON public.%1$s FOR SELECT USING (public.conta_nivel_minimo(''ve''))', t);
  END LOOP;
END $$;

-- 9. Archivos de soporte (privados, hasta 10 MB, foto o PDF) -------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('contabilidad', 'contabilidad', false, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS contabilidad_archivos_ver ON storage.objects;
CREATE POLICY contabilidad_archivos_ver ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'contabilidad' AND public.conta_nivel_minimo('ve'));
DROP POLICY IF EXISTS contabilidad_archivos_subir ON storage.objects;
CREATE POLICY contabilidad_archivos_subir ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'contabilidad' AND public.conta_nivel_minimo('registra'));
