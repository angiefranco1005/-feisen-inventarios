-- 2026-12-15 · Contabilidad, fase 1: la base contable de FC dentro del ERP.
-- Plan de cuentas por niveles, terceros, comprobantes en partida doble con consecutivo por tipo,
-- cierre de mes y balance de prueba. El plan de cuentas que se carga es el que Angie decidió
-- grupo por grupo (contabilidad/PLAN-CUENTAS-FC-REVISION.md): 22 cuentas de movimiento + sus padres.
-- Se puede correr varias veces sin dañar nada.
-- APLICADA el 15/12/2026 con OK de Angie (migraciones contabilidad_base y contabilidad_mensajes) y probada
-- con un ensayo que se deshizo: partida doble, tercero obligatorio, cuenta resumen, mes cerrado, anular,
-- consecutivo NC-0001/NC-0002 y balance de prueba por niveles. La base quedó sin comprobantes.
--
-- Permisos (módulo 'contabilidad' en rol_permisos, ADMIN siempre 'todo'):
--   've'       consulta plan, comprobantes, auxiliares y balance de prueba
--   'registra' además crea, contabiliza y anula comprobantes
--   'todo'     además modifica el plan de cuentas, los tipos de comprobante y cierra o abre meses

-- 1. Permisos ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.conta_nivel_minimo(p_nivel text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (CASE public.mi_nivel('contabilidad') WHEN 'todo' THEN 3 WHEN 'registra' THEN 2 WHEN 've' THEN 1 ELSE 0 END)
      >= (CASE p_nivel WHEN 'todo' THEN 3 WHEN 'registra' THEN 2 WHEN 've' THEN 1 ELSE 99 END)
$$;

-- 2. Plan de cuentas -----------------------------------------------------------
-- Niveles por número de dígitos: clase 1 · grupo 2 · cuenta 4 · subcuenta 6 · auxiliar 8.
-- Solo las cuentas sin hijas reciben movimientos. Los bancos son auxiliares de 8 dígitos bajo 111001.
CREATE TABLE IF NOT EXISTS public.conta_cuentas (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  codigo             TEXT NOT NULL UNIQUE CHECK (codigo ~ '^[1-9][0-9]*$' AND length(codigo) IN (1, 2, 4, 6, 8)),
  nombre             TEXT NOT NULL CHECK (btrim(nombre) <> ''),
  nivel              SMALLINT NOT NULL,                       -- lo pone el trigger según el largo del código
  padre_id           UUID REFERENCES public.conta_cuentas(id) ON DELETE RESTRICT,
  acepta_movimiento  BOOLEAN NOT NULL DEFAULT true,
  exige_tercero      BOOLEAN NOT NULL DEFAULT false,
  banco              TEXT,                                    -- solo cuentas bancarias
  tipo_cuenta_banco  TEXT CHECK (tipo_cuenta_banco IN ('corriente', 'ahorros', 'fiducia', 'otra')),
  numero_cuenta_banco TEXT,
  activa             BOOLEAN NOT NULL DEFAULT true,
  notas              TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS conta_cuentas_padre_idx ON public.conta_cuentas(padre_id);

-- 3. Terceros ------------------------------------------------------------------
-- Una sola lista para la contabilidad. Se puede ligar al proveedor, empleado o cliente del ERP.
CREATE TABLE IF NOT EXISTS public.conta_terceros (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tipo_documento   TEXT NOT NULL DEFAULT 'NIT' CHECK (tipo_documento IN ('NIT', 'CC', 'CE', 'PAS', 'TI', 'OTRO')),
  numero_documento TEXT,
  dv               TEXT,
  nombre           TEXT NOT NULL CHECK (btrim(nombre) <> ''),
  es_cliente       BOOLEAN NOT NULL DEFAULT false,
  es_proveedor     BOOLEAN NOT NULL DEFAULT false,
  es_empleado      BOOLEAN NOT NULL DEFAULT false,
  proveedor_id     UUID REFERENCES public.proveedores(id) ON DELETE SET NULL,
  empleado_id      UUID REFERENCES public.empleados(id) ON DELETE SET NULL,
  of_cliente_id    UUID REFERENCES public.of_clientes(id) ON DELETE SET NULL,
  direccion        TEXT,
  ciudad           TEXT,
  telefono         TEXT,
  email            TEXT,
  activo           BOOLEAN NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS conta_terceros_documento_uq
  ON public.conta_terceros(tipo_documento, numero_documento) WHERE numero_documento IS NOT NULL;

-- 4. Tipos de comprobante y su consecutivo -------------------------------------
CREATE TABLE IF NOT EXISTS public.conta_tipos_comprobante (
  codigo     TEXT PRIMARY KEY CHECK (codigo ~ '^[A-Z]{2,4}$'),   -- NC, AP, (RM y CP en fases 2 y 3)
  nombre     TEXT NOT NULL,
  manual     BOOLEAN NOT NULL DEFAULT true,                       -- false = solo lo crea el sistema
  siguiente  INTEGER NOT NULL DEFAULT 1 CHECK (siguiente > 0),
  activo     BOOLEAN NOT NULL DEFAULT true
);
INSERT INTO public.conta_tipos_comprobante (codigo, nombre, manual) VALUES
  ('NC', 'Nota contable', true),
  ('AP', 'Comprobante de apertura', true)
ON CONFLICT (codigo) DO NOTHING;

-- 5. Comprobantes y sus líneas -------------------------------------------------
-- borrador: se edita libre, sin número · contabilizado: recibe número y ya no se toca
-- anulado: conserva su número y sus líneas, pero no cuenta en ningún informe.
CREATE TABLE IF NOT EXISTS public.conta_comprobantes (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tipo               TEXT NOT NULL REFERENCES public.conta_tipos_comprobante(codigo),
  numero             INTEGER,                                 -- se asigna al contabilizar
  fecha              DATE NOT NULL,
  concepto           TEXT NOT NULL CHECK (btrim(concepto) <> ''),
  tercero_id         UUID REFERENCES public.conta_terceros(id),
  estado             TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador', 'contabilizado', 'anulado')),
  origen             TEXT NOT NULL DEFAULT 'manual',          -- manual · remision · compra (fases 2 y 3)
  origen_id          UUID,
  total              NUMERIC(16, 2) NOT NULL DEFAULT 0,       -- suma de débitos, al contabilizar
  creado_por         UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id),
  contabilizado_por  UUID REFERENCES public.profiles(id),
  contabilizado_at   TIMESTAMPTZ,
  anulado_por        UUID REFERENCES public.profiles(id),
  anulado_at         TIMESTAMPTZ,
  motivo_anulacion   TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tipo, numero),
  CHECK ((estado = 'borrador') = (numero IS NULL))
);
CREATE INDEX IF NOT EXISTS conta_comprobantes_fecha_idx ON public.conta_comprobantes(fecha);

CREATE TABLE IF NOT EXISTS public.conta_lineas (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  comprobante_id  UUID NOT NULL REFERENCES public.conta_comprobantes(id) ON DELETE CASCADE,
  orden           SMALLINT NOT NULL DEFAULT 0,
  cuenta_id       UUID NOT NULL REFERENCES public.conta_cuentas(id) ON DELETE RESTRICT,
  tercero_id      UUID REFERENCES public.conta_terceros(id),
  detalle         TEXT,
  debito          NUMERIC(16, 2) NOT NULL DEFAULT 0 CHECK (debito >= 0),
  credito         NUMERIC(16, 2) NOT NULL DEFAULT 0 CHECK (credito >= 0),
  CHECK ((debito > 0) <> (credito > 0))                       -- cada línea es débito o crédito, nunca las dos ni ninguna
);
CREATE INDEX IF NOT EXISTS conta_lineas_comprobante_idx ON public.conta_lineas(comprobante_id);
CREATE INDEX IF NOT EXISTS conta_lineas_cuenta_idx ON public.conta_lineas(cuenta_id);
CREATE INDEX IF NOT EXISTS conta_lineas_tercero_idx ON public.conta_lineas(tercero_id);

-- 6. Cierre de mes -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conta_periodos (
  mes         DATE PRIMARY KEY CHECK (mes = date_trunc('month', mes)::date),   -- primer día del mes
  cerrado     BOOLEAN NOT NULL DEFAULT false,
  cerrado_por UUID REFERENCES public.profiles(id),
  cerrado_at  TIMESTAMPTZ
);

CREATE OR REPLACE FUNCTION public.conta_mes_cerrado(p_fecha date)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT cerrado FROM public.conta_periodos WHERE mes = date_trunc('month', p_fecha)::date), false)
$$;

