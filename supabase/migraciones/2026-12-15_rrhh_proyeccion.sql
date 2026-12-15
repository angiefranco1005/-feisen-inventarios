-- ============================================================
-- Migración: RRHH — Proyección en la evaluación de desempeño
-- Fecha: 2026-12-15
-- ============================================================
-- Pedido de Angie: en vez de marcar el potencial "a ojo" y de calibrar la nota, el jefe
-- responde tres preguntas de sí/no (proyección). El potencial (bajo/medio/alto) se calcula
-- con esas respuestas y se sigue guardando en `potencial`. Re-ejecutable.
-- proyeccion = { responsabilidades: bool, ensenar: bool, ascenso: bool }

ALTER TABLE public.desempeno_evaluaciones
  ADD COLUMN IF NOT EXISTS proyeccion JSONB NOT NULL DEFAULT '{}';
