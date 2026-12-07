import type {
  AliasTime,
  ConfigPontuacao,
  FixtureApiFootballMin,
  Jogador,
  LinhaRanking,
  MvpRodada,
  Placar,
  PlacarExtraidoApi,
  ResultadoJogadorRodada,
  ResultadoPontuacao,
  ResumoMural,
  TipoAcerto,
  TituloCampeonato,
} from './types.js';

export const CONFIG_OFICIAL_2026: ConfigPontuacao = {
  placarExato: 25,
  empateDiferente: 15,
  vencedorGolsVencedor: 18,
  vencedorSaldoGols: 15,
  vencedorGolsPerdedor: 12,
  soVencedor: 10,
  erro: 0,
  placarQueVale: 'com_prorrogacao',
  minutosAposInicioParaBuscarPlacar: 120,
  fusoHorario: 'America/Sao_Paulo',
  regrasConfirmadas: true,
  observacao: 'Regras oficiais importadas da aba Config da planilha de 2026.',
};

export interface OpcoesPontuacao {
  foraDoPrazo?: boolean;
  pontosManual?: number | null;
  pesoCampeonato?: number;
}

function classificarAcerto(
  pM: number,
  pV: number,
  rM: number,
  rV: number,
  config: ConfigPontuacao,
): { tipo: TipoAcerto; pontosBase: number } {
  if (pM === rM && pV === rV) {
    return { tipo: 'exato', pontosBase: config.placarExato };
  }

  if (pM === pV && rM === rV) {
    return { tipo: 'empate_diferente', pontosBase: config.empateDiferente };
  }

  if (Math.sign(pM - pV) !== Math.sign(rM - rV)) {
    return { tipo: 'erro', pontosBase: config.erro };
  }

  const acertouGolsVencedor = rM > rV ? pM === rM : pV === rV;
  if (acertouGolsVencedor) {
    return { tipo: 'vencedor_gols_vencedor', pontosBase: config.vencedorGolsVencedor };
  }

  if (pM - pV === rM - rV) {
    return { tipo: 'vencedor_saldo', pontosBase: config.vencedorSaldoGols };
  }

  const acertouGolsPerdedor = rM > rV ? pV === rV : pM === rM;
  if (acertouGolsPerdedor) {
    return { tipo: 'vencedor_gols_perdedor', pontosBase: config.vencedorGolsPerdedor };
  }

  return { tipo: 'vencedor', pontosBase: config.soVencedor };
}

export function calcularPontuacaoJogo(
  palpite: Placar,
  placarReal: Placar,
  config: ConfigPontuacao = CONFIG_OFICIAL_2026,
  opts: OpcoesPontuacao = {},
): ResultadoPontuacao {
  const peso = opts.pesoCampeonato ?? 1;
  const calc = classificarAcerto(
    palpite.golsMandante,
    palpite.golsVisitante,
    placarReal.golsMandante,
    placarReal.golsVisitante,
    config,
  );

  if (typeof opts.pontosManual === 'number') {
    return {
      tipo: opts.foraDoPrazo ? 'erro' : calc.tipo,
      pontosBase: opts.pontosManual,
      pontos: opts.pontosManual,
      pesoAplicado: peso,
    };
  }

  if (opts.foraDoPrazo) {
    return {
      tipo: 'erro',
      pontosBase: config.erro,
      pontos: 0,
      pesoAplicado: peso,
    };
  }

  return {
    tipo: calc.tipo,
    pontosBase: calc.pontosBase,
    pontos: Math.round(calc.pontosBase * peso),
    pesoAplicado: peso,
  };
}

