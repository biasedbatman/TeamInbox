-- These helpers reference only row fields or PostgreSQL built-ins.
ALTER FUNCTION public.update_updated_at_column() SET search_path = '';
ALTER FUNCTION public._bcast_cols_for_status(text) SET search_path = '';
ALTER FUNCTION public.update_ai_configs_updated_at() SET search_path = '';
ALTER FUNCTION public.update_ai_knowledge_documents_updated_at() SET search_path = '';
