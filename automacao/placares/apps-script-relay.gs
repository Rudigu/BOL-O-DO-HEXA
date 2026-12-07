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
// TROCA 3 (sugestões): em gerarSugestoes() faça duas inclusões:
//   a) logo depois de  const jaNosJogos = idsNosJogos_();  acrescente
//        const existentes = jogosExistentes_();
//   b) logo depois de  if (jaNosJogos[String(fx.fixture.id)]) return;  acrescente
//        if (jaNosJogosPorNome_(fx, iso, existentes, alias)) return;
// TROCA 2: em atualizarPlacares(), apague a linha
//            if (apiSuspensa_()) { console.warn(...); return 0; }
//          (se você a tinha colocado). Sem ela, o revezamento assume quando a API cai.

// Código da ESPN -> [ID da API-Football (o da aba Preferências), nome da liga]
const LIGAS_ESPN_ = {
  'eng.1': [39, 'Premier League'], 'eng.2': [40, 'Championship'], 'eng.fa': [45, 'FA Cup'], 'eng.league_cup': [48, 'EFL Cup'],
  'esp.1': [140, 'La Liga'], 'esp.2': [141, 'Segunda División'], 'esp.copa_del_rey': [143, 'Copa del Rey'],
  'ita.1': [135, 'Serie A'], 'ita.2': [136, 'Serie B'], 'ita.coppa_italia': [137, 'Coppa Italia'],
  'ger.1': [78, 'Bundesliga'], 'ger.2': [79, '2. Bundesliga'], 'ger.dfb_pokal': [81, 'DFB-Pokal'],
  'fra.1': [61, 'Ligue 1'], 'fra.2': [62, 'Ligue 2'], 'fra.coupe_de_france': [66, 'Coupe de France'],
  'por.1': [94, 'Primeira Liga'], 'ned.1': [88, 'Eredivisie'], 'tur.1': [203, 'Süper Lig'], 'ksa.1': [307, 'Pro League'],
  'bra.1': [71, 'Brasileirão Série A'], 'bra.2': [72, 'Brasileirão Série B'], 'bra.copa_do_brazil': [73, 'Copa do Brasil'],
  'arg.1': [128, 'Liga Profesional Argentina'], 'col.1': [239, 'Primera A'], 'uru.1': [268, 'Primera División Uruguay'], 'mex.1': [262, 'Liga MX'],
  'conmebol.libertadores': [13, 'Libertadores'], 'conmebol.sudamericana': [11, 'Sul-Americana'],
  'uefa.champions': [2, 'Champions League'], 'uefa.europa': [3, 'Europa League'], 'uefa.nations': [5, 'Nations League'],
  'fifa.friendly': [10, 'Amistosos de seleções'], 'uefa.super_cup': [531, 'Supercopa da UEFA'],
  'uefa.europa.conf': [848, 'Conference League'], 'bra.copa_do_nordeste': [612, 'Copa do Nordeste'], 'bra.camp.pernambucano': [622, 'Pernambucano'],
  'arg.copa': [130, 'Copa Argentina'], 'col.copa': [241, 'Copa Colombia'], 'uru.copa': [930, 'Copa Uruguay']
};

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
      league: { id: (LIGAS_ESPN_[g.liga] || [g.liga])[0], name: (LIGAS_ESPN_[g.liga] || [0, g.liga])[1] },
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

// ---------------------------------------------------------------- sugestões sem repetir jogo já lançado

/** Jogos que já estão na aba Jogos: [{iso, m, v}] (data e nomes), para não sugerir de novo. */
function jogosExistentes_() {
  const sh = aba_(ABA.jogos);
  const ult = ultimaLinha_(sh, 5);
  if (ult < 2) return [];
  return sh.getRange(2, 2, ult - 1, 6).getValues()
    .filter(function (r) { return r[0] instanceof Date; })
    .map(function (r) { return { iso: fmtData_(r[0], 'yyyy-MM-dd'), m: r[4], v: r[5] }; });
}

/** Já existe esse jogo na aba Jogos, na mesma data, pelos nomes dos times (casa ou fora)? */
function jaNosJogosPorNome_(fx, iso, lista, alias) {
  const h = fx.teams.home.name, a = fx.teams.away.name;
  return lista.some(function (e) {
    return e.iso === iso && (
      (notaTime_(e.m, h, alias) >= 2 && notaTime_(e.v, a, alias) >= 2) ||
      (notaTime_(e.m, a, alias) >= 2 && notaTime_(e.v, h, alias) >= 2));
  });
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
