// ============================================================================
// REVEZAMENTO DE PLACARES (GitHub -> planilha)
// Cole este bloco NO FINAL do Código.gs e faça as 2 trocas descritas abaixo.
// ============================================================================
//
// O que ele faz: o robô do GitHub grava os placares da ESPN em placares.json.
// Aqui a planilha lê esse arquivo e entrega os jogos no mesmo formato da API-Football,
// então atualizarPlacares(), acharFixture_() e o De-Para continuam funcionando sem mudança.
//
// TROCA 1: apague a função jogosDoDia_ e a linha "const CACHE_FX_ = {};" que ficam
//          logo acima dela, e use as deste bloco.
// TROCA 2: em atualizarPlacares(), apague a linha
//            if (apiSuspensa_()) { console.warn(...); return 0; }
//          (se você a tinha colocado). Sem ela, o revezamento assume quando a API cai.

const RELAY_URL = 'https://raw.githubusercontent.com/Rudigu/BOL-O-DO-HEXA/dados-placares/placares.json';
const CACHE_RELAY_ = {};
const CACHE_FX_ = {}, CACHE_ERRO_ = {};

/** Lê o placares.json publicado pelo robô (guardado durante a execução). */
function relayJogos_() {
  if (CACHE_RELAY_.v) return CACHE_RELAY_.v;
  const r = UrlFetchApp.fetch(RELAY_URL + '?t=' + Date.now(), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Revezamento de placares indisponível (HTTP ' + r.getResponseCode() + ').');
  CACHE_RELAY_.v = JSON.parse(r.getContentText());
  return CACHE_RELAY_.v;
}

/** Jogos do revezamento num dia, no formato da API-Football que o resto do script espera. */
function relayFixtures_(dataIso) {
  return (relayJogos_().jogos || []).filter(function (g) {
    return fmtData_(new Date(g.data), 'yyyy-MM-dd') === dataIso;
  }).map(function (g) {
    return {
      fixture: { id: 'espn:' + g.id, date: g.data, status: { short: g.status } },
      league: { id: g.liga },
      teams: { home: { name: g.mandante }, away: { name: g.visitante } },
      goals: { home: g.golsM, away: g.golsV },
      score: { fulltime: { home: null, away: null } }
    };
  });
}

/** Todos os jogos de um dia: API-Football primeiro; se cair ou vier vazia, o revezamento. */
function jogosDoDia_(dataIso) {
  if (CACHE_ERRO_[dataIso]) throw new Error(CACHE_ERRO_[dataIso]);
  if (CACHE_FX_[dataIso]) return CACHE_FX_[dataIso];
  let fx = null, erro = '';
  try { fx = api_('fixtures', { date: dataIso, timezone: tz_() }); }
  catch (e) { erro = e.message; }
  if (!fx || !fx.length) {
    try {
      const r = relayFixtures_(dataIso);
      if (r.length) { fx = r; erro = ''; }
      else if (erro) erro += ' | revezamento sem jogos nesse dia';
    } catch (e) { erro = (erro ? erro + ' | ' : '') + e.message; }
  }
  if (!fx) { CACHE_ERRO_[dataIso] = erro; throw new Error(erro); }
  CACHE_FX_[dataIso] = fx;
  return fx;
}

// ---------------------------------------------------------------- agenda

/** A cada 30 min confere os placares pendentes (um gatilho só, sem o limite dos pulsos). */
function rotinaRelay() { atualizarPlacares(); }

/** Menu Bolão > Ligar placares automáticos (ESPN). Rode uma vez. */
function instalarRelay() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'rotinaRelay') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('rotinaRelay').timeBased().everyMinutes(30).create();
  avisar_('Pronto: a planilha confere os placares a cada 30 min, sem precisar do computador ligado.');
}

/** Mostra quando o robô publicou pela última vez e quantos jogos há. */
function testarRelay() {
  try {
    const j = relayJogos_();
    const quando = j.atualizado ? fmtData_(new Date(j.atualizado), 'dd/MM HH:mm') : '?';
    avisar_('Revezamento OK.\nÚltima atualização do robô: ' + quando +
      '\nJogos no arquivo: ' + (j.jogos || []).length +
      (j.ligasComErro && j.ligasComErro.length ? '\nLigas que falharam: ' + j.ligasComErro.join(', ') : ''));
  } catch (e) {
    avisar_('Falhou: ' + e.message);
  }
}
