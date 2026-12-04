import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Clock, Lock, Minus, Plus, Star } from 'lucide-react';
import type { Jogo, TipoAcerto } from '@bolao/domain';
import { useBolao } from '../data/store';
import { formatarContagemRegressiva, formatarDataHoraCurta, formatarPontos } from '../lib/format';

type FiltroJogos = 'abertos' | 'encerrados';

function labelAcerto(tipo: TipoAcerto, pontos: number): { texto: string; classe: string } {
  switch (tipo) {
    case 'exato':
      return {
        texto: `Placar exato! +${pontos}`,
        classe: 'bg-[var(--hl-ouro)] text-[var(--hl-ouro-ink)] border border-ouro-esc',
      };
    case 'vencedor_gols_vencedor':
      return {
        texto: `Vencedor + gols vencedor · +${pontos}`,
        classe: 'bg-[var(--hl-verde)] text-[var(--verde-txt)] border border-verde/40',
      };
    case 'vencedor_saldo':
      return {
        texto: `Vencedor + saldo · +${pontos}`,
        classe: 'bg-[var(--hl-verde)] text-[var(--verde-txt)] border border-verde/40',
      };
    case 'empate_diferente':
      return {
        texto: `Empate diferente · +${pontos}`,
        classe: 'bg-[var(--hl-verde)] text-[var(--verde-txt)] border border-verde/40',
      };
    case 'vencedor_gols_perdedor':
      return {
        texto: `Vencedor + gols perdedor · +${pontos}`,
        classe: 'bg-[var(--hl-verde)] text-[var(--verde-txt)] border border-verde/40',
      };
    case 'vencedor':
      return {
        texto: `Só o vencedor · +${pontos}`,
        classe: 'bg-[var(--hl-verde)] text-[var(--verde-txt)] border border-verde/40',
      };
    case 'erro':
      return {
        texto: 'Errou · 0',
        classe: 'bg-[var(--hl-vermelho)] text-[var(--vermelho-txt)] border border-vermelho/40',
      };
  }
}

interface CardJogoAbertoProps {
  jogo: Jogo;
  golsMandanteSalvo?: number;
  golsVisitanteSalvo?: number;
  agoraMs: number;
  onSalvar: (jogoId: string, gM: number, gV: number) => void;
}

