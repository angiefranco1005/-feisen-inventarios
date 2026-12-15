-- ============================================================
-- Cerrar un pedido que no se va a despachar completo
-- Fecha: 2026-12-15 — re-ejecutable. No cambia ninguna cotización ni remisión existente.
-- ============================================================
-- El cliente recibió una parte y no quiere el resto: la cotización deja de estar "Por despachar".
-- No mueve contabilidad: lo que no salió nunca se contabilizó.
-- Cerrar = escribir motivo_cierre; volver a dejarlo pendiente = quitarlo. Quién y cuándo lo pone la base.

ALTER TABLE public.ventas_cotizaciones
  ADD COLUMN IF NOT EXISTS motivo_cierre text,
  ADD COLUMN IF NOT EXISTS cerrada_por uuid REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS cerrada_at timestamptz;

CREATE OR REPLACE FUNCTION public.ventas_cotizaciones_cierre()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.motivo_cierre := nullif(btrim(NEW.motivo_cierre), '');
  IF TG_OP = 'INSERT' THEN
    NEW.motivo_cierre := NULL; NEW.cerrada_por := NULL; NEW.cerrada_at := NULL;
    RETURN NEW;
  END IF;
  IF NEW.estado <> 'aprobada' AND OLD.motivo_cierre IS NOT NULL THEN NEW.motivo_cierre := NULL; END IF;  -- si se vuelve a abrir, el cierre ya no aplica
  NEW.cerrada_por := OLD.cerrada_por; NEW.cerrada_at := OLD.cerrada_at;
  IF NEW.motivo_cierre IS NOT DISTINCT FROM OLD.motivo_cierre THEN RETURN NEW; END IF;

  IF NEW.motivo_cierre IS NULL THEN
    NEW.cerrada_por := NULL; NEW.cerrada_at := NULL;
    INSERT INTO conta_historial (documento, documento_id, accion, nota, usuario_id)
    VALUES ('cotizacion', NEW.id, 'nota', 'Lo que faltaba volvió a quedar por despachar', auth.uid());
    RETURN NEW;
  END IF;

  IF NEW.estado <> 'aprobada' OR OLD.estado <> 'aprobada' THEN RAISE EXCEPTION 'Solo se cierra lo pendiente de una cotización aprobada.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM ventas_remisiones WHERE cotizacion_id = NEW.id AND estado = 'contabilizada') THEN
    RAISE EXCEPTION 'Todavía no ha salido nada: vuelve a abrir la cotización o márcala como perdida.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM ventas_cotizacion_lineas l WHERE l.cotizacion_id = NEW.id
                   AND l.cantidad > coalesce((SELECT sum(rl.cantidad) FROM ventas_remision_lineas rl JOIN ventas_remisiones r ON r.id = rl.remision_id
                                               WHERE rl.cotizacion_linea_id = l.id AND r.estado = 'contabilizada'), 0)) THEN
    RAISE EXCEPTION 'Esta cotización ya se despachó completa.';
  END IF;
  NEW.cerrada_por := auth.uid(); NEW.cerrada_at := NOW();
  INSERT INTO conta_historial (documento, documento_id, accion, nota, usuario_id)
  VALUES ('cotizacion', NEW.id, 'nota', 'Cerró lo que faltaba por despachar: ' || NEW.motivo_cierre, auth.uid());
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ventas_cotizaciones_cierre ON public.ventas_cotizaciones;
CREATE TRIGGER ventas_cotizaciones_cierre BEFORE INSERT OR UPDATE ON public.ventas_cotizaciones
  FOR EACH ROW EXECUTE FUNCTION public.ventas_cotizaciones_cierre();

-- Con lo pendiente cerrado no se hacen más remisiones
CREATE OR REPLACE FUNCTION public.ventas_remisiones_sin_cierre()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM ventas_cotizaciones WHERE id = NEW.cotizacion_id AND motivo_cierre IS NOT NULL) THEN
    RAISE EXCEPTION 'Lo pendiente de esta cotización se cerró: vuelve a dejarlo pendiente para hacer otra remisión.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ventas_remisiones_sin_cierre ON public.ventas_remisiones;
CREATE TRIGGER ventas_remisiones_sin_cierre BEFORE INSERT ON public.ventas_remisiones
  FOR EACH ROW EXECUTE FUNCTION public.ventas_remisiones_sin_cierre();

NOTIFY pgrst, 'reload schema';
