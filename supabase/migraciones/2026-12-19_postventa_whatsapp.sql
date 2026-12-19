-- ============================================================
-- Postventa por WhatsApp (Kapso): encuesta 4 días después del despacho
-- Fecha: 2026-12-19 — re-ejecutable
-- ============================================================
-- Cada fila es un mensaje de "¿cómo te fue con tu pedido?" a un cliente, ligado a un despacho de Odoo.
-- Lo escribe solo la función postventa-whatsapp (llave de servicio); en la app lo ven quienes ven Ventas.
-- Esta primera versión es de PRUEBA (sandbox de Kapso): todavía no hay tarea programada.

CREATE TABLE IF NOT EXISTS public.postventa_encuestas (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa         text NOT NULL DEFAULT 'feisen',
  odoo_picking_id integer,                 -- despacho en Odoo (stock.picking); vacío en las pruebas
  odoo_picking    text,                    -- p. ej. WH/OUT/00123
  odoo_partner_id integer,
  cliente         text,                    -- empresa o persona del despacho
  contacto        text,                    -- nombre con que se saluda (vacío = saludo sin nombre)
  telefono        text,                    -- celular normalizado (57XXXXXXXXXX)
  destinatario    text,                    -- a quién se le mandó en Kapso (celular o id de WhatsApp)
  fecha_despacho  date,
  estado          text NOT NULL DEFAULT 'pendiente'
                  CHECK (estado IN ('pendiente','enviado','calificado','sin_telefono','error')),
  calificacion    text CHECK (calificacion IN ('excelente','bien','regular')),
  observacion     text,
  enviado_at      timestamptz,
  calificado_at   timestamptz,
  observado_at    timestamptz,
  kapso_message_id text,
  error           text,
  es_prueba       boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Nunca dos mensajes por el mismo despacho
CREATE UNIQUE INDEX IF NOT EXISTS postventa_encuestas_despacho_uq
  ON public.postventa_encuestas (empresa, odoo_picking_id) WHERE odoo_picking_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS postventa_encuestas_destinatario_idx
  ON public.postventa_encuestas (destinatario, enviado_at DESC);

ALTER TABLE public.postventa_encuestas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS postventa_encuestas_ver ON public.postventa_encuestas;
CREATE POLICY postventa_encuestas_ver ON public.postventa_encuestas
  FOR SELECT TO authenticated USING ((SELECT public.ventas_puede_ver()));
-- Sin políticas de escritura: solo la función (service_role) escribe.

-- Token con que la base (pg_net / pg_cron) llama a la función postventa-whatsapp (se crea una sola vez; nadie lo ve)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'postventa_cron') THEN
    PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'postventa_cron',
                                'Token con que la base llama a la función postventa-whatsapp');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.postventa_cron_token_ok(p_token text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'postventa_cron' AND decrypted_secret = p_token);
$$;
REVOKE EXECUTE ON FUNCTION public.postventa_cron_token_ok(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.postventa_cron_token_ok(text) TO service_role;

-- Clave con que Kapso firma los avisos de respuestas (se crea una sola vez; nadie la ve)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'postventa_kapso_webhook') THEN
    PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'postventa_kapso_webhook',
                                'Clave con que Kapso firma los webhooks de la encuesta postventa');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.postventa_webhook_clave()
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'postventa_kapso_webhook';
$$;
REVOKE EXECUTE ON FUNCTION public.postventa_webhook_clave() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.postventa_webhook_clave() TO service_role;
