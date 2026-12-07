// Coleta os placares na API pública (não oficial) da ESPN e grava um JSON simples.
// Uso:  node automacao/placares/coletar_espn.mjs <saida.json> [anterior.json]
//
// - Busca ontem, hoje e amanhã (UTC) de cada liga em LIGAS, uma chamada por liga e por dia.
// - Se o resultado for igual ao arquivo anterior, não grava a saída (o fluxo então não publica nada).
// - Se TODAS as ligas falharem (bloqueio, queda), termina com erro para o fluxo ficar vermelho.
//
// Para incluir outra liga, acrescente o código dela em LIGAS (o mesmo que aparece na URL da ESPN).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const LIGAS = [
  'eng.1', 'eng.2', 'esp.1', 'esp.2', 'ita.1', 'ita.2', 'ger.1', 'ger.2', 'fra.1', 'fra.2',
  'por.1', 'ned.1', 'tur.1', 'ksa.1',
  'bra.1', 'bra.2', 'bra.copa_do_brazil',
  'arg.1', 'col.1', 'uru.1', 'mex.1',
  'conmebol.libertadores', 'conmebol.sudamericana', 'uefa.champions', 'uefa.europa',
  // copas e seleções (códigos não confirmados: se algum não existir, aparece só como aviso no log)
  'eng.fa', 'eng.league_cup', 'esp.copa_del_rey', 'ita.coppa_italia', 'ger.dfb_pokal', 'fra.coupe_de_france',
  'uefa.nations', 'fifa.friendly', 'uefa.super_cup',
  // planilha 2027 (também não confirmados)
  'uefa.europa.conf', 'bra.copa_do_nordeste', 'bra.camp.pernambucano', 'arg.copa', 'col.copa', 'uru.copa',
];

const BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const DIAS_ATRAS = 1;
const DIAS_FRENTE = 1;

/** Converte o status da ESPN para os códigos curtos que o script da planilha já conhece. */
export function mapearStatus(tipo = {}) {
  const nome = String(tipo.name || '');
  const mapa = {
    STATUS_FULL_TIME: 'FT', STATUS_FINAL: 'FT', STATUS_FINAL_AET: 'AET', STATUS_FINAL_PEN: 'PEN',
    STATUS_SCHEDULED: 'NS', STATUS_FIRST_HALF: '1H', STATUS_HALFTIME: 'HT', STATUS_SECOND_HALF: '2H',
    STATUS_POSTPONED: 'PST', STATUS_CANCELED: 'CANC', STATUS_ABANDONED: 'ABD', STATUS_SUSPENDED: 'SUSP',
    STATUS_DELAYED: 'NS', STATUS_FORFEIT: 'AWD',
  };
  if (mapa[nome]) return mapa[nome];
  if (tipo.state === 'post') return tipo.completed ? 'FT' : 'ABD';
  if (tipo.state === 'in') return 'LIVE';
  return 'NS';
}

const num = (v) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

/** Transforma a resposta de um "scoreboard" da ESPN numa lista de jogos. */
export function normalizar(json, liga) {
  const jogos = [];
  for (const ev of json?.events ?? []) {
    const c = ev.competitions?.[0];
    const casa = c?.competitors?.find((x) => x.homeAway === 'home');
    const fora = c?.competitors?.find((x) => x.homeAway === 'away');
    if (!c || !casa || !fora) continue;
    const status = mapearStatus(c.status?.type ?? ev.status?.type);
    const comPlacar = status !== 'NS' && status !== 'PST' && status !== 'CANC';
    jogos.push({
      id: String(ev.id),
      liga,
      data: ev.date,
      mandante: casa.team?.displayName ?? '',
      visitante: fora.team?.displayName ?? '',
      golsM: comPlacar ? num(casa.score) : null,
      golsV: comPlacar ? num(fora.score) : null,
      status,
    });
  }
  return jogos;
}

const ymd = (d) => d.toISOString().slice(0, 10).replaceAll('-', '');

async function buscarDia(liga, dia) {
  const url = `${BASE}/${liga}/scoreboard?dates=${dia}`;
  const r = await fetch(url, { headers: { 'User-Agent': 'bolao-hexa-placares/1.0' } });
  const texto = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${texto.slice(0, 120).replace(/\s+/g, ' ')}`);
  try {
    return normalizar(JSON.parse(texto), liga);
  } catch {
    throw new Error(`resposta não é JSON (HTTP ${r.status}): ${texto.slice(0, 120).replace(/\s+/g, ' ')}`);
  }
}

/** Uma chamada por dia (a ESPN não aceita intervalo de datas no futebol). Erro em um dia derruba só aquela liga. */
async function buscarLiga(liga, dias) {
  const jogos = [];
  for (const dia of dias) jogos.push(...(await buscarDia(liga, dia)));
  return jogos;
}

async function main() {
  const [, , saida = 'placares.json', anterior] = process.argv;
  const agora = new Date();
  const dias = [];
  for (let i = -DIAS_ATRAS; i <= DIAS_FRENTE; i++) dias.push(ymd(new Date(agora.getTime() + i * 864e5)));
  const faixa = dias.join(',');

  const jogos = [];
  const erros = {};
  for (const liga of LIGAS) {
    try {
      jogos.push(...(await buscarLiga(liga, dias)));
    } catch (e) {
      erros[liga] = e.message;
    }
  }
  const falharam = Object.keys(erros).length;
  for (const [liga, msg] of Object.entries(erros)) console.warn(`  ${liga}: ${msg}`);
  console.log(`${LIGAS.length - falharam}/${LIGAS.length} ligas lidas, ${jogos.length} jogos (${faixa}).`);

  if (falharam === LIGAS.length) {
    console.error('A ESPN não respondeu em nenhuma liga (bloqueio do IP ou fora do ar).');
    process.exit(1);
  }

  jogos.sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id));
  if (anterior && existsSync(anterior)) {
    try {
      const antes = JSON.parse(readFileSync(anterior, 'utf8'));
      if (JSON.stringify(antes.jogos) === JSON.stringify(jogos)) {
        console.log('Sem mudanças desde a última publicação.');
        return;
      }
    } catch { /* arquivo anterior inválido: publica de novo */ }
  }
  writeFileSync(saida, JSON.stringify({ atualizado: agora.toISOString(), fonte: 'espn', ligasComErro: Object.keys(erros), jogos }, null, 1));
  console.log(`Gravado em ${saida}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
