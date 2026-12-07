-- ==================== 0001_initial_schema.sql ====================

-- Bolão do Hexa — Schema inicial PostgreSQL / Supabase
-- Espelha as abas da planilha (Painel, Mural dos Campeões, Campeonatos, MVP Rodada, Palpites, Jogos, Config)

create extension if not exists pgcrypto;

-- 1. Temporadas (ex.: 2026, 2027) e parâmetros de pontuação da aba Config
create table if not exists public.temporadas (
  id uuid primary key default gen_random_uuid(),
  ano integer not null unique,
  titulo text not null,
  ativa boolean not null default true,
  config_pontuacao jsonb not null default '{
    "placarExato": 25,
    "vencedorEGols": 15,
    "vencedor": 10,
    "erro": 0,
    "regrasConfirmadas": false
  }'::jsonb,
  atualizado_em timestamptz not null default now(),
  criado_em timestamptz not null default now()
);

-- 2. Jogadores (desacoplado de auth.users para importar histórico antes do primeiro login)
create table if not exists public.jogadores (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  nome text not null unique,
  email text unique,
  papel text not null default 'jogador' check (papel in ('admin', 'jogador')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

-- 3. Campeonatos dentro de uma temporada
create table if not exists public.campeonatos (
  id uuid primary key default gen_random_uuid(),
  temporada_id uuid not null references public.temporadas(id) on delete cascade,
  nome text not null,
  slug text not null,
  peso numeric(6, 2) not null default 1.00,
  status text not null default 'ativo' check (status in ('ativo', 'encerrado')),
  ordem integer not null default 0,
  criado_em timestamptz not null default now(),
  unique (temporada_id, slug)
);

-- 4. Rodadas
create table if not exists public.rodadas (
  id uuid primary key default gen_random_uuid(),
  campeonato_id uuid not null references public.campeonatos(id) on delete cascade,
  numero integer not null,
  nome text not null,
  fecha_em timestamptz not null,
  status text not null default 'aberta' check (status in ('aberta', 'em_andamento', 'encerrada')),
  criado_em timestamptz not null default now(),
  unique (campeonato_id, numero)
);

-- 5. Jogos
create table if not exists public.jogos (
  id uuid primary key default gen_random_uuid(),
  rodada_id uuid not null references public.rodadas(id) on delete cascade,
  campeonato_id uuid not null references public.campeonatos(id) on delete cascade,
  mandante text not null,
  mandante_sigla text not null,
  visitante text not null,
  visitante_sigla text not null,
  data_hora timestamptz not null,
  fecha_em timestamptz not null,
  gols_mandante integer check (gols_mandante is null or gols_mandante >= 0),
  gols_visitante integer check (gols_visitante is null or gols_visitante >= 0),
  status text not null default 'agendado' check (status in ('agendado', 'ao_vivo', 'encerrado', 'adiado')),
  criado_em timestamptz not null default now()
);

-- 6. Palpites
create table if not exists public.palpites (
  id uuid primary key default gen_random_uuid(),
  jogo_id uuid not null references public.jogos(id) on delete cascade,
  jogador_id uuid not null references public.jogadores(id) on delete cascade,
  gols_mandante integer not null check (gols_mandante >= 0),
  gols_visitante integer not null check (gols_visitante >= 0),
  pontos integer,
  tipo_acerto text check (tipo_acerto is null or tipo_acerto in ('exato', 'vencedor_gols', 'vencedor', 'erro')),
  atualizado_em timestamptz not null default now(),
  unique (jogo_id, jogador_id)
);

-- 7. MVPs por rodada (permite histórico importado mesmo sem rodada detalhada)
create table if not exists public.mvp_rodadas (
  id uuid primary key default gen_random_uuid(),
  temporada_id uuid not null references public.temporadas(id) on delete cascade,
  rodada_id uuid references public.rodadas(id) on delete set null,
  referencia_nome text not null,
  jogador_id uuid not null references public.jogadores(id) on delete cascade,
  pontos integer not null default 0,
  criado_em timestamptz not null default now()
);

-- 8. Mural dos Campeões (resultado consolidado de campeonatos encerrados)
create table if not exists public.campeonatos_resultados (
  id uuid primary key default gen_random_uuid(),
  campeonato_id uuid not null unique references public.campeonatos(id) on delete cascade,
  campeao_jogador_id uuid not null references public.jogadores(id) on delete restrict,
  campeao_pontos integer not null,
  vice_jogador_id uuid not null references public.jogadores(id) on delete restrict,
  vice_pontos integer not null
);

-- 9. Histórico mensal consolidado (importado da planilha ou calculado)
create table if not exists public.pontos_mensais_historico (
  id uuid primary key default gen_random_uuid(),
  temporada_id uuid not null references public.temporadas(id) on delete cascade,
  jogador_id uuid not null references public.jogadores(id) on delete cascade,
  mes integer not null check (mes between 1 and 12),
  pontos integer not null default 0,
  origem text not null default 'calculado' check (origem in ('importado', 'calculado')),
  unique (temporada_id, jogador_id, mes)
);

-- Índices úteis
create index if not exists idx_jogos_campeonato on public.jogos (campeonato_id, data_hora);
create index if not exists idx_jogos_fecha_em on public.jogos (fecha_em);
create index if not exists idx_palpites_jogo on public.palpites (jogo_id);
create index if not exists idx_palpites_jogador on public.palpites (jogador_id);
create index if not exists idx_mvp_temporada on public.mvp_rodadas (temporada_id, jogador_id);

-- Helper: verifica se o usuário autenticado atual é admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.jogadores j
    where j.auth_user_id = auth.uid()
      and j.papel = 'admin'
      and j.ativo = true
  );
$$;

-- Trigger anti-fraude: impede criar/alterar palpite após o horário de fechamento do jogo
create or replace function public.fn_palpites_bloquear_apos_fechamento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fecha_em timestamptz;
  v_status text;
begin
  if public.is_admin() then
    new.atualizado_em = now();
    return new;
  end if;

  select j.fecha_em, j.status
    into v_fecha_em, v_status
    from public.jogos j
   where j.id = new.jogo_id;

  if v_fecha_em is null then
    raise exception 'Jogo não encontrado para o palpite.';
  end if;

  if now() >= v_fecha_em or v_status in ('ao_vivo', 'encerrado') then
    raise exception 'Palpites encerrados para este jogo.';
  end if;

  -- Jogador comum não pode atribuir pontos manualmente
  if tg_op = 'INSERT' then
    new.pontos = null;
    new.tipo_acerto = null;
  else
    new.pontos = old.pontos;
    new.tipo_acerto = old.tipo_acerto;
  end if;

  new.atualizado_em = now();
  return new;
end;
$$;

drop trigger if exists trg_palpites_bloquear_apos_fechamento on public.palpites;
create trigger trg_palpites_bloquear_apos_fechamento
before insert or update on public.palpites
for each row
execute function public.fn_palpites_bloquear_apos_fechamento();

-- Habilita RLS em todas as tabelas
alter table public.temporadas enable row level security;
alter table public.jogadores enable row level security;
alter table public.campeonatos enable row level security;
alter table public.rodadas enable row level security;
alter table public.jogos enable row level security;
alter table public.palpites enable row level security;
alter table public.mvp_rodadas enable row level security;
alter table public.campeonatos_resultados enable row level security;
alter table public.pontos_mensais_historico enable row level security;

-- Políticas de leitura para usuários autenticados
create policy "temporadas_select_auth" on public.temporadas
  for select to authenticated using (true);

create policy "jogadores_select_auth" on public.jogadores
  for select to authenticated using (true);

create policy "campeonatos_select_auth" on public.campeonatos
  for select to authenticated using (true);

create policy "rodadas_select_auth" on public.rodadas
  for select to authenticated using (true);

create policy "jogos_select_auth" on public.jogos
  for select to authenticated using (true);

create policy "mvp_rodadas_select_auth" on public.mvp_rodadas
  for select to authenticated using (true);

create policy "campeonatos_resultados_select_auth" on public.campeonatos_resultados
  for select to authenticated using (true);

create policy "pontos_mensais_select_auth" on public.pontos_mensais_historico
  for select to authenticated using (true);

-- Palpites: antes do fechamento, só o dono vê; após fechamento (ou admin), todos veem
create policy "palpites_select_anti_cola" on public.palpites
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.jogadores jg
       where jg.id = palpites.jogador_id
         and jg.auth_user_id = auth.uid()
    )
    or exists (
      select 1 from public.jogos j
       where j.id = palpites.jogo_id
         and (now() >= j.fecha_em or j.status in ('ao_vivo', 'encerrado'))
    )
  );

