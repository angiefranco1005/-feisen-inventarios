-- ============================================================
-- Reuniones de jefes: acta, aprobación y tareas (pedido de Angie, 2026-12-15)
-- Re-ejecutable. Solo crea tablas y funciones nuevas: no cambia ningún dato existente.
-- ============================================================
-- Por ahora SOLO Angie entra (ni siquiera otro ADMIN): lo decide reuniones_puede_ver().
-- Mientras los jefes no tengan acceso, ella anota la respuesta de cada uno.
-- Para abrirlo después: políticas para asistentes (profile_id = auth.uid()) y quitar soloAdmin/soloUsuario en modulos.js.
--
-- Reglas que cuida la base:
--   · El acta solo se edita en borrador. Para corregirla se reabre: sube la versión y se vuelve a aprobar.
--   · El estado solo cambia con reunion_accion(id, 'enviar' | 'cerrar' | 'reabrir').
--   · Al cerrar (o reabrir) queda una copia fija del acta: lo que pase después con las tareas no la cambia.

CREATE OR REPLACE FUNCTION public.reuniones_puede_ver()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(auth.uid() = 'ef361cdc-5333-4e22-a93e-89d50d2a2e1e'::uuid AND public.get_my_rol() = 'ADMIN', false);
$$;

-- 1. Tablas ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reuniones (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero      text NOT NULL UNIQUE,                 -- RJ-0001
  titulo      text NOT NULL,
  fecha       date NOT NULL,
  hora        time,
  lugar       text,
  notas       text,                                 -- apuntes o transcripción; no sale en el acta
  resumen     text,
  decisiones  text,                                 -- una por renglón
  abiertos    text,                                 -- temas sin resolver, uno por renglón
  estado      text NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador', 'en_aprobacion', 'cerrada')),
  version     int  NOT NULL DEFAULT 1,
  enviada_at  timestamptz,
  cerrada_at  timestamptz,
  acta_final  jsonb,                                -- copia fija al cerrar
  versiones   jsonb NOT NULL DEFAULT '[]'::jsonb,   -- copias de las versiones anteriores
  creado_por  uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reuniones_fecha_idx ON public.reuniones(fecha DESC);

CREATE TABLE IF NOT EXISTS public.reunion_asistentes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reunion_id     uuid NOT NULL REFERENCES public.reuniones(id) ON DELETE CASCADE,
  profile_id     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,   -- NULL = invitado sin usuario
  nombre         text NOT NULL,
  cargo          text,
  asistio        boolean NOT NULL DEFAULT true,     -- quien no asistió no tiene que aprobar
  respuesta      text NOT NULL DEFAULT 'pendiente' CHECK (respuesta IN ('pendiente', 'aprobada', 'ajuste', 'sin_respuesta')),
  comentario     text,
  respondido_at  timestamptz,
  registrado_por uuid REFERENCES public.profiles(id) ON DELETE SET NULL,   -- quién anotó la respuesta
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reunion_id, profile_id)
);

CREATE TABLE IF NOT EXISTS public.reunion_tareas (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reunion_id     uuid NOT NULL REFERENCES public.reuniones(id) ON DELETE CASCADE,
  titulo         text NOT NULL,
  resultado      text,                              -- qué se entrega
  responsable_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  responsable    text,                              -- nombre, también para quien no tiene usuario
  vence          date,
  vence_inicial  date,                              -- la fecha que se acordó en la reunión
  estado         text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'en_curso', 'hecha', 'cancelada')),
  avance         text,
  hecha_el       date,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reunion_tareas_reunion_idx ON public.reunion_tareas(reunion_id);
CREATE INDEX IF NOT EXISTS reunion_tareas_abiertas_idx ON public.reunion_tareas(vence) WHERE estado IN ('pendiente', 'en_curso');

-- 2. Acceso ---------------------------------------------------------------
ALTER TABLE public.reuniones          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reunion_asistentes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reunion_tareas     ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS reuniones_acceso ON public.reuniones;
CREATE POLICY reuniones_acceso ON public.reuniones FOR ALL
  USING (public.reuniones_puede_ver()) WITH CHECK (public.reuniones_puede_ver());
DROP POLICY IF EXISTS reunion_asistentes_acceso ON public.reunion_asistentes;
CREATE POLICY reunion_asistentes_acceso ON public.reunion_asistentes FOR ALL
  USING (public.reuniones_puede_ver()) WITH CHECK (public.reuniones_puede_ver());
