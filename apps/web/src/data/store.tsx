import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  ALIASES_TIMES_2026,
  BOLAO_HEXA_2026,
  CAMPEONATOS_2026,
  CLASSIFICACOES_CAMPEONATOS_2026,
  CONFIG_OFICIAL_2026,
  JOGADORES_2026,
  LIGAS_PREFERENCIAS_2026,
  MVPS_2026,
  MVPS_MES_2026,
  MVPS_MES_CONTAGEM_2026,
  PALPITES_RECENTES_2026,
  PONTOS_MENSAIS_2026,
  RESUMO_IMPORTACAO_2026,
  TEMPORADA_2026,
  TITULOS_MURAL_2026,
  TOTAIS_GERAIS_2026,
  calcularMuralCampeoes,
  calcularMvpRodada,
  calcularPontuacaoJogo,
  calcularRankingGeral,
  criarJogosRecentes2026,
  gerarResumoResenha,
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
  type MvpRodada,
  type Palpite,
  type ResultadoJogadorRodada,
  type ResultadoPontuacao,
  type ResumoImportacao,
  type ResumoMural,
  type Temporada,
} from '@bolao/domain';
import { formatarContagemRegressiva } from '../lib/format';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  atualizarEmailJogadorSupabase,
  carregarDadosBolaoSupabase,
  encerrarJogoManualSupabase,
  reabrirJogoSupabase,
  salvarPalpiteSupabase,
  vincularContaAtual,
  type DadosBolaoSupabase,
} from './supabaseRepository';

export type TemaApp = 'escuro' | 'claro';

const STORAGE_TEMA = 'bolao-hexa:tema:v1';
const STORAGE_JOGADOR = 'bolao-hexa:jogador:v1';
const STORAGE_JOGOS = 'bolao-hexa:jogos:v2';
const STORAGE_PALPITES = 'bolao-hexa:palpites:v2';

interface BolaoContextValue {
  tema: TemaApp;
  setTema: (tema: TemaApp) => void;
  bolaoAtual: Bolao;
  temporada: Temporada;
  configPontuacao: ConfigPontuacao;
  jogadores: Jogador[];
  jogadorAtual: Jogador;
  setJogadorAtualId: (id: string) => void;
  campeonatos: Campeonato[];
  classificacoesCampeonatos: ClassificacaoCampeonato[];
  mvpsMes: MvpMes[];
  ligasPreferencias: LigaPreferencia[];
  aliasesTimes: AliasTime[];
  resumoImportacao: ResumoImportacao;
  jogos: Jogo[];
  palpites: Palpite[];
  rankingGeral: LinhaRanking[];
  pontosMensais: LinhaPontosMensais[];
  mural: ResumoMural;
  mvpRodadaDemo: MvpRodada;
  resultadosPorJogo: Record<string, Record<string, ResultadoPontuacao>>;
  resumoResenha: string;
  agoraMs: number;
  supabaseAtivo: boolean;
  authCarregando: boolean;
  autenticado: boolean;
  contaVinculada: boolean;
  sessaoEmail: string | null;
  erroOperacao: string | null;
  limparErro: () => void;
  sair: () => Promise<void>;
  recarregarDados: () => Promise<void>;
  atualizarEmailJogador: (jogadorId: string, email: string) => Promise<void>;
  salvarPalpite: (jogoId: string, golsMandante: number, golsVisitante: number) => void;
  lancarPlacarOficial: (jogoId: string, golsMandante: number, golsVisitante: number) => void;
  reabrirJogoDemo: (jogoId: string) => void;
  restaurarDemo: () => void;
  sincronizarPlacaresApi: () => Promise<{ ok: boolean; mensagem: string }>;
}

const BolaoContext = createContext<BolaoContextValue | null>(null);

function lerStorage<T>(chave: string, fallback: T): T {
  try {
    const bruto = localStorage.getItem(chave);
    if (!bruto) return fallback;
    return JSON.parse(bruto) as T;
  } catch {
    return fallback;
  }
}