create policy "palpites_insert_dono_ou_admin" on public.palpites
  for insert to authenticated
  with check (
    public.is_admin()
    or exists (
      select 1 from public.jogadores jg
       where jg.id = palpites.jogador_id
         and jg.auth_user_id = auth.uid()
         and jg.ativo = true
    )
  );

create policy "palpites_update_dono_ou_admin" on public.palpites
  for update to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.jogadores jg
       where jg.id = palpites.jogador_id
         and jg.auth_user_id = auth.uid()
         and jg.ativo = true
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.jogadores jg
       where jg.id = palpites.jogador_id
         and jg.auth_user_id = auth.uid()
         and jg.ativo = true
    )
  );

create policy "palpites_delete_admin" on public.palpites
  for delete to authenticated
  using (public.is_admin());

-- Escrita restrita a admin nas tabelas de configuração e resultados
create policy "temporadas_write_admin" on public.temporadas
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "jogadores_write_admin" on public.jogadores
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "campeonatos_write_admin" on public.campeonatos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "rodadas_write_admin" on public.rodadas
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "jogos_write_admin" on public.jogos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "mvp_rodadas_write_admin" on public.mvp_rodadas
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "campeonatos_resultados_write_admin" on public.campeonatos_resultados
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "pontos_mensais_write_admin" on public.pontos_mensais_historico
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Views consolidadas
create or replace view public.v_ranking_temporada
with (security_invoker = true) as
with pontos_jogos as (
  select
    c.temporada_id,
    p.jogador_id,
    coalesce(sum(p.pontos), 0)::integer as pontos_palpites,
    count(*) filter (where p.tipo_acerto = 'exato')::integer as exatos
  from public.palpites p
  join public.jogos j on j.id = p.jogo_id
  join public.campeonatos c on c.id = j.campeonato_id
  group by c.temporada_id, p.jogador_id
),
pontos_hist as (
  select
    pm.temporada_id,
    pm.jogador_id,
    coalesce(sum(pm.pontos), 0)::integer as pontos_importados
  from public.pontos_mensais_historico pm
  where pm.origem = 'importado'
  group by pm.temporada_id, pm.jogador_id
),
mvps as (
  select
    m.temporada_id,
    m.jogador_id,
    count(*)::integer as total_mvps
  from public.mvp_rodadas m
  group by m.temporada_id, m.jogador_id
),
base as (
  select
    t.id as temporada_id,
    t.ano as temporada_ano,
    jg.id as jogador_id,
    jg.nome as jogador_nome,
    (coalesce(ph.pontos_importados, 0) + coalesce(pj.pontos_palpites, 0))::integer as total_pontos,
    coalesce(pj.exatos, 0)::integer as exatos,
    coalesce(mv.total_mvps, 0)::integer as mvps
  from public.temporadas t
  cross join public.jogadores jg
  left join pontos_hist ph on ph.temporada_id = t.id and ph.jogador_id = jg.id
  left join pontos_jogos pj on pj.temporada_id = t.id and pj.jogador_id = jg.id
  left join mvps mv on mv.temporada_id = t.id and mv.jogador_id = jg.id
  where jg.ativo = true
)
select
  temporada_id,
  temporada_ano,
  jogador_id,
  jogador_nome,
  total_pontos,
  (max(total_pontos) over (partition by temporada_id) - total_pontos)::integer as atras_do_lider,
  exatos,
  mvps,
  row_number() over (
    partition by temporada_id
    order by total_pontos desc, exatos desc, mvps desc, jogador_nome asc
  )::integer as posicao
from base;

create or replace view public.v_mural_campeoes
with (security_invoker = true) as
select
  cr.id,
  t.id as temporada_id,
  t.ano as temporada_ano,
  c.id as campeonato_id,
  c.nome as campeonato_nome,
  cr.campeao_jogador_id,
  jc.nome as campeao_nome,
  cr.campeao_pontos,
  cr.vice_jogador_id,
  jv.nome as vice_nome,
  cr.vice_pontos
from public.campeonatos_resultados cr
join public.campeonatos c on c.id = cr.campeonato_id
join public.temporadas t on t.id = c.temporada_id
join public.jogadores jc on jc.id = cr.campeao_jogador_id
join public.jogadores jv on jv.id = cr.vice_jogador_id
order by t.ano desc, c.ordem asc;


-- ==================== 0002_api_football_and_history.sql ====================

-- Bolão do Hexa — Regras oficiais da planilha 2026 + histórico + suporte API-Football