-- Pesos en formato colombiano para los mensajes: $1.234.567,50
CREATE OR REPLACE FUNCTION public.conta_pesos(p numeric)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT '$' || translate(to_char(p, 'FM999,999,999,990.00'), ',.', '.,')
$$;

-- 7. Reglas del plan de cuentas ------------------------------------------------
CREATE OR REPLACE FUNCTION public.conta_cuentas_reglas()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_padre public.conta_cuentas;
  v_largo_padre int;
BEGIN
  NEW.updated_at := NOW();
  NEW.nivel := CASE length(NEW.codigo) WHEN 1 THEN 1 WHEN 2 THEN 2 WHEN 4 THEN 3 WHEN 6 THEN 4 ELSE 5 END;

  IF TG_OP = 'UPDATE' AND NEW.codigo <> OLD.codigo THEN
    IF EXISTS (SELECT 1 FROM public.conta_lineas WHERE cuenta_id = OLD.id) THEN
      RAISE EXCEPTION 'La cuenta % ya tiene movimientos: no se le puede cambiar el código. Archívala y crea otra.', OLD.codigo;
    END IF;
    IF EXISTS (SELECT 1 FROM public.conta_cuentas WHERE padre_id = OLD.id) THEN
      RAISE EXCEPTION 'La cuenta % tiene subcuentas: no se le puede cambiar el código.', OLD.codigo;
    END IF;
  END IF;

  IF TG_OP = 'INSERT' OR NEW.codigo <> OLD.codigo THEN
    IF length(NEW.codigo) = 1 THEN
      NEW.padre_id := NULL;
    ELSE
      v_largo_padre := CASE length(NEW.codigo) WHEN 2 THEN 1 WHEN 4 THEN 2 WHEN 6 THEN 4 ELSE 6 END;
      SELECT * INTO v_padre FROM public.conta_cuentas WHERE codigo = left(NEW.codigo, v_largo_padre);
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Antes de crear la cuenta % hay que crear la cuenta %.', NEW.codigo, left(NEW.codigo, v_largo_padre);
      END IF;
      IF EXISTS (SELECT 1 FROM public.conta_lineas WHERE cuenta_id = v_padre.id) THEN
        RAISE EXCEPTION 'La cuenta % ya tiene movimientos: no puede tener subcuentas.', v_padre.codigo;
      END IF;
      NEW.padre_id := v_padre.id;
      -- una cuenta con hijas ya no recibe movimientos: suma lo de sus hijas
      UPDATE public.conta_cuentas SET acepta_movimiento = false WHERE id = v_padre.id AND acepta_movimiento;
    END IF;
  END IF;

  IF NEW.acepta_movimiento AND TG_OP = 'UPDATE'
     AND EXISTS (SELECT 1 FROM public.conta_cuentas WHERE padre_id = NEW.id) THEN
    RAISE EXCEPTION 'La cuenta % tiene subcuentas: los movimientos van en las subcuentas.', NEW.codigo;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS conta_cuentas_reglas ON public.conta_cuentas;
