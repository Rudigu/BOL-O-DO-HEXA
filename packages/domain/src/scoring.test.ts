import { describe, expect, it } from 'vitest';
import {
  ALIASES_TIMES_2026,
  BOLAO_HEXA_2026,
  CLASSIFICACOES_CAMPEONATOS_2026,
  CONFIG_OFICIAL_2026,
  JOGADORES_2026,
  JOGOS_RECENTES_2026,
  LIGAS_PREFERENCIAS_2026,
  MVPS_2026,
  MVPS_MES_CONTAGEM_2026,
  PALPITES_RECENTES_2026,
  PONTOS_MENSAIS_2026,
  RESUMO_IMPORTACAO_2026,
  TITULOS_MURAL_2026,
  TOTAIS_GERAIS_2026,
  calcularFimSemanaRodada,
  calcularMuralCampeoes,
  calcularMvpRodada,
  calcularPontuacaoJogo,
  calcularRankingGeral,
  extrairPlacarApiFootball,
  gerarResumoResenha,
  resolverNomeTime,
} from './index.js';

describe('calcularPontuacaoJogo — regras oficiais Config 2026', () => {
  it('pontua todas as 7 faixas oficiais na precedência exata da planilha', () => {
    // 25: placar exato
    expect(
      calcularPontuacaoJogo(
        { golsMandante: 2, golsVisitante: 1 },
        { golsMandante: 2, golsVisitante: 1 },
      ),
    ).toMatchObject({ tipo: 'exato', pontos: 25 });

    // 15: empate com placar diferente
    expect(
      calcularPontuacaoJogo(
        { golsMandante: 0, golsVisitante: 0 },
        { golsMandante: 1, golsVisitante: 1 },
      ),
    ).toMatchObject({ tipo: 'empate_diferente', pontos: 15 });

    // 18: vencedor + gols do vencedor
    expect(
      calcularPontuacaoJogo(
        { golsMandante: 2, golsVisitante: 0 },
        { golsMandante: 2, golsVisitante: 1 },
      ),
    ).toMatchObject({ tipo: 'vencedor_gols_vencedor', pontos: 18 });

    // 15: vencedor + diferença de gols
    expect(
      calcularPontuacaoJogo(
        { golsMandante: 3, golsVisitante: 1 },
        { golsMandante: 2, golsVisitante: 0 },
      ),
    ).toMatchObject({ tipo: 'vencedor_saldo', pontos: 15 });

    // 12: vencedor + gols do perdedor
    expect(
      calcularPontuacaoJogo(
        { golsMandante: 3, golsVisitante: 1 },
        { golsMandante: 2, golsVisitante: 1 },
      ),
    ).toMatchObject({ tipo: 'vencedor_gols_perdedor', pontos: 12 });

    // 10: só o vencedor
    expect(
      calcularPontuacaoJogo(
        { golsMandante: 3, golsVisitante: 0 },
        { golsMandante: 2, golsVisitante: 1 },
      ),
    ).toMatchObject({ tipo: 'vencedor', pontos: 10 });

    // 0: errou
    expect(
      calcularPontuacaoJogo(
        { golsMandante: 0, golsVisitante: 1 },
        { golsMandante: 2, golsVisitante: 1 },
      ),
    ).toMatchObject({ tipo: 'erro', pontos: 0 });
  });

  it('respeita precedência entre gols do vencedor, saldo e gols do perdedor', () => {
    // Palpite 2x1 vs Real 2x1 já é exato (25)
    // Palpite 1x0 vs Real 2x1 -> saldo +1 (15) vence gols do perdedor? Wait: pV=0 != rV=1, e saldo +1=+1 -> 15
    expect(
      calcularPontuacaoJogo(
        { golsMandante: 1, golsVisitante: 0 },
        { golsMandante: 2, golsVisitante: 1 },
      ),
    ).toMatchObject({ tipo: 'vencedor_saldo', pontos: 15 });

    // Visitante vence: Palpite 0x2 vs Real 1x2 -> gols vencedor (2=2) ganha 18 antes de saldo
    expect(
      calcularPontuacaoJogo(
        { golsMandante: 0, golsVisitante: 2 },
        { golsMandante: 1, golsVisitante: 2 },
      ),
    ).toMatchObject({ tipo: 'vencedor_gols_vencedor', pontos: 18 });

    // Visitante vence: Palpite 1x3 vs Real 1x2 -> gols perdedor (1=1) ganha 12
    expect(
      calcularPontuacaoJogo(
        { golsMandante: 1, golsVisitante: 3 },
        { golsMandante: 1, golsVisitante: 2 },
      ),
    ).toMatchObject({ tipo: 'vencedor_gols_perdedor', pontos: 12 });
  });

  it('respeita foraDoPrazo e pontosManual acima da fórmula automática', () => {
    expect(
      calcularPontuacaoJogo(
        { golsMandante: 2, golsVisitante: 1 },
        { golsMandante: 2, golsVisitante: 1 },
        CONFIG_OFICIAL_2026,
        { foraDoPrazo: true },
      ),
    ).toMatchObject({ tipo: 'erro', pontos: 0 });

    expect(
      calcularPontuacaoJogo(
        { golsMandante: 0, golsVisitante: 3 },
        { golsMandante: 2, golsVisitante: 1 },
        CONFIG_OFICIAL_2026,
        { pontosManual: 20 },
      ),
    ).toMatchObject({ pontos: 20 });
  });
});

