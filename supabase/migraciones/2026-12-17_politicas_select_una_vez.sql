-- Velocidad de los permisos (17/12/2026): con el historial de Odoo FC (41 mil renglones) contar comprobantes
-- pasaba de 8 s y la base lo cortaba. Las políticas llamaban conta_nivel_minimo / ventas_nivel_minimo una vez por
-- fila; envueltas en (SELECT …) Postgres las evalúa una sola vez por consulta. Mismo permiso, nada cambia en quién
-- ve qué. Medido: 22 s → 0,04 s. Se puede correr varias veces (lo ya envuelto no se vuelve a tocar).
DO $$
DECLARE r record; v_q text; v_c text;
BEGIN
  FOR r IN SELECT * FROM pg_policies WHERE schemaname = 'public'
            AND (qual ~ '(conta|ventas)_nivel_minimo' OR with_check ~ '(conta|ventas)_nivel_minimo') LOOP
    v_q := regexp_replace(r.qual, '(?<!SELECT )((conta|ventas)_nivel_minimo\(''[a-z]+''::text\))', '(SELECT \1)', 'g');
    v_c := regexp_replace(r.with_check, '(?<!SELECT )((conta|ventas)_nivel_minimo\(''[a-z]+''::text\))', '(SELECT \1)', 'g');
    CONTINUE WHEN v_q IS NOT DISTINCT FROM r.qual AND v_c IS NOT DISTINCT FROM r.with_check;
    EXECUTE format('ALTER POLICY %I ON public.%I', r.policyname, r.tablename)
      || CASE WHEN v_q IS NOT NULL THEN ' USING (' || v_q || ')' ELSE '' END
      || CASE WHEN v_c IS NOT NULL THEN ' WITH CHECK (' || v_c || ')' ELSE '' END;
  END LOOP;
END $$;