CREATE TRIGGER conta_cuentas_reglas BEFORE INSERT OR UPDATE ON public.conta_cuentas
  FOR EACH ROW EXECUTE FUNCTION public.conta_cuentas_reglas();

-- 8. Reglas de comprobantes y líneas -------------------------------------------
CREATE OR REPLACE FUNCTION public.conta_comprobantes_reglas()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.estado <> 'borrador' THEN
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

  -- UPDATE
  NEW.updated_at := NOW();
  -- contabilizar y anular solo pasan por conta_contabilizar() y conta_anular(), que validan
  IF NEW.estado IS DISTINCT FROM OLD.estado AND coalesce(current_setting('conta.cambio_estado', true), '') <> '1' THEN
    RAISE EXCEPTION 'El estado de un comprobante solo cambia al contabilizarlo o anularlo.';
  END IF;
  IF OLD.estado = 'anulado' THEN
    RAISE EXCEPTION 'Un comprobante anulado ya no se modifica.';
  END IF;
  IF OLD.estado = 'contabilizado' THEN
    -- lo único permitido es anularlo (conta_anular), sin tocar nada más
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
END $$;
DROP TRIGGER IF EXISTS conta_comprobantes_reglas ON public.conta_comprobantes;
CREATE TRIGGER conta_comprobantes_reglas BEFORE INSERT OR UPDATE OR DELETE ON public.conta_comprobantes
  FOR EACH ROW EXECUTE FUNCTION public.conta_comprobantes_reglas();

