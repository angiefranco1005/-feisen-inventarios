-- ============================================================
-- Costeo › Una sola tarifa de energía ($/kWh) para todos los equipos
-- Fecha: 2026-12-09 — re-ejecutable
-- ============================================================
-- La tarifa vive en costeo_parametros (una sola fila). costeo_equipos_planta.tarifa_kwh se deja
-- (la usan costeo_resumen y la app) pero ya no se escribe a mano: un trigger la copia del parámetro
-- al crear o editar un equipo, y cambiar el parámetro la actualiza en todos.

CREATE TABLE IF NOT EXISTS public.costeo_parametros (
  id         boolean PRIMARY KEY DEFAULT true CHECK (id),   -- una sola fila
  tarifa_kwh numeric NOT NULL CHECK (tarifa_kwh >= 0),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.costeo_parametros (id, tarifa_kwh) VALUES (true, 827.52)
ON CONFLICT (id) DO UPDATE SET tarifa_kwh = EXCLUDED.tarifa_kwh, actualizado_en = now();

ALTER TABLE public.costeo_parametros ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS costeo_acceso_parametros ON public.costeo_parametros;
CREATE POLICY costeo_acceso_parametros ON public.costeo_parametros
  FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles
                 WHERE profiles.id = auth.uid() AND (profiles.rol = 'ADMIN' OR profiles.acceso_costeo = true)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles
                      WHERE profiles.id = auth.uid() AND (profiles.rol = 'ADMIN' OR profiles.acceso_costeo = true)));

-- Cada equipo toma la tarifa del parámetro
CREATE OR REPLACE FUNCTION public.costeo_equipo_tarifa_kwh()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.tarifa_kwh := coalesce((SELECT tarifa_kwh FROM public.costeo_parametros WHERE id), NEW.tarifa_kwh, 0);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS costeo_equipo_tarifa_kwh ON public.costeo_equipos_planta;
CREATE TRIGGER costeo_equipo_tarifa_kwh BEFORE INSERT OR UPDATE ON public.costeo_equipos_planta
  FOR EACH ROW EXECUTE FUNCTION public.costeo_equipo_tarifa_kwh();

-- Cambiar la tarifa la pasa a todos los equipos
CREATE OR REPLACE FUNCTION public.costeo_parametros_propagar()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.tarifa_kwh IS DISTINCT FROM OLD.tarifa_kwh THEN
    UPDATE public.costeo_equipos_planta SET tarifa_kwh = NEW.tarifa_kwh WHERE tarifa_kwh IS DISTINCT FROM NEW.tarifa_kwh;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS costeo_parametros_propagar ON public.costeo_parametros;
CREATE TRIGGER costeo_parametros_propagar AFTER UPDATE ON public.costeo_parametros
  FOR EACH ROW EXECUTE FUNCTION public.costeo_parametros_propagar();

-- Los equipos que ya existen quedan con la tarifa única
UPDATE public.costeo_equipos_planta SET tarifa_kwh = (SELECT tarifa_kwh FROM public.costeo_parametros WHERE id);
