-- Bolão do Hexa — 0004: privilégios da Data API
--
-- Projetos Supabase novos não concedem mais SELECT/INSERT/UPDATE/DELETE
-- automaticamente aos papéis da API em tabelas do schema public.
-- Sem isso, usuários logados recebem "permission denied" mesmo com RLS correta.
--
-- Segurança: TODAS as tabelas têm RLS ativada (migrações 0001–0003), então
-- estes GRANTs só liberam o que as policies permitem. O papel `anon`
-- (não logado) continua sem acesso nenhum.

grant usage on schema public to authenticated, service_role;

-- Usuários logados: acesso filtrado pelas policies de RLS.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Edge Functions (sync-placares / sync-sugestoes) usam service_role.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Objetos criados no futuro herdam os mesmos privilégios.
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;
alter default privileges in schema public
  grant execute on functions to authenticated;
alter default privileges in schema public
  grant all on tables to service_role;
alter default privileges in schema public
  grant all on sequences to service_role;
alter default privileges in schema public
  grant execute on functions to service_role;

-- Garante que visitantes não logados não executem funções.
revoke execute on all functions in schema public from anon;
