-- Contabilidad de FC, fase 2: lista de precios → cotización → remisión (se contabiliza sola) → recibo de caja.
-- Decidido con Angie el 15/12/2026:
--   · los productos son los que ya están en el ERP (of_productos); el precio sale de la lista de ventas
--   · la lista tiene 4 niveles y ventas escoge el nivel en cada cotización
--   · una máquina se cotiza como producto + motor (precio = estructura + motor), igual que en la OF
--   · la remisión NO depende de la OF (siguen unidas solo por el número de cotización)
--   · la remisión no descuenta inventario ni registra costo: Débito 130500 (cliente) · Crédito 412000
--   · los recibos de caja entran en esta fase: Débito banco o efectivo · Crédito 130500 (cliente)
-- Se puede correr más de una vez. Requiere 2026-12-15_contabilidad_base.sql.
--
-- Permisos (módulo nuevo 'cotizaciones'; ADMIN siempre 'todo'):
--   've' consulta · 'registra' clientes, cotizaciones y remisiones · 'todo' además lista de precios y anular remisiones
-- Los recibos de caja son de contabilidad (nivel 'registra' del módulo 'contabilidad').

-- 1. Permisos ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ventas_nivel_minimo(p_nivel text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (CASE public.mi_nivel('cotizaciones') WHEN 'todo' THEN 3 WHEN 'registra' THEN 2 WHEN 've' THEN 1 ELSE 0 END)
      >= (CASE p_nivel WHEN 'todo' THEN 3 WHEN 'registra' THEN 2 WHEN 've' THEN 1 ELSE 99 END)
$$;

-- 2. Lista de precios ----------------------------------------------------------
-- Precio vacío (NULL) = ese nivel no tiene precio; ventas lo escribe a mano en la cotización.
CREATE TABLE IF NOT EXISTS public.ventas_precios (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tipo            TEXT NOT NULL DEFAULT 'producto' CHECK (tipo IN ('producto', 'motor')),
  codigo          TEXT,
  sku             TEXT,
  categoria       TEXT,
  descripcion     TEXT NOT NULL CHECK (btrim(descripcion) <> ''),
  of_producto_id  UUID REFERENCES public.of_productos(id) ON DELETE SET NULL,   -- NULL = falta unirlo a un producto del ERP
  precio_1        NUMERIC(14, 2) CHECK (precio_1 > 0),    -- mínimos
  precio_2        NUMERIC(14, 2) CHECK (precio_2 > 0),    -- mayoristas
  precio_3        NUMERIC(14, 2) CHECK (precio_3 > 0),    -- intermedio
  precio_4        NUMERIC(14, 2) CHECK (precio_4 > 0),    -- final
  no_operacional  BOOLEAN NOT NULL DEFAULT false,         -- true = va a 425502 (chatarra, viruta) y no a 412000
  activo          BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ventas_precios_producto_uq
  ON public.ventas_precios(of_producto_id) WHERE of_producto_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.ventas_precios_historial (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  precio_id  UUID NOT NULL REFERENCES public.ventas_precios(id) ON DELETE CASCADE,
  nivel      SMALLINT NOT NULL,
  anterior   NUMERIC(14, 2),
  nuevo      NUMERIC(14, 2),
  usuario_id UUID DEFAULT auth.uid() REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ventas_precios_historial_idx ON public.ventas_precios_historial(precio_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.ventas_precios_cambio()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.updated_at := NOW();
  INSERT INTO public.ventas_precios_historial (precio_id, nivel, anterior, nuevo)
  SELECT NEW.id, v.nivel, v.anterior, v.nuevo
    FROM (VALUES (1, OLD.precio_1, NEW.precio_1), (2, OLD.precio_2, NEW.precio_2),
                 (3, OLD.precio_3, NEW.precio_3), (4, OLD.precio_4, NEW.precio_4)) v(nivel, anterior, nuevo)
   WHERE v.anterior IS DISTINCT FROM v.nuevo;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ventas_precios_cambio ON public.ventas_precios;
CREATE TRIGGER ventas_precios_cambio BEFORE UPDATE ON public.ventas_precios
  FOR EACH ROW EXECUTE FUNCTION public.ventas_precios_cambio();

-- 3. Cotizaciones --------------------------------------------------------------
-- abierta: se edita · aprobada: congelada, se puede remisionar · perdida
CREATE SEQUENCE IF NOT EXISTS public.ventas_cotizaciones_numero_seq;
CREATE TABLE IF NOT EXISTS public.ventas_cotizaciones (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  numero       INTEGER NOT NULL UNIQUE DEFAULT nextval('public.ventas_cotizaciones_numero_seq'),   -- se muestra CT-0001
  fecha        DATE NOT NULL,
  valida_hasta DATE,
  tercero_id   UUID NOT NULL REFERENCES public.conta_terceros(id),
  nivel_precio SMALLINT NOT NULL CHECK (nivel_precio BETWEEN 1 AND 4),
  estado       TEXT NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta', 'aprobada', 'perdida')),
  notas        TEXT,
  total        NUMERIC(16, 2) NOT NULL DEFAULT 0,          -- lo calcula la base
  creado_por   UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id),
  aprobada_por UUID REFERENCES public.profiles(id),
  aprobada_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER SEQUENCE public.ventas_cotizaciones_numero_seq OWNED BY public.ventas_cotizaciones.numero;

CREATE TABLE IF NOT EXISTS public.ventas_cotizacion_lineas (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  cotizacion_id   UUID NOT NULL REFERENCES public.ventas_cotizaciones(id) ON DELETE CASCADE,
  orden           SMALLINT NOT NULL DEFAULT 0,
  of_producto_id  UUID NOT NULL REFERENCES public.of_productos(id),
  motor_id        UUID REFERENCES public.ventas_precios(id),
  descripcion     TEXT NOT NULL CHECK (btrim(descripcion) <> ''),
  cantidad        NUMERIC(12, 2) NOT NULL CHECK (cantidad > 0),
  precio_lista    NUMERIC(14, 2),                           -- lo que decía la lista ese día (NULL = no tenía)
  precio_unitario NUMERIC(14, 2) NOT NULL CHECK (precio_unitario >= 0),
  descuento       NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (descuento >= 0 AND descuento < 100),
  no_operacional  BOOLEAN NOT NULL DEFAULT false,
  subtotal        NUMERIC(16, 2) GENERATED ALWAYS AS (round(cantidad * precio_unitario * (1 - descuento / 100), 2)) STORED
);
CREATE INDEX IF NOT EXISTS ventas_cotizacion_lineas_idx ON public.ventas_cotizacion_lineas(cotizacion_id);

-- 4. Remisiones ----------------------------------------------------------------
-- Nacen contabilizadas (ventas_remisionar) y solo se anulan (ventas_anular_remision). Una cotización
-- puede tener varias: cada línea guarda cuánto se despachó.
CREATE TABLE IF NOT EXISTS public.ventas_remisiones (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  numero           INTEGER NOT NULL UNIQUE,                  -- el mismo del comprobante RM
  fecha            DATE NOT NULL,
  vence            DATE NOT NULL,
  tercero_id       UUID NOT NULL REFERENCES public.conta_terceros(id),
  cotizacion_id    UUID NOT NULL REFERENCES public.ventas_cotizaciones(id),
  comprobante_id   UUID NOT NULL UNIQUE REFERENCES public.conta_comprobantes(id),
  estado           TEXT NOT NULL DEFAULT 'contabilizada' CHECK (estado IN ('contabilizada', 'anulada')),
  notas            TEXT,
  total            NUMERIC(16, 2) NOT NULL CHECK (total > 0),
  creado_por       UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id),
  anulada_por      UUID REFERENCES public.profiles(id),
  anulada_at       TIMESTAMPTZ,
  motivo_anulacion TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (vence >= fecha)
);
CREATE INDEX IF NOT EXISTS ventas_remisiones_tercero_idx ON public.ventas_remisiones(tercero_id);
CREATE INDEX IF NOT EXISTS ventas_remisiones_cotizacion_idx ON public.ventas_remisiones(cotizacion_id);

CREATE TABLE IF NOT EXISTS public.ventas_remision_lineas (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  remision_id         UUID NOT NULL REFERENCES public.ventas_remisiones(id) ON DELETE CASCADE,
  cotizacion_linea_id UUID REFERENCES public.ventas_cotizacion_lineas(id) ON DELETE SET NULL,
  orden               SMALLINT NOT NULL DEFAULT 0,
  descripcion         TEXT NOT NULL,
  cantidad            NUMERIC(12, 2) NOT NULL CHECK (cantidad > 0),
  precio_unitario     NUMERIC(14, 2) NOT NULL,
  descuento           NUMERIC(5, 2) NOT NULL DEFAULT 0,
  no_operacional      BOOLEAN NOT NULL DEFAULT false,
  subtotal            NUMERIC(16, 2) NOT NULL
);
CREATE INDEX IF NOT EXISTS ventas_remision_lineas_idx ON public.ventas_remision_lineas(remision_id);
CREATE INDEX IF NOT EXISTS ventas_remision_lineas_cot_idx ON public.ventas_remision_lineas(cotizacion_linea_id);

-- 5. Recibos de caja -----------------------------------------------------------
-- Lo que no se aplica a una remisión queda como saldo a favor del cliente y se aplica después.
CREATE TABLE IF NOT EXISTS public.ventas_recibos (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  numero           INTEGER NOT NULL UNIQUE,                  -- el mismo del comprobante RC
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
CREATE INDEX IF NOT EXISTS ventas_recibos_tercero_idx ON public.ventas_recibos(tercero_id);

CREATE TABLE IF NOT EXISTS public.ventas_recibo_aplicaciones (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  recibo_id   UUID NOT NULL REFERENCES public.ventas_recibos(id) ON DELETE CASCADE,
  remision_id UUID NOT NULL REFERENCES public.ventas_remisiones(id),
  valor       NUMERIC(16, 2) NOT NULL CHECK (valor > 0),
  creado_por  UUID DEFAULT auth.uid() REFERENCES public.profiles(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ventas_recibo_aplicaciones_recibo_idx ON public.ventas_recibo_aplicaciones(recibo_id);
CREATE INDEX IF NOT EXISTS ventas_recibo_aplicaciones_remision_idx ON public.ventas_recibo_aplicaciones(remision_id);

INSERT INTO public.conta_tipos_comprobante (codigo, nombre, manual) VALUES
  ('RM', 'Remisión', false),
  ('RC', 'Recibo de caja', false)
ON CONFLICT (codigo) DO NOTHING;

-- 6. Saldos (respetan los permisos de quien consulta) --------------------------
CREATE OR REPLACE VIEW public.ventas_cartera WITH (security_invoker = true) AS
  SELECT r.id, r.numero, r.fecha, r.vence, r.tercero_id, r.cotizacion_id, r.total,
         coalesce(a.abonado, 0) AS abonado, r.total - coalesce(a.abonado, 0) AS saldo
    FROM public.ventas_remisiones r
    LEFT JOIN (SELECT ap.remision_id, sum(ap.valor) AS abonado
                 FROM public.ventas_recibo_aplicaciones ap
                 JOIN public.ventas_recibos rc ON rc.id = ap.recibo_id AND rc.estado = 'contabilizado'
                GROUP BY ap.remision_id) a ON a.remision_id = r.id
   WHERE r.estado = 'contabilizada';

CREATE OR REPLACE VIEW public.ventas_saldos_a_favor WITH (security_invoker = true) AS
  SELECT rc.id, rc.numero, rc.fecha, rc.tercero_id, rc.valor, rc.valor - coalesce(sum(ap.valor), 0) AS disponible
    FROM public.ventas_recibos rc
    LEFT JOIN public.ventas_recibo_aplicaciones ap ON ap.recibo_id = rc.id
   WHERE rc.estado = 'contabilizado'
   GROUP BY rc.id
  HAVING rc.valor - coalesce(sum(ap.valor), 0) > 0;

-- 7. Reglas de la cotización ---------------------------------------------------
CREATE OR REPLACE FUNCTION public.ventas_cotizaciones_reglas()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.estado := 'abierta'; NEW.total := 0; NEW.aprobada_por := NULL; NEW.aprobada_at := NULL;
    RETURN NEW;
  END IF;

  IF (NEW.numero, NEW.creado_por, NEW.created_at) IS DISTINCT FROM (OLD.numero, OLD.creado_por, OLD.created_at) THEN
    RAISE EXCEPTION 'El número y el autor de la cotización no se cambian.';
  END IF;
  IF OLD.estado <> 'abierta'
     AND (NEW.fecha, NEW.valida_hasta, NEW.tercero_id, NEW.nivel_precio, NEW.notas)
         IS DISTINCT FROM (OLD.fecha, OLD.valida_hasta, OLD.tercero_id, OLD.nivel_precio, OLD.notas) THEN
    RAISE EXCEPTION 'La cotización CT-% está %: vuelve a abrirla para cambiarla.', lpad(OLD.numero::text, 4, '0'), OLD.estado;
  END IF;

  SELECT coalesce(sum(subtotal), 0) INTO NEW.total FROM public.ventas_cotizacion_lineas WHERE cotizacion_id = NEW.id;
  NEW.updated_at := NOW();
  NEW.aprobada_por := OLD.aprobada_por; NEW.aprobada_at := OLD.aprobada_at;

  IF NEW.estado IS DISTINCT FROM OLD.estado THEN
    IF OLD.estado = 'aprobada' THEN
      IF EXISTS (SELECT 1 FROM public.ventas_remisiones WHERE cotizacion_id = NEW.id AND estado = 'contabilizada') THEN
        RAISE EXCEPTION 'La cotización ya tiene remisiones: no se puede volver a abrir ni marcar como perdida.';
      END IF;
      NEW.aprobada_por := NULL; NEW.aprobada_at := NULL;
    END IF;
    IF NEW.estado = 'aprobada' THEN
      IF NEW.total <= 0 THEN RAISE EXCEPTION 'La cotización no tiene valor: agrega productos con precio antes de aprobarla.'; END IF;
      NEW.aprobada_por := auth.uid(); NEW.aprobada_at := NOW();
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ventas_cotizaciones_reglas ON public.ventas_cotizaciones;
CREATE TRIGGER ventas_cotizaciones_reglas BEFORE INSERT OR UPDATE ON public.ventas_cotizaciones
  FOR EACH ROW EXECUTE FUNCTION public.ventas_cotizaciones_reglas();

CREATE OR REPLACE FUNCTION public.ventas_cotizacion_lineas_reglas()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_estado text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.cotizacion_id <> OLD.cotizacion_id THEN
    RAISE EXCEPTION 'Una línea no se pasa de una cotización a otra.';
  END IF;
  SELECT estado INTO v_estado FROM public.ventas_cotizaciones
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.cotizacion_id ELSE NEW.cotizacion_id END FOR UPDATE;
  IF v_estado IS NOT NULL AND v_estado <> 'abierta' THEN
    RAISE EXCEPTION 'La cotización está %: vuelve a abrirla para cambiar sus productos.', v_estado;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ventas_cotizacion_lineas_reglas ON public.ventas_cotizacion_lineas;
CREATE TRIGGER ventas_cotizacion_lineas_reglas BEFORE INSERT OR UPDATE OR DELETE ON public.ventas_cotizacion_lineas
  FOR EACH ROW EXECUTE FUNCTION public.ventas_cotizacion_lineas_reglas();

-- Guarda encabezado y líneas de una vez: o queda todo o no queda nada. p_id NULL = cotización nueva.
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
         (cotizacion_id, orden, of_producto_id, motor_id, descripcion, cantidad, precio_lista, precio_unitario, descuento, no_operacional)
  SELECT v_id, t.n, (t.l->>'of_producto_id')::uuid, nullif(t.l->>'motor_id', '')::uuid, t.l->>'descripcion',
         (t.l->>'cantidad')::numeric, nullif(t.l->>'precio_lista', '')::numeric, (t.l->>'precio_unitario')::numeric,
         coalesce(nullif(t.l->>'descuento', '')::numeric, 0), coalesce((t.l->>'no_operacional')::boolean, false)
    FROM jsonb_array_elements(coalesce(p_lineas, '[]'::jsonb)) WITH ORDINALITY t(l, n);

  UPDATE public.ventas_cotizaciones SET updated_at = NOW() WHERE id = v_id;   -- el trigger recalcula el total
  RETURN v_id;
END $$;

-- 8. Contabilidad: parte interna que comparten notas, remisiones y recibos -----
-- Igual que conta_contabilizar/conta_anular de la fase 1, pero sin revisar permiso: solo la llaman otras
-- funciones de la base, que ya lo revisaron (no se puede llamar desde la app).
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

CREATE OR REPLACE FUNCTION public.conta_anular_interno(p_comprobante uuid, p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(btrim(p_motivo), '') = '' THEN RAISE EXCEPTION 'Escribe por qué se anula.'; END IF;
  PERFORM set_config('conta.cambio_estado', '1', true);
  UPDATE public.conta_comprobantes
     SET estado = 'anulado', anulado_por = auth.uid(), anulado_at = NOW(), motivo_anulacion = btrim(p_motivo)
   WHERE id = p_comprobante AND estado = 'contabilizado';
  IF NOT FOUND THEN RAISE EXCEPTION 'Solo se anula un comprobante contabilizado.'; END IF;
  PERFORM set_config('conta.cambio_estado', '', true);
END $$;

CREATE OR REPLACE FUNCTION public.conta_contabilizar(p_comprobante uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_numero int; v_tipo text;
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para contabilizar.'; END IF;
  v_numero := public.conta_contabilizar_interno(p_comprobante);
  SELECT tipo INTO v_tipo FROM public.conta_comprobantes WHERE id = p_comprobante;
  RETURN v_tipo || '-' || lpad(v_numero::text, 4, '0');
END $$;

CREATE OR REPLACE FUNCTION public.conta_anular(p_comprobante uuid, p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_origen text;
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para anular.'; END IF;
  SELECT origen INTO v_origen FROM public.conta_comprobantes WHERE id = p_comprobante;
  IF v_origen = 'remision' THEN RAISE EXCEPTION 'Este comprobante es de una remisión: anula la remisión y él se anula solo.'; END IF;
  IF v_origen = 'recibo' THEN RAISE EXCEPTION 'Este comprobante es de un recibo de caja: anula el recibo y él se anula solo.'; END IF;
  PERFORM public.conta_anular_interno(p_comprobante, p_motivo);
END $$;

-- Los comprobantes RM y RC solo los crea el sistema: nadie los hace ni los convierte a mano.
CREATE OR REPLACE FUNCTION public.conta_comprobantes_solo_sistema()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('conta.sistema', true), '') = '1' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND (NEW.tipo, NEW.origen, NEW.origen_id) IS NOT DISTINCT FROM (OLD.tipo, OLD.origen, OLD.origen_id) THEN
    RETURN NEW;
  END IF;
  IF NEW.origen <> 'manual' OR NEW.origen_id IS NOT NULL
     OR NOT (SELECT manual FROM public.conta_tipos_comprobante WHERE codigo = NEW.tipo) THEN
    RAISE EXCEPTION 'Los comprobantes % los crea el sistema, no se hacen a mano.', NEW.tipo;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS conta_comprobantes_solo_sistema ON public.conta_comprobantes;
CREATE TRIGGER conta_comprobantes_solo_sistema BEFORE INSERT OR UPDATE ON public.conta_comprobantes
  FOR EACH ROW EXECUTE FUNCTION public.conta_comprobantes_solo_sistema();

-- 9. Remisionar ----------------------------------------------------------------
-- p_lineas: [{"linea_id": "...", "cantidad": 2}] = lo que se despacha de cada línea de la cotización.
CREATE OR REPLACE FUNCTION public.ventas_remisionar(p_cotizacion uuid, p_fecha date, p_vence date, p_lineas jsonb, p_notas text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cot public.ventas_cotizaciones;
  v_rem uuid := uuid_generate_v4();
  v_comp uuid;
  v_numero int;
  v_total numeric; v_operacional numeric; v_no_operacional numeric;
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

  SELECT sum(s), coalesce(sum(s) FILTER (WHERE NOT no_op), 0), coalesce(sum(s) FILTER (WHERE no_op), 0)
    INTO v_total, v_operacional, v_no_operacional
    FROM (SELECT round(d.cantidad * l.precio_unitario * (1 - l.descuento / 100), 2) s, l.no_operacional no_op
            FROM tmp_despacho d JOIN public.ventas_cotizacion_lineas l ON l.id = d.linea_id) x;
  IF v_total <= 0 THEN RAISE EXCEPTION 'La remisión no tiene valor.'; END IF;

  PERFORM set_config('conta.sistema', '1', true);
  INSERT INTO public.conta_comprobantes (tipo, fecha, concepto, tercero_id, origen, origen_id)
  VALUES ('RM', p_fecha, 'Remisión de la cotización CT-' || lpad(v_cot.numero::text, 4, '0'), v_cot.tercero_id, 'remision', v_rem)
  RETURNING id INTO v_comp;
  PERFORM set_config('conta.sistema', '', true);

  INSERT INTO public.conta_lineas (comprobante_id, orden, cuenta_id, tercero_id, debito, credito)
  SELECT v_comp, x.orden, k.id, v_cot.tercero_id, x.debito, x.credito
    FROM (VALUES (1, '130500', v_total, 0::numeric), (2, '412000', 0::numeric, v_operacional), (3, '425502', 0::numeric, v_no_operacional))
         x(orden, codigo, debito, credito)
    JOIN public.conta_cuentas k ON k.codigo = x.codigo
   WHERE x.debito + x.credito > 0;
  v_numero := public.conta_contabilizar_interno(v_comp);

  INSERT INTO public.ventas_remisiones (id, numero, fecha, vence, tercero_id, cotizacion_id, comprobante_id, notas, total)
  VALUES (v_rem, v_numero, p_fecha, coalesce(p_vence, p_fecha), v_cot.tercero_id, p_cotizacion, v_comp, nullif(btrim(p_notas), ''), v_total);
  INSERT INTO public.ventas_remision_lineas
         (remision_id, cotizacion_linea_id, orden, descripcion, cantidad, precio_unitario, descuento, no_operacional, subtotal)
  SELECT v_rem, l.id, l.orden, l.descripcion, d.cantidad, l.precio_unitario, l.descuento, l.no_operacional,
         round(d.cantidad * l.precio_unitario * (1 - l.descuento / 100), 2)
    FROM tmp_despacho d JOIN public.ventas_cotizacion_lineas l ON l.id = d.linea_id;
  RETURN v_rem;
END $$;

CREATE OR REPLACE FUNCTION public.ventas_anular_remision(p_remision uuid, p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_r public.ventas_remisiones;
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
  PERFORM public.conta_anular_interno(v_r.comprobante_id, p_motivo);
  UPDATE public.ventas_remisiones
     SET estado = 'anulada', anulada_por = auth.uid(), anulada_at = NOW(), motivo_anulacion = btrim(p_motivo)
   WHERE id = p_remision;
END $$;

-- 10. Recibos de caja ----------------------------------------------------------
-- p_aplicaciones: [{"remision_id": "...", "valor": 100000}]
CREATE OR REPLACE FUNCTION public.ventas_aplicar_interno(p_recibo uuid, p_aplicaciones jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
    SELECT v_rem.total - coalesce(sum(a.valor), 0) INTO v_saldo
      FROM public.ventas_recibo_aplicaciones a JOIN public.ventas_recibos rc ON rc.id = a.recibo_id AND rc.estado = 'contabilizado'
     WHERE a.remision_id = v_rem.id;
    IF v_a.valor > v_saldo THEN
      RAISE EXCEPTION 'A la RM-% solo le faltan % por pagar.', lpad(v_rem.numero::text, 4, '0'), public.conta_pesos(v_saldo);
    END IF;
    v_disponible := v_disponible - v_a.valor;
    IF v_disponible < 0 THEN RAISE EXCEPTION 'Se está aplicando más de lo que vale el recibo.'; END IF;
    INSERT INTO public.ventas_recibo_aplicaciones (recibo_id, remision_id, valor) VALUES (p_recibo, v_rem.id, v_a.valor);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.ventas_registrar_recibo(p_tercero uuid, p_fecha date, p_cuenta uuid, p_valor numeric, p_aplicaciones jsonb, p_notas text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid := uuid_generate_v4(); v_comp uuid; v_numero int; v_codigo text;
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para hacer recibos de caja.'; END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN RAISE EXCEPTION 'Escribe el valor recibido.'; END IF;
  SELECT codigo INTO v_codigo FROM public.conta_cuentas WHERE id = p_cuenta;
  IF v_codigo IS NULL OR v_codigo !~ '^11' THEN RAISE EXCEPTION 'El dinero entra a efectivo o a un banco (cuentas 11).'; END IF;

  PERFORM set_config('conta.sistema', '1', true);
  INSERT INTO public.conta_comprobantes (tipo, fecha, concepto, tercero_id, origen, origen_id)
  VALUES ('RC', p_fecha, coalesce(nullif(btrim(p_notas), ''), 'Pago de cliente'), p_tercero, 'recibo', v_id)
  RETURNING id INTO v_comp;
  PERFORM set_config('conta.sistema', '', true);
  INSERT INTO public.conta_lineas (comprobante_id, orden, cuenta_id, tercero_id, debito, credito) VALUES
    (v_comp, 1, p_cuenta, p_tercero, p_valor, 0),
    (v_comp, 2, (SELECT id FROM public.conta_cuentas WHERE codigo = '130500'), p_tercero, 0, p_valor);
  v_numero := public.conta_contabilizar_interno(v_comp);

  INSERT INTO public.ventas_recibos (id, numero, fecha, tercero_id, cuenta_id, valor, notas, comprobante_id)
  VALUES (v_id, v_numero, p_fecha, p_tercero, p_cuenta, p_valor, nullif(btrim(p_notas), ''), v_comp);
  PERFORM public.ventas_aplicar_interno(v_id, p_aplicaciones);
  RETURN v_id;
END $$;

-- Aplica después un saldo a favor. No mueve contabilidad: la 130500 del cliente ya tiene el abono.
CREATE OR REPLACE FUNCTION public.ventas_aplicar_recibo(p_recibo uuid, p_aplicaciones jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para aplicar pagos.'; END IF;
  PERFORM public.ventas_aplicar_interno(p_recibo, p_aplicaciones);
END $$;

CREATE OR REPLACE FUNCTION public.ventas_anular_recibo(p_recibo uuid, p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_rc public.ventas_recibos;
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para anular recibos.'; END IF;
  SELECT * INTO v_rc FROM public.ventas_recibos WHERE id = p_recibo FOR UPDATE;
  IF NOT FOUND OR v_rc.estado <> 'contabilizado' THEN RAISE EXCEPTION 'El recibo no existe o ya está anulado.'; END IF;
  PERFORM public.conta_anular_interno(v_rc.comprobante_id, p_motivo);
  UPDATE public.ventas_recibos
     SET estado = 'anulado', anulado_por = auth.uid(), anulado_at = NOW(), motivo_anulacion = btrim(p_motivo)
   WHERE id = p_recibo;
END $$;

-- Las partes internas no se pueden llamar desde la app
REVOKE ALL ON FUNCTION public.conta_contabilizar_interno(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.conta_anular_interno(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ventas_aplicar_interno(uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- 11. Quién ve y quién escribe -------------------------------------------------
-- Remisiones, recibos, aplicaciones e historial no tienen permiso de escritura directa: solo por las funciones.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ventas_precios','ventas_precios_historial','ventas_cotizaciones','ventas_cotizacion_lineas',
                           'ventas_remisiones','ventas_remision_lineas','ventas_recibos','ventas_recibo_aplicaciones'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %1$s_ver ON public.%1$s', t);
    EXECUTE format('CREATE POLICY %1$s_ver ON public.%1$s FOR SELECT USING (public.ventas_nivel_minimo(''ve'') OR public.conta_nivel_minimo(''ve''))', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS ventas_precios_escribir ON public.ventas_precios;
CREATE POLICY ventas_precios_escribir ON public.ventas_precios FOR ALL
  USING (public.ventas_nivel_minimo('todo')) WITH CHECK (public.ventas_nivel_minimo('todo'));

DROP POLICY IF EXISTS ventas_cotizaciones_crear ON public.ventas_cotizaciones;
CREATE POLICY ventas_cotizaciones_crear ON public.ventas_cotizaciones FOR INSERT
  WITH CHECK (public.ventas_nivel_minimo('registra') AND creado_por = auth.uid());
DROP POLICY IF EXISTS ventas_cotizaciones_cambiar ON public.ventas_cotizaciones;
CREATE POLICY ventas_cotizaciones_cambiar ON public.ventas_cotizaciones FOR UPDATE
  USING (public.ventas_nivel_minimo('registra')) WITH CHECK (public.ventas_nivel_minimo('registra'));
DROP POLICY IF EXISTS ventas_cotizacion_lineas_escribir ON public.ventas_cotizacion_lineas;
CREATE POLICY ventas_cotizacion_lineas_escribir ON public.ventas_cotizacion_lineas FOR ALL
  USING (public.ventas_nivel_minimo('registra')) WITH CHECK (public.ventas_nivel_minimo('registra'));

-- Ventas ve, crea y corrige clientes; no ve proveedores ni trabajadores de Contabilidad
DROP POLICY IF EXISTS conta_terceros_ventas_ver ON public.conta_terceros;
CREATE POLICY conta_terceros_ventas_ver ON public.conta_terceros FOR SELECT
  USING (es_cliente AND public.ventas_nivel_minimo('ve'));
DROP POLICY IF EXISTS conta_terceros_ventas_crear ON public.conta_terceros;
CREATE POLICY conta_terceros_ventas_crear ON public.conta_terceros FOR INSERT
  WITH CHECK (es_cliente AND NOT es_proveedor AND NOT es_empleado AND public.ventas_nivel_minimo('registra'));
DROP POLICY IF EXISTS conta_terceros_ventas_cambiar ON public.conta_terceros;
CREATE POLICY conta_terceros_ventas_cambiar ON public.conta_terceros FOR UPDATE
  USING (es_cliente AND NOT es_proveedor AND NOT es_empleado AND public.ventas_nivel_minimo('registra'))
  WITH CHECK (es_cliente AND NOT es_proveedor AND NOT es_empleado AND public.ventas_nivel_minimo('registra'));
