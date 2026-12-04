import data2026 from './data2026.generated.json' with { type: 'json' };
import type {
  AliasTime,
  Bolao,
  Campeonato,
  ClassificacaoCampeonato,
  ConfigPontuacao,
  Jogador,
  Jogo,
  LigaPreferencia,
  LinhaPontosMensais,
  MvpMes,
  Palpite,
  ResumoImportacao,
  Temporada,
  TituloCampeonato,
} from './types.js';

export const LIMITE_DESTAQUE_MENSAL = 2700;

export const MESES_ABREV = [
  'jan.',
  'fev.',
  'mar.',
  'abr.',
  'mai.',
  'jun.',
  'jul.',
  'ago.',
  'set.',
  'out.',
  'nov.',
  'dez.',
] as const;

export const BOLAO_HEXA_2026: Bolao = data2026.bolao as Bolao;

export const TEMPORADA_2026: Temporada = {
  ...data2026.temporada,
  config: data2026.temporada.config as ConfigPontuacao,
};

export const TODOS_JOGADORES_2026: Jogador[] = data2026.jogadores as Jogador[];

export const JOGADORES_2026: Jogador[] = TODOS_JOGADORES_2026.filter((j) => j.ativo);

export const TOTAIS_GERAIS_2026: Record<string, number> = data2026.totaisGerais;

export const MVPS_2026: Record<string, number> = data2026.mvpsRodada;

export const MVPS_MES_CONTAGEM_2026: Record<string, number> = data2026.mvpsMesContagem;

export const MVPS_MES_2026: MvpMes[] = data2026.mvpsMes as MvpMes[];

export const PONTOS_MENSAIS_2026: LinhaPontosMensais[] = data2026.pontosMensais;

export const CLASSIFICACOES_CAMPEONATOS_2026: ClassificacaoCampeonato[] =
  data2026.campeonatos as ClassificacaoCampeonato[];

export const CAMPEONATOS_2026: Campeonato[] = CLASSIFICACOES_CAMPEONATOS_2026.map((c) => ({
  id: c.id,
  temporadaId: TEMPORADA_2026.id,
  nome: c.nome,
  slug: c.slug,
  peso: 1,
  status: c.status,
  ordem: c.ordem,
}));

export const TITULOS_MURAL_2026: TituloCampeonato[] =
  data2026.titulosMural as TituloCampeonato[];

export const LIGAS_PREFERENCIAS_2026: LigaPreferencia[] =
  data2026.ligasPreferencias as LigaPreferencia[];

export const ALIASES_TIMES_2026: AliasTime[] = data2026.aliasesTimes as AliasTime[];

export const RESUMO_IMPORTACAO_2026: ResumoImportacao =
  data2026.resumoImportacao as ResumoImportacao;

const MINUTO_MS = 60 * 1000;
const OFFSETS_DEMO_ABERTOS_MIN = [90, 130, 145, 145, 160, 175];

export function criarJogosRecentes2026(referenciaMs = Date.now()): Jogo[] {
  const base = data2026.jogosRecentesApi as Jogo[];
  let abertoIdx = 0;

  return base.map((jogo) => {
    if (jogo.status === 'agendado') {
      const offsetMin =
        OFFSETS_DEMO_ABERTOS_MIN[abertoIdx] ?? 180 + abertoIdx * 15;
      abertoIdx += 1;
      const futuroIso = new Date(referenciaMs + offsetMin * MINUTO_MS).toISOString();
      return {
        ...jogo,
        fechaEm: futuroIso,
        isDemoRound: true,
      };
    }
    return {
      ...jogo,
      isDemoRound: true,
    };
  });
}

export const JOGOS_RECENTES_2026: Jogo[] = criarJogosRecentes2026();

export const PALPITES_RECENTES_2026: Palpite[] =
  data2026.palpitesRecentesApi as Palpite[];
