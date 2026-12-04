import { useState } from 'react';
import { LIMITE_DESTAQUE_MENSAL, MESES_ABREV } from '@bolao/domain';
import { useBolao } from '../data/store';
import { formatarPontos } from '../lib/format';

type VisaoRanking = 'geral' | 'mensal';

function corPosicao(posicao: number): string {
  if (posicao === 1) return 'var(--ouro)';
  if (posicao === 2) return 'var(--prata)';
  if (posicao === 3) return 'var(--bronze)';
  return 'var(--mudo)';
}

function classeLinhaPlanilha(posicao: number): string {
  if (posicao === 1) return 'bg-[var(--hl-ouro)] text-[var(--hl-ouro-ink)] font-bold';
  if (posicao === 2) return 'bg-[var(--hl-prata)] font-semibold';
  if (posicao === 3) return 'bg-[var(--hl-bronze)] font-semibold';
  return '';
}

export function RankingPage() {
  const { rankingGeral, pontosMensais, jogadorAtual } = useBolao();
  const [visao, setVisao] = useState<VisaoRanking>('geral');

  const lider = rankingGeral[0];
  const segundo = rankingGeral[1];

  const fraseLider =
    lider && segundo
      ? segundo.atrasDoLider === 0
        ? `${lider.nome} e ${segundo.nome} dividem o topo com ${formatarPontos(lider.pontos)} pontos.`
        : `${lider.nome} segue no topo, ${formatarPontos(segundo.atrasDoLider)} pontos à frente.`
      : 'Classificação atualizada da temporada.';

  const posicoesPorJogador = new Map(rankingGeral.map((r) => [r.jogadorId, r.posicao]));
  const linhasMensaisOrdenadas = [...pontosMensais].sort(
    (a, b) =>
      (posicoesPorJogador.get(a.jogadorId) ?? 99) -
      (posicoesPorJogador.get(b.jogadorId) ?? 99),
  );

  return (
    <div className="space-y-5">
      {lider && (
        <section
          aria-label="Líder da temporada"
          className="rounded-2xl border border-ouro-esc bg-[var(--hl-ouro)] px-5 py-4"
        >
          <div className="flex items-end justify-between gap-4">
            <div>
              <span className="text-xs font-medium text-ink2">Líder</span>
              <div className="font-bebas text-[32px] leading-tight text-[var(--hl-ouro-ink)]">
                {lider.nome}
              </div>
            </div>
            <div className="text-right">
              <div className="font-bebas tabular-nums text-[40px] leading-none text-ink">
                {formatarPontos(lider.pontos)}
              </div>
              <div className="text-xs text-ink2 tabular-nums">
                {lider.mvps} MVPs no ano
              </div>
            </div>
          </div>
          <p className="mt-2 border-t border-ouro-esc/40 pt-2 text-sm text-ink">
            {fraseLider}
          </p>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Visualização da classificação"
          className="inline-flex rounded-xl border border-borda bg-sup p-1"
        >
          <button
            id="tab-ranking-geral"
            role="tab"
            type="button"
            aria-selected={visao === 'geral'}
            onClick={() => setVisao('geral')}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer ${
              visao === 'geral'
                ? 'bg-sup2 text-ouro'
                : 'text-ink2 hover:text-ink'
            }`}
          >
            Geral (The Best)
          </button>
          <button
            id="tab-ranking-mensal"
            role="tab"
            type="button"
            aria-selected={visao === 'mensal'}
            onClick={() => setVisao('mensal')}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer ${
              visao === 'mensal'
                ? 'bg-sup2 text-ouro'
                : 'text-ink2 hover:text-ink'
            }`}
          >
            Pontos por mês
          </button>
        </div>

        <span className="text-xs text-ink2">7 jogadores ativos</span>
      </div>

      {visao === 'geral' ? (
        <section aria-label="Classificação geral" className="space-y-2.5">
          {rankingGeral.map((linha) => {
            const ehAtual = linha.jogadorId === jogadorAtual.id;
            const detalhe =
              linha.posicao === 1
                ? `Líder · ${linha.mvps} MVPs`
                : `${formatarPontos(linha.atrasDoLider)} atrás · ${linha.mvps} MVPs`;

            return (
              <div
                key={linha.jogadorId}
                className={`hexa-card flex items-center gap-3.5 px-4 py-3 ${
                  ehAtual ? 'border-ouro-esc' : ''
                }`}
              >
                <span
                  className="font-bebas tabular-nums w-6 text-center text-2xl leading-none"
                  style={{ color: corPosicao(linha.posicao) }}
                >
                  {linha.posicao}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-ink truncate">{linha.nome}</span>
                    {ehAtual && (
                      <span className="rounded-full bg-sup2 px-2 py-0.5 text-[11px] font-medium text-ouro-cl">
                        você
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink2 tabular-nums">{detalhe}</p>
                </div>

                <div className="text-right">
                  <span className="font-bebas tabular-nums text-[28px] leading-none text-ink">
                    {formatarPontos(linha.pontos)}
                  </span>
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <section aria-label="Pontos por mês" className="hexa-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs sm:text-sm whitespace-nowrap tabular-nums">
              <thead>
                <tr className="bg-sup2 text-ouro border-b border-ouro-esc">
                  <th className="px-3 py-2.5 text-left font-semibold sticky left-0 bg-sup2 z-10">
                    Jogador
                  </th>
                  {MESES_ABREV.map((mes) => (
                    <th key={mes} className="px-2.5 py-2.5 text-right font-semibold">
                      {mes}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody>
                {linhasMensaisOrdenadas.map((linha, idx) => {
                  const pos = posicoesPorJogador.get(linha.jogadorId) ?? idx + 1;
                  const classePodio = classeLinhaPlanilha(pos);
                  const zebra = idx % 2 === 1 ? 'bg-bg/40' : 'bg-sup';

                  return (
                    <tr key={linha.jogadorId} className={`border-t border-borda ${zebra}`}>
                      <td
                        className={`px-3 py-2 text-left font-medium sticky left-0 z-10 ${
                          classePodio || (idx % 2 === 1 ? 'bg-bg' : 'bg-sup')
                        }`}
                      >
                        {linha.nome}
                        {linha.estimado && (
                          <span className="ml-1 text-ink2" title="Série mensal estimada até importar a planilha">
                            *
                          </span>
                        )}
                      </td>
                      {linha.meses.map((pts, mIdx) => {
                        const mesForte = pts >= LIMITE_DESTAQUE_MENSAL;
                        return (
                          <td
                            key={MESES_ABREV[mIdx]}
                            className={`border-l border-borda px-2.5 py-2 text-right ${
                              mesForte
                                ? 'bg-[var(--hl-mes)] text-ink font-semibold'
                                : classePodio
                            }`}
                          >
                            {formatarPontos(pts)}
                          </td>
                        );
                      })}
                      <td
                        className={`border-l border-borda px-3 py-2 text-right font-semibold ${classePodio}`}
                      >
                        {formatarPontos(linha.totalAcumulado)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borda px-4 py-2.5 text-xs text-ink2">
            <span>
              Destaque em verde: meses a partir de{' '}
              <strong className="text-ink">{formatarPontos(LIMITE_DESTAQUE_MENSAL)} pts</strong>.
            </span>
            <span>* Séries mensais de Yuri, Paulo e Bryan estimadas até importar a planilha.</span>
          </div>
        </section>
      )}
    </div>
  );
}
