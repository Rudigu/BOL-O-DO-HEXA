export type PapelJogador = 'admin' | 'jogador';

export type PlanoBolao = 'free' | 'pro';

export type StatusCampeonato = 'ativo' | 'encerrado';

export type StatusJogo = 'agendado' | 'ao_vivo' | 'encerrado' | 'adiado';

export type TipoAcerto =
  | 'exato'
  | 'empate_diferente'
  | 'vencedor_gols_vencedor'
  | 'vencedor_saldo'
  | 'vencedor_gols_perdedor'
  | 'vencedor'
  | 'erro';

export interface Bolao {
  id: string;
  slug: string;
  nome: string;
  codigoConvite: string;
  plano: PlanoBolao;
  ativo: boolean;
}

export interface Placar {
  golsMandante: number;
  golsVisitante: number;
}

export interface ConfigPontuacao {
  placarExato: number;
  empateDiferente: number;
  vencedorGolsVencedor: number;
  vencedorSaldoGols: number;
  vencedorGolsPerdedor: number;
  soVencedor: number;
  erro: number;
  placarQueVale: 'com_prorrogacao' | 'tempo_normal';
  minutosAposInicioParaBuscarPlacar: number;
  fusoHorario: string;
  regrasConfirmadas: boolean;
  observacao?: string;
}

export interface Temporada {
  id: string;
  bolaoId?: string;
  ano: number;
  titulo: string;
  ativa: boolean;
  atualizadoEm: string;
  atualizadoEmIso?: string;
  config: ConfigPontuacao;
}

export interface Jogador {
  id: string;
  nome: string;
  email?: string | null;
  papel: PapelJogador;
  ativo: boolean;
}

export interface Campeonato {
  id: string;
  temporadaId: string;
  nome: string;
  slug: string;
  peso: number;
  status: StatusCampeonato;
  ordem: number;
}

export interface ClassificacaoCampeonato {
  id: string;
  nome: string;
  slug: string;
  temporadaLabel: string;
  status: StatusCampeonato;
  ordem: number;
  liderNome: string;
  pontosLider: number;
  segundoNome: string;
  segundoPontos: number;
  terceiroNome: string;
  terceiroPontos: number;
  vantagemSegundo: number;
  pontosPorJogador: Record<string, number>;
}

export interface Jogo {
  id: string;
  campeonatoId: string;
  campeonatoNome: string;
  rodadaNumero: number;
  rodadaNome: string;
  mandante: string;
  mandanteSigla: string;
  visitante: string;
  visitanteSigla: string;
  dataHora: string;
  fechaEm: string;
  placarReal: Placar | null;
  status: StatusJogo;
  apiFixtureId?: number | null;
  statusApi?: string | null;
  chavePlanilha?: string;
  origemManual?: boolean;
  isDemoRound?: boolean;
}

export interface Palpite {
  id: string;
  bolaoId?: string;
  jogoId: string;
  jogadorId: string;
  golsMandante: number;
  golsVisitante: number;
  foraDoPrazo?: boolean;
  pontosManual?: number | null;
  obs?: string | null;
  atualizadoEm: string;
}

export interface ResultadoPontuacao {
  tipo: TipoAcerto;
  pontosBase: number;
  pontos: number;
  pesoAplicado: number;
}

export interface LinhaRanking {
  posicao: number;
  jogadorId: string;
  nome: string;
  pontos: number;
  atrasDoLider: number;
  mvps: number;
  mvpsMes?: number;
  exatos: number;
}

export interface LinhaPontosMensais {
  jogadorId: string;
  nome: string;
  meses: number[];
  totalAcumulado: number;
  estimado: boolean;
}

export interface MvpMes {
  mes: number;
  mesAbrev: string;
  mesNome: string;
  jogadorId: string;
  jogadorNome: string;
  pontos: number;
  status: 'encerrado' | 'em_andamento';
}

export interface ResultadoJogadorRodada {
  jogadorId: string;
  resultado: ResultadoPontuacao;
}

export interface MvpRodada {
  vencedores: Array<{
    jogadorId: string;
    nome: string;
    pontos: number;
    exatos: number;
  }>;
  pontos: number;
  exatos: number;
}

export interface TituloCampeonato {
  id: string;
  campeonatoId?: string;
  campeonatoNome: string;
  temporadaAno: number;
  campeaoJogadorId: string;
  campeaoNome: string;
  campeaoPontos: number;
  viceJogadorId: string;
  viceNome: string;
  vicePontos: number;
  terceiroJogadorId?: string;
  terceiroNome?: string;
  terceiroPontos?: number;
}

export interface ResumoMural {
  contagemPorJogador: Array<{
    jogadorId: string;
    nome: string;
    titulos: number;
  }>;
  titulos: TituloCampeonato[];
}

export interface LigaPreferencia {
  id: string;
  usar: boolean;
  liga: string;
  pais: string;
  apiLeagueId: number;
  campeonatoBolao: string;
  prioridade: number;
  maxJogosDia: number;
  valeAPartirDe: string | null;
  nomeNaApi: string;
}

export interface AliasTime {
  nomeGrupo: string;
  nomeApi: string;
  obs?: string | null;
}

export interface FixtureApiFootballMin {
  fixtureId: number;
  statusShort: string;
  goals: { home: number | null; away: number | null };
  score?: {
    fulltime?: { home: number | null; away: number | null };
    extratime?: { home: number | null; away: number | null };
    penalty?: { home: number | null; away: number | null };
  };
}

export interface PlacarExtraidoApi {
  fixtureId: number;
  encerrado: boolean;
  statusShort: string;
  placar: Placar | null;
}

export interface ResumoImportacao {
  atualizadoEm: string;
  totalJogos: number;
  totalPalpites: number;
  jogosComApi: number;
  palpitesValidados: number;
  divergencias: number;
  totalLigasPreferencias: number;
  ligasAtivas: number;
  totalAliasesDePara: number;
}
