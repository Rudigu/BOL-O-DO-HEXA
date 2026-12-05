import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  LogOut,
  Mail,
  Moon,
  RefreshCw,
  RotateCcw,
  Shield,
  Sun,
} from 'lucide-react';
import { useBolao } from '../data/store';
import { formatarPontos } from '../lib/format';

export function PerfilPage() {
  const {
    tema,
    setTema,
    bolaoAtual,
    jogadores,
    jogadorAtual,
    setJogadorAtualId,
    rankingGeral,
    mural,
    jogos,
    configPontuacao,
    ligasPreferencias,
    aliasesTimes,
    resumoImportacao,
    resumoResenha,
    supabaseAtivo,
    sessaoEmail,
    sair,
    atualizarEmailJogador,
    lancarPlacarOficial,
    reabrirJogoDemo,
    restaurarDemo,
    sincronizarPlacaresApi,
  } = useBolao();

  const [copiado, setCopiado] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [msgSync, setMsgSync] = useState<string | null>(null);

  const [emailsEditados, setEmailsEditados] = useState<Record<string, string>>({});
  const [emailSalvoId, setEmailSalvoId] = useState<string | null>(null);
  const [erroEmail, setErroEmail] = useState<string | null>(null);

  useEffect(() => {
    const mapa: Record<string, string> = {};
    for (const j of jogadores) {
      mapa[j.id] = j.email ?? '';
    }
    setEmailsEditados(mapa);
  }, [jogadores]);

  const [placaresAdmin, setPlacaresAdmin] = useState<Record<string, { m: number; v: number }>>(
    () => {
      const inicial: Record<string, { m: number; v: number }> = {};
      for (const j of jogos) {
        inicial[j.id] = {
          m: j.placarReal?.golsMandante ?? 1,
          v: j.placarReal?.golsVisitante ?? 0,
        };
      }
      return inicial;
    },
  );

  const minhaLinha = rankingGeral.find((r) => r.jogadorId === jogadorAtual.id);
  const segundo = rankingGeral[1];
  const meusTitulos =
    mural.contagemPorJogador.find((c) => c.jogadorId === jogadorAtual.id)?.titulos ?? 0;
  const ligasAtivas = ligasPreferencias.filter((l) => l.usar).length;

  const handleCopiarResenha = async () => {
    try {
      await navigator.clipboard.writeText(resumoResenha);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2200);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = resumoResenha;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2200);
    }
  };

  const handleSyncApi = async () => {
    setSincronizando(true);
    try {
      const res = await sincronizarPlacaresApi();
      setMsgSync(res.mensagem);
    } finally {
      setSincronizando(false);
    }
  };

  const handleSalvarEmail = async (jogadorId: string) => {
    setErroEmail(null);
    try {
      await atualizarEmailJogador(jogadorId, emailsEditados[jogadorId] ?? '');
      setEmailSalvoId(jogadorId);
      window.setTimeout(() => setEmailSalvoId(null), 2000);
    } catch (err) {
      setErroEmail(err instanceof Error ? err.message : 'Erro ao atualizar e-mail.');
    }
  };

  return (
    <div className="space-y-5">
      <section aria-label="Resumo do jogador" className="hexa-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-bebas text-[32px] leading-none text-ouro">
                {jogadorAtual.nome}
              </h2>
              {jogadorAtual.papel === 'admin' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--hl-ouro)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--hl-ouro-ink)]">
                  <Shield className="h-3 w-3" aria-hidden="true" />
                  admin
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-ink2 tabular-nums">
              {bolaoAtual.nome} ·{' '}
              {minhaLinha?.posicao === 1 && segundo
                ? `Líder geral · ${formatarPontos(segundo.atrasDoLider)} pontos de vantagem`
                : `${minhaLinha?.posicao ?? '–'}º lugar · ${formatarPontos(
                    minhaLinha?.atrasDoLider ?? 0,
                  )} atrás do líder`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-borda bg-sup2 px-3 py-1 text-xs text-ink2">
              <Database className="h-3.5 w-3.5 text-ouro" aria-hidden="true" />
              <span>{supabaseAtivo ? 'Supabase conectado' : 'Modo demonstração local'}</span>
            </div>

            {supabaseAtivo && (
              <button
                id="logout-btn"
                type="button"
                onClick={() => void sair()}
                className="inline-flex items-center gap-1.5 rounded-full border border-borda bg-sup2 px-3 py-1 text-xs font-semibold text-ink2 hover:text-ink cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sair</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center tabular-nums">
          <div className="rounded-xl bg-sup2 px-3 py-2.5">
            <div className="font-bebas text-[28px] leading-none text-ink">
              {formatarPontos(minhaLinha?.pontos ?? 0)}
            </div>
            <div className="mt-1 text-[11px] text-ink2">pontos</div>
          </div>
          <div className="rounded-xl bg-sup2 px-3 py-2.5">
            <div className="font-bebas text-[28px] leading-none text-ouro-cl">
              {minhaLinha?.mvps ?? 0}
            </div>
            <div className="mt-1 text-[11px] text-ink2">MVPs rodada</div>
          </div>
          <div className="rounded-xl bg-sup2 px-3 py-2.5">
            <div className="font-bebas text-[28px] leading-none text-ouro-cl">
              {minhaLinha?.mvpsMes ?? 0}
            </div>
            <div className="mt-1 text-[11px] text-ink2">MVPs mês</div>
          </div>
          <div className="rounded-xl bg-sup2 px-3 py-2.5">
            <div className="font-bebas text-[28px] leading-none text-ink">{meusTitulos}</div>
            <div className="mt-1 text-[11px] text-ink2">títulos</div>
          </div>
        </div>

        {supabaseAtivo ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borda pt-3 text-xs text-ink2">
            <span>
              Conectado como <strong className="text-ink">{sessaoEmail}</strong>
            </span>
          </div>
        ) : (
          <div className="space-y-2 border-t border-borda pt-3">
            <div className="text-xs font-medium text-ink2">
              Trocar jogador (prévia antes do login)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {jogadores.map((j) => {
                const ativo = j.id === jogadorAtual.id;
                return (
                  <button
                    key={j.id}
                    id={`switch-player-${j.id}`}
                    type="button"
                    onClick={() => setJogadorAtualId(j.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      ativo
                        ? 'bg-[var(--btn-bg)] text-[var(--btn-ink)]'
                        : 'bg-sup2 text-ink2 hover:text-ink'
                    }`}
                  >
                    {j.nome}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {supabaseAtivo && jogadorAtual.papel === 'admin' && (
        <section aria-label="Acesso dos amigos" className="hexa-card p-4 space-y-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Mail className="h-4 w-4 text-ouro" aria-hidden="true" />
              <span>Acesso dos amigos (e-mails para login)</span>
            </h2>
            <p className="text-xs text-ink2">
              Cadastre o e-mail de cada amigo para vincular automaticamente quando ele fizer login.
            </p>
          </div>

          {erroEmail && (
            <p className="rounded-xl border border-vermelho/40 bg-[var(--hl-vermelho)] px-3 py-2 text-xs text-[var(--vermelho-txt)]">
              {erroEmail}
            </p>
          )}

          <div className="divide-y divide-borda rounded-xl border border-borda bg-bg/40">
            {jogadores.map((j) => (
              <div
                key={j.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-ink min-w-[70px]">{j.nome}</span>
                <div className="flex flex-1 items-center gap-2 min-w-[200px]">
                  <input
                    type="email"
                    placeholder={`email de ${j.nome.toLowerCase()}`}
                    value={emailsEditados[j.id] ?? ''}
                    onChange={(e) =>
                      setEmailsEditados((prev) => ({ ...prev, [j.id]: e.target.value }))
                    }
                    className="flex-1 rounded-lg border border-borda bg-sup2 px-2.5 py-1.5 text-xs text-ink placeholder:text-mudo focus:border-ouro focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSalvarEmail(j.id)}
                    className="rounded-lg bg-[var(--btn-bg)] px-2.5 py-1.5 font-semibold text-[var(--btn-ink)] cursor-pointer"
                  >
                    {emailSalvoId === j.id ? 'Salvo!' : 'Salvar'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section aria-label="Integração API-Football" className="hexa-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink">Integração API-Football</h2>
            <p className="text-xs text-ink2">
              Configurações e mapeamentos importados das abas{' '}
              <code className="text-ouro-cl">Preferências</code>,{' '}
              <code className="text-ouro-cl">De-Para</code> e{' '}
              <code className="text-ouro-cl">Config</code>.
            </p>
          </div>

          <button
            id="sync-api-football-btn"
            type="button"
            disabled={sincronizando}
            onClick={handleSyncApi}
            className="hexa-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${sincronizando ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{sincronizando ? 'Buscando...' : 'Buscar placares agora (API-Football)'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs tabular-nums">
          <div className="rounded-xl bg-sup2 px-3 py-2.5">
            <div className="font-semibold text-ink">
              {ligasAtivas} ativas / {ligasPreferencias.length} ligas
            </div>
            <div className="text-[11px] text-ink2">Preferências mapeadas</div>
          </div>
          <div className="rounded-xl bg-sup2 px-3 py-2.5">
            <div className="font-semibold text-ink">{aliasesTimes.length} aliases</div>
            <div className="text-[11px] text-ink2">De-Para grupo → API</div>
          </div>
          <div className="rounded-xl bg-sup2 px-3 py-2.5">
            <div className="font-semibold text-ink">
              {formatarPontos(resumoImportacao.totalJogos)} jogos ·{' '}
              {formatarPontos(resumoImportacao.totalPalpites)} palpites
            </div>
            <div className="text-[11px] text-ink2">
              Histórico 2026 validado ({resumoImportacao.divergencias} erros)
            </div>
          </div>
        </div>

        <p className="text-xs text-ink2">
          Busca automática {configPontuacao.minutosAposInicioParaBuscarPlacar} min após o início ·
          Placar com prorrogação · {configPontuacao.fusoHorario}.
        </p>

        {msgSync && (
          <p className="rounded-xl border border-borda bg-bg/60 px-3 py-2 text-xs text-ouro-cl">
            {msgSync}
          </p>
        )}
      </section>

      <section aria-label="Aparência" className="hexa-card p-4 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">Aparência</h2>
          <p className="text-xs text-ink2">O tema escuro Noite é o padrão do Bolão do Hexa.</p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            id="theme-escuro"
            type="button"
            onClick={() => setTema('escuro')}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
              tema === 'escuro'
                ? 'border-ouro bg-[var(--hl-ouro)] text-[var(--hl-ouro-ink)]'
                : 'border-borda bg-sup2 text-ink2 hover:text-ink'
            }`}
          >
            <Moon className="h-4 w-4" aria-hidden="true" />
            <span>Escuro — Noite</span>
          </button>

          <button
            id="theme-claro"
            type="button"
            onClick={() => setTema('claro')}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
              tema === 'claro'
                ? 'border-ouro bg-[var(--hl-ouro)] text-[var(--hl-ouro-ink)]'
                : 'border-borda bg-sup2 text-ink2 hover:text-ink'
            }`}
          >
            <Sun className="h-4 w-4" aria-hidden="true" />
            <span>Claro</span>
          </button>
        </div>
      </section>

      <section aria-label="Resenha para o grupo" className="hexa-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink">Resenha para o grupo</h2>
            <p className="text-xs text-ink2">Texto pronto no tom do bolão para colar no WhatsApp.</p>
          </div>

          <button
            id="copy-resenha-btn"
            type="button"
            onClick={handleCopiarResenha}
            className="hexa-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs cursor-pointer"
          >
            {copiado ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copiar para WhatsApp</span>
              </>
            )}
          </button>
        </div>

        <pre className="whitespace-pre-wrap rounded-xl border border-borda bg-bg/60 p-3 font-sans text-xs leading-relaxed text-ink">
          {resumoResenha}
        </pre>
      </section>

      {(!supabaseAtivo || jogadorAtual.papel === 'admin') && (
        <section aria-label="Admin prévia" className="hexa-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">Admin (jogos recentes da rodada)</h2>
              <p className="text-xs text-ink2">
                Lance ou ajuste um placar oficial para recalcular os pontos na hora.
              </p>
            </div>

            <button
              id="reset-demo-btn"
              type="button"
              onClick={restaurarDemo}
              className="inline-flex items-center gap-1.5 rounded-xl border border-borda bg-sup2 px-3 py-1.5 text-xs font-semibold text-ink2 hover:text-ink cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{supabaseAtivo ? 'Recarregar dados' : 'Restaurar demonstração'}</span>
            </button>
          </div>

          <div className="divide-y divide-borda rounded-xl border border-borda bg-bg/40">
            {jogos.map((jogo) => {
              const val = placaresAdmin[jogo.id] ?? {
                m: jogo.placarReal?.golsMandante ?? 1,
                v: jogo.placarReal?.golsVisitante ?? 0,
              };

              return (
                <div
                  key={jogo.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-[160px]">
                    <div className="font-semibold text-ink">
                      {jogo.mandante} × {jogo.visitante}
                    </div>
                    <div className="text-[11px] text-ink2">
                      {jogo.status === 'encerrado' ? 'Encerrado' : 'Aberto'}
                      {jogo.apiFixtureId ? ` · API #${jogo.apiFixtureId}` : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={99}
                      aria-label={`Placar oficial ${jogo.mandante}`}
                      value={val.m}
                      onChange={(e) => {
                        const n = Number.parseInt(e.target.value, 10);
                        setPlacaresAdmin((prev) => ({
                          ...prev,
                          [jogo.id]: {
                            ...val,
                            m: Number.isNaN(n) ? 0 : Math.max(0, Math.min(99, n)),
                          },
                        }));
                      }}
                      className="font-bebas tabular-nums h-9 w-10 rounded-lg border border-borda bg-sup2 text-center text-xl text-ouro-cl"
                    />
                    <span className="text-mudo">×</span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      aria-label={`Placar oficial ${jogo.visitante}`}
                      value={val.v}
                      onChange={(e) => {
                        const n = Number.parseInt(e.target.value, 10);
                        setPlacaresAdmin((prev) => ({
                          ...prev,
                          [jogo.id]: {
                            ...val,
                            v: Number.isNaN(n) ? 0 : Math.max(0, Math.min(99, n)),
                          },
                        }));
                      }}
                      className="font-bebas tabular-nums h-9 w-10 rounded-lg border border-borda bg-sup2 text-center text-xl text-ouro-cl"
                    />

                    <button
                      id={`admin-save-${jogo.id}`}
                      type="button"
                      onClick={() => lancarPlacarOficial(jogo.id, val.m, val.v)}
                      className="rounded-lg bg-[var(--btn-bg)] px-2.5 py-1.5 font-semibold text-[var(--btn-ink)] cursor-pointer"
                    >
                      Encerrar
                    </button>

                    {jogo.status === 'encerrado' && (
                      <button
                        type="button"
                        onClick={() => reabrirJogoDemo(jogo.id)}
                        className="rounded-lg border border-borda bg-sup2 px-2.5 py-1.5 font-medium text-ink2 hover:text-ink cursor-pointer"
                      >
                        Reabrir
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
