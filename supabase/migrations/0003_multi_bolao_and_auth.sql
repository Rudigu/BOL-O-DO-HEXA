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
