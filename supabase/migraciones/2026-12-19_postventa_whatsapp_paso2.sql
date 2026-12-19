-- ============================================================
-- Postventa por WhatsApp — paso 2: la encuesta sale de facturas de Odoo Feisen y de remisiones del ERP (FC)
-- Fecha: 2026-12-19 — re-ejecutable
-- ============================================================
-- Feisen no registra despachos en Odoo (0 entregas), solo facturas; FC lleva sus remisiones en el ERP.
-- Por eso el documento de origen pasa a ser genérico: origen + id del documento.
-- Decisión de Angie (19-dic): el mensaje sale 7 días después de la factura o la remisión.

ALTER TABLE public.postventa_encuestas ADD COLUMN IF NOT EXISTS origen text
  CHECK (origen IN ('odoo_factura', 'erp_remision', 'prueba'));
ALTER TABLE public.postventa_encuestas ADD COLUMN IF NOT EXISTS documento_id text;   -- id de la factura en Odoo o uuid de la remisión
ALTER TABLE public.postventa_encuestas ADD COLUMN IF NOT EXISTS documento text;      -- p. ej. FEV 1234 o RM-0012
ALTER TABLE public.postventa_encuestas ADD COLUMN IF NOT EXISTS fecha_documento date;

-- Pasar lo que hubiera con las columnas viejas (solo pruebas) y quitarlas
UPDATE public.postventa_encuestas SET origen = 'prueba' WHERE origen IS NULL AND es_prueba;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
             AND table_name = 'postventa_encuestas' AND column_name = 'fecha_despacho') THEN
    UPDATE public.postventa_encuestas SET fecha_documento = fecha_despacho WHERE fecha_documento IS NULL;
  END IF;
END $$;
DROP INDEX IF EXISTS public.postventa_encuestas_despacho_uq;
ALTER TABLE public.postventa_encuestas DROP COLUMN IF EXISTS odoo_picking_id;
ALTER TABLE public.postventa_encuestas DROP COLUMN IF EXISTS odoo_picking;
ALTER TABLE public.postventa_encuestas DROP COLUMN IF EXISTS fecha_despacho;
-- tercero_ref: id del cliente en Odoo o en conta_terceros
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
             AND table_name = 'postventa_encuestas' AND column_name = 'odoo_partner_id') THEN
    ALTER TABLE public.postventa_encuestas RENAME COLUMN odoo_partner_id TO tercero_ref;
    ALTER TABLE public.postventa_encuestas ALTER COLUMN tercero_ref TYPE text USING tercero_ref::text;
  END IF;
END $$;

-- Nunca dos mensajes por el mismo documento
CREATE UNIQUE INDEX IF NOT EXISTS postventa_encuestas_documento_uq
  ON public.postventa_encuestas (origen, documento_id) WHERE documento_id IS NOT NULL;