-- 1. Atualiza default da configuração oficial de pontuação em temporadas
alter table public.temporadas
  alter column config_pontuacao set default '{
    "placarExato": 25,
    "empateDiferente": 15,
    "vencedorGolsVencedor": 18,
    "vencedorSaldoGols": 15,
    "vencedorGolsPerdedor": 12,
    "soVencedor": 10,
    "erro": 0,
    "placarQueVale": "com_prorrogacao",
    "minutosAposInicioParaBuscarPlacar": 120,
    "fusoHorario": "America/Sao_Paulo",
    "regrasConfirmadas": true
  }'::jsonb;

-- 2. Campeonatos: flag para distinguir campeonatos do painel de buckets "Histórico *"
alter table public.campeonatos
  add column if not exists exibir_ranking boolean not null default true;

-- 3. Mural: adiciona 3º lugar conforme aba Mural dos Campeões
alter table public.campeonatos_resultados
  add column if not exists terceiro_jogador_id uuid references public.jogadores(id) on delete restrict,
  add column if not exists terceiro_pontos integer;

-- 4. Jogos: torna rodada_id opcional e adiciona metadados da planilha e API-Football
alter table public.jogos
  alter column rodada_id drop not null,
  add column if not exists chave_planilha text unique,
  add column if not exists api_fixture_id integer unique,
  add column if not exists status_api text,
  add column if not exists gols_mandante_api integer check (gols_mandante_api is null or gols_mandante_api >= 0),
  add column if not exists gols_visitante_api integer check (gols_visitante_api is null or gols_visitante_api >= 0),
  add column if not exists gols_mandante_manual integer check (gols_mandante_manual is null or gols_mandante_manual >= 0),
  add column if not exists gols_visitante_manual integer check (gols_visitante_manual is null or gols_visitante_manual >= 0),
  add column if not exists placar_buscado_em timestamptz,
  add column if not exists semana_fim date,
  add column if not exists mes_referencia date;

create index if not exists idx_jogos_mes_ref on public.jogos (mes_referencia);
create index if not exists idx_jogos_semana_fim on public.jogos (semana_fim);
create index if not exists idx_jogos_api_pendentes
  on public.jogos (status, data_hora)
  where api_fixture_id is not null;

-- 5. Palpites: aceita linhas históricas com pontos_manual e adiciona 7 tipos oficiais de acerto
alter table public.palpites
  alter column gols_mandante drop not null,
  alter column gols_visitante drop not null,
  add column if not exists fora_do_prazo boolean not null default false,
  add column if not exists pontos_manual integer,
  add column if not exists obs text;

alter table public.palpites
  drop constraint if exists chk_palpites_placar_ou_manual;
alter table public.palpites
  add constraint chk_palpites_placar_ou_manual
  check ((gols_mandante is not null and gols_visitante is not null) or pontos_manual is not null);

alter table public.palpites
  drop constraint if exists palpites_tipo_acerto_check;
alter table public.palpites
  add constraint palpites_tipo_acerto_check
  check (
    tipo_acerto is null
    or tipo_acerto in (
      'exato',
      'empate_diferente',
      'vencedor_gols_vencedor',
      'vencedor_saldo',
      'vencedor_gols_perdedor',
      'vencedor',
      'erro'
    )
  );

-- Atualiza trigger para permitir carga histórica (postgres/service_role) e exigir placar para jogador comum
create or replace function public.fn_palpites_bloquear_apos_fechamento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fecha_em timestamptz;
  v_status text;
  v_privilegiado boolean;
begin
  v_privilegiado := (
    public.is_admin()
    or current_user in ('postgres', 'supabase_admin', 'service_role')
    or coalesce(auth.role(), '') = 'service_role'
  );

  if v_privilegiado then
    new.atualizado_em = coalesce(new.atualizado_em, now());
    return new;
  end if;

  if new.gols_mandante is null or new.gols_visitante is null then
    raise exception 'Informe os gols do mandante e do visitante.';
  end if;

  select j.fecha_em, j.status
    into v_fecha_em, v_status
    from public.jogos j
   where j.id = new.jogo_id;

  if v_fecha_em is null then
    raise exception 'Jogo não encontrado para o palpite.';
  end if;

  if now() >= v_fecha_em or v_status in ('ao_vivo', 'encerrado') then
    raise exception 'Palpites encerrados para este jogo.';
  end if;

  if tg_op = 'INSERT' then
    new.pontos = null;
    new.tipo_acerto = null;
    new.pontos_manual = null;
    new.fora_do_prazo = false;
  else
    new.pontos = old.pontos;
    new.tipo_acerto = old.tipo_acerto;
    new.pontos_manual = old.pontos_manual;
    new.fora_do_prazo = old.fora_do_prazo;
  end if;

  new.atualizado_em = now();
  return new;
end;
$$;

-- 6. Novas tabelas auxiliares da planilha e integração API-Football
create table if not exists public.saldos_campeonatos (
  id uuid primary key default gen_random_uuid(),
  temporada_id uuid not null references public.temporadas(id) on delete cascade,
  campeonato_id uuid not null references public.campeonatos(id) on delete cascade,
  jogador_id uuid not null references public.jogadores(id) on delete cascade,
  pontos_base integer not null default 0,
  origem text not null default 'excel_2026',
  unique (temporada_id, campeonato_id, jogador_id)
);

create table if not exists public.saldos_mvps_ajuste (
  id uuid primary key default gen_random_uuid(),
  temporada_id uuid not null references public.temporadas(id) on delete cascade,
  jogador_id uuid not null references public.jogadores(id) on delete cascade,
  ajuste_mvps integer not null default 0,
  obs text,
  unique (temporada_id, jogador_id)
);

create table if not exists public.mvp_meses (
  id uuid primary key default gen_random_uuid(),
  temporada_id uuid not null references public.temporadas(id) on delete cascade,
  mes integer not null check (mes between 1 and 12),
  jogador_id uuid not null references public.jogadores(id) on delete cascade,
  pontos integer not null default 0,
  status text not null default 'encerrado' check (status in ('encerrado', 'em_andamento')),
  unique (temporada_id, mes, jogador_id)
);

create table if not exists public.ligas_preferencias (
  id uuid primary key default gen_random_uuid(),
  temporada_id uuid not null references public.temporadas(id) on delete cascade,
  usar boolean not null default true,
  liga text not null,
  pais text not null,
  api_league_id integer not null,
  campeonato_bolao text not null,
  prioridade integer not null default 2 check (prioridade between 1 and 3),
  max_jogos_dia integer not null default 5,
  vale_a_partir_de date,
  nome_na_api text,
  unique (temporada_id, api_league_id, campeonato_bolao)
);