describe('helpers de rodada, API-Football e De-Para', () => {
  it('calcula o sábado de encerramento da semana domingo -> sábado', () => {
    expect(calcularFimSemanaRodada('2026-03-01')).toBe('2026-03-07');
    expect(calcularFimSemanaRodada('2026-03-07')).toBe('2026-03-07');
    expect(calcularFimSemanaRodada('2026-12-04')).toBe('2026-12-05');
    expect(calcularFimSemanaRodada('2026-12-04T16:30:00-03:00')).toBe('2026-12-05');
  });

  it('extrai placar com prorrogação e ignora disputa de pênaltis na API-Football', () => {
    expect(
      extrairPlacarApiFootball({
        fixtureId: 1001,
        statusShort: 'FT',
        goals: { home: 2, away: 1 },
      }),
    ).toEqual({
      fixtureId: 1001,
      encerrado: true,
      statusShort: 'FT',
      placar: { golsMandante: 2, golsVisitante: 1 },
    });

    expect(
      extrairPlacarApiFootball({
        fixtureId: 1002,
        statusShort: 'PEN',
        goals: { home: 1, away: 1 },
        score: {
          fulltime: { home: 1, away: 1 },
          extratime: { home: 1, away: 1 },
          penalty: { home: 4, away: 3 },
        },
      }),
    ).toEqual({
      fixtureId: 1002,
      encerrado: true,
      statusShort: 'PEN',
      placar: { golsMandante: 1, golsVisitante: 1 },
    });

    expect(
      extrairPlacarApiFootball({
        fixtureId: 1003,
        statusShort: 'NS',
        goals: { home: null, away: null },
      }).encerrado,
    ).toBe(false);
  });

  it('resolve nomes de times pela tabela De-Para', () => {
    expect(resolverNomeTime('PSG', ALIASES_TIMES_2026)).toBe('Paris Saint Germain');
    expect(resolverNomeTime('man utd', ALIASES_TIMES_2026)).toBe('Manchester United');
    expect(resolverNomeTime('Gladbach', ALIASES_TIMES_2026)).toBe('Borussia Mönchengladbach');
    expect(resolverNomeTime('Bayern', ALIASES_TIMES_2026)).toBe('Bayern');
  });
});