function CardJogoAberto({
  jogo,
  golsMandanteSalvo,
  golsVisitanteSalvo,
  agoraMs,
  onSalvar,
}: CardJogoAbertoProps) {
  const temSalvo =
    typeof golsMandanteSalvo === 'number' && typeof golsVisitanteSalvo === 'number';
  const [gM, setGM] = useState<number>(golsMandanteSalvo ?? 1);
  const [gV, setGV] = useState<number>(golsVisitanteSalvo ?? 0);
  const [recemSalvo, setRecemSalvo] = useState(false);

  useEffect(() => {
    setGM(golsMandanteSalvo ?? 1);
    setGV(golsVisitanteSalvo ?? 0);
  }, [golsMandanteSalvo, golsVisitanteSalvo, jogo.id]);

  const alterado = !temSalvo || gM !== golsMandanteSalvo || gV !== golsVisitanteSalvo;
  const prazo = formatarContagemRegressiva(jogo.fechaEm, agoraMs);

  const handleSalvar = () => {
    onSalvar(jogo.id, gM, gV);
    setRecemSalvo(true);
    window.setTimeout(() => setRecemSalvo(false), 2200);
  };

  return (
    <article className="hexa-card p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-sup2 px-2.5 py-1 font-medium text-ink2">
            {jogo.campeonatoNome}
          </span>
          {jogo.apiFixtureId && (
            <span className="rounded-full border border-borda px-2 py-0.5 text-[11px] text-mudo tabular-nums">
              API #{jogo.apiFixtureId}
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-1.5 font-medium text-ouro-cl tabular-nums">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          fecha em {prazo}
        </span>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4 text-center">
        <div className="space-y-1.5">
          <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-sup2 font-bebas text-lg text-ouro-cl">
            {jogo.mandanteSigla}
          </div>
          <div className="text-sm font-semibold text-ink leading-tight">{jogo.mandante}</div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              aria-label={`Aumentar gols de ${jogo.mandante}`}
              onClick={() => setGM((v) => Math.min(99, v + 1))}
              className="grid h-7 w-12 place-items-center rounded-lg bg-sup2 text-ink2 hover:text-ink cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <input
              id={`palpite-${jogo.id}-mandante`}
              type="number"
              min={0}
              max={99}
              inputMode="numeric"
              aria-label={`Gols previstos para ${jogo.mandante}`}
              value={gM}
              onChange={(e) => {
                const n = Number.parseInt(e.target.value, 10);
                setGM(Number.isNaN(n) ? 0 : Math.max(0, Math.min(99, n)));
              }}
              className="font-bebas tabular-nums h-14 w-12 rounded-[10px] border border-ouro-esc bg-sup2 text-center text-4xl text-ouro-cl focus:outline-none focus:ring-2 focus:ring-ouro"
            />
            <button
              type="button"
              aria-label={`Diminuir gols de ${jogo.mandante}`}
              onClick={() => setGM((v) => Math.max(0, v - 1))}
              className="grid h-7 w-12 place-items-center rounded-lg bg-sup2 text-ink2 hover:text-ink cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
          </div>

          <span className="font-bebas text-2xl text-mudo px-0.5">×</span>

          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              aria-label={`Aumentar gols de ${jogo.visitante}`}
              onClick={() => setGV((v) => Math.min(99, v + 1))}
              className="grid h-7 w-12 place-items-center rounded-lg bg-sup2 text-ink2 hover:text-ink cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <input
              id={`palpite-${jogo.id}-visitante`}
              type="number"
              min={0}
              max={99}
              inputMode="numeric"
              aria-label={`Gols previstos para ${jogo.visitante}`}
              value={gV}
              onChange={(e) => {
                const n = Number.parseInt(e.target.value, 10);
                setGV(Number.isNaN(n) ? 0 : Math.max(0, Math.min(99, n)));
              }}
              className="font-bebas tabular-nums h-14 w-12 rounded-[10px] border border-ouro-esc bg-sup2 text-center text-4xl text-ouro-cl focus:outline-none focus:ring-2 focus:ring-ouro"
            />
            <button
              type="button"
              aria-label={`Diminuir gols de ${jogo.visitante}`}
              onClick={() => setGV((v) => Math.max(0, v - 1))}
              className="grid h-7 w-12 place-items-center rounded-lg bg-sup2 text-ink2 hover:text-ink cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-sup2 font-bebas text-lg text-ink2">
            {jogo.visitanteSigla}
          </div>
          <div className="text-sm font-semibold text-ink leading-tight">{jogo.visitante}</div>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs text-ink2">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{formatarDataHoraCurta(jogo.dataHora)} · rivais ocultos até fechar</span>
        </span>

        <button
          id={`salvar-palpite-${jogo.id}`}
          type="button"
          onClick={handleSalvar}
          className="hexa-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm cursor-pointer"
        >
          {recemSalvo ? (
            <>
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Palpite salvo!</span>
            </>
          ) : temSalvo && !alterado ? (
            <span>Salvo ({gM} × {gV})</span>
          ) : temSalvo ? (
            <span>Atualizar palpite</span>
          ) : (
            <span>Salvar palpite</span>
          )}
        </button>
      </div>
    </article>
  );
}

export function PalpitesPage() {
  const {
    jogos,
    palpites,
    jogadores,
    jogadorAtual,
    configPontuacao,
    resultadosPorJogo,
    mvpRodadaDemo,
    agoraMs,
    salvarPalpite,
  } = useBolao();

  const [filtro, setFiltro] = useState<FiltroJogos>('abertos');
  const [abertosGalera, setAbertosGalera] = useState<Record<string, boolean>>({});

  const jogosAbertos = useMemo(
    () =>
      jogos
        .filter((j) => j.status === 'agendado' && new Date(j.fechaEm).getTime() > agoraMs)
        .sort((a, b) => new Date(a.fechaEm).getTime() - new Date(b.fechaEm).getTime()),
    [jogos, agoraMs],
  );

  const jogosEncerrados = useMemo(
    () =>
      jogos
        .filter((j) => j.status === 'encerrado' || new Date(j.fechaEm).getTime() <= agoraMs)
        .sort((a, b) => new Date(b.dataHora).getTime() - new Date(a.dataHora).getTime()),
    [jogos, agoraMs],
  );

  const proximoPrazo = jogosAbertos[0]
    ? formatarContagemRegressiva(jogosAbertos[0].fechaEm, agoraMs)
    : 'rodada encerrada';

  const nomesMvp =
    mvpRodadaDemo.vencedores.length > 0
      ? mvpRodadaDemo.vencedores.map((v) => v.nome).join(' e ')
      : 'A definir';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filtrar jogos"
          className="inline-flex rounded-xl border border-borda bg-sup p-1"
        >
          <button
            id="filtro-jogos-abertos"
            role="tab"
            type="button"
            aria-selected={filtro === 'abertos'}
            onClick={() => setFiltro('abertos')}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer ${
              filtro === 'abertos' ? 'bg-sup2 text-ouro' : 'text-ink2 hover:text-ink'
            }`}
          >
            Abertos ({jogosAbertos.length})
          </button>
          <button
            id="filtro-jogos-encerrados"
            role="tab"
            type="button"
            aria-selected={filtro === 'encerrados'}
            onClick={() => setFiltro('encerrados')}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer ${
              filtro === 'encerrados' ? 'bg-sup2 text-ouro' : 'text-ink2 hover:text-ink'
            }`}
          >
            Encerrados ({jogosEncerrados.length})
          </button>
        </div>

        <span className="text-xs font-medium text-ouro-cl tabular-nums">
          Próximo fechamento: {proximoPrazo}
        </span>
      </div>

      {filtro === 'abertos' ? (
        <section aria-label="Jogos abertos para palpite" className="space-y-3.5">
          {jogosAbertos.length === 0 ? (
            <div className="hexa-card p-6 text-center text-sm text-ink2">
              Nenhum jogo aberto no momento. Confira os jogos encerrados ou reabra um jogo no
              painel Admin em Perfil.
            </div>
          ) : (
            jogosAbertos.map((jogo) => {
              const salvo = palpites.find(
                (p) => p.jogoId === jogo.id && p.jogadorId === jogadorAtual.id,
              );
              return (
                <CardJogoAberto
                  key={jogo.id}
                  jogo={jogo}
                  golsMandanteSalvo={salvo?.golsMandante}
                  golsVisitanteSalvo={salvo?.golsVisitante}
                  agoraMs={agoraMs}
                  onSalvar={salvarPalpite}
                />
              );
            })
          )}
        </section>
      ) : (
        <section aria-label="Jogos encerrados" className="space-y-3.5">
          {jogosEncerrados.map((jogo) => {
            const meuPalpite = palpites.find(
              (p) => p.jogoId === jogo.id && p.jogadorId === jogadorAtual.id,
            );
            const resultadosJogo = resultadosPorJogo[jogo.id] ?? {};
            const meuResultado = resultadosJogo[jogadorAtual.id];
            const expandido = Boolean(abertosGalera[jogo.id]);
            const badge = meuResultado
              ? labelAcerto(meuResultado.tipo, meuResultado.pontos)
              : null;

            return (
              <article key={jogo.id} className="hexa-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-sup2 px-2.5 py-1 font-medium text-ink2">
                      {jogo.campeonatoNome}
                    </span>
                    {jogo.apiFixtureId && (
                      <span className="rounded-full border border-borda px-2 py-0.5 text-[11px] text-mudo tabular-nums">
                        API #{jogo.apiFixtureId}
                      </span>
                    )}
                  </div>
                  {badge ? (
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-semibold tabular-nums ${badge.classe}`}
                    >
                      {badge.texto}
                    </span>
                  ) : (
                    <span className="text-mudo">Sem palpite registrado</span>
                  )}
                </div>

                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
                  <div>
                    <div className="font-semibold text-ink">{jogo.mandante}</div>
                    <div className="text-xs text-ink2">{jogo.mandanteSigla}</div>
                  </div>
                  <div className="rounded-xl border border-borda bg-sup2 px-3.5 py-1.5 font-bebas tabular-nums text-3xl leading-none text-ink">
                    {jogo.placarReal
                      ? `${jogo.placarReal.golsMandante} × ${jogo.placarReal.golsVisitante}`
                      : '– × –'}
                  </div>
                  <div>
                    <div className="font-semibold text-ink">{jogo.visitante}</div>
                    <div className="text-xs text-ink2">{jogo.visitanteSigla}</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borda pt-2.5 text-xs">
                  <span className="text-ink2 tabular-nums">
                    Seu palpite:{' '}
                    <strong className="text-ink">
                      {meuPalpite
                        ? `${meuPalpite.golsMandante} × ${meuPalpite.golsVisitante}`
                        : 'não enviado'}
                    </strong>
                  </span>

                  <button
                    id={`toggle-galera-${jogo.id}`}
                    type="button"
                    onClick={() =>
                      setAbertosGalera((prev) => ({
                        ...prev,
                        [jogo.id]: !prev[jogo.id],
                      }))
                    }
                    className="inline-flex items-center gap-1 font-semibold text-ouro-cl hover:underline cursor-pointer"
                  >
                    <span>Palpites da galera</span>
                    {expandido ? (
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {expandido && (
                  <div className="rounded-xl border border-borda bg-bg/50 divide-y divide-borda">
                    {jogadores.map((j) => {
                      const pal = palpites.find(
                        (p) => p.jogoId === jogo.id && p.jogadorId === j.id,
                      );
                      const res = resultadosJogo[j.id];
                      return (
                        <div
                          key={j.id}
                          className="flex items-center justify-between px-3 py-2 text-xs tabular-nums"
                        >
                          <span className="font-medium text-ink">{j.nome}</span>
                          <div className="flex items-center gap-3">
                            <span className="text-ink2">
                              {pal ? `${pal.golsMandante} × ${pal.golsVisitante}` : '—'}
                            </span>
                            <span
                              className={`font-bebas text-lg leading-none min-w-[2.2rem] text-right ${
                                res && res.pontos >= 25
                                  ? 'text-ouro-cl'
                                  : res && res.pontos > 0
                                    ? 'text-[var(--verde-txt)]'
                                    : 'text-mudo'
                              }`}
                            >
                              {res ? `+${res.pontos}` : '0'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}

      <section aria-label="Regras de pontuação" className="hexa-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-sm text-ink">Como pontua</h2>
          <span className="text-[11px] text-[var(--verde-txt)] font-medium">
            Regra oficial · aba Config
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-sup2 px-2 py-2.5">
            <div className="font-bebas tabular-nums text-2xl leading-none text-ouro">
              {configPontuacao.placarExato}
            </div>
            <div className="mt-1 text-[11px] text-ink2">placar exato</div>
          </div>
          <div className="rounded-xl bg-sup2 px-2 py-2.5">
            <div className="font-bebas tabular-nums text-2xl leading-none text-[var(--verde-txt)]">
              {configPontuacao.vencedorGolsVencedor}
            </div>
            <div className="mt-1 text-[11px] text-ink2">vencedor + gols vencedor</div>
          </div>
          <div className="rounded-xl bg-sup2 px-2 py-2.5">
            <div className="font-bebas tabular-nums text-2xl leading-none text-[var(--verde-txt)]">
              {configPontuacao.vencedorSaldoGols}
            </div>
            <div className="mt-1 text-[11px] text-ink2">
              saldo de gols ou empate diferente
            </div>
          </div>
          <div className="rounded-xl bg-sup2 px-2 py-2.5">
            <div className="font-bebas tabular-nums text-2xl leading-none text-[var(--verde-txt)]">
              {configPontuacao.vencedorGolsPerdedor}
            </div>
            <div className="mt-1 text-[11px] text-ink2">vencedor + gols perdedor</div>
          </div>
          <div className="rounded-xl bg-sup2 px-2 py-2.5">
            <div className="font-bebas tabular-nums text-2xl leading-none text-[var(--verde-txt)]">
              {configPontuacao.soVencedor}
            </div>
            <div className="mt-1 text-[11px] text-ink2">só o vencedor</div>
          </div>
          <div className="rounded-xl bg-sup2 px-2 py-2.5">
            <div className="font-bebas tabular-nums text-2xl leading-none text-[var(--vermelho-txt)]">
              {configPontuacao.erro}
            </div>
            <div className="mt-1 text-[11px] text-ink2">errou</div>
          </div>
        </div>

        <p className="text-xs text-ink2">
          Placar com prorrogação (sem disputa de pênaltis) · fuso{' '}
          <code className="text-ouro-cl">{configPontuacao.fusoHorario}</code>.
        </p>
      </section>

      <section
        aria-label="MVP dos jogos recentes"
        className="hexa-card flex items-center justify-between gap-3 px-4 py-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <Star className="h-5 w-5 shrink-0 text-ouro" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-ink">
              Destaque dos jogos recentes (03–04/12)
            </div>
            <div className="text-xs text-ink2 truncate tabular-nums">
              {nomesMvp} · {mvpRodadaDemo.exatos}{' '}
              {mvpRodadaDemo.exatos === 1 ? 'placar exato' : 'placares exatos'}
            </div>
          </div>
        </div>
        <div className="font-bebas tabular-nums text-[28px] leading-none text-ouro-cl">
          {formatarPontos(mvpRodadaDemo.pontos)}
        </div>
      </section>
    </div>
  );
}
