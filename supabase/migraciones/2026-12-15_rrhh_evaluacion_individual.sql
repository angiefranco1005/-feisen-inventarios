-- ============================================================
-- Migración: RRHH — Evaluación individual de desempeño + observaciones y recomendaciones
-- Fecha: 2026-12-15
-- ============================================================
-- Pedido de Angie: el cargo tiene el formato (criterios y KPI's); el desempeño de cada
-- trabajador es un registro aparte con fecha, observaciones, recomendaciones y compromisos.
--   • Evaluación individual: se crea desde la ficha del trabajador. Por dentro es un ciclo
--     de una sola persona (tipo 'individual'), así reusa toda la pantalla de evaluación.
--   • Observaciones y recomendaciones: dos textos nuevos en cada evaluación.
-- Re-ejecutable.

ALTER TABLE public.desempeno_evaluaciones
  ADD COLUMN IF NOT EXISTS observaciones   TEXT,
  ADD COLUMN IF NOT EXISTS recomendaciones TEXT;

ALTER TABLE public.desempeno_ciclos DROP CONSTRAINT IF EXISTS desempeno_ciclos_tipo_check;
ALTER TABLE public.desempeno_ciclos
  ADD CONSTRAINT desempeno_ciclos_tipo_check CHECK (tipo IN ('general', 'jefes', 'individual'));
