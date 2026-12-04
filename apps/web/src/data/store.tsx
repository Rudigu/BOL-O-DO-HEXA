import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  ALIASES_TIMES_2026,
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

export type TemaApp = 'escuro' | 'claro';

const STORAGE_TEMA = 'bolao-hexa:tema:v1';
const STORAGE_JOGADOR = 'bolao-hexa:jogador:v1';
const STORAGE_JOGOS = 'bolao-hexa:jogos:v2';
const STORAGE_PALPITES = 'bolao-hexa:palpites:v2';

interface BolaoContextValue {
  tema: TemaApp;
  setTema: (tema: TemaApp) => void;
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

  const [jogadorAtualId, setJogadorAtualIdState] = useState<string>(() => {
    const salvo = lerStorage<string>(STORAGE_JOGADOR, 'jog-rodrigo');
    return JOGADORES_2026.some((j) => j.id === salvo) ? salvo : 'jog-rodrigo';
  });

  const [jogos, setJogos] = useState<Jogo[]>(() => {
    const salvos = lerStorage<Jogo[] | null>(STORAGE_JOGOS, null);
    if (Array.isArray(salvos) && salvos.length > 0) {
      return salvos;
    }
    return criarJogosRecentes2026();
  });

  const [palpites, setPalpites] = useState<Palpite[]>(() => {
    const salvos = lerStorage<Palpite[] | null>(STORAGE_PALPITES, null);
    if (Array.isArray(salvos) && salvos.length > 0) {
      return salvos;
    }
    return PALPITES_RECENTES_2026;
  });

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
    try {
      localStorage.setItem(STORAGE_JOGADOR, JSON.stringify(jogadorAtualId));
    } catch {
      // ignora erro de quota
    }
  }, [jogadorAtualId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_JOGOS, JSON.stringify(jogos));
    } catch {
      // ignora erro de quota
    }
  }, [jogos]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PALPITES, JSON.stringify(palpites));
    } catch {
      // ignora erro de quota
    }
  }, [palpites]);

  const setTema = (novoTema: TemaApp) => setTemaState(novoTema);
  const setJogadorAtualId = (id: string) => {
    if (JOGADORES_2026.some((j) => j.id === id)) {
      setJogadorAtualIdState(id);
    }
  };

  const jogadorAtual = useMemo(
    () => JOGADORES_2026.find((j) => j.id === jogadorAtualId) ?? JOGADORES_2026[0],
    [jogadorAtualId],
  );

  const rankingGeral = useMemo(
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

  const mural = useMemo(() => calcularMuralCampeoes(TITULOS_MURAL_2026), []);

  const resultadosPorJogo = useMemo(() => {
    const mapa: Record<string, Record<string, ResultadoPontuacao>> = {};
    const campPeso = new Map(CAMPEONATOS_2026.map((c) => [c.id, c.peso]));

    for (const jogo of jogos) {
      if (jogo.status !== 'encerrado' || !jogo.placarReal) continue;
      const peso = campPeso.get(jogo.campeonatoId) ?? 1;
      const porJogador: Record<string, ResultadoPontuacao> = {};

      for (const p of palpites) {
        if (p.jogoId !== jogo.id) continue;
        porJogador[p.jogadorId] = calcularPontuacaoJogo(
          { golsMandante: p.golsMandante, golsVisitante: p.golsVisitante },
          jogo.placarReal,
          CONFIG_OFICIAL_2026,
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
  }, [jogos, palpites]);

  const mvpRodadaDemo = useMemo(() => {
    const itens: ResultadoJogadorRodada[] = [];
    for (const porJogador of Object.values(resultadosPorJogo)) {
      for (const [jogadorId, resultado] of Object.entries(porJogador)) {
        itens.push({ jogadorId, resultado });
      }
    }
    return calcularMvpRodada(JOGADORES_2026, itens);
  }, [resultadosPorJogo]);

  const proximoFechamento = useMemo(() => {
    const abertos = jogos
      .filter((j) => j.status === 'agendado' && new Date(j.fechaEm).getTime() > agoraMs)
      .sort((a, b) => new Date(a.fechaEm).getTime() - new Date(b.fechaEm).getTime());
    const primeiro = abertos[0];
    return primeiro ? formatarContagemRegressiva(primeiro.fechaEm, agoraMs) : undefined;
  }, [jogos, agoraMs]);

  const resumoResenha = useMemo(() => {
    const ultimoMesEncerrado = [...MVPS_MES_2026]
      .filter((m) => m.status === 'encerrado')
      .pop();

    return gerarResumoResenha({
      ranking: rankingGeral,
      mesAtualNome: ultimoMesEncerrado?.mesNome.toLowerCase(),
      liderMesNome: ultimoMesEncerrado?.jogadorNome,
      liderMesPontos: ultimoMesEncerrado?.pontos,
      mvpRodada: mvpRodadaDemo,
      prazoProximoPalpite: proximoFechamento,
    });
  }, [rankingGeral, mvpRodadaDemo, proximoFechamento]);

  const salvarPalpite = (jogoId: string, golsMandante: number, golsVisitante: number) => {
    const gM = Math.max(0, Math.min(99, Math.trunc(golsMandante)));
    const gV = Math.max(0, Math.min(99, Math.trunc(golsVisitante)));
    const agoraIso = new Date().toISOString();

    setPalpites((prev) => {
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

    setJogos((prev) =>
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
    const futuro = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    setJogos((prev) =>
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
    setJogos(criarJogosRecentes2026());
    setPalpites(PALPITES_RECENTES_2026);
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
    temporada: TEMPORADA_2026,
    configPontuacao: CONFIG_OFICIAL_2026,
    jogadores: JOGADORES_2026,
    jogadorAtual,
    setJogadorAtualId,
    campeonatos: CAMPEONATOS_2026,
    classificacoesCampeonatos: CLASSIFICACOES_CAMPEONATOS_2026,
    mvpsMes: MVPS_MES_2026,
    ligasPreferencias: LIGAS_PREFERENCIAS_2026,
    aliasesTimes: ALIASES_TIMES_2026,
    resumoImportacao: RESUMO_IMPORTACAO_2026,
    jogos,
    palpites,
    rankingGeral,
    pontosMensais: PONTOS_MENSAIS_2026,
    mural,
    mvpRodadaDemo,
    resultadosPorJogo,
    resumoResenha,
    agoraMs,
    supabaseAtivo: isSupabaseConfigured,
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
