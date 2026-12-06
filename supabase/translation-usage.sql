-- Remove os contadores antigos de uso de tradução e suas funções.
-- Não executa alterações em cartões ou no histórico de estudo.
drop function if exists public.reserve_card_translation_usage(uuid, integer, integer, integer);
drop function if exists public.reserve_card_translation_characters(uuid, integer, integer);
drop table if exists public.translation_daily_usage;
drop table if exists public.translation_monthly_usage;

notify pgrst, 'reload schema';
