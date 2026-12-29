-- ============================================================
-- No conformidades: a qué área se devuelve la pieza (Mecanizados)
-- Fecha: 2026-12-29 — re-ejecutable
-- ============================================================
-- Solo agrega dos columnas vacías. No toca las no conformidades que ya existen ni el inventario.
-- El descuento lo hace la app al registrar (calidad/NoConformidades.jsx), con un movimiento de salida.
-- area_devolucion_id NULL + nombre 'No se devuelve' = la pieza sigue en Mecanizados.
-- Sin llave foránea a bodegas A PROPÓSITO: con dos enlaces a bodegas, la consulta de la pantalla
-- (`bodegas(nombre)`) queda ambigua y Calidad dejaría de cargar la lista.

ALTER TABLE public.no_conformidades
  ADD COLUMN IF NOT EXISTS area_devolucion_id     uuid,
  ADD COLUMN IF NOT EXISTS area_devolucion_nombre text;

-- La API ve las columnas nuevas de una vez
NOTIFY pgrst, 'reload schema';
