import {
  CONFIG_OFICIAL_2026,
  MESES_ABREV,
  type AliasTime,
  type Bolao,
  type Campeonato,
  type ClassificacaoCampeonato,
  type ConfigPontuacao,
  type Jogador,
  type Jogo,
  type LigaPreferencia,
  type LinhaPontosMensais,
  type LinhaRanking,
  type MvpMes,
  type Palpite,
  type PapelJogador,
  type PlanoBolao,
  type ResumoImportacao,
  type StatusCampeonato,
  type StatusJogo,
  type Temporada,
  type TituloCampeonato,
} from '@bolao/domain';
import { supabase } from '../lib/supabase';

const MESES_NOMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

export interface VinculoConta {
  jogadorId: string;
  nome: string;
  papel: PapelJogador;
  bolaoId: string;
  bolaoSlug: string;
  bolaoNome: string;
}

export interface DadosBolaoSupabase {
  bolao: Bolao;
  temporada: Temporada;
  jogadores: Jogador[];
  campeonatos: Campeonato[];
  classificacoesCampeonatos: ClassificacaoCampeonato[];
  rankingGeral: LinhaRanking[];
  pontosMensais: LinhaPontosMensais[];
  mvpsMes: MvpMes[];
  titulosMural: TituloCampeonato[];
  ligasPreferencias: LigaPreferencia[];
  aliasesTimes: AliasTime[];
  jogos: Jogo[];
  palpites: Palpite[];
  resumoImportacao: ResumoImportacao;
}

interface VinculoRpcRow {
  jogador_id: string;
  nome: string;
  papel: string;
  bolao_id: string;
  bolao_slug: string;
  bolao_nome: string;
}

interface BolaoRow {
  id: string;
  slug: string;
  nome: string;
  codigo_convite: string;
  plano: string;
  ativo: boolean;
}

interface TemporadaRow {
  id: string;
  bolao_id: string;
  ano: number;
  titulo: string;
  ativa: boolean;
  atualizado_em: string;
  config_pontuacao: Partial<ConfigPontuacao> | null;
}

interface MembroJoinRow {
  papel: string;
  ativo: boolean;
  jogadores: {
    id: string;
    nome: string;
    email: string | null;
    papel: string;
    ativo: boolean;
  } | null;
}

interface RankingTemporadaRow {
  jogador_id: string;
  jogador_nome: string;
  total_pontos: number;
  atras_do_lider: number;
  exatos: number;
  mvps: number;
  mvps_mes: number;
  posicao: number;
}

interface RankingCampeonatoRow {
  campeonato_id: string;
  campeonato_nome: string;
  status: string;
  ordem: number;
  jogador_id: string;
  jogador_nome: string;
  pontos: number;
  posicao: number;
}

interface MuralRow {
  id: string;
  temporada_ano: number;
  campeonato_id: string;
  campeonato_nome: string;
  campeao_jogador_id: string;
  campeao_nome: string;
  campeao_pontos: number;
  vice_jogador_id: string;
  vice_nome: string;
  vice_pontos: number;
  terceiro_jogador_id: string | null;
  terceiro_nome: string | null;
  terceiro_pontos: number | null;
}

interface MvpMesRow {
  mes: number;
  pontos: number;
  status: string;
  jogadores: {
    id: string;
    nome: string;
  } | null;
}

interface PontoMensalRpcRow {
  jogador_id: string;
  jogador_nome: string;
  mes: number;
  pontos: number;
}

interface LigaPrefRow {
  id: string;
  usar: boolean;
  liga: string;
  pais: string;
  api_league_id: number;
  campeonato_bolao: string;
  prioridade: number;
  max_jogos_dia: number;
  vale_a_partir_de: string | null;
  nome_na_api: string | null;
}

interface DeParaRow {
  nome_grupo: string;
  nome_api: string;
  obs: string | null;
}

interface JogoRow {
  id: string;
  campeonato_id: string;
  mandante: string;
  mandante_sigla: string;
  visitante: string;
  visitante_sigla: string;
  data_hora: string;
  fecha_em: string;
  gols_mandante: number | null;
  gols_visitante: number | null;
  gols_mandante_manual: number | null;
  gols_visitante_manual: number | null;
  status: string;
  api_fixture_id: number | null;
  status_api: string | null;
  chave_planilha: string | null;
  campeonatos: {
    id: string;
    nome: string;
  } | null;
}