describe('dados reais importados de 04/12/2026', () => {
  it('reproduz exatamente o Painel 2026 de 04/12/2026', () => {
    const ranking = calcularRankingGeral(
      JOGADORES_2026,
      TOTAIS_GERAIS_2026,
      MVPS_2026,
      {},
      MVPS_MES_CONTAGEM_2026,
    );
    expect(ranking.map((r) => [r.posicao, r.nome, r.pontos, r.atrasDoLider, r.mvps, r.mvpsMes])).toEqual([
      [1, 'Danilo', 23752, 0, 15, 4],
      [2, 'Leo', 23303, 449, 10, 5],
      [3, 'Rodrigo', 23281, 471, 11, 1],
      [4, 'Diego', 20573, 3179, 4, 0],
      [5, 'Yuri', 19897, 3855, 8, 0],
      [6, 'Paulo', 15375, 8377, 2, 0],
      [7, 'Bryan', 12043, 11709, 2, 0],
    ]);
  });

  it('mantém os 12 meses reais somando ao total de cada jogador', () => {
    expect(PONTOS_MENSAIS_2026).toHaveLength(7);
    for (const linha of PONTOS_MENSAIS_2026) {
      expect(linha.estimado).toBe(false);
      expect(linha.meses).toHaveLength(12);
      const soma = linha.meses.reduce((acc, v) => acc + v, 0);
      expect(soma).toBe(linha.totalAcumulado);
    }
  });

  it('mantém 14 campeões encerrados, 10 campeonatos em andamento e 15 jogos com API', () => {
    const mural = calcularMuralCampeoes(TITULOS_MURAL_2026);
    expect(mural.titulos).toHaveLength(14);
    expect(mural.contagemPorJogador).toEqual([
      { jogadorId: 'jog-danilo', nome: 'Danilo', titulos: 6 },
      { jogadorId: 'jog-leo', nome: 'Leo', titulos: 4 },
      { jogadorId: 'jog-rodrigo', nome: 'Rodrigo', titulos: 3 },
      { jogadorId: 'jog-yuri', nome: 'Yuri', titulos: 1 },
    ]);

    expect(BOLAO_HEXA_2026.slug).toBe('bolao-do-hexa');
    expect(BOLAO_HEXA_2026.plano).toBe('pro');
    expect(CLASSIFICACOES_CAMPEONATOS_2026.filter((c) => c.status === 'ativo')).toHaveLength(10);
    expect(LIGAS_PREFERENCIAS_2026.length).toBeGreaterThanOrEqual(34);
    expect(ALIASES_TIMES_2026).toHaveLength(15);
    expect(JOGOS_RECENTES_2026).toHaveLength(15);
    expect(PALPITES_RECENTES_2026.length).toBeGreaterThanOrEqual(100);
    expect(RESUMO_IMPORTACAO_2026.totalJogos).toBe(2796);
    expect(RESUMO_IMPORTACAO_2026.totalPalpites).toBe(20349);
    expect(RESUMO_IMPORTACAO_2026.divergencias).toBe(0);
  });

  it('mantém calcularMvpRodada e gerarResumoResenha funcionando corretamente', () => {
    const mvp = calcularMvpRodada(JOGADORES_2026, [
      {
        jogadorId: 'jog-danilo',
        resultado: { tipo: 'exato', pontosBase: 25, pontos: 25, pesoAplicado: 1 },
      },
      {
        jogadorId: 'jog-leo',
        resultado: { tipo: 'vencedor_gols_vencedor', pontosBase: 18, pontos: 18, pesoAplicado: 1 },
      },
    ]);
    expect(mvp.vencedores[0]?.nome).toBe('Danilo');
    expect(mvp.pontos).toBe(25);

    const ranking = calcularRankingGeral(JOGADORES_2026, TOTAIS_GERAIS_2026, MVPS_2026);
    const texto = gerarResumoResenha({
      ranking,
      mesAtualNome: 'novembro',
      liderMesNome: 'Leo',
      liderMesPontos: 3503,
      prazoProximoPalpite: '1h30',
    });
    expect(texto).toContain('Danilo segue no topo com 23.752 pontos.');
    expect(texto).toContain('Leo está a 449 pontos da liderança');
    expect(texto).not.toContain('ATENÇÃO!!!');
  });
});
