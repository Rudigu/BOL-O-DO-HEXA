import { Calendar, Trophy } from 'lucide-react';
import { useBolao } from '../data/store';
import { formatarPontos } from '../lib/format';

export function MuralPage() {
  const { mural, mvpsMes, rankingGeral } = useBolao();

  const ordenadoPorMvp = [...rankingGeral].sort((a, b) => {
    if (b.mvps !== a.mvps) return b.mvps - a.mvps;
    return b.pontos - a.pontos;
  });
  const maiorMvp = Math.max(1, ordenadoPorMvp[0]?.mvps ?? 1);

  return (
    <div className="space-y-6">
      <section aria-label="Quadro de troféus" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink2">Títulos na temporada</h2>
          <span className="text-xs text-ink2">
            {mural.titulos.length} campeonatos encerrados
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {mural.contagemPorJogador.map((item) => (
            <div key={item.jogadorId} className="hexa-card px-3 py-3 text-center">
              <div className="font-bebas tabular-nums text-[38px] leading-none text-ouro-cl">
                {item.titulos}
              </div>
              <div className="mt-1 text-sm font-semibold text-ink">{item.nome}</div>
            </div>
          ))}
        </div>
      </section>

      <section aria-label="Campeonatos encerrados" className="space-y-2.5">
        <h2 className="text-sm font-semibold text-ink2">Campeões por competição</h2>

        {mural.titulos.map((titulo) => (
          <article key={titulo.id} className="hexa-card px-4 py-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-ink">{titulo.campeonatoNome}</span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-ouro-cl">
                <Trophy className="h-3.5 w-3.5 text-ouro" aria-hidden="true" />
                {titulo.campeaoNome}
              </span>
            </div>
            <div className="text-xs text-ink2 tabular-nums">
              {formatarPontos(titulo.campeaoPontos)} pts · vice: {titulo.viceNome} (
              {formatarPontos(titulo.vicePontos)})
              {titulo.terceiroNome && typeof titulo.terceiroPontos === 'number'
                ? ` · 3º: ${titulo.terceiroNome} (${formatarPontos(titulo.terceiroPontos)})`
                : ''}
            </div>
          </article>
        ))}
      </section>

      <section aria-label="MVP do mês 2026" className="hexa-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Calendar className="h-4 w-4 text-ouro" aria-hidden="true" />
            <span>MVP do mês (2026)</span>
          </h2>
          <span className="text-xs text-ink2">jan. a dez.</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {mvpsMes.map((m) => (
            <div
              key={m.mes}
              className="flex items-center justify-between rounded-xl border border-borda bg-bg/40 px-3 py-2 text-xs tabular-nums"
            >
              <div>
                <div className="font-medium text-ink">{m.mesNome}</div>
                <div
                  className={
                    m.status === 'encerrado'
                      ? 'text-[11px] text-ink2'
                      : 'text-[11px] text-[var(--verde-txt)]'
                  }
                >
                  {m.status === 'encerrado' ? 'Encerrado' : 'Em andamento'}
                </div>
              </div>
              <div className="text-right">
                <div className="font-semibold text-ouro-cl">{m.jogadorNome}</div>
                <div className="text-[11px] text-ink2">{formatarPontos(m.pontos)} pts</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section aria-label="MVPs da rodada no ano" className="hexa-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">MVPs da rodada no ano</h2>
          <span className="text-xs text-ink2">Temporada 2026</span>
        </div>

        <div className="space-y-2.5">
          {ordenadoPorMvp.map((item) => {
            const larguraPct = Math.max(8, Math.round((item.mvps / maiorMvp) * 100));
            return (
              <div key={item.jogadorId} className="space-y-1">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-medium text-ink">{item.nome}</span>
                  <span className="font-bebas text-lg leading-none text-ouro-cl">
                    {item.mvps}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-sup2">
                  <div
                    className="h-full rounded-full bg-ouro transition-all duration-300"
                    style={{ width: `${larguraPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