export function calcularRankingGeral(
  jogadores: Jogador[],
  totaisPorJogador: Record<string, number>,
  mvpsPorJogador: Record<string, number>,
  exatosPorJogador: Record<string, number> = {},
  mvpsMesPorJogador: Record<string, number> = {},
): LinhaRanking[] {
  const ordenados = [...jogadores]
    .filter((j) => j.ativo)
    .map((j) => ({
      jogadorId: j.id,
      nome: j.nome,
      pontos: totaisPorJogador[j.id] ?? 0,
      mvps: mvpsPorJogador[j.id] ?? 0,
      mvpsMes: mvpsMesPorJogador[j.id] ?? 0,
      exatos: exatosPorJogador[j.id] ?? 0,
    }))
    .sort((a, b) => {
      if (b.pontos !== a.pontos) return b.pontos - a.pontos;
      if (b.exatos !== a.exatos) return b.exatos - a.exatos;
      if (b.mvps !== a.mvps) return b.mvps - a.mvps;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });

  const pontosLider = ordenados[0]?.pontos ?? 0;

  return ordenados.map((item, idx) => ({
    posicao: idx + 1,
    jogadorId: item.jogadorId,
    nome: item.nome,
    pontos: item.pontos,
    atrasDoLider: Math.max(0, pontosLider - item.pontos),
    mvps: item.mvps,
    mvpsMes: item.mvpsMes,
    exatos: item.exatos,
  }));
}

export function calcularMvpRodada(
  jogadores: Jogador[],
  resultadosRodada: ResultadoJogadorRodada[],
): MvpRodada {
  if (resultadosRodada.length === 0) {
    return { vencedores: [], pontos: 0, exatos: 0 };
  }

  const mapaJogadores = new Map(jogadores.map((j) => [j.id, j]));
  const acumulado = new Map<string, { pontos: number; exatos: number }>();

  for (const item of resultadosRodada) {
    const atual = acumulado.get(item.jogadorId) ?? { pontos: 0, exatos: 0 };
    atual.pontos += item.resultado.pontos;
    if (item.resultado.tipo === 'exato') {
      atual.exatos += 1;
    }
    acumulado.set(item.jogadorId, atual);
  }

  const candidatos = Array.from(acumulado.entries())
    .filter(([jogadorId]) => mapaJogadores.has(jogadorId))
    .map(([jogadorId, stats]) => ({
      jogadorId,
      nome: mapaJogadores.get(jogadorId)!.nome,
      pontos: stats.pontos,
      exatos: stats.exatos,
    }))
    .sort((a, b) => {
      if (b.pontos !== a.pontos) return b.pontos - a.pontos;
      if (b.exatos !== a.exatos) return b.exatos - a.exatos;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });

  const melhor = candidatos[0];
  if (!melhor) {
    return { vencedores: [], pontos: 0, exatos: 0 };
  }

  const vencedores = candidatos.filter(
    (c) => c.pontos === melhor.pontos && c.exatos === melhor.exatos,
  );

  return {
    vencedores,
    pontos: melhor.pontos,
    exatos: melhor.exatos,
  };
}

export function calcularMuralCampeoes(titulos: TituloCampeonato[]): ResumoMural {
  const contagem = new Map<string, { jogadorId: string; nome: string; titulos: number }>();

  for (const titulo of titulos) {
    const atual = contagem.get(titulo.campeaoJogadorId) ?? {
      jogadorId: titulo.campeaoJogadorId,
      nome: titulo.campeaoNome,
      titulos: 0,
    };
    atual.titulos += 1;
    contagem.set(titulo.campeaoJogadorId, atual);
  }

  const contagemPorJogador = Array.from(contagem.values()).sort((a, b) => {
    if (b.titulos !== a.titulos) return b.titulos - a.titulos;
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });

  return {
    contagemPorJogador,
    titulos: [...titulos],
  };
}

export function calcularFimSemanaRodada(dataIso: string): string {
  let ymd = dataIso.slice(0, 10);
  if (dataIso.includes('T') && dataIso.endsWith('Z')) {
    ymd = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(dataIso));
  }

  const [y, m, d] = ymd.split('-').map((n) => Number.parseInt(n, 10));
  const dataUtc = new Date(Date.UTC(y, m - 1, d));
  const diasAteSabado = 6 - dataUtc.getUTCDay();
  dataUtc.setUTCDate(dataUtc.getUTCDate() + diasAteSabado);
  return dataUtc.toISOString().slice(0, 10);
}