DROP POLICY IF EXISTS reunion_tareas_acceso ON public.reunion_tareas;
CREATE POLICY reunion_tareas_acceso ON public.reunion_tareas FOR ALL
  USING (public.reuniones_puede_ver()) WITH CHECK (public.reuniones_puede_ver());

-- 3. Candados -------------------------------------------------------------
-- reunion_accion marca la transacción con 'reuniones.accion' para poder cambiar el estado.
CREATE OR REPLACE FUNCTION public.fn_reuniones_candado()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_accion boolean := coalesce(current_setting('reuniones.accion', true), '') = '1';
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.estado <> 'borrador' OR OLD.version > 1 THEN
      RAISE EXCEPTION 'Solo se puede eliminar una reunión que nunca se ha enviado a aprobación.';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.estado := 'borrador'; NEW.version := 1; NEW.enviada_at := NULL; NEW.cerrada_at := NULL;
    NEW.acta_final := NULL; NEW.versiones := '[]'::jsonb;
    RETURN NEW;
  END IF;
  NEW.updated_at := now();
  IF v_accion THEN RETURN NEW; END IF;
  IF (NEW.estado, NEW.version, NEW.enviada_at, NEW.cerrada_at, NEW.acta_final, NEW.versiones)
     IS DISTINCT FROM (OLD.estado, OLD.version, OLD.enviada_at, OLD.cerrada_at, OLD.acta_final, OLD.versiones) THEN
    RAISE EXCEPTION 'El estado del acta solo cambia al enviarla, cerrarla o reabrirla.';
  END IF;
  IF OLD.estado <> 'borrador' AND
     (NEW.numero, NEW.titulo, NEW.fecha, NEW.hora, NEW.lugar, NEW.resumen, NEW.decisiones, NEW.abiertos)
     IS DISTINCT FROM (OLD.numero, OLD.titulo, OLD.fecha, OLD.hora, OLD.lugar, OLD.resumen, OLD.decisiones, OLD.abiertos) THEN
    RAISE EXCEPTION 'El acta ya se envió. Reábrela para corregirla.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_reuniones_candado ON public.reuniones;
CREATE TRIGGER trg_reuniones_candado BEFORE INSERT OR UPDATE OR DELETE ON public.reuniones
  FOR EACH ROW EXECUTE FUNCTION public.fn_reuniones_candado();

CREATE OR REPLACE FUNCTION public.fn_reunion_asistentes_candado()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_estado text;
BEGIN
  IF coalesce(current_setting('reuniones.accion', true), '') = '1' THEN RETURN coalesce(NEW, OLD); END IF;
  SELECT estado INTO v_estado FROM reuniones WHERE id = coalesce(NEW.reunion_id, OLD.reunion_id);
  IF TG_OP = 'DELETE' THEN
    -- sin reunión = se está borrando completa
    IF v_estado IS NOT NULL AND v_estado <> 'borrador' THEN RAISE EXCEPTION 'El acta ya se envió. Reábrela para cambiar los asistentes.'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF v_estado IS DISTINCT FROM 'borrador' THEN RAISE EXCEPTION 'El acta ya se envió. Reábrela para cambiar los asistentes.'; END IF;
    NEW.respuesta := 'pendiente'; NEW.comentario := NULL; NEW.respondido_at := NULL; NEW.registrado_por := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.reunion_id, NEW.nombre, NEW.cargo, NEW.asistio) IS DISTINCT FROM (OLD.reunion_id, OLD.nombre, OLD.cargo, OLD.asistio)
     AND v_estado <> 'borrador' THEN
    RAISE EXCEPTION 'El acta ya se envió. Reábrela para cambiar los asistentes.';
  END IF;
  IF (NEW.respuesta, NEW.comentario) IS DISTINCT FROM (OLD.respuesta, OLD.comentario) THEN
    IF v_estado <> 'en_aprobacion' THEN RAISE EXCEPTION 'Las respuestas solo se anotan mientras el acta está en aprobación.'; END IF;
    IF NOT NEW.asistio THEN RAISE EXCEPTION 'Quien no asistió no tiene que aprobar el acta.'; END IF;
    IF NEW.respuesta = 'ajuste' AND coalesce(btrim(NEW.comentario), '') = '' THEN RAISE EXCEPTION 'Escribe qué ajuste pidió.'; END IF;
    NEW.respondido_at  := CASE WHEN NEW.respuesta = 'pendiente' THEN NULL ELSE now() END;
    NEW.registrado_por := CASE WHEN NEW.respuesta = 'pendiente' THEN NULL ELSE auth.uid() END;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_reunion_asistentes_candado ON public.reunion_asistentes;
