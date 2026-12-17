-- Todas las cuentas de FC piden tercero (Angie, 17/12/2026: "recuerda, todas las cuentas piden tercero").
-- La regla ya la cumple conta_contabilizar_interno con exige_tercero; aquí solo se enciende en todas
-- y las cuentas nuevas nacen con ella. Remisión, compra, recibo y pago ya ponen tercero en cada renglón.
-- Se puede correr varias veces.
ALTER TABLE public.conta_cuentas ALTER COLUMN exige_tercero SET DEFAULT true;
UPDATE public.conta_cuentas SET exige_tercero = true WHERE NOT exige_tercero;
