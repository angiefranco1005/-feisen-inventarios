-- ============================================================
-- BOM de Fundición → Paquetes (un solo lugar)
-- Fecha: 2026-12-09 — re-ejecutable
-- ============================================================
-- Pedido de Angie (09/12/2026): que el BOM de Fundición (máquinas y sus piezas fundidas) se
-- administre desde Inventario › Paquetes, como un paquete por máquina de la bodega FUNDICIÓN,
-- y que la pantalla BOM de Fundición desaparezca. La planeación del moldeo (Nueva orden y la
-- plantilla de Excel) lee esos paquetes.
--
-- Cada máquina pasa a ser un paquete CON EL MISMO id, así las 32 filas ya guardadas de
-- ordenes_moldeo_maquinas siguen apuntando a la misma máquina sin tocarlas.
-- maquinas_fundicion y bom_maquina_piezas NO se borran (quedan como respaldo, ya sin uso).

-- 1. Un paquete por máquina, en la bodega Fundición (mismo id, nombre y activo)
INSERT INTO public.paquetes (id, nombre, descripcion, activo, bodega_id)
SELECT m.id, m.nombre, NULL, m.activo, 'a0604489-2768-445b-8e68-e450ef8520ed'
FROM public.maquinas_fundicion m
ON CONFLICT (id) DO NOTHING;

-- 2. Sus piezas (sin duplicar si se vuelve a correr)
INSERT INTO public.paquete_items (paquete_id, item_id, cantidad)
SELECT b.maquina_id, b.item_id, b.cantidad_por_maquina
FROM public.bom_maquina_piezas b
WHERE NOT EXISTS (SELECT 1 FROM public.paquete_items pi
                  WHERE pi.paquete_id = b.maquina_id AND pi.item_id = b.item_id);

-- 3. Las órdenes de moldeo apuntan ahora a paquetes (mismos ids, ninguna fila cambia)
ALTER TABLE public.ordenes_moldeo_maquinas DROP CONSTRAINT IF EXISTS ordenes_moldeo_maquinas_maquina_id_fkey;
ALTER TABLE public.ordenes_moldeo_maquinas
  ADD CONSTRAINT ordenes_moldeo_maquinas_maquina_id_fkey
  FOREIGN KEY (maquina_id) REFERENCES public.paquetes(id);

-- 4. El Jefe de Fundición administra paquetes (la RLS lo limita a los de su bodega: Fundición)
INSERT INTO public.rol_permisos (rol, modulo, nivel) VALUES ('JEFE_FUNDICION', 'paquetes', 'todo')
ON CONFLICT (rol, modulo) DO UPDATE SET nivel = 'todo';

-- Prueba:
-- SELECT p.nombre, count(pi.id) FROM paquetes p LEFT JOIN paquete_items pi ON pi.paquete_id = p.id
--  WHERE p.bodega_id = 'a0604489-2768-445b-8e68-e450ef8520ed' GROUP BY 1 ORDER BY 1;   -- 14 máquinas
