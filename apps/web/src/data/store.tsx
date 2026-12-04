import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  CAMPEONATOS_2026,
  CONFIG_PREVIA_GUIA,
  JOGADORES_2026,
  MVPS_2026,
  PALPITES_DEMO_INICIAIS,
  PONTOS_MENSAIS_2026,
  TEMPORADA_2026,
  TITULOS_MURAL_2026,
  TOTAIS_GERAIS_2026,
  calcularMuralCampeoes,
  calcularMvpRodada,
  calcularPontuacaoJogo,
  calcularRankingGeral,
  criarJogosDemo,
  gerarResumoResenha,
  type Campeonato,
  type ConfigPontuacao,
  type Jogador,
  type Jogo,
  type LinhaPontosMensais,
  type LinhaRanking,
  type MvpRodada,
  type Palpite,
  type ResultadoJogadorRodada,
  type ResultadoPontuacao,
  type ResumoMural,
  type Temporada,
} from '@bolao/domain';
import { formatarContagemRegressiva } from '../lib/format';
import { isSupabaseConfigured } from '../lib/supabase';

export type TemaApp = 'escuro' | 'claro';

const STORAGE_TEMA = 'bolao-hexa:tema:v1';
const STORAGE_JOGADOR = 'bolao-hexa:jogador:v1';
const STORAGE_JOGOS = 'bolao-hexa:jogos-demo:v1';
const STORAGE_PALPITES = 'bolao-hexa:palpites-demo:v1';

interface BolaoContextValue {
  tema: TemaApp;
  setTema: (tema: TemaApp) => void;
  temporada: Temporada;
  configPontuacao: ConfigPontuacao;
  jogadores: Jogador[];
  jogadorAtual: Jogador;
  setJogadorAtualId: (id: string) => void;
  campeonatos: Campeonato[];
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
    return criarJogosDemo();
  });

  const [palpites, setPalpites] = useState<Palpite[]>(() => {
    const salvos = lerStorage<Palpite[] | null>(STORAGE_PALPITES, null);
    if (Array.isArray(salvos) && salvos.length > 0) {
      return salvos;
    }
    return PALPITES_DEMO_INICIAIS;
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
    () => calcularRankingGeral(JOGADORES_2026, TOTAIS_GERAIS_2026, MVPS_2026),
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
          CONFIG_PREVIA_GUIA,
          peso,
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
    return gerarResumoResenha({
      ranking: rankingGeral,
      mesAtualNome: 'novembro',
      liderMesNome: 'Leo',
      liderMesPontos: 3503,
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
              fechaEm: new Date(j.fechaEm).getTime() > Date.now() ? j.fechaEm : futuro,
            }
          : j,
      ),
    );
  };

  const restaurarDemo = () => {
    setJogos(criarJogosDemo());
    setPalpites(PALPITES_DEMO_INICIAIS);
  };

  const value: BolaoContextValue = {
    tema,
    setTema,
    temporada: TEMPORADA_2026,
    configPontuacao: CONFIG_PREVIA_GUIA,
    jogadores: JOGADORES_2026,
    jogadorAtual,
    setJogadorAtualId,
    campeonatos: CAMPEONATOS_2026,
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
