-- ============================================================
-- Hierro de la fundida por conteo: lo que había − lo que quedó
-- Fecha: 2026-12-04 — re-ejecutable
-- ============================================================
-- Pedido de Angie (04/12/2026): el hierro que entra a Fundición se registra como entrada (como
-- hoy). Después de cada fundida se pesa el hierro que QUEDÓ y la app calcula el gasto:
--   hierro_colado = hierro en inventario antes de la fundida − hierro que quedó.
-- El gasto se descuenta del inventario AL REGISTRAR LA FUNDIDA (salida con referencia FUN-xxxx),
-- ya no en la Recogida. En la Recogida, al vincular la orden con su fundida, solo se le agrega
-- el número de orden a esa salida ("ORD-MOL-xxxx · FUN-xxxx"), para que la merma por orden,
-- Inicio, Analítica y el Balance de hierro sigan funcionando igual. No mueve stock.

-- 1. Guardar los dos datos del conteo (para poder revisar de dónde salió el gasto)
ALTER TABLE public.fundidas
  ADD COLUMN IF NOT EXISTS hierro_antes numeric,
  ADD COLUMN IF NOT EXISTS hierro_quedo numeric;

COMMENT ON COLUMN public.fundidas.hierro_antes IS 'Hierro colado en inventario de Fundición al registrar la fundida (kg)';
COMMENT ON COLUMN public.fundidas.hierro_quedo IS 'Hierro colado que quedó pesado después de la fundida (kg). hierro_colado = hierro_antes − hierro_quedo';

-- 2. Vincular la salida de hierro de una fundida con la orden de moldeo que se recoge.
-- La edición de movimientos es solo de ADMIN; esta función cambia ÚNICAMENTE la referencia de la
-- salida de hierro colado "FUN-xxxx" (sin orden aún) de esa fundida. No toca cantidades ni stock.
-- Devuelve cuántas filas cambió (0 = esa fundida no descontó hierro al registrarse: fundida vieja).
CREATE OR REPLACE FUNCTION public.vincular_hierro_fundida(p_fundida integer, p_orden integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n integer;
BEGIN
  IF coalesce(public.get_my_rol(), '') NOT IN ('ADMIN', 'JEFE_FUNDICION') THEN
    RAISE EXCEPTION 'No tienes permiso para vincular fundidas.';
  END IF;
  UPDATE public.movimientos
     SET referencia = 'ORD-MOL-' || lpad(p_orden::text, 4, '0') || ' · FUN-' || lpad(p_fundida::text, 4, '0')
   WHERE item_id = '52546e1a-dd2b-46c6-8857-9895497f228a'   -- HIERRO COLADO
     AND tipo = 'salida'
     AND coalesce(revertido, false) = false
     AND referencia = 'FUN-' || lpad(p_fundida::text, 4, '0');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public.vincular_hierro_fundida(integer, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.vincular_hierro_fundida(integer, integer) TO authenticated;

-- Prueba:
-- SELECT numero, hierro_antes, hierro_quedo, hierro_colado FROM public.fundidas ORDER BY numero DESC LIMIT 5;