interface PalpiteRow {
  id: string;
  bolao_id: string;
  jogo_id: string;
  jogador_id: string;
  gols_mandante: number | null;
  gols_visitante: number | null;
  fora_do_prazo: boolean;
  pontos_manual: number | null;
  obs: string | null;
  atualizado_em: string;
}

function exigirCliente() {
  if (!supabase) {
    throw new Error('Supabase não configurado neste ambiente.');
  }
  return supabase;
}

function slugify(texto: string): string {
  return texto
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

export async function vincularContaAtual(): Promise<VinculoConta | null> {
  const client = exigirCliente();
  const { data, error } = await client.rpc('vincular_conta_por_email');
  if (error) {
    throw new Error(`Erro ao vincular conta: ${error.message}`);
  }
  const rows = (Array.isArray(data) ? data : data ? [data] : []) as VinculoRpcRow[];
  const first = rows[0];
  if (!first) return null;

  return {
    jogadorId: first.jogador_id,
    nome: first.nome,
    papel: first.papel === 'admin' ? 'admin' : 'jogador',
    bolaoId: first.bolao_id,
    bolaoSlug: first.bolao_slug,
    bolaoNome: first.bolao_nome,
  };
}

export async function carregarDadosBolaoSupabase(
  bolaoId: string,
): Promise<DadosBolaoSupabase> {
  const client = exigirCliente();
  const corteRecenteIso = new Date(Date.now() - 14 * 86400 * 1000).toISOString();

  const [
    bolaoRes,
    tempRes,
    membrosRes,
    rankingRes,
    campRankingRes,
    muralRes,
    jogosRes,
    jogosCountRes,
    palpitesCountRes,
    aliasesRes,
  ] = await Promise.all([
    client.from('boloes').select('id, slug, nome, codigo_convite, plano, ativo').eq('id', bolaoId).single(),
    client
      .from('temporadas')
      .select('id, bolao_id, ano, titulo, ativa, atualizado_em, config_pontuacao')
      .eq('bolao_id', bolaoId)
      .order('ano', { ascending: false })
      .limit(1)
      .single(),
    client
      .from('bolao_membros')
      .select('papel, ativo, jogadores(id, nome, email, papel, ativo)')
      .eq('bolao_id', bolaoId)
      .eq('ativo', true),
    client
      .from('v_ranking_temporada')
      .select('jogador_id, jogador_nome, total_pontos, atras_do_lider, exatos, mvps, mvps_mes, posicao')
      .eq('bolao_id', bolaoId)
      .order('posicao', { ascending: true }),
    client
      .from('v_ranking_campeonato')
      .select('campeonato_id, campeonato_nome, status, ordem, jogador_id, jogador_nome, pontos, posicao')
      .eq('bolao_id', bolaoId)
      .order('ordem', { ascending: true })
      .order('posicao', { ascending: true }),
    client
      .from('v_mural_campeoes')
      .select(
        'id, temporada_ano, campeonato_id, campeonato_nome, campeao_jogador_id, campeao_nome, campeao_pontos, vice_jogador_id, vice_nome, vice_pontos, terceiro_jogador_id, terceiro_nome, terceiro_pontos',
      )
      .eq('bolao_id', bolaoId),
    client
      .from('jogos')
      .select(
        'id, campeonato_id, mandante, mandante_sigla, visitante, visitante_sigla, data_hora, fecha_em, gols_mandante, gols_visitante, gols_mandante_manual, gols_visitante_manual, status, api_fixture_id, status_api, chave_planilha, campeonatos(id, nome)',
      )
      .or(`status.in.(agendado,ao_vivo),data_hora.gte.${corteRecenteIso}`)
      .order('data_hora', { ascending: false })
      .limit(60),
    client.from('jogos').select('id', { count: 'exact', head: true }),
    client.from('palpites').select('id', { count: 'exact', head: true }).eq('bolao_id', bolaoId),
    client.from('de_para_times').select('nome_grupo, nome_api, obs').order('nome_grupo', { ascending: true }),
  ]);

  if (bolaoRes.error) throw new Error(bolaoRes.error.message);
  if (tempRes.error) throw new Error(tempRes.error.message);
  if (membrosRes.error) throw new Error(membrosRes.error.message);
  if (rankingRes.error) throw new Error(rankingRes.error.message);
  if (campRankingRes.error) throw new Error(campRankingRes.error.message);
  if (muralRes.error) throw new Error(muralRes.error.message);
  if (jogosRes.error) throw new Error(jogosRes.error.message);
  if (aliasesRes.error) throw new Error(aliasesRes.error.message);

  const bolaoRow = bolaoRes.data as BolaoRow;
  const tempRow = tempRes.data as TemporadaRow;

  const bolao: Bolao = {
    id: bolaoRow.id,
    slug: bolaoRow.slug,
    nome: bolaoRow.nome,
    codigoConvite: bolaoRow.codigo_convite,
    plano: (bolaoRow.plano === 'pro' ? 'pro' : 'free') as PlanoBolao,
    ativo: bolaoRow.ativo,
  };

  const temporada: Temporada = {
    id: tempRow.id,
    bolaoId: tempRow.bolao_id,
    ano: tempRow.ano,
    titulo: tempRow.titulo,
    ativa: tempRow.ativa,
    atualizadoEm: tempRow.atualizado_em.slice(0, 10),
    atualizadoEmIso: tempRow.atualizado_em,
    config: {
      ...CONFIG_OFICIAL_2026,
      ...(tempRow.config_pontuacao ?? {}),
    },
  };

  const membrosRaw = (membrosRes.data ?? []) as unknown as MembroJoinRow[];
  const jogadores: Jogador[] = membrosRaw
    .filter((m) => m.jogadores && m.jogadores.ativo)
    .map((m) => ({
      id: m.jogadores!.id,
      nome: m.jogadores!.nome,
      email: m.jogadores!.email,
      papel: (m.papel === 'admin' ? 'admin' : 'jogador') as PapelJogador,
      ativo: true,
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  const jogosRaw = (jogosRes.data ?? []) as unknown as JogoRow[];
  const jogoIds = jogosRaw.map((j) => j.id);

  const [mvpMesRes, pontosMensaisRes, prefsRes, palpitesRes] = await Promise.all([
    client
      .from('mvp_meses')
      .select('mes, pontos, status, jogadores(id, nome)')
      .eq('temporada_id', temporada.id)
      .order('mes', { ascending: true }),
    client.rpc('obter_pontos_mensais', { p_temporada_id: temporada.id }),
    client
      .from('ligas_preferencias')
      .select(
        'id, usar, liga, pais, api_league_id, campeonato_bolao, prioridade, max_jogos_dia, vale_a_partir_de, nome_na_api',
      )
      .eq('temporada_id', temporada.id)
      .order('prioridade', { ascending: true })
      .order('liga', { ascending: true }),
    jogoIds.length > 0
      ? client
          .from('palpites')
          .select(
            'id, bolao_id, jogo_id, jogador_id, gols_mandante, gols_visitante, fora_do_prazo, pontos_manual, obs, atualizado_em',
          )
          .eq('bolao_id', bolaoId)
          .in('jogo_id', jogoIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (mvpMesRes.error) throw new Error(mvpMesRes.error.message);
  if (pontosMensaisRes.error) throw new Error(pontosMensaisRes.error.message);
  if (prefsRes.error) throw new Error(prefsRes.error.message);
  if (palpitesRes.error) throw new Error(palpitesRes.error.message);

  const rankingGeral: LinhaRanking[] = ((rankingRes.data ?? []) as RankingTemporadaRow[]).map((r) => ({
    posicao: r.posicao,
    jogadorId: r.jogador_id,
    nome: r.jogador_nome,
    pontos: r.total_pontos,
    atrasDoLider: r.atras_do_lider,
    mvps: r.mvps,
    mvpsMes: r.mvps_mes,
    exatos: r.exatos,
  }));

  const campAgrupado = new Map<string, RankingCampeonatoRow[]>();
  for (const r of (campRankingRes.data ?? []) as RankingCampeonatoRow[]) {
    const lista = campAgrupado.get(r.campeonato_id) ?? [];
    lista.push(r);
    campAgrupado.set(r.campeonato_id, lista);
  }

  const classificacoesCampeonatos: ClassificacaoCampeonato[] = [];
  const campeonatos: Campeonato[] = [];

  for (const [campId, rows] of campAgrupado.entries()) {
    const sorted = [...rows].sort((a, b) => a.posicao - b.posicao);
    const first = sorted[0];
    if (!first) continue;
    const second = sorted[1];
    const third = sorted[2];
    const pontosPorJogador: Record<string, number> = {};
    for (const r of sorted) {
      pontosPorJogador[r.jogador_id] = r.pontos;
    }
    const status: StatusCampeonato = first.status === 'encerrado' ? 'encerrado' : 'ativo';
    const nome = first.campeonato_nome;
    const slug = slugify(nome);

    campeonatos.push({
      id: campId,
      temporadaId: temporada.id,
      nome,
      slug,
      peso: 1,
      status,
      ordem: first.ordem,
    });

    classificacoesCampeonatos.push({
      id: campId,
      nome,
      slug,
      temporadaLabel: nome.includes('26/27') ? '2026/27' : String(temporada.ano),
      status,
      ordem: first.ordem,
      liderNome: first.jogador_nome,
      pontosLider: first.pontos,
      segundoNome: second?.jogador_nome ?? '',
      segundoPontos: second?.pontos ?? 0,
      terceiroNome: third?.jogador_nome ?? '',
      terceiroPontos: third?.pontos ?? 0,
      vantagemSegundo: Math.max(0, first.pontos - (second?.pontos ?? first.pontos)),
      pontosPorJogador,
    });
  }

  const mensaisPorJogador = new Map<string, { nome: string; meses: number[] }>();
  for (const row of (pontosMensaisRes.data ?? []) as PontoMensalRpcRow[]) {
    const atual = mensaisPorJogador.get(row.jogador_id) ?? {
      nome: row.jogador_nome,
      meses: Array(12).fill(0) as number[],
    };
    if (row.mes >= 1 && row.mes <= 12) {
      atual.meses[row.mes - 1] = row.pontos;
    }
    mensaisPorJogador.set(row.jogador_id, atual);
  }

  const pontosMensais: LinhaPontosMensais[] = Array.from(mensaisPorJogador.entries()).map(
    ([jogadorId, info]) => ({
      jogadorId,
      nome: info.nome,
      meses: info.meses,
      totalAcumulado: info.meses.reduce((acc, v) => acc + v, 0),
      estimado: false,
    }),
  );

  const mvpsMes: MvpMes[] = ((mvpMesRes.data ?? []) as unknown as MvpMesRow[]).map((m) => ({
    mes: m.mes,
    mesAbrev: MESES_ABREV[m.mes - 1] ?? `${m.mes}.`,
    mesNome: MESES_NOMES[m.mes - 1] ?? `Mês ${m.mes}`,
    jogadorId: m.jogadores?.id ?? '',
    jogadorNome: m.jogadores?.nome ?? 'A definir',
    pontos: m.pontos,
    status: m.status === 'em_andamento' ? 'em_andamento' : 'encerrado',
  }));

  const titulosMural: TituloCampeonato[] = ((muralRes.data ?? []) as MuralRow[]).map((m) => ({
    id: m.id,
    campeonatoId: m.campeonato_id,
    campeonatoNome: m.campeonato_nome,
    temporadaAno: m.temporada_ano,
    campeaoJogadorId: m.campeao_jogador_id,
    campeaoNome: m.campeao_nome,
    campeaoPontos: m.campeao_pontos,
    viceJogadorId: m.vice_jogador_id,
    viceNome: m.vice_nome,
    vicePontos: m.vice_pontos,
    terceiroJogadorId: m.terceiro_jogador_id ?? undefined,
    terceiroNome: m.terceiro_nome ?? undefined,
    terceiroPontos: m.terceiro_pontos ?? undefined,
  }));

  const ligasPreferencias: LigaPreferencia[] = ((prefsRes.data ?? []) as LigaPrefRow[]).map(
    (l) => ({
      id: l.id,
      usar: l.usar,
      liga: l.liga,
      pais: l.pais,
      apiLeagueId: l.api_league_id,
      campeonatoBolao: l.campeonato_bolao,
      prioridade: l.prioridade,
      maxJogosDia: l.max_jogos_dia,
      valeAPartirDe: l.vale_a_partir_de,
      nomeNaApi: l.nome_na_api ?? l.liga,
    }),
  );

  const aliasesTimes: AliasTime[] = ((aliasesRes.data ?? []) as DeParaRow[]).map((a) => ({
    nomeGrupo: a.nome_grupo,
    nomeApi: a.nome_api,
    obs: a.obs,
  }));

  const jogos: Jogo[] = jogosRaw.map((j) => {
    const statusMap: StatusJogo =
      j.status === 'encerrado' || j.status === 'ao_vivo' || j.status === 'adiado'
        ? j.status
        : 'agendado';
    return {
      id: j.id,
      campeonatoId: j.campeonato_id,
      campeonatoNome: j.campeonatos?.nome ?? 'Campeonato',
      rodadaNumero: 1,
      rodadaNome: 'Rodada atual',
      mandante: j.mandante,
      mandanteSigla: j.mandante_sigla,
      visitante: j.visitante,
      visitanteSigla: j.visitante_sigla,
      dataHora: j.data_hora,
      fechaEm: j.fecha_em,
      placarReal:
        j.gols_mandante !== null && j.gols_visitante !== null
          ? { golsMandante: j.gols_mandante, golsVisitante: j.gols_visitante }
          : null,
      status: statusMap,
      apiFixtureId: j.api_fixture_id,
      statusApi: j.status_api,
      chavePlanilha: j.chave_planilha ?? undefined,
      origemManual: j.gols_mandante_manual !== null && j.gols_visitante_manual !== null,
    };
  });

  const palpites: Palpite[] = ((palpitesRes.data ?? []) as PalpiteRow[])
    .filter((p) => p.gols_mandante !== null && p.gols_visitante !== null)
    .map((p) => ({
      id: p.id,
      bolaoId: p.bolao_id,
      jogoId: p.jogo_id,
      jogadorId: p.jogador_id,
      golsMandante: p.gols_mandante!,
      golsVisitante: p.gols_visitante!,
      foraDoPrazo: p.fora_do_prazo,
      pontosManual: p.pontos_manual,
      obs: p.obs,
      atualizadoEm: p.atualizado_em,
    }));

  const resumoImportacao: ResumoImportacao = {
    atualizadoEm: temporada.atualizadoEmIso ?? temporada.atualizadoEm,
    totalJogos: jogosCountRes.count ?? jogos.length,
    totalPalpites: palpitesCountRes.count ?? palpites.length,
    jogosComApi: jogos.filter((j) => Boolean(j.apiFixtureId)).length,
    palpitesValidados: palpitesCountRes.count ?? palpites.length,
    divergencias: 0,
    totalLigasPreferencias: ligasPreferencias.length,
    ligasAtivas: ligasPreferencias.filter((l) => l.usar).length,
    totalAliasesDePara: aliasesTimes.length,
  };

  return {
    bolao,
    temporada,
    jogadores,
    campeonatos,
    classificacoesCampeonatos,
    rankingGeral,
    pontosMensais,
    mvpsMes,
    titulosMural,
    ligasPreferencias,
    aliasesTimes,
    jogos,
    palpites,
    resumoImportacao,
  };
}

export async function salvarPalpiteSupabase(
  bolaoId: string,
  jogoId: string,
  jogadorId: string,
  golsMandante: number,
  golsVisitante: number,
): Promise<void> {
  const client = exigirCliente();
  const { error } = await client.from('palpites').upsert(
    {
      bolao_id: bolaoId,
      jogo_id: jogoId,
      jogador_id: jogadorId,
      gols_mandante: golsMandante,
      gols_visitante: golsVisitante,
      atualizado_em: new Date().toISOString(),
    },
    { onConflict: 'bolao_id,jogo_id,jogador_id' },
  );
  if (error) {
    throw new Error(error.message);
  }
}

export async function encerrarJogoManualSupabase(
  jogoId: string,
  golsMandante: number,
  golsVisitante: number,
): Promise<void> {
  const client = exigirCliente();
  const { error: updErr } = await client
    .from('jogos')
    .update({
      gols_mandante_manual: golsMandante,
      gols_visitante_manual: golsVisitante,
      gols_mandante: golsMandante,
      gols_visitante: golsVisitante,
      status: 'encerrado',
    })
    .eq('id', jogoId);

  if (updErr) {
    throw new Error(updErr.message);
  }

  const { error: rpcErr } = await client.rpc('recalcular_jogo', { p_jogo_id: jogoId });
  if (rpcErr) {
    throw new Error(rpcErr.message);
  }
}

export async function reabrirJogoSupabase(jogoId: string, fechaEmIso: string): Promise<void> {
  const client = exigirCliente();
  const futuro =
    new Date(fechaEmIso).getTime() > Date.now()
      ? fechaEmIso
      : new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

  const { error } = await client
    .from('jogos')
    .update({
      gols_mandante_manual: null,
      gols_visitante_manual: null,
      gols_mandante: null,
      gols_visitante: null,
      status: 'agendado',
      fecha_em: futuro,
    })
    .eq('id', jogoId);

  if (error) {
    throw new Error(error.message);
  }
}

export async function atualizarEmailJogadorSupabase(
  jogadorId: string,
  email: string,
): Promise<void> {
  const client = exigirCliente();
  const limpo = email.trim().toLowerCase();
  const { error } = await client
    .from('jogadores')
    .update({ email: limpo || null })
    .eq('id', jogadorId);

  if (error) {
    throw new Error(error.message);
  }
}