create table if not exists public.de_para_times (
  id uuid primary key default gen_random_uuid(),
  nome_grupo text not null unique,
  nome_api text not null,
  obs text
);

create table if not exists public.sugestoes_jogos (
  id uuid primary key default gen_random_uuid(),
  api_fixture_id integer not null unique,
  data_hora timestamptz not null,
  liga_nome text not null,
  campeonato_bolao text not null,
  mandante text not null,
  visitante text not null,
  prioridade integer not null default 2,
  incluir boolean not null default false,
  importado_em timestamptz,
  criado_em timestamptz not null default now()
);

alter table public.saldos_campeonatos enable row level security;
alter table public.saldos_mvps_ajuste enable row level security;
alter table public.mvp_meses enable row level security;
alter table public.ligas_preferencias enable row level security;
alter table public.de_para_times enable row level security;
alter table public.sugestoes_jogos enable row level security;

create policy "saldos_campeonatos_select_auth" on public.saldos_campeonatos
  for select to authenticated using (true);
create policy "saldos_campeonatos_write_admin" on public.saldos_campeonatos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "saldos_mvps_ajuste_select_auth" on public.saldos_mvps_ajuste
  for select to authenticated using (true);
create policy "saldos_mvps_ajuste_write_admin" on public.saldos_mvps_ajuste
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "mvp_meses_select_auth" on public.mvp_meses
  for select to authenticated using (true);
create policy "mvp_meses_write_admin" on public.mvp_meses
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "ligas_preferencias_select_auth" on public.ligas_preferencias
  for select to authenticated using (true);
create policy "ligas_preferencias_write_admin" on public.ligas_preferencias
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "de_para_times_select_auth" on public.de_para_times
  for select to authenticated using (true);
create policy "de_para_times_write_admin" on public.de_para_times
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "sugestoes_jogos_select_auth" on public.sugestoes_jogos
  for select to authenticated using (true);
create policy "sugestoes_jogos_write_admin" on public.sugestoes_jogos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- 7. Função SQL oficial de pontuação (Config + Palpites!N1)
create or replace function public.calcular_pontos_palpite(
  p_m integer,
  p_v integer,
  r_m integer,
  r_v integer,
  cfg jsonb default null
)
returns table (pontos integer, tipo_acerto text)
language plpgsql
immutable
as $$
declare
  v_exato integer := coalesce((cfg->>'placarExato')::integer, 25);
  v_empate integer := coalesce((cfg->>'empateDiferente')::integer, 15);
  v_venc_gols integer := coalesce((cfg->>'vencedorGolsVencedor')::integer, 18);
  v_saldo integer := coalesce((cfg->>'vencedorSaldoGols')::integer, 15);
  v_perd_gols integer := coalesce((cfg->>'vencedorGolsPerdedor')::integer, 12);
  v_so_venc integer := coalesce((cfg->>'soVencedor')::integer, 10);
  v_erro integer := coalesce((cfg->>'erro')::integer, 0);
begin
  if p_m is null or p_v is null or r_m is null or r_v is null then
    return;
  end if;

  if p_m = r_m and p_v = r_v then
    return query select v_exato, 'exato'::text;
    return;
  end if;

  if p_m = p_v and r_m = r_v then
    return query select v_empate, 'empate_diferente'::text;
    return;
  end if;

  if sign(p_m - p_v) <> sign(r_m - r_v) then
    return query select v_erro, 'erro'::text;
    return;
  end if;

  if (case when r_m > r_v then p_m = r_m else p_v = r_v end) then
    return query select v_venc_gols, 'vencedor_gols_vencedor'::text;
    return;
  end if;

  if (p_m - p_v) = (r_m - r_v) then
    return query select v_saldo, 'vencedor_saldo'::text;
    return;
  end if;

  if (case when r_m > r_v then p_v = r_v else p_m = r_m end) then
    return query select v_perd_gols, 'vencedor_gols_perdedor'::text;
    return;
  end if;

  return query select v_so_venc, 'vencedor'::text;
end;
$$;

