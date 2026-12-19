-- ============================================================
-- Postventa por WhatsApp — paso 3: la calificación pasa a Bien / Regular / Mal
-- Fecha: 2026-12-19 — re-ejecutable
-- ============================================================
-- Decisión de Angie (19-dic): Excelente / Bien / Regular no dejaba decir "me fue mal".
-- Lo que se calificó "excelente" antes del cambio cuenta como "bien".

ALTER TABLE public.postventa_encuestas DROP CONSTRAINT IF EXISTS postventa_encuestas_calificacion_check;
UPDATE public.postventa_encuestas SET calificacion = 'bien' WHERE calificacion = 'excelente';
ALTER TABLE public.postventa_encuestas ADD CONSTRAINT postventa_encuestas_calificacion_check
  CHECK (calificacion IN ('bien', 'regular', 'mal'));