const STATUS_API_ENCERRADOS = new Set(['FT', 'AET', 'PEN']);

export function extrairPlacarApiFootball(fixture: FixtureApiFootballMin): PlacarExtraidoApi {
  const encerrado = STATUS_API_ENCERRADOS.has(fixture.statusShort);
  if (!encerrado) {
    return {
      fixtureId: fixture.fixtureId,
      encerrado: false,
      statusShort: fixture.statusShort,
      placar: null,
    };
  }

  // Na API-Football, goals.home/away em FT/AET/PEN inclui prorrogação e ignora disputa de pênaltis.
  const home =
    fixture.goals.home ??
    fixture.score?.extratime?.home ??
    fixture.score?.fulltime?.home ??
    null;
  const away =
    fixture.goals.away ??
    fixture.score?.extratime?.away ??
    fixture.score?.fulltime?.away ??
    null;

  if (home === null || away === null) {
    return {
      fixtureId: fixture.fixtureId,
      encerrado: false,
      statusShort: fixture.statusShort,
      placar: null,
    };
  }

  return {
    fixtureId: fixture.fixtureId,
    encerrado: true,
    statusShort: fixture.statusShort,
    placar: { golsMandante: home, golsVisitante: away },
  };
}

function normalizarNomeTime(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function resolverNomeTime(nomeGrupo: string, aliases: AliasTime[]): string {
  const alvo = normalizarNomeTime(nomeGrupo);
  const encontrado = aliases.find((a) => normalizarNomeTime(a.nomeGrupo) === alvo);
  return encontrado ? encontrado.nomeApi : nomeGrupo.trim();
}

export interface ParamsResumoResenha {
  ranking: LinhaRanking[];
  mesAtualNome?: string;
  liderMesNome?: string;
  liderMesPontos?: number;
  prazoProximoPalpite?: string;
  mvpRodada?: MvpRodada;
}

export function gerarResumoResenha(params: ParamsResumoResenha): string {
  const { ranking, mesAtualNome, liderMesNome, liderMesPontos, prazoProximoPalpite, mvpRodada } =
    params;

  if (ranking.length === 0) {
    return 'Bolão do Hexa · Sem classificação registrada ainda.';
  }

  const fmt = (n: number) => n.toLocaleString('pt-BR');
  const lider = ranking[0];
  const segundo = ranking[1];
  const terceiro = ranking[2];

  const linhas: string[] = ['Bolão do Hexa · Resumo da disputa', ''];

  if (segundo && segundo.atrasDoLider === 0) {
    linhas.push(
      `${lider.nome} e ${segundo.nome} dividem o topo com ${fmt(lider.pontos)} pontos.`,
    );
  } else {
    linhas.push(`${lider.nome} segue no topo com ${fmt(lider.pontos)} pontos.`);
    if (segundo) {
      const trechoTerceiro = terceiro
        ? ` e ${terceiro.nome} vem logo atrás em 3º (${fmt(terceiro.atrasDoLider)} atrás)`
        : '';
      linhas.push(
        `${segundo.nome} está a ${fmt(segundo.atrasDoLider)} pontos da liderança${trechoTerceiro}.`,
      );
    }
  }

  if (mesAtualNome && liderMesNome && typeof liderMesPontos === 'number') {
    linhas.push(`${liderMesNome} levou ${mesAtualNome}: ${fmt(liderMesPontos)} pontos.`);
  }

  if (mvpRodada && mvpRodada.vencedores.length > 0) {
    const nomesMvp = mvpRodada.vencedores.map((v) => v.nome).join(' e ');
    linhas.push(`MVP da rodada: ${nomesMvp} (${fmt(mvpRodada.pontos)} pts).`);
  }

  if (prazoProximoPalpite) {
    linhas.push(`Palpites fecham em ${prazoProximoPalpite}.`);
  }

  return linhas.join('\n');
}