CREATE OR REPLACE FUNCTION public.conta_lineas_reglas()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_estado text;
  v_cuenta public.conta_cuentas;
BEGIN
  SELECT estado INTO v_estado FROM public.conta_comprobantes
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.comprobante_id ELSE NEW.comprobante_id END;
  -- v_estado NULL = el comprobante se está borrando (cascada de un borrador)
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
END $$;
DROP TRIGGER IF EXISTS conta_lineas_reglas ON public.conta_lineas;
CREATE TRIGGER conta_lineas_reglas BEFORE INSERT OR UPDATE OR DELETE ON public.conta_lineas
  FOR EACH ROW EXECUTE FUNCTION public.conta_lineas_reglas();

-- 9. Contabilizar y anular -----------------------------------------------------
-- Valida partida doble, cuentas y terceros, y le da el siguiente número del tipo (sin huecos:
-- los borradores no gastan número).
CREATE OR REPLACE FUNCTION public.conta_contabilizar(p_comprobante uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_c public.conta_comprobantes;
  v_debitos numeric; v_creditos numeric; v_lineas int;
  v_falta text;
  v_numero int;
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN
    RAISE EXCEPTION 'No tienes permiso para contabilizar.';
  END IF;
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
  RETURN v_c.tipo || '-' || lpad(v_numero::text, 4, '0');
END $$;

CREATE OR REPLACE FUNCTION public.conta_anular(p_comprobante uuid, p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.conta_nivel_minimo('registra') THEN RAISE EXCEPTION 'No tienes permiso para anular.'; END IF;
  IF coalesce(btrim(p_motivo), '') = '' THEN RAISE EXCEPTION 'Escribe por qué se anula.'; END IF;
  PERFORM set_config('conta.cambio_estado', '1', true);
  UPDATE public.conta_comprobantes
     SET estado = 'anulado', anulado_por = auth.uid(), anulado_at = NOW(), motivo_anulacion = btrim(p_motivo)
   WHERE id = p_comprobante AND estado = 'contabilizado';
  IF NOT FOUND THEN RAISE EXCEPTION 'Solo se anula un comprobante contabilizado.'; END IF;
  PERFORM set_config('conta.cambio_estado', '', true);
END $$;

-- 10. Balance de prueba --------------------------------------------------------
-- Cada cuenta suma lo de ella y lo de todas sus subcuentas (por prefijo del código).
-- Saldo = débitos − créditos. Solo cuentan los comprobantes contabilizados.
CREATE OR REPLACE FUNCTION public.conta_balance_prueba(p_desde date, p_hasta date)
RETURNS TABLE (codigo text, nombre text, nivel smallint, acepta_movimiento boolean,
               saldo_inicial numeric, debitos numeric, creditos numeric, saldo_final numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH mov AS (
    SELECT k.codigo, c.fecha, l.debito, l.credito
      FROM public.conta_lineas l
      JOIN public.conta_comprobantes c ON c.id = l.comprobante_id
      JOIN public.conta_cuentas k ON k.id = l.cuenta_id
     WHERE c.estado = 'contabilizado' AND c.fecha <= p_hasta
  )
  SELECT k.codigo, k.nombre, k.nivel, k.acepta_movimiento,
         coalesce(sum(m.debito - m.credito) FILTER (WHERE m.fecha < p_desde), 0),
         coalesce(sum(m.debito) FILTER (WHERE m.fecha >= p_desde), 0),
         coalesce(sum(m.credito) FILTER (WHERE m.fecha >= p_desde), 0),
         coalesce(sum(m.debito - m.credito), 0)
    FROM public.conta_cuentas k
    LEFT JOIN mov m ON m.codigo LIKE k.codigo || '%'
   GROUP BY k.codigo, k.nombre, k.nivel, k.acepta_movimiento
   ORDER BY k.codigo
$$;

-- 11. Seguridad (RLS) ----------------------------------------------------------
ALTER TABLE public.conta_cuentas           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conta_terceros          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conta_tipos_comprobante ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conta_comprobantes      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conta_lineas            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conta_periodos          ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['conta_cuentas','conta_terceros','conta_tipos_comprobante','conta_comprobantes','conta_lineas','conta_periodos'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %1$s_ver ON public.%1$s', t);
    EXECUTE format('CREATE POLICY %1$s_ver ON public.%1$s FOR SELECT USING (public.conta_nivel_minimo(''ve''))', t);
  END LOOP;
END $$;

-- plan de cuentas, tipos y cierres: nivel 'todo'
DROP POLICY IF EXISTS conta_cuentas_escribir ON public.conta_cuentas;
CREATE POLICY conta_cuentas_escribir ON public.conta_cuentas FOR ALL
  USING (public.conta_nivel_minimo('todo')) WITH CHECK (public.conta_nivel_minimo('todo'));
DROP POLICY IF EXISTS conta_tipos_escribir ON public.conta_tipos_comprobante;
CREATE POLICY conta_tipos_escribir ON public.conta_tipos_comprobante FOR ALL
  USING (public.conta_nivel_minimo('todo')) WITH CHECK (public.conta_nivel_minimo('todo'));
DROP POLICY IF EXISTS conta_periodos_escribir ON public.conta_periodos;
CREATE POLICY conta_periodos_escribir ON public.conta_periodos FOR ALL
  USING (public.conta_nivel_minimo('todo')) WITH CHECK (public.conta_nivel_minimo('todo'));

-- terceros, comprobantes y líneas: nivel 'registra'
DROP POLICY IF EXISTS conta_terceros_escribir ON public.conta_terceros;
CREATE POLICY conta_terceros_escribir ON public.conta_terceros FOR ALL
  USING (public.conta_nivel_minimo('registra')) WITH CHECK (public.conta_nivel_minimo('registra'));
DROP POLICY IF EXISTS conta_comprobantes_escribir ON public.conta_comprobantes;
CREATE POLICY conta_comprobantes_escribir ON public.conta_comprobantes FOR ALL
  USING (public.conta_nivel_minimo('registra')) WITH CHECK (public.conta_nivel_minimo('registra'));
DROP POLICY IF EXISTS conta_lineas_escribir ON public.conta_lineas;
CREATE POLICY conta_lineas_escribir ON public.conta_lineas FOR ALL
  USING (public.conta_nivel_minimo('registra')) WITH CHECK (public.conta_nivel_minimo('registra'));

-- 12. Plan de cuentas de FC (decidido el 15/12/2026) ---------------------------
-- Se cargan en orden de nivel para que cada una encuentre a su padre. Si ya existe, no se toca.
INSERT INTO public.conta_cuentas (codigo, nombre, exige_tercero) VALUES
  ('1', 'Activo', false),
  ('2', 'Pasivo', false),
  ('3', 'Patrimonio', false),
  ('4', 'Ingresos', false),
  ('5', 'Gastos', false),
  ('6', 'Costos de ventas', false),
  ('7', 'Costos de producción', false),
  ('9', 'Cuentas transitorias', false)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO public.conta_cuentas (codigo, nombre) VALUES
  ('11', 'Disponible'), ('13', 'Deudores'),
  ('22', 'Proveedores'),
  ('36', 'Resultados del ejercicio'), ('37', 'Resultados de ejercicios anteriores'),
  ('41', 'Operacionales'), ('42', 'No operacionales'),
  ('51', 'Operacionales de administración'), ('52', 'Operacionales de ventas'), ('53', 'No operacionales'),
  ('61', 'Costo de ventas y de prestación de servicios'),
  ('72', 'Mano de obra directa'), ('73', 'Costos indirectos'),
  ('99', 'Transitorias')
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO public.conta_cuentas (codigo, nombre) VALUES
  ('1105', 'Caja'), ('1110', 'Bancos'),
  ('1305', 'Clientes'), ('1365', 'Cuentas por cobrar a trabajadores'),
  ('2205', 'Proveedores nacionales'),
  ('3605', 'Utilidad del ejercicio'), ('3610', 'Pérdida del ejercicio'), ('3705', 'Utilidades acumuladas'),
  ('4120', 'Industrias manufactureras'), ('4255', 'Indemnizaciones'),
  ('5105', 'Gastos de personal'), ('5135', 'Servicios'), ('5195', 'Diversos'),
  ('5235', 'Servicios'), ('5255', 'Gastos de viaje'), ('5295', 'Diversos'),
  ('5395', 'Gastos diversos'),
  ('6135', 'Comercio al por mayor y al por menor'),
  ('7205', 'Mano de obra'), ('7345', 'Mantenimiento y reparaciones'), ('7370', 'Insumos de producción'),
  ('9999', 'Movimientos transitorios')
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO public.conta_cuentas (codigo, nombre, exige_tercero) VALUES
  ('110500', 'Efectivo', false),
  ('111001', 'Bancos', false),                        -- resumen: pasa a "no recibe movimientos" con su primer banco
  ('130500', 'Cuentas por Cobrar a Clientes', true),
  ('136500', 'Préstamo a trabajadores', true),
  ('220500', 'Cuentas por pagar a Proveedores', true),
  ('360500', 'Utilidad del ejercicio', false),
  ('361000', 'Pérdida del ejercicio', false),
  ('370500', 'Utilidades acumuladas', false),
  ('412000', 'Ingresos operacionales', false),
  ('425502', 'Ingresos no operacionales', false),
  ('510500', 'Sueldos', true),
  ('513505', 'Servicios Técnicos', false),
  ('519506', 'Otros gastos', false),
  ('523500', 'Transportes fletes y acarreos', false),
  ('523501', 'Publicidad propaganda y promoción', false),
  ('525500', 'Gastos de Viajes', false),
  ('529500', 'Comisiones', false),
  ('539500', 'Ajuste al peso', false),
  ('613500', 'Materia prima', false),
  ('720511', 'Dotación y suministro a trabajadores', false),
  ('734500', 'Mantenimiento de Equipos', false),
  ('737001', 'Insumos de producción', false),
  ('999997', 'Movimientos transitorios Feisen', false)
ON CONFLICT (codigo) DO NOTHING;

-- 111001 Bancos no recibe movimientos aunque todavía no tenga bancos debajo
UPDATE public.conta_cuentas SET acepta_movimiento = false, notas = 'Cuenta resumen: cada cuenta bancaria es una subcuenta 111001xx'
 WHERE codigo = '111001' AND acepta_movimiento;
