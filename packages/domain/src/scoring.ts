import type {
  ConfigPontuacao,
  Jogador,
  LinhaRanking,
  MvpRodada,
  Placar,
  ResultadoJogadorRodada,
  ResultadoPontuacao,
  ResumoMural,
  TituloCampeonato,
} from './types.js';

export const CONFIG_PREVIA_GUIA: ConfigPontuacao = {
  placarExato: 25,
  vencedorEGols: 15,
  vencedor: 10,
  erro: 0,
  regrasConfirmadas: false,
  observacao: 'Prévia do guia da marca — aguardando fórmulas da aba Config da planilha.',
};

export function calcularPontuacaoJogo(
  palpite: Placar,
  placarReal: Placar,
  config: ConfigPontuacao = CONFIG_PREVIA_GUIA,
  pesoCampeonato = 1,
): ResultadoPontuacao {
  const pM = palpite.golsMandante;
  const pV = palpite.golsVisitante;
  const rM = placarReal.golsMandante;
  const rV = placarReal.golsVisitante;

  if (pM === rM && pV === rV) {
    return {
      tipo: 'exato',
      pontosBase: config.placarExato,
      pontos: Math.round(config.placarExato * pesoCampeonato),
      pesoAplicado: pesoCampeonato,
    };
  }

  const resultadoPalpite = Math.sign(pM - pV);
  const resultadoReal = Math.sign(rM - rV);

  if (resultadoPalpite === resultadoReal) {
    // TODO(planilha-config): ajustar critério exato de 15+ e 10+ após receber aba Config
    const acertouGolsDeUmTime = pM === rM || pV === rV;
    const acertouSaldoEmVitoria = resultadoReal !== 0 && pM - pV === rM - rV;

    if (acertouGolsDeUmTime || acertouSaldoEmVitoria) {
      return {
        tipo: 'vencedor_gols',
        pontosBase: config.vencedorEGols,
        pontos: Math.round(config.vencedorEGols * pesoCampeonato),
        pesoAplicado: pesoCampeonato,
      };
    }

    return {
      tipo: 'vencedor',
      pontosBase: config.vencedor,
      pontos: Math.round(config.vencedor * pesoCampeonato),
      pesoAplicado: pesoCampeonato,
    };
  }

  return {
    tipo: 'erro',
    pontosBase: config.erro,
    pontos: Math.round(config.erro * pesoCampeonato),
    pesoAplicado: pesoCampeonato,
  };
}

export function calcularRankingGeral(
  jogadores: Jogador[],
  totaisPorJogador: Record<string, number>,
  mvpsPorJogador: Record<string, number>,
  exatosPorJogador: Record<string, number> = {},
): LinhaRanking[] {
  const ordenados = [...jogadores]
    .filter((j) => j.ativo)
    .map((j) => ({
      jogadorId: j.id,
      nome: j.nome,
      pontos: totaisPorJogador[j.id] ?? 0,
      mvps: mvpsPorJogador[j.id] ?? 0,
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
