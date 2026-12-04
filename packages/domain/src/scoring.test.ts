import { describe, expect, it } from 'vitest';
import {
  CONFIG_PREVIA_GUIA,
  JOGADORES_2026,
  MVPS_2026,
  PONTOS_MENSAIS_2026,
  TITULOS_MURAL_2026,
  TOTAIS_GERAIS_2026,
  calcularMuralCampeoes,
  calcularMvpRodada,
  calcularPontuacaoJogo,
  calcularRankingGeral,
  gerarResumoResenha,
} from './index.js';

describe('calcularPontuacaoJogo', () => {
  it('pontua placar exato com 25 pontos', () => {
    const res = calcularPontuacaoJogo(
      { golsMandante: 2, golsVisitante: 1 },
      { golsMandante: 2, golsVisitante: 1 },
    );
    expect(res).toEqual({
      tipo: 'exato',
      pontosBase: 25,
      pontos: 25,
      pesoAplicado: 1,
    });
  });

  it('pontua empate exato com 25 pontos e empate não exato com 10 pontos', () => {
    const exato = calcularPontuacaoJogo(
      { golsMandante: 1, golsVisitante: 1 },
      { golsMandante: 1, golsVisitante: 1 },
    );
    const naoExato = calcularPontuacaoJogo(
      { golsMandante: 0, golsVisitante: 0 },
      { golsMandante: 1, golsVisitante: 1 },
    );
    expect(exato.tipo).toBe('exato');
    expect(exato.pontos).toBe(25);
    expect(naoExato.tipo).toBe('vencedor');
    expect(naoExato.pontos).toBe(10);
  });

  it('pontua vencedor + gols de um time ou saldo com 15 pontos', () => {
    const acertouGols = calcularPontuacaoJogo(
      { golsMandante: 2, golsVisitante: 0 },
      { golsMandante: 2, golsVisitante: 1 },
    );
    const acertouSaldo = calcularPontuacaoJogo(
      { golsMandante: 3, golsVisitante: 1 },
      { golsMandante: 2, golsVisitante: 0 },
    );
    expect(acertouGols.tipo).toBe('vencedor_gols');
    expect(acertouGols.pontos).toBe(15);
    expect(acertouSaldo.tipo).toBe('vencedor_gols');
    expect(acertouSaldo.pontos).toBe(15);
  });

  it('pontua vencedor simples com 10 pontos e erro com 0', () => {
    const vencedorSimples = calcularPontuacaoJogo(
      { golsMandante: 3, golsVisitante: 0 },
      { golsMandante: 2, golsVisitante: 1 },
    );
    const erro = calcularPontuacaoJogo(
      { golsMandante: 0, golsVisitante: 1 },
      { golsMandante: 2, golsVisitante: 1 },
    );
    expect(vencedorSimples.tipo).toBe('vencedor');
    expect(vencedorSimples.pontos).toBe(10);
    expect(erro.tipo).toBe('erro');
    expect(erro.pontos).toBe(0);
  });

  it('aplica peso de campeonato ao cálculo final', () => {
    const res = calcularPontuacaoJogo(
      { golsMandante: 2, golsVisitante: 1 },
      { golsMandante: 2, golsVisitante: 1 },
      CONFIG_PREVIA_GUIA,
      1.5,
    );
    expect(res.pontosBase).toBe(25);
    expect(res.pontos).toBe(38);
    expect(res.pesoAplicado).toBe(1.5);
  });
});

