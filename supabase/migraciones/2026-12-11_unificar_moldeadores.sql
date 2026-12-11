-- 2026-12-11 · Unificar nombres de moldeadores con el nombre completo de RRHH (aplicado con OK de Angie).
-- En la ORD-MOL-0012 se escribieron a mano en corto; la analítica los contaba como otra persona.
-- Resultado: 39 líneas de ordenes_moldeo_piezas y 8 no_conformidades.
update ordenes_moldeo_piezas set asignado_a = case asignado_a
  when 'JAVIER BOLAÑOS'    then 'JAVIER BOLAÑOS GUASCA'
  when 'DANIEL VILLAREAL'  then 'ANGEL DANIEL VILLARREAL AVELLA'
  when 'ANTONIO VILLAREAL' then 'YUSAKI ANTONIO VILLARREAL AVELLA' end
where asignado_a in ('JAVIER BOLAÑOS','DANIEL VILLAREAL','ANTONIO VILLAREAL');

update no_conformidades set moldeador = case moldeador
  when 'JAVIER BOLAÑOS'    then 'JAVIER BOLAÑOS GUASCA'
  when 'DANIEL VILLAREAL'  then 'ANGEL DANIEL VILLARREAL AVELLA'
  when 'ANTONIO VILLAREAL' then 'YUSAKI ANTONIO VILLARREAL AVELLA' end
where moldeador in ('JAVIER BOLAÑOS','DANIEL VILLAREAL','ANTONIO VILLAREAL');