-- 8. Recalcula todos os palpites de um jogo encerrado (respeitando override manual)
create or replace function public.recalcular_jogo(p_jogo_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r_m integer;
  v_r_v integer;
  v_cfg jsonb;
  v_peso numeric;
  v_count integer := 0;
begin
  if not (
    public.is_admin()
    or current_user in ('postgres', 'supabase_admin', 'service_role')
    or coalesce(auth.role(), '') = 'service_role'
  ) then
    raise exception 'Apenas administradores podem recalcular placares.';
  end if;

  select
    coalesce(j.gols_mandante_manual, j.gols_mandante_api, j.gols_mandante),
    coalesce(j.gols_visitante_manual, j.gols_visitante_api, j.gols_visitante),
    t.config_pontuacao,
    c.peso
  into v_r_m, v_r_v, v_cfg, v_peso
  from public.jogos j
  join public.campeonatos c on c.id = j.campeonato_id
  join public.temporadas t on t.id = c.temporada_id
  where j.id = p_jogo_id;

  if v_r_m is null or v_r_v is null then
    return 0;
  end if;

  update public.jogos
     set gols_mandante = v_r_m,
         gols_visitante = v_r_v,
         status = 'encerrado'
   where id = p_jogo_id;

  update public.palpites p
     set pontos = case
           when p.pontos_manual is not null then p.pontos_manual
           when p.fora_do_prazo then 0
           when p.gols_mandante is null or p.gols_visitante is null then 0
           else round(calc.pontos * coalesce(v_peso, 1))::integer
         end,
         tipo_acerto = case
           when p.fora_do_prazo then 'erro'
           when p.gols_mandante is null or p.gols_visitante is null then null
           else calc.tipo_acerto
         end
    from lateral public.calcular_pontos_palpite(p.gols_mandante, p.gols_visitante, v_r_m, v_r_v, v_cfg) calc
   where p.jogo_id = p_jogo_id
     and p.gols_mandante is not null
     and p.gols_visitante is not null;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- 9. Views consolidadas fiéis às abas Painel, Campeonatos, MVP Rodada e Mural
drop view if exists public.v_ranking_temporada;
drop view if exists public.v_mural_campeoes;

create or replace view public.v_mvp_rodada
with (security_invoker = true) as
with por_semana as (
  select
    c.temporada_id,
    j.semana_fim,
    p.jogador_id,
    coalesce(sum(p.pontos), 0)::integer as pontos
  from public.palpites p
  join public.jogos j on j.id = p.jogo_id
  join public.campeonatos c on c.id = j.campeonato_id
  join public.jogadores jg on jg.id = p.jogador_id
  where jg.ativo = true
    and j.semana_fim is not null
  group by c.temporada_id, j.semana_fim, p.jogador_id
),
semanas_encerradas as (
  select
    ps.*,
    max(ps.pontos) over (partition by ps.temporada_id, ps.semana_fim) as max_pontos
  from por_semana ps
  where ps.semana_fim >= date '2026-03-07'
    and ps.semana_fim < (current_date - ((extract(dow from current_date)::integer + 1) % 7))
)
select
  temporada_id,
  semana_fim,
  jogador_id,
  pontos,
  (pontos = max_pontos and max_pontos > 0) as eh_mvp
from semanas_encerradas;

create or replace view public.v_ranking_campeonato
with (security_invoker = true) as
with palp_camp as (
  select
    c.temporada_id,
    c.id as campeonato_id,
    p.jogador_id,
    coalesce(sum(p.pontos), 0)::integer as pontos_palpites
  from public.palpites p
  join public.jogos j on j.id = p.jogo_id
  join public.campeonatos c on c.id = j.campeonato_id
  group by c.temporada_id, c.id, p.jogador_id
)
select
  c.temporada_id,
  c.id as campeonato_id,
  c.nome as campeonato_nome,
  c.status,
  c.ordem,
  jg.id as jogador_id,
  jg.nome as jogador_nome,
  (coalesce(sc.pontos_base, 0) + coalesce(pc.pontos_palpites, 0))::integer as pontos,
  row_number() over (
    partition by c.id
    order by (coalesce(sc.pontos_base, 0) + coalesce(pc.pontos_palpites, 0)) desc, jg.nome asc
  )::integer as posicao
from public.campeonatos c
cross join public.jogadores jg
left join public.saldos_campeonatos sc
  on sc.campeonato_id = c.id and sc.jogador_id = jg.id
left join palp_camp pc
  on pc.campeonato_id = c.id and pc.jogador_id = jg.id
where jg.ativo = true
  and c.exibir_ranking = true;

create or replace view public.v_ranking_temporada
with (security_invoker = true) as
with pontos_jogos as (
  select
    c.temporada_id,
    p.jogador_id,
    coalesce(sum(p.pontos), 0)::integer as total_pontos,
    count(*) filter (where p.tipo_acerto = 'exato')::integer as exatos
  from public.palpites p
  join public.jogos j on j.id = p.jogo_id
  join public.campeonatos c on c.id = j.campeonato_id
  group by c.temporada_id, p.jogador_id
),
mvps_calc as (
  select
    temporada_id,
    jogador_id,
    count(*) filter (where eh_mvp)::integer as mvps_semanais
  from public.v_mvp_rodada
  group by temporada_id, jogador_id
),
mvps_mes as (
  select
    temporada_id,
    jogador_id,
    count(*) filter (where status = 'encerrado')::integer as total_mvps_mes
  from public.mvp_meses
  group by temporada_id, jogador_id
),
base as (
  select
    t.id as temporada_id,
    t.ano as temporada_ano,
    jg.id as jogador_id,
    jg.nome as jogador_nome,
    coalesce(pj.total_pontos, 0)::integer as total_pontos,
    coalesce(pj.exatos, 0)::integer as exatos,
    (coalesce(mc.mvps_semanais, 0) + coalesce(adj.ajuste_mvps, 0))::integer as mvps,
    coalesce(mm.total_mvps_mes, 0)::integer as mvps_mes
  from public.temporadas t
  cross join public.jogadores jg
  left join pontos_jogos pj on pj.temporada_id = t.id and pj.jogador_id = jg.id
  left join mvps_calc mc on mc.temporada_id = t.id and mc.jogador_id = jg.id
  left join public.saldos_mvps_ajuste adj on adj.temporada_id = t.id and adj.jogador_id = jg.id
  left join mvps_mes mm on mm.temporada_id = t.id and mm.jogador_id = jg.id
  where jg.ativo = true
)
select
  temporada_id,
  temporada_ano,
  jogador_id,
  jogador_nome,
  total_pontos,
  (max(total_pontos) over (partition by temporada_id) - total_pontos)::integer as atras_do_lider,
  exatos,
  mvps,
  mvps_mes,
  row_number() over (
    partition by temporada_id
    order by total_pontos desc, exatos desc, mvps desc, jogador_nome asc
  )::integer as posicao
from base;

create or replace view public.v_mural_campeoes
with (security_invoker = true) as
select
  cr.id,
  t.id as temporada_id,
  t.ano as temporada_ano,
  c.id as campeonato_id,
  c.nome as campeonato_nome,
  cr.campeao_jogador_id,
  jc.nome as campeao_nome,
  cr.campeao_pontos,
  cr.vice_jogador_id,
  jv.nome as vice_nome,
  cr.vice_pontos,
  cr.terceiro_jogador_id,
  jt.nome as terceiro_nome,
  cr.terceiro_pontos
from public.campeonatos_resultados cr
join public.campeonatos c on c.id = cr.campeonato_id
join public.temporadas t on t.id = c.temporada_id
join public.jogadores jc on jc.id = cr.campeao_jogador_id
join public.jogadores jv on jv.id = cr.vice_jogador_id
left join public.jogadores jt on jt.id = cr.terceiro_jogador_id
order by t.ano desc, c.ordem asc;


-- ==================== 0003_multi_bolao_and_auth.sql ====================

-- Bolão do Hexa — Preparação Multi-Bolão + Vínculo de Autenticação + Pontos Mensais RPC

-- 1. Tabelas multi-bolão (mantendo jogos globais compartilháveis entre bolões)
create table if not exists public.boloes (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  nome text not null,
  codigo_convite text not null unique,
  plano text not null default 'free' check (plano in ('free', 'pro')),
  dono_jogador_id uuid references public.jogadores(id) on delete set null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table if not exists public.bolao_membros (
  bolao_id uuid not null references public.boloes(id) on delete cascade,
  jogador_id uuid not null references public.jogadores(id) on delete cascade,
  papel text not null default 'jogador' check (papel in ('admin', 'jogador')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  primary key (bolao_id, jogador_id)
);

-- Garante o bolão padrão (Bolão do Hexa) com UUID estável
insert into public.boloes (id, slug, nome, codigo_convite, plano, ativo)
values (
  '11111111-1111-5111-8111-111111112026',
  'bolao-do-hexa',
  'Bolão do Hexa',
  'HEXA2026',
  'pro',
  true
)
on conflict (slug) do update set
  nome = excluded.nome,
  plano = excluded.plano,
  ativo = excluded.ativo;

-- Preenche dono se Rodrigo já existir e vincula jogadores existentes ao bolão padrão
update public.boloes b
   set dono_jogador_id = jg.id
  from public.jogadores jg
 where b.id = '11111111-1111-5111-8111-111111112026'
   and b.dono_jogador_id is null
   and jg.nome = 'Rodrigo';

insert into public.bolao_membros (bolao_id, jogador_id, papel, ativo)
select
  '11111111-1111-5111-8111-111111112026',
  jg.id,
  jg.papel,
  jg.ativo
from public.jogadores jg
on conflict (bolao_id, jogador_id) do nothing;

-- 2. Adiciona bolao_id em temporadas, palpites e mvp_rodadas com backfill
alter table public.temporadas
  add column if not exists bolao_id uuid references public.boloes(id) on delete cascade;

update public.temporadas
   set bolao_id = '11111111-1111-5111-8111-111111112026'
 where bolao_id is null;

alter table public.temporadas
  alter column bolao_id set not null;

alter table public.temporadas
  drop constraint if exists temporadas_ano_key;
alter table public.temporadas
  drop constraint if exists temporadas_bolao_ano_key;
alter table public.temporadas
  add constraint temporadas_bolao_ano_key unique (bolao_id, ano);

alter table public.palpites
  add column if not exists bolao_id uuid references public.boloes(id) on delete cascade;

update public.palpites
   set bolao_id = '11111111-1111-5111-8111-111111112026'
 where bolao_id is null;

alter table public.palpites
  alter column bolao_id set not null;

alter table public.palpites
  drop constraint if exists palpites_jogo_id_jogador_id_key;
alter table public.palpites
  drop constraint if exists palpites_bolao_jogo_jogador_key;
alter table public.palpites
  add constraint palpites_bolao_jogo_jogador_key unique (bolao_id, jogo_id, jogador_id);

create index if not exists idx_palpites_bolao_jogo on public.palpites (bolao_id, jogo_id);

alter table public.mvp_rodadas
  add column if not exists bolao_id uuid references public.boloes(id) on delete cascade;

update public.mvp_rodadas
   set bolao_id = '11111111-1111-5111-8111-111111112026'
 where bolao_id is null;

alter table public.mvp_rodadas
  alter column bolao_id set not null;

-- 3. Funções helper multi-bolão (security definer evita recursão em RLS)
create or replace function public.is_membro_bolao(p_bolao_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.bolao_membros bm
    join public.jogadores jg on jg.id = bm.jogador_id
    where bm.bolao_id = p_bolao_id
      and bm.ativo = true
      and jg.ativo = true
      and jg.auth_user_id = auth.uid()
  );
$$;

create or replace function public.is_admin_bolao(p_bolao_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin() or exists (
    select 1
    from public.bolao_membros bm
    join public.jogadores jg on jg.id = bm.jogador_id
    where bm.bolao_id = p_bolao_id
      and bm.ativo = true
      and bm.papel = 'admin'
      and jg.ativo = true
      and jg.auth_user_id = auth.uid()
  );
$$;

-- Vincula usuário autenticado (Magic Link / senha) ao seu registro pré-cadastrado pelo e-mail
create or replace function public.vincular_conta_por_email()
returns table (
  jogador_id uuid,
  nome text,
  papel text,
  bolao_id uuid,
  bolao_slug text,
  bolao_nome text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_jogador_id uuid;
begin
  if v_uid is null then
    return;
  end if;

  select lower(trim(u.email))
    into v_email
    from auth.users u
   where u.id = v_uid;

  select jg.id
    into v_jogador_id
    from public.jogadores jg
   where jg.auth_user_id = v_uid
     and jg.ativo = true
   limit 1;

  if v_jogador_id is null and v_email is not null then
    update public.jogadores jg
       set auth_user_id = v_uid
     where jg.auth_user_id is null
       and jg.ativo = true
       and lower(trim(jg.email)) = v_email
     returning jg.id into v_jogador_id;
  end if;

  if v_jogador_id is null then
    return;
  end if;

  return query
  select
    jg.id as jogador_id,
    jg.nome,
    coalesce(bm.papel, jg.papel) as papel,
    b.id as bolao_id,
    b.slug as bolao_slug,
    b.nome as bolao_nome
  from public.jogadores jg
  join public.bolao_membros bm
    on bm.jogador_id = jg.id
   and bm.ativo = true
  join public.boloes b
    on b.id = bm.bolao_id
   and b.ativo = true
  where jg.id = v_jogador_id
  order by (b.slug = 'bolao-do-hexa') desc, b.criado_em asc
  limit 1;
end;
$$;

-- Agrega pontos mensais no servidor sem baixar 20k linhas para o navegador
create or replace function public.obter_pontos_mensais(p_temporada_id uuid)
returns table (
  jogador_id uuid,
  jogador_nome text,
  mes integer,
  pontos integer
)
language sql
stable
security invoker
set search_path = public
as $$
  with temporada_alvo as (
    select t.id, t.bolao_id, t.ano
    from public.temporadas t
    where t.id = p_temporada_id
  ),
  membros as (
    select jg.id as jogador_id, jg.nome as jogador_nome, ta.bolao_id, ta.ano
    from temporada_alvo ta
    join public.bolao_membros bm on bm.bolao_id = ta.bolao_id and bm.ativo = true
    join public.jogadores jg on jg.id = bm.jogador_id and jg.ativo = true
  ),
  meses as (
    select generate_series(1, 12) as mes
  ),
  soma as (
    select
      p.jogador_id,
      extract(month from coalesce(j.mes_referencia, date_trunc('month', j.data_hora at time zone 'America/Sao_Paulo')::date))::integer as mes,
      coalesce(sum(p.pontos), 0)::integer as pontos
    from public.palpites p
    join public.jogos j on j.id = p.jogo_id
    join temporada_alvo ta on ta.bolao_id = p.bolao_id
    where extract(year from coalesce(j.mes_referencia, date_trunc('month', j.data_hora at time zone 'America/Sao_Paulo')::date))::integer = ta.ano
    group by p.jogador_id, 2
  )
  select
    m.jogador_id,
    m.jogador_nome,
    ms.mes,
    coalesce(s.pontos, 0)::integer as pontos
  from membros m
  cross join meses ms
  left join soma s on s.jogador_id = m.jogador_id and s.mes = ms.mes
  order by m.jogador_nome asc, ms.mes asc;
$$;

-- 4. Atualiza RLS para bolões, membros, temporadas e palpites
alter table public.boloes enable row level security;
alter table public.bolao_membros enable row level security;

drop policy if exists "boloes_select_membro" on public.boloes;
create policy "boloes_select_membro" on public.boloes
  for select to authenticated
  using (public.is_membro_bolao(id) or public.is_admin());

drop policy if exists "boloes_write_admin" on public.boloes;
create policy "boloes_write_admin" on public.boloes
  for all to authenticated
  using (public.is_admin_bolao(id))
  with check (public.is_admin_bolao(id));

drop policy if exists "bolao_membros_select_membro" on public.bolao_membros;
create policy "bolao_membros_select_membro" on public.bolao_membros
  for select to authenticated
  using (public.is_membro_bolao(bolao_id) or public.is_admin());

drop policy if exists "bolao_membros_write_admin" on public.bolao_membros;
create policy "bolao_membros_write_admin" on public.bolao_membros
  for all to authenticated
  using (public.is_admin_bolao(bolao_id))
  with check (public.is_admin_bolao(bolao_id));

drop policy if exists "temporadas_select_auth" on public.temporadas;
create policy "temporadas_select_auth" on public.temporadas
  for select to authenticated
  using (public.is_membro_bolao(bolao_id) or public.is_admin());

drop policy if exists "temporadas_write_admin" on public.temporadas;
create policy "temporadas_write_admin" on public.temporadas
  for all to authenticated
  using (public.is_admin_bolao(bolao_id))
  with check (public.is_admin_bolao(bolao_id));

drop policy if exists "palpites_select_anti_cola" on public.palpites;
create policy "palpites_select_anti_cola" on public.palpites
  for select to authenticated
  using (
    public.is_admin_bolao(bolao_id)
    or (
      public.is_membro_bolao(bolao_id)
      and (
        exists (
          select 1 from public.jogadores jg
           where jg.id = palpites.jogador_id
             and jg.auth_user_id = auth.uid()
        )
        or exists (
          select 1 from public.jogos j
           where j.id = palpites.jogo_id
             and (now() >= j.fecha_em or j.status in ('ao_vivo', 'encerrado'))
        )
      )
    )
  );

drop policy if exists "palpites_insert_dono_ou_admin" on public.palpites;
create policy "palpites_insert_dono_ou_admin" on public.palpites
  for insert to authenticated
  with check (
    public.is_admin_bolao(bolao_id)
    or (
      public.is_membro_bolao(bolao_id)
      and exists (
        select 1 from public.jogadores jg
         where jg.id = palpites.jogador_id
           and jg.auth_user_id = auth.uid()
           and jg.ativo = true
      )
    )
  );

drop policy if exists "palpites_update_dono_ou_admin" on public.palpites;
create policy "palpites_update_dono_ou_admin" on public.palpites
  for update to authenticated
  using (
    public.is_admin_bolao(bolao_id)
    or (
      public.is_membro_bolao(bolao_id)
      and exists (
        select 1 from public.jogadores jg
         where jg.id = palpites.jogador_id
           and jg.auth_user_id = auth.uid()
           and jg.ativo = true
      )
    )
  )
  with check (
    public.is_admin_bolao(bolao_id)
    or (
      public.is_membro_bolao(bolao_id)
      and exists (
        select 1 from public.jogadores jg
         where jg.id = palpites.jogador_id
           and jg.auth_user_id = auth.uid()
           and jg.ativo = true
      )
    )
  );

drop policy if exists "palpites_delete_admin" on public.palpites;
create policy "palpites_delete_admin" on public.palpites
  for delete to authenticated
  using (public.is_admin_bolao(bolao_id));

-- 5. Atualiza recalcular_jogo para suportar múltiplos bolões sobre o mesmo jogo global
create or replace function public.recalcular_jogo(p_jogo_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r_m integer;
  v_r_v integer;
  v_peso numeric;
  v_ano integer;
  v_default_cfg jsonb;
  v_count integer := 0;
begin
  if not (
    public.is_admin()
    or current_user in ('postgres', 'supabase_admin', 'service_role')
    or coalesce(auth.role(), '') = 'service_role'
  ) then
    raise exception 'Apenas administradores podem recalcular placares.';
  end if;

  select
    coalesce(j.gols_mandante_manual, j.gols_mandante_api, j.gols_mandante),
    coalesce(j.gols_visitante_manual, j.gols_visitante_api, j.gols_visitante),
    c.peso,
    t.ano,
    t.config_pontuacao
  into v_r_m, v_r_v, v_peso, v_ano, v_default_cfg
  from public.jogos j
  join public.campeonatos c on c.id = j.campeonato_id
  join public.temporadas t on t.id = c.temporada_id
  where j.id = p_jogo_id;

  if v_r_m is null or v_r_v is null then
    return 0;
  end if;

  update public.jogos
     set gols_mandante = v_r_m,
         gols_visitante = v_r_v,
         status = 'encerrado'
   where id = p_jogo_id;

  update public.palpites p
     set pontos = case
           when p.pontos_manual is not null then p.pontos_manual
           when p.fora_do_prazo then 0
           when p.gols_mandante is null or p.gols_visitante is null then 0
           else round(calc.pontos * coalesce(v_peso, 1))::integer
         end,
         tipo_acerto = case
           when p.fora_do_prazo then 'erro'
           when p.gols_mandante is null or p.gols_visitante is null then null
           else calc.tipo_acerto
         end
    from lateral (
      select coalesce(
        (
          select tb.config_pontuacao
          from public.temporadas tb
          where tb.bolao_id = p.bolao_id
            and tb.ano = v_ano
          limit 1
        ),
        (
          select tb.config_pontuacao
          from public.temporadas tb
          where tb.bolao_id = p.bolao_id
            and tb.ativa = true
          order by tb.ano desc
          limit 1
        ),
        v_default_cfg
      ) as cfg
    ) cfg_sel,
    lateral public.calcular_pontos_palpite(p.gols_mandante, p.gols_visitante, v_r_m, v_r_v, cfg_sel.cfg) calc
   where p.jogo_id = p_jogo_id
     and p.gols_mandante is not null
     and p.gols_visitante is not null;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- 6. Recria views com bolao_id e filtro por bolao
drop view if exists public.v_ranking_temporada;
drop view if exists public.v_ranking_campeonato;
drop view if exists public.v_mvp_rodada;
drop view if exists public.v_mural_campeoes;

create or replace view public.v_mvp_rodada
with (security_invoker = true) as
with por_semana as (
  select
    p.bolao_id,
    t.id as temporada_id,
    j.semana_fim,
    p.jogador_id,
    coalesce(sum(p.pontos), 0)::integer as pontos
  from public.palpites p
  join public.jogos j on j.id = p.jogo_id
  join public.campeonatos c on c.id = j.campeonato_id
  join public.temporadas t on t.bolao_id = p.bolao_id and t.ano = (
    select tc.ano from public.temporadas tc where tc.id = c.temporada_id
  )
  join public.bolao_membros bm on bm.bolao_id = p.bolao_id and bm.jogador_id = p.jogador_id and bm.ativo = true
  join public.jogadores jg on jg.id = p.jogador_id and jg.ativo = true
  where j.semana_fim is not null
  group by p.bolao_id, t.id, j.semana_fim, p.jogador_id
),
semanas_encerradas as (
  select
    ps.*,
    max(ps.pontos) over (partition by ps.temporada_id, ps.semana_fim) as max_pontos
  from por_semana ps
  where ps.semana_fim >= date '2026-03-07'
    and ps.semana_fim < (current_date - ((extract(dow from current_date)::integer + 1) % 7))
)
select
  bolao_id,
  temporada_id,
  semana_fim,
  jogador_id,
  pontos,
  (pontos = max_pontos and max_pontos > 0) as eh_mvp
from semanas_encerradas;

create or replace view public.v_ranking_campeonato
with (security_invoker = true) as
with palp_camp as (
  select
    p.bolao_id,
    c.id as campeonato_id,
    p.jogador_id,
    coalesce(sum(p.pontos), 0)::integer as pontos_palpites
  from public.palpites p
  join public.jogos j on j.id = p.jogo_id
  join public.campeonatos c on c.id = j.campeonato_id
  group by p.bolao_id, c.id, p.jogador_id
)
select
  t.bolao_id,
  t.id as temporada_id,
  c.id as campeonato_id,
  c.nome as campeonato_nome,
  c.status,
  c.ordem,
  jg.id as jogador_id,
  jg.nome as jogador_nome,
  (coalesce(sc.pontos_base, 0) + coalesce(pc.pontos_palpites, 0))::integer as pontos,
  row_number() over (
    partition by t.bolao_id, c.id
    order by (coalesce(sc.pontos_base, 0) + coalesce(pc.pontos_palpites, 0)) desc, jg.nome asc
  )::integer as posicao
from public.temporadas t
join public.campeonatos c on c.temporada_id = t.id
join public.bolao_membros bm on bm.bolao_id = t.bolao_id and bm.ativo = true
join public.jogadores jg on jg.id = bm.jogador_id and jg.ativo = true
left join public.saldos_campeonatos sc
  on sc.temporada_id = t.id and sc.campeonato_id = c.id and sc.jogador_id = jg.id
left join palp_camp pc
  on pc.bolao_id = t.bolao_id and pc.campeonato_id = c.id and pc.jogador_id = jg.id
where c.exibir_ranking = true;

create or replace view public.v_ranking_temporada
with (security_invoker = true) as
with pontos_jogos as (
  select
    p.bolao_id,
    t.id as temporada_id,
    p.jogador_id,
    coalesce(sum(p.pontos), 0)::integer as total_pontos,
    count(*) filter (where p.tipo_acerto = 'exato')::integer as exatos
  from public.palpites p
  join public.jogos j on j.id = p.jogo_id
  join public.campeonatos c on c.id = j.campeonato_id
  join public.temporadas tc on tc.id = c.temporada_id
  join public.temporadas t on t.bolao_id = p.bolao_id and t.ano = tc.ano
  group by p.bolao_id, t.id, p.jogador_id
),
mvps_calc as (
  select
    temporada_id,
    jogador_id,
    count(*) filter (where eh_mvp)::integer as mvps_semanais
  from public.v_mvp_rodada
  group by temporada_id, jogador_id
),
mvps_mes as (
  select
    temporada_id,
    jogador_id,
    count(*) filter (where status = 'encerrado')::integer as total_mvps_mes
  from public.mvp_meses
  group by temporada_id, jogador_id
),
base as (
  select
    t.bolao_id,
    t.id as temporada_id,
    t.ano as temporada_ano,
    jg.id as jogador_id,
    jg.nome as jogador_nome,
    coalesce(pj.total_pontos, 0)::integer as total_pontos,
    coalesce(pj.exatos, 0)::integer as exatos,
    (coalesce(mc.mvps_semanais, 0) + coalesce(adj.ajuste_mvps, 0))::integer as mvps,
    coalesce(mm.total_mvps_mes, 0)::integer as mvps_mes
  from public.temporadas t
  join public.bolao_membros bm on bm.bolao_id = t.bolao_id and bm.ativo = true
  join public.jogadores jg on jg.id = bm.jogador_id and jg.ativo = true
  left join pontos_jogos pj on pj.temporada_id = t.id and pj.jogador_id = jg.id
  left join mvps_calc mc on mc.temporada_id = t.id and mc.jogador_id = jg.id
  left join public.saldos_mvps_ajuste adj on adj.temporada_id = t.id and adj.jogador_id = jg.id
  left join mvps_mes mm on mm.temporada_id = t.id and mm.jogador_id = jg.id
)
select
  bolao_id,
  temporada_id,
  temporada_ano,
  jogador_id,
  jogador_nome,
  total_pontos,
  (max(total_pontos) over (partition by temporada_id) - total_pontos)::integer as atras_do_lider,
  exatos,
  mvps,
  mvps_mes,
  row_number() over (
    partition by temporada_id
    order by total_pontos desc, exatos desc, mvps desc, jogador_nome asc
  )::integer as posicao
from base;

create or replace view public.v_mural_campeoes
with (security_invoker = true) as
select
  cr.id,
  t.bolao_id,
  t.id as temporada_id,
  t.ano as temporada_ano,
  c.id as campeonato_id,
  c.nome as campeonato_nome,
  cr.campeao_jogador_id,
  jc.nome as campeao_nome,
  cr.campeao_pontos,
  cr.vice_jogador_id,
  jv.nome as vice_nome,
  cr.vice_pontos,
  cr.terceiro_jogador_id,
  jt.nome as terceiro_nome,
  cr.terceiro_pontos
from public.campeonatos_resultados cr
join public.campeonatos c on c.id = cr.campeonato_id
join public.temporadas t on t.id = c.temporada_id
join public.jogadores jc on jc.id = cr.campeao_jogador_id
join public.jogadores jv on jv.id = cr.vice_jogador_id
left join public.jogadores jt on jt.id = cr.terceiro_jogador_id
order by t.ano desc, c.ordem asc;


-- ==================== 0004_grants_api.sql ====================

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
