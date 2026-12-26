-- ===========================================================================
-- Cupo mensual de las ayudas con IA
-- ===========================================================================
-- Sugerencias, notas de voz, respuestas en audio y análisis de suscripciones se cuentan juntos como 'assist'.
-- Solo amplía los valores admitidos: ningún dato existente cambia.

alter table public.ai_usage drop constraint ai_usage_feature_check;
alter table public.ai_usage
  add constraint ai_usage_feature_check check (feature in ('message', 'receipt', 'itinerary', 'assist'));
