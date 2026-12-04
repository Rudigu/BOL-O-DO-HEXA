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
