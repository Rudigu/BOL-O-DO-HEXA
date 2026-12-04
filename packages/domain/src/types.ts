export type PapelJogador = 'admin' | 'jogador';

export type StatusCampeonato = 'ativo' | 'encerrado';

export type StatusJogo = 'agendado' | 'ao_vivo' | 'encerrado' | 'adiado';

export type TipoAcerto = 'exato' | 'vencedor_gols' | 'vencedor' | 'erro';

export interface Placar {
  golsMandante: number;
  golsVisitante: number;
}

export interface ConfigPontuacao {
  placarExato: number;
  vencedorEGols: number;
  vencedor: number;
  erro: number;
  regrasConfirmadas: boolean;
  observacao?: string;
}

export interface Temporada {
  id: string;
  ano: number;
  titulo: string;
  ativa: boolean;
  atualizadoEm: string;
  config: ConfigPontuacao;
}

export interface Jogador {
  id: string;
  nome: string;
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
  isDemoRound?: boolean;
}

export interface Palpite {
  id: string;
  jogoId: string;
  jogadorId: string;
  golsMandante: number;
  golsVisitante: number;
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
  exatos: number;
}

export interface LinhaPontosMensais {
  jogadorId: string;
  nome: string;
  meses: number[];
  totalAcumulado: number;
  estimado: boolean;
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
  campeonatoNome: string;
  temporadaAno: number;
  campeaoJogadorId: string;
  campeaoNome: string;
  campeaoPontos: number;
  viceJogadorId: string;
  viceNome: string;
  vicePontos: number;
}

export interface ResumoMural {
  contagemPorJogador: Array<{
    jogadorId: string;
    nome: string;
    titulos: number;
  }>;
  titulos: TituloCampeonato[];
}
