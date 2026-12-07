-- ============================================================
-- Paquete ANDAMIO COLGANTE (Mecanizados)
-- Fecha: 2026-12-07 — re-ejecutable
-- ============================================================
-- Pedido por el jefe de Mecanizados: el paquete lleva 1 de cada pieza mecanizada de su hoja
-- "Andamio colgante" (confirmado por Angie el 07/12/2026). Los paquetes de Mecanizados solo
-- usan ítems de PRODUCTO MECANIZADO (GestionPaquetes.jsx).

INSERT INTO public.paquetes (nombre, activo, bodega_id)
SELECT 'ANDAMIO COLGANTE', true, '03a709ac-0bee-457a-80a1-0a1603218d34'
WHERE NOT EXISTS (SELECT 1 FROM public.paquetes
                  WHERE nombre = 'ANDAMIO COLGANTE' AND bodega_id = '03a709ac-0bee-457a-80a1-0a1603218d34');

INSERT INTO public.paquete_items (paquete_id, item_id, cantidad)
SELECT p.id, i.id, 1
FROM public.paquetes p
JOIN public.items i ON i.bodega_id = p.bodega_id AND i.activo
                   AND i.categoria_id = 'bff5d482-1647-426c-a88f-dedd72ff5b06'
                   AND i.nombre IN (
  'BUJE TRINQUETE GRANDE ANDAMIO COLGANTE (1 1/2X27MM 1045) - MECANIZADO',
  'EJE CENTRAL ANDAMIO COLGANTE (7/8X310MM 1045) - MECANIZADO',
  'EJE PORTA SINFÍN ANDAMIO COLGANTE (3/4X300MM 1045) - MECANIZADO',
  'MANIJA ANDAMIO COLGANTE (5/8X285MM) - MECANIZADO',
  'PIÑON CORONA ANDAMIO - MECANIZADO',
  'PLATOS GRANDES ANDAMIO COLGANTE - MECANIZADO',
  'SOPORTE POLEA ANDAMIO - MECANIZADO',
  'SOPORTE SIN FIN ANDAMIO - MECANIZADO',
  'TEMPLETE INFERIOR ANDAMIO COLGANTE (5/8X150MM) - MECANIZADO',
  'TEMPLETE PORTA POLEA ANDAMIO COLGANTE (3/4X200MM) - MECANIZADO',
  'TORNILLO SINFÍN ANDAMIO COLGANTE (2 1/2X71 MM 1045) - MECANIZADO',
  'TRINQUETE GRANDE ANDAMIO COLGANTE - MECANIZADO',
  'TRINQUETE PEQUEÑO ANDAMIO COLGANTE - MECANIZADO',
  'POLEA ANDAMIO COLGANTE (2X20MM 1045) - MECANIZADO',
  'TORNILLO ANDAMIO COLGANTE (1/2X1") - MECANIZADO')
WHERE p.nombre = 'ANDAMIO COLGANTE' AND p.bodega_id = '03a709ac-0bee-457a-80a1-0a1603218d34'
  AND NOT EXISTS (SELECT 1 FROM public.paquete_items x WHERE x.paquete_id = p.id AND x.item_id = i.id);