export function BolaoProvider({ children }: { children: ReactNode }) {
  const [tema, setTemaState] = useState<TemaApp>(() => {
    const salvo = lerStorage<string>(STORAGE_TEMA, 'escuro');
    return salvo === 'claro' ? 'claro' : 'escuro';
  });

  const [jogadorAtualIdDemo, setJogadorAtualIdDemoState] = useState<string>(() => {
    const salvo = lerStorage<string>(STORAGE_JOGADOR, 'jog-rodrigo');
    return JOGADORES_2026.some((j) => j.id === salvo) ? salvo : 'jog-rodrigo';
  });

  const [jogosDemo, setJogosDemo] = useState<Jogo[]>(() => {
    const salvos = lerStorage<Jogo[] | null>(STORAGE_JOGOS, null);
    if (Array.isArray(salvos) && salvos.length > 0) {
      return salvos;
    }
    return criarJogosRecentes2026();
  });

  const [palpitesDemo, setPalpitesDemo] = useState<Palpite[]>(() => {
    const salvos = lerStorage<Palpite[] | null>(STORAGE_PALPITES, null);
    if (Array.isArray(salvos) && salvos.length > 0) {
      return salvos;
    }
    return PALPITES_RECENTES_2026;
  });

  // Estado Supabase (usado apenas quando isSupabaseConfigured === true)
  const [authCarregando, setAuthCarregando] = useState<boolean>(isSupabaseConfigured);
  const [autenticado, setAutenticado] = useState<boolean>(false);
  const [sessaoEmail, setSessaoEmail] = useState<string | null>(null);
  const [vinculoJogadorId, setVinculoJogadorId] = useState<string | null>(null);
  const [dadosRemotos, setDadosRemotos] = useState<DadosBolaoSupabase | null>(null);
  const [erroOperacao, setErroOperacao] = useState<string | null>(null);

  const [agoraMs, setAgoraMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setAgoraMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (tema === 'claro') {
      document.documentElement.dataset.theme = 'claro';
    } else {
      delete document.documentElement.dataset.theme;
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', tema === 'claro' ? '#FAF7EF' : '#0B0D0C');
    }
    try {
      localStorage.setItem(STORAGE_TEMA, JSON.stringify(tema));
    } catch {
      // ignora erro de quota
    }
  }, [tema]);

  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      localStorage.setItem(STORAGE_JOGADOR, JSON.stringify(jogadorAtualIdDemo));
    } catch {
      // ignora erro de quota
    }
  }, [jogadorAtualIdDemo]);

  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      localStorage.setItem(STORAGE_JOGOS, JSON.stringify(jogosDemo));
    } catch {
      // ignora erro de quota
    }
  }, [jogosDemo]);

  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      localStorage.setItem(STORAGE_PALPITES, JSON.stringify(palpitesDemo));
    } catch {
      // ignora erro de quota
    }
  }, [palpitesDemo]);

  const carregarSessaoERemoto = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthCarregando(false);
      return;
    }

    setAuthCarregando(true);
    try {
      const { data: sessData } = await supabase.auth.getSession();
      const session = sessData.session;
      if (!session?.user) {
        setAutenticado(false);
        setSessaoEmail(null);
        setVinculoJogadorId(null);
        setDadosRemotos(null);
        return;
      }

      setAutenticado(true);
      setSessaoEmail(session.user.email ?? null);

      const vinculo = await vincularContaAtual();
      if (!vinculo) {
        setVinculoJogadorId(null);
        setDadosRemotos(null);
        return;
      }

      setVinculoJogadorId(vinculo.jogadorId);
      const dados = await carregarDadosBolaoSupabase(vinculo.bolaoId);
      setDadosRemotos(dados);
      setErroOperacao(null);
    } catch (err) {
      setErroOperacao(err instanceof Error ? err.message : 'Erro ao conectar com o Supabase.');
    } finally {
      setAuthCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    void carregarSessaoERemoto();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) {
        setAutenticado(false);
        setSessaoEmail(null);
        setVinculoJogadorId(null);
        setDadosRemotos(null);
        setAuthCarregando(false);
      } else {
        void carregarSessaoERemoto();
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [carregarSessaoERemoto]);

  const bolaoAtual = dadosRemotos?.bolao ?? BOLAO_HEXA_2026;
  const temporada = dadosRemotos?.temporada ?? TEMPORADA_2026;
  const configPontuacao = temporada.config ?? CONFIG_OFICIAL_2026;
  const jogadores = dadosRemotos?.jogadores ?? JOGADORES_2026;
  const campeonatos = dadosRemotos?.campeonatos ?? CAMPEONATOS_2026;
  const classificacoesCampeonatos =
    dadosRemotos?.classificacoesCampeonatos ?? CLASSIFICACOES_CAMPEONATOS_2026;
  const mvpsMes = dadosRemotos?.mvpsMes ?? MVPS_MES_2026;
  const ligasPreferencias = dadosRemotos?.ligasPreferencias ?? LIGAS_PREFERENCIAS_2026;
  const aliasesTimes = dadosRemotos?.aliasesTimes ?? ALIASES_TIMES_2026;
  const resumoImportacao = dadosRemotos?.resumoImportacao ?? RESUMO_IMPORTACAO_2026;
  const jogos = dadosRemotos?.jogos ?? jogosDemo;
  const palpites = dadosRemotos?.palpites ?? palpitesDemo;
  const pontosMensais = dadosRemotos?.pontosMensais ?? PONTOS_MENSAIS_2026;

  const jogadorAtual = useMemo(() => {
    const alvoId = isSupabaseConfigured ? vinculoJogadorId : jogadorAtualIdDemo;
    return jogadores.find((j) => j.id === alvoId) ?? jogadores[0];
  }, [jogadores, vinculoJogadorId, jogadorAtualIdDemo]);

  const rankingGeralDemo = useMemo(
    () =>
      calcularRankingGeral(
        JOGADORES_2026,
        TOTAIS_GERAIS_2026,
        MVPS_2026,
        {},
        MVPS_MES_CONTAGEM_2026,
      ),
    [],
  );

  const rankingGeral = dadosRemotos?.rankingGeral ?? rankingGeralDemo;

  const mural = useMemo(
    () => calcularMuralCampeoes(dadosRemotos?.titulosMural ?? TITULOS_MURAL_2026),
    [dadosRemotos],
  );

  const resultadosPorJogo = useMemo(() => {
    const mapa: Record<string, Record<string, ResultadoPontuacao>> = {};
    const campPeso = new Map(campeonatos.map((c) => [c.id, c.peso]));

    for (const jogo of jogos) {
      if (jogo.status !== 'encerrado' || !jogo.placarReal) continue;
      const peso = campPeso.get(jogo.campeonatoId) ?? 1;
      const porJogador: Record<string, ResultadoPontuacao> = {};

      for (const p of palpites) {
        if (p.jogoId !== jogo.id) continue;
        porJogador[p.jogadorId] = calcularPontuacaoJogo(
          { golsMandante: p.golsMandante, golsVisitante: p.golsVisitante },
          jogo.placarReal,
          configPontuacao,
          {
            foraDoPrazo: p.foraDoPrazo,
            pontosManual: p.pontosManual,
            pesoCampeonato: peso,
          },
        );
      }
      mapa[jogo.id] = porJogador;
    }

    return mapa;
  }, [jogos, palpites, campeonatos, configPontuacao]);

  const mvpRodadaDemo = useMemo(() => {
    const itens: ResultadoJogadorRodada[] = [];
    for (const porJogador of Object.values(resultadosPorJogo)) {
      for (const [jogadorId, resultado] of Object.entries(porJogador)) {
        itens.push({ jogadorId, resultado });
      }
    }
    return calcularMvpRodada(jogadores, itens);
  }, [resultadosPorJogo, jogadores]);

  const proximoFechamento = useMemo(() => {
    const abertos = jogos
      .filter((j) => j.status === 'agendado' && new Date(j.fechaEm).getTime() > agoraMs)
      .sort((a, b) => new Date(a.fechaEm).getTime() - new Date(b.fechaEm).getTime());
    const primeiro = abertos[0];
    return primeiro ? formatarContagemRegressiva(primeiro.fechaEm, agoraMs) : undefined;
  }, [jogos, agoraMs]);

  const resumoResenha = useMemo(() => {
    const ultimoMesEncerrado = [...mvpsMes].filter((m) => m.status === 'encerrado').pop();

    return gerarResumoResenha({
      ranking: rankingGeral,
      mesAtualNome: ultimoMesEncerrado?.mesNome.toLowerCase(),
      liderMesNome: ultimoMesEncerrado?.jogadorNome,
      liderMesPontos: ultimoMesEncerrado?.pontos,
      mvpRodada: mvpRodadaDemo,
      prazoProximoPalpite: proximoFechamento,
    });
  }, [rankingGeral, mvpsMes, mvpRodadaDemo, proximoFechamento]);

  const setTema = (novoTema: TemaApp) => setTemaState(novoTema);

  const setJogadorAtualId = (id: string) => {
    if (isSupabaseConfigured) return;
    if (JOGADORES_2026.some((j) => j.id === id)) {
      setJogadorAtualIdDemoState(id);
    }
  };

  const salvarPalpite = (jogoId: string, golsMandante: number, golsVisitante: number) => {
    const gM = Math.max(0, Math.min(99, Math.trunc(golsMandante)));
    const gV = Math.max(0, Math.min(99, Math.trunc(golsVisitante)));

    if (isSupabaseConfigured && dadosRemotos && jogadorAtual) {
      void (async () => {
        try {
          setErroOperacao(null);
          await salvarPalpiteSupabase(dadosRemotos.bolao.id, jogoId, jogadorAtual.id, gM, gV);
          const atualizado = await carregarDadosBolaoSupabase(dadosRemotos.bolao.id);
          setDadosRemotos(atualizado);
        } catch (err) {
          setErroOperacao(
            err instanceof Error ? err.message : 'Não foi possível salvar o palpite.',
          );
        }
      })();
      return;
    }

    const agoraIso = new Date().toISOString();
    setPalpitesDemo((prev) => {
      const idx = prev.findIndex(
        (p) => p.jogoId === jogoId && p.jogadorId === jogadorAtual.id,
      );
      if (idx >= 0) {
        const copia = [...prev];
        copia[idx] = {
          ...copia[idx],
          golsMandante: gM,
          golsVisitante: gV,
          foraDoPrazo: false,
          pontosManual: null,
          atualizadoEm: agoraIso,
        };
        return copia;
      }
      return [
        ...prev,
        {
          id: `palp-${jogadorAtual.id}-${jogoId}`,
          bolaoId: bolaoAtual.id,
          jogoId,
          jogadorId: jogadorAtual.id,
          golsMandante: gM,
          golsVisitante: gV,
          atualizadoEm: agoraIso,
        },
      ];
    });
  };

  const lancarPlacarOficial = (
    jogoId: string,
    golsMandante: number,
    golsVisitante: number,
  ) => {
    const gM = Math.max(0, Math.min(99, Math.trunc(golsMandante)));
    const gV = Math.max(0, Math.min(99, Math.trunc(golsVisitante)));

    if (isSupabaseConfigured && dadosRemotos) {
      void (async () => {
        try {
          setErroOperacao(null);
          await encerrarJogoManualSupabase(jogoId, gM, gV);
          const atualizado = await carregarDadosBolaoSupabase(dadosRemotos.bolao.id);
          setDadosRemotos(atualizado);
        } catch (err) {
          setErroOperacao(
            err instanceof Error ? err.message : 'Erro ao atualizar placar oficial.',
          );
        }
      })();
      return;
    }

    setJogosDemo((prev) =>
      prev.map((j) =>
        j.id === jogoId
          ? {
              ...j,
              placarReal: { golsMandante: gM, golsVisitante: gV },
              status: 'encerrado',
              origemManual: true,
            }
          : j,
      ),
    );
  };

  const reabrirJogoDemo = (jogoId: string) => {
    if (isSupabaseConfigured && dadosRemotos) {
      const jogo = dadosRemotos.jogos.find((j) => j.id === jogoId);
      void (async () => {
        try {
          setErroOperacao(null);
          await reabrirJogoSupabase(jogoId, jogo?.fechaEm ?? new Date().toISOString());
          const atualizado = await carregarDadosBolaoSupabase(dadosRemotos.bolao.id);
          setDadosRemotos(atualizado);
        } catch (err) {
          setErroOperacao(err instanceof Error ? err.message : 'Erro ao reabrir jogo.');
        }
      })();
      return;
    }

    const futuro = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    setJogosDemo((prev) =>
      prev.map((j) =>
        j.id === jogoId
          ? {
              ...j,
              placarReal: null,
              status: 'agendado',
              origemManual: false,
              fechaEm: new Date(j.fechaEm).getTime() > Date.now() ? j.fechaEm : futuro,
            }
          : j,
      ),
    );
  };

  const restaurarDemo = () => {
    if (isSupabaseConfigured) {
      void carregarSessaoERemoto();
      return;
    }
    setJogosDemo(criarJogosRecentes2026());
    setPalpitesDemo(PALPITES_RECENTES_2026);
  };

  const atualizarEmailJogador = async (jogadorId: string, email: string) => {
    if (!isSupabaseConfigured || !dadosRemotos) return;
    await atualizarEmailJogadorSupabase(jogadorId, email);
    const atualizado = await carregarDadosBolaoSupabase(dadosRemotos.bolao.id);
    setDadosRemotos(atualizado);
  };

  const sair = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
  };

  const sincronizarPlacaresApi = async (): Promise<{ ok: boolean; mensagem: string }> => {
    if (!isSupabaseConfigured || !supabase) {
      return {
        ok: false,
        mensagem:
          'Modo demonstração local: conecte o Supabase com API_FOOTBALL_KEY para buscar placares ao vivo via Edge Function.',
      };
    }

    const { data, error } = await supabase.functions.invoke('sync-placares', {
      body: {},
    });

    if (error) {
      return {
        ok: false,
        mensagem: `Erro ao sincronizar com API-Football: ${error.message}`,
      };
    }

    await carregarSessaoERemoto();

    const res = data as {
      consultados?: number;
      atualizados?: number;
      palpitesRecalculados?: number;
    } | null;

    return {
      ok: true,
      mensagem: `API-Football sincronizada: ${res?.consultados ?? 0} jogos consultados, ${res?.atualizados ?? 0} encerrados (${res?.palpitesRecalculados ?? 0} palpites recalculados).`,
    };
  };

  const value: BolaoContextValue = {
    tema,
    setTema,
    bolaoAtual,
    temporada,
    configPontuacao,
    jogadores,
    jogadorAtual,
    setJogadorAtualId,
    campeonatos,
    classificacoesCampeonatos,
    mvpsMes,
    ligasPreferencias,
    aliasesTimes,
    resumoImportacao,
    jogos,
    palpites,
    rankingGeral,
    pontosMensais,
    mural,
    mvpRodadaDemo,
    resultadosPorJogo,
    resumoResenha,
    agoraMs,
    supabaseAtivo: isSupabaseConfigured,
    authCarregando,
    autenticado,
    contaVinculada: Boolean(vinculoJogadorId && dadosRemotos),
    sessaoEmail,
    erroOperacao,
    limparErro: () => setErroOperacao(null),
    sair,
    recarregarDados: carregarSessaoERemoto,
    atualizarEmailJogador,
    salvarPalpite,
    lancarPlacarOficial,
    reabrirJogoDemo,
    restaurarDemo,
    sincronizarPlacaresApi,
  };

  return <BolaoContext.Provider value={value}>{children}</BolaoContext.Provider>;
}

export function useBolao(): BolaoContextValue {
  const ctx = useContext(BolaoContext);
  if (!ctx) {
    throw new Error('useBolao deve ser usado dentro de BolaoProvider');
  }
  return ctx;
}