CREATE TRIGGER trg_reunion_asistentes_candado BEFORE INSERT OR UPDATE OR DELETE ON public.reunion_asistentes
  FOR EACH ROW EXECUTE FUNCTION public.fn_reunion_asistentes_candado();

-- Tareas: en borrador se cambia todo; en aprobación solo estado y avance; con el acta cerrada, además responsable y fecha.
CREATE OR REPLACE FUNCTION public.fn_reunion_tareas_candado()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_estado text; v_version int;
BEGIN
  SELECT estado, version INTO v_estado, v_version FROM reuniones WHERE id = coalesce(NEW.reunion_id, OLD.reunion_id);
  IF TG_OP = 'DELETE' THEN
    IF v_estado IS NOT NULL AND v_estado <> 'borrador' THEN RAISE EXCEPTION 'El acta ya se envió. Cancela la tarea en vez de borrarla, o reabre el acta.'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF v_estado IS DISTINCT FROM 'borrador' THEN RAISE EXCEPTION 'El acta ya se envió. Reábrela para agregar tareas.'; END IF;
    NEW.vence_inicial := NEW.vence;
  ELSE
    IF (NEW.reunion_id, NEW.titulo, NEW.resultado) IS DISTINCT FROM (OLD.reunion_id, OLD.titulo, OLD.resultado) AND v_estado <> 'borrador' THEN
      RAISE EXCEPTION 'El acta ya se envió. Reábrela para cambiar el texto de la tarea.';
    END IF;
    -- mientras aprueban, lo acordado no se mueve: se estaría aprobando otra cosa
    IF v_estado = 'en_aprobacion' AND (NEW.responsable, NEW.vence) IS DISTINCT FROM (OLD.responsable, OLD.vence) THEN
      RAISE EXCEPTION 'El acta está en aprobación. Ciérrala o reábrela para cambiar el responsable o la fecha.';
    END IF;
    NEW.vence_inicial := CASE WHEN v_estado = 'borrador' AND v_version = 1 THEN NEW.vence ELSE coalesce(OLD.vence_inicial, NEW.vence) END;
    NEW.updated_at := now();
  END IF;
  NEW.hecha_el := CASE WHEN NEW.estado = 'hecha' THEN coalesce(NEW.hecha_el, (now() AT TIME ZONE 'America/Bogota')::date) END;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_reunion_tareas_candado ON public.reunion_tareas;
CREATE TRIGGER trg_reunion_tareas_candado BEFORE INSERT OR UPDATE OR DELETE ON public.reunion_tareas
  FOR EACH ROW EXECUTE FUNCTION public.fn_reunion_tareas_candado();

-- 4. Copia completa del acta (la usan el PDF y el cierre) --------------------
CREATE OR REPLACE FUNCTION public.reunion_foto(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'numero', r.numero, 'titulo', r.titulo, 'fecha', r.fecha, 'hora', to_char(r.hora, 'HH24:MI'), 'lugar', r.lugar,
    'estado', r.estado, 'version', r.version, 'enviada_at', r.enviada_at, 'cerrada_at', r.cerrada_at,
    'convoca', (SELECT nombre FROM profiles WHERE id = r.creado_por),
    'resumen', r.resumen, 'decisiones', r.decisiones, 'abiertos', r.abiertos,
    'asistentes', coalesce((SELECT jsonb_agg(jsonb_build_object('nombre', a.nombre, 'cargo', a.cargo, 'asistio', a.asistio,
        'respuesta', a.respuesta, 'comentario', a.comentario, 'respondido_at', a.respondido_at) ORDER BY a.asistio DESC, a.nombre)
      FROM reunion_asistentes a WHERE a.reunion_id = r.id), '[]'::jsonb),
    'tareas', coalesce((SELECT jsonb_agg(jsonb_build_object('titulo', t.titulo, 'resultado', t.resultado, 'responsable', t.responsable,
        'vence', t.vence, 'estado', t.estado) ORDER BY t.vence, t.created_at)
      FROM reunion_tareas t WHERE t.reunion_id = r.id), '[]'::jsonb),
    'anteriores', coalesce((SELECT jsonb_agg(jsonb_build_object('titulo', t.titulo, 'responsable', t.responsable, 'vence', t.vence,
        'estado', t.estado, 'avance', t.avance, 'reunion', p.numero) ORDER BY t.vence, t.created_at)
      FROM reunion_tareas t JOIN reuniones p ON p.id = t.reunion_id
      WHERE p.id <> r.id AND p.estado <> 'borrador' AND (p.fecha, p.numero) < (r.fecha, r.numero) AND t.estado IN ('pendiente', 'en_curso')), '[]'::jsonb))
  FROM reuniones r WHERE r.id = p_id;
