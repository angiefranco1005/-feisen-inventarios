-- ============================================================
-- Módulo de Marketing: campañas, inversión (gasto en pauta y similares) y calendario de contenido
-- (pedido de Angie, 2026-12-17). El CRM sigue saliendo de Kommo (función kommo-leads), no de aquí.
-- Re-ejecutable. Solo crea tablas y funciones nuevas: no cambia ningún dato existente.
-- ============================================================
-- Por ahora SOLO Angie entra (ni siquiera otro ADMIN): lo decide marketing_puede_ver().
-- Para abrirlo después (persona de marketing carga, gerencia y comercial ven): cambiar esta
-- función para leer rol_permisos y quitar soloAdmin/soloUsuario en src/permisos/modulos.js.

CREATE OR REPLACE FUNCTION public.marketing_puede_ver()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(auth.uid() = 'ef361cdc-5333-4e22-a93e-89d50d2a2e1e'::uuid AND public.get_my_rol() = 'ADMIN', false);
$$;

-- 1. Tablas ---------------------------------------------------------------
-- Canales: texto libre con sugerencias en pantalla (Meta, Google, TikTok, Ferias, Radio, Impresos, Otro).
CREATE TABLE IF NOT EXISTS public.mkt_campanas (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre       text NOT NULL,
  canal        text NOT NULL,
  objetivo     text,
  inicio       date NOT NULL,
  fin          date,
  presupuesto  numeric(14,0) NOT NULL DEFAULT 0 CHECK (presupuesto >= 0),
  meta_leads   int CHECK (meta_leads IS NULL OR meta_leads >= 0),
  estado       text NOT NULL DEFAULT 'planeada' CHECK (estado IN ('planeada', 'activa', 'terminada', 'cancelada')),
  notas        text,
  creado_por   uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (fin IS NULL OR fin >= inicio)
);

CREATE TABLE IF NOT EXISTS public.mkt_gastos (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha        date NOT NULL,
  canal        text NOT NULL,
  campana_id   uuid REFERENCES public.mkt_campanas(id) ON DELETE SET NULL,
  concepto     text NOT NULL,
  proveedor    text,
  valor        numeric(14,0) NOT NULL CHECK (valor > 0),
  notas        text,
  creado_por   uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mkt_gastos_fecha_idx ON public.mkt_gastos(fecha DESC);
CREATE INDEX IF NOT EXISTS mkt_gastos_campana_idx ON public.mkt_gastos(campana_id);

CREATE TABLE IF NOT EXISTS public.mkt_contenido (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha        date NOT NULL,
  red          text NOT NULL,                       -- Instagram, Facebook, TikTok, LinkedIn, YouTube, WhatsApp, Web
  formato      text,                                -- Post, Carrusel, Reel, Historia, Video, Blog
  titulo       text NOT NULL,
  copy         text,
  responsable  text,
  estado       text NOT NULL DEFAULT 'idea' CHECK (estado IN ('idea', 'en_diseno', 'programada', 'publicada', 'cancelada')),
  campana_id   uuid REFERENCES public.mkt_campanas(id) ON DELETE SET NULL,
  enlace       text,
  notas        text,
  creado_por   uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mkt_contenido_fecha_idx ON public.mkt_contenido(fecha);

-- 2. updated_at -----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mkt_tocar_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

DROP TRIGGER IF EXISTS trg_mkt_campanas_upd ON public.mkt_campanas;
CREATE TRIGGER trg_mkt_campanas_upd BEFORE UPDATE ON public.mkt_campanas FOR EACH ROW EXECUTE FUNCTION public.mkt_tocar_updated_at();
DROP TRIGGER IF EXISTS trg_mkt_gastos_upd ON public.mkt_gastos;
CREATE TRIGGER trg_mkt_gastos_upd BEFORE UPDATE ON public.mkt_gastos FOR EACH ROW EXECUTE FUNCTION public.mkt_tocar_updated_at();
DROP TRIGGER IF EXISTS trg_mkt_contenido_upd ON public.mkt_contenido;
CREATE TRIGGER trg_mkt_contenido_upd BEFORE UPDATE ON public.mkt_contenido FOR EACH ROW EXECUTE FUNCTION public.mkt_tocar_updated_at();

-- 3. Acceso ---------------------------------------------------------------
ALTER TABLE public.mkt_campanas  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mkt_gastos    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mkt_contenido ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mkt_campanas_acceso ON public.mkt_campanas;
CREATE POLICY mkt_campanas_acceso ON public.mkt_campanas FOR ALL
  USING (public.marketing_puede_ver()) WITH CHECK (public.marketing_puede_ver());
DROP POLICY IF EXISTS mkt_gastos_acceso ON public.mkt_gastos;
CREATE POLICY mkt_gastos_acceso ON public.mkt_gastos FOR ALL
  USING (public.marketing_puede_ver()) WITH CHECK (public.marketing_puede_ver());
DROP POLICY IF EXISTS mkt_contenido_acceso ON public.mkt_contenido;
CREATE POLICY mkt_contenido_acceso ON public.mkt_contenido FOR ALL
  USING (public.marketing_puede_ver()) WITH CHECK (public.marketing_puede_ver());

REVOKE ALL ON public.mkt_campanas, public.mkt_gastos, public.mkt_contenido FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_campanas, public.mkt_gastos, public.mkt_contenido TO authenticated;
REVOKE EXECUTE ON FUNCTION public.marketing_puede_ver() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.marketing_puede_ver() TO authenticated;