describe('calcularRankingGeral e dados de 2026', () => {
  it('reproduz exatamente a classificação 2026 do guia da marca', () => {
    const ranking = calcularRankingGeral(JOGADORES_2026, TOTAIS_GERAIS_2026, MVPS_2026);
    expect(ranking.map((r) => [r.posicao, r.nome, r.pontos, r.atrasDoLider, r.mvps])).toEqual([
      [1, 'Danilo', 23702, 0, 15],
      [2, 'Leo', 23220, 482, 10],
      [3, 'Rodrigo', 23183, 519, 11],
      [4, 'Diego', 20494, 3208, 4],
      [5, 'Yuri', 19818, 3884, 8],
      [6, 'Paulo', 15280, 8422, 2],
      [7, 'Bryan', 12009, 11693, 2],
    ]);
  });

  it('mantém séries mensais estimadas somando exatamente ao total anual', () => {
    for (const linha of PONTOS_MENSAIS_2026) {
      expect(linha.meses).toHaveLength(11);
      if (linha.estimado) {
        const soma = linha.meses.reduce((acc, v) => acc + v, 0);
        expect(soma).toBe(linha.totalAcumulado);
      }
    }
  });
});

describe('calcularMvpRodada', () => {
  it('retorna vencedor único pelo maior total de pontos e desempate por exatos', () => {
    const mvp = calcularMvpRodada(JOGADORES_2026, [
      {
        jogadorId: 'jog-danilo',
        resultado: { tipo: 'exato', pontosBase: 25, pontos: 25, pesoAplicado: 1 },
      },
      {
        jogadorId: 'jog-danilo',
        resultado: { tipo: 'vencedor', pontosBase: 10, pontos: 10, pesoAplicado: 1 },
      },
      {
        jogadorId: 'jog-leo',
        resultado: { tipo: 'vencedor_gols', pontosBase: 15, pontos: 15, pesoAplicado: 1 },
      },
      {
        jogadorId: 'jog-leo',
        resultado: { tipo: 'vencedor_gols', pontosBase: 15, pontos: 15, pesoAplicado: 1 },
      },
    ]);

    expect(mvp.pontos).toBe(35);
    expect(mvp.exatos).toBe(1);
    expect(mvp.vencedores).toHaveLength(1);
    expect(mvp.vencedores[0]?.nome).toBe('Danilo');
  });

  it('retorna todos os empatados quando pontos e exatos são iguais', () => {
    const mvp = calcularMvpRodada(JOGADORES_2026, [
      {
        jogadorId: 'jog-leo',
        resultado: { tipo: 'exato', pontosBase: 25, pontos: 25, pesoAplicado: 1 },
      },
      {
        jogadorId: 'jog-rodrigo',
        resultado: { tipo: 'exato', pontosBase: 25, pontos: 25, pesoAplicado: 1 },
      },
    ]);

    expect(mvp.pontos).toBe(25);
    expect(mvp.vencedores.map((v) => v.nome)).toEqual(['Leo', 'Rodrigo']);
  });
});

describe('calcularMuralCampeoes', () => {
  it('agrupa e ordena contagem de títulos por jogador', () => {
    const mural = calcularMuralCampeoes(TITULOS_MURAL_2026);
    expect(mural.titulos).toHaveLength(5);
    expect(mural.contagemPorJogador).toEqual([
      { jogadorId: 'jog-leo', nome: 'Leo', titulos: 2 },
      { jogadorId: 'jog-rodrigo', nome: 'Rodrigo', titulos: 2 },
      { jogadorId: 'jog-danilo', nome: 'Danilo', titulos: 1 },
    ]);
  });
});

describe('gerarResumoResenha', () => {
  it('gera texto em pt-BR no tom de voz do bolão sem termos proibidos', () => {
    const ranking = calcularRankingGeral(JOGADORES_2026, TOTAIS_GERAIS_2026, MVPS_2026);
    const texto = gerarResumoResenha({
      ranking,
      mesAtualNome: 'novembro',
      liderMesNome: 'Leo',
      liderMesPontos: 3503,
      prazoProximoPalpite: '2 horas',
    });

    expect(texto).toContain('Danilo segue no topo com 23.702 pontos.');
    expect(texto).toContain('Leo está a 482 pontos da liderança');
    expect(texto).toContain('Leo levou novembro: 3.503 pontos.');
    expect(texto).toContain('Palpites fecham em 2 horas.');
    expect(texto).not.toContain('ATENÇÃO!!!');
    expect(texto).not.toContain('último');
    expect(texto).not.toContain('Atualização de classificação disponível');
  });
});