$$;

-- 5. Enviar, cerrar y reabrir ------------------------------------------------
CREATE OR REPLACE FUNCTION public.reunion_accion(p_id uuid, p_accion text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE r public.reuniones; v_faltan int;
BEGIN
  SELECT * INTO r FROM reuniones WHERE id = p_id FOR UPDATE;   -- la RLS decide si la ve
  IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró la reunión.'; END IF;
  PERFORM set_config('reuniones.accion', '1', true);

  IF p_accion = 'enviar' THEN
    IF r.estado <> 'borrador' THEN RAISE EXCEPTION 'El acta ya se había enviado.'; END IF;
    IF NOT EXISTS (SELECT 1 FROM reunion_asistentes WHERE reunion_id = p_id AND asistio) THEN RAISE EXCEPTION 'Marca quiénes asistieron.'; END IF;
    IF coalesce(btrim(r.resumen), '') = '' AND coalesce(btrim(r.decisiones), '') = '' THEN RAISE EXCEPTION 'Escribe el resumen o las decisiones.'; END IF;
    SELECT count(*) INTO v_faltan FROM reunion_tareas
      WHERE reunion_id = p_id AND estado <> 'cancelada' AND (coalesce(btrim(responsable), '') = '' OR vence IS NULL);
    IF v_faltan > 0 THEN RAISE EXCEPTION 'Hay % tarea(s) sin responsable o sin fecha.', v_faltan; END IF;
    UPDATE reunion_asistentes SET respuesta = 'pendiente', comentario = NULL, respondido_at = NULL, registrado_por = NULL WHERE reunion_id = p_id;
    UPDATE reuniones SET estado = 'en_aprobacion', enviada_at = now() WHERE id = p_id;

  ELSIF p_accion = 'cerrar' THEN
    IF r.estado <> 'en_aprobacion' THEN RAISE EXCEPTION 'El acta no está en aprobación.'; END IF;
    IF EXISTS (SELECT 1 FROM reunion_asistentes WHERE reunion_id = p_id AND asistio AND respuesta = 'ajuste') THEN
      RAISE EXCEPTION 'Alguien pidió un ajuste. Reabre el acta, corrígela y vuelve a enviarla.';
    END IF;
    SELECT count(*) INTO v_faltan FROM reunion_asistentes WHERE reunion_id = p_id AND asistio AND respuesta = 'pendiente';
    IF v_faltan > 0 AND now() < r.enviada_at + interval '48 hours' THEN
      RAISE EXCEPTION 'Faltan % respuesta(s) y todavía no se cumplen las 48 horas.', v_faltan;
    END IF;
    UPDATE reunion_asistentes SET respuesta = 'sin_respuesta' WHERE reunion_id = p_id AND asistio AND respuesta = 'pendiente';
    UPDATE reuniones SET estado = 'cerrada', cerrada_at = now() WHERE id = p_id;
    UPDATE reuniones SET acta_final = public.reunion_foto(p_id) WHERE id = p_id;

  ELSIF p_accion = 'reabrir' THEN
    IF r.estado = 'borrador' THEN RAISE EXCEPTION 'El acta ya está en borrador.'; END IF;
    UPDATE reuniones SET versiones = versiones || jsonb_build_array(coalesce(r.acta_final, public.reunion_foto(p_id))),
      estado = 'borrador', version = r.version + 1, enviada_at = NULL, cerrada_at = NULL, acta_final = NULL WHERE id = p_id;
    UPDATE reunion_asistentes SET respuesta = 'pendiente', comentario = NULL, respondido_at = NULL, registrado_por = NULL WHERE reunion_id = p_id;
  ELSE
    RAISE EXCEPTION 'Acción no válida.';
  END IF;
  PERFORM set_config('reuniones.accion', '', true);
END $$;

REVOKE ALL ON FUNCTION public.reunion_accion(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reunion_foto(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reunion_accion(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reunion_foto(uuid) TO authenticated;
