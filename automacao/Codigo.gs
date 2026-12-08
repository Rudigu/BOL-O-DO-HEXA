/**
 * Bolão do Hexa: automação da planilha (serve para a 2026 e para a 2027).
 * Cole este mesmo código em cada planilha (Extensões > Apps Script).
 * Placares: API-Football (api-sports.io), plano grátis de 100 chamadas/dia.
 * A chave da API fica nas propriedades do script, nunca dentro da planilha.
 */

const ABA = {
  painel: 'Painel', colar: 'Colar Lista', jogos: 'Jogos', palpites: 'Palpites',
  sug: 'Sugestões', pref: 'Preferências', camp: 'Campeonatos', depara: 'De-Para', cfg: 'Config'
};
const API_BASE = 'https://v3.football.api-sports.io';
const ENCERRADOS = ['FT', 'AET', 'PEN'];
const SEM_JOGO = ['PST', 'CANC', 'ABD', 'AWD', 'WO', 'SUSP'];
const PALAVRAS_GENERICAS = ['real', 'atletico', 'united', 'city', 'sporting', 'inter', 'borussia',
  'club', 'deportivo', 'athletic', 'racing', 'olympique', 'stade', 'santa', 'sao', 'san', 'fc', 'cf',
  'universidad', 'nacional', 'independiente', 'rb', 'ac', 'as', 'sc', 'ec', 'cd'];

// ---------------------------------------------------------------- menu

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Bolão')
    .addItem('Importar lista colada', 'importarLista')
    .addItem('Atualizar placares agora', 'atualizarPlacares')
    .addSeparator()
    .addItem('Gerar sugestões (hoje e amanhã)', 'gerarSugestoes')
    .addItem('Enviar sugestões marcadas para Jogos', 'enviarSugestoes')
    .addSeparator()
    .addItem('Configurar chave da API', 'configurarChave')
    .addItem('Testar conexão com a API', 'testarApi')
    .addItem('Configurar proxy da API', 'configurarProxy')
    .addItem('Reativar API (depois do suporte liberar)', 'reativarApi')
    .addSeparator()
    .addItem('Ligar placares automáticos (ESPN)', 'instalarRelay')
    .addItem('Testar revezamento de placares', 'testarRelay')
    .addItem('Configurar acesso ao GitHub', 'configurarGithub')
    .addSeparator()
    .addItem('Conferir IDs das ligas', 'conferirIds')
    .addItem('Procurar ID de liga', 'procurarLiga')
    .addItem('Ver próximos pulsos de placar', 'verPulsos')
    .addItem('Instalar automações', 'instalar')
    .addItem('Refazer formatação (demora)', 'formatarPlanilha')
    .addToUi();
}

// ---------------------------------------------------------------- utilidades

function aba_(nome) { return SpreadsheetApp.getActive().getSheetByName(nome); }
let TZ_CACHE_ = null;
function tz_() {
  if (!TZ_CACHE_) TZ_CACHE_ = String(aba_(ABA.cfg).getRange('G4').getValue() || 'America/Sao_Paulo');
  return TZ_CACHE_;
}
function fmtData_(d, padrao) { return Utilities.formatDate(d, tz_(), padrao); }
function chaveJogo_(data, jogo) { return fmtData_(data, 'dd/MM/yy') + ' ' + jogo; }
function hoje_() { return fmtData_(new Date(), 'yyyy-MM-dd'); }

function semAcento_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Normaliza nome de time: minúsculo, sem acento, sem siglas de clube. */
function norm_(s) {
  const tirar = ['fc', 'cf', 'sc', 'ec', 'ac', 'afc', 'ssc', 'club', 'clube', 'cd', 'de', 'da', 'do', 'the', '1'];
  return semAcento_(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    .split(' ').filter(function (t) { return t && tirar.indexOf(t) < 0; }).join(' ');
}

/** Lê a aba De-Para: nome normalizado no grupo -> nome normalizado na API. */
function dePara_() {
  const sh = aba_(ABA.depara);
  const n = sh.getLastRow();
  const mapa = {};
  if (n < 2) return mapa;
  sh.getRange(2, 1, n - 1, 2).getValues().forEach(function (r) {
    if (r[0] && r[1]) mapa[norm_(r[0])] = norm_(r[1]);
  });
  return mapa;
}

/** Nota de 0 a 3 para a semelhança entre o nome do grupo e o nome da API. */
function notaTime_(nomeGrupo, nomeApi, alias) {
  let a = norm_(nomeGrupo), b = norm_(nomeApi);
  if (alias && alias[a]) a = alias[a];
  if (alias && alias[b]) b = alias[b];
  if (!a || !b) return 0;
  if (a === b) return 3;
  if ((' ' + b + ' ').indexOf(' ' + a + ' ') >= 0 || (' ' + a + ' ').indexOf(' ' + b + ' ') >= 0) return 2;
  const ta = a.split(' ').filter(function (t) { return t.length >= 4 && PALAVRAS_GENERICAS.indexOf(t) < 0; });
  const tb = b.split(' ');
  for (let i = 0; i < ta.length; i++) {
    for (let j = 0; j < tb.length; j++) {
      if (tb[j] === ta[i] || (ta[i].length >= 5 && tb[j].indexOf(ta[i]) === 0)) return 1;
    }
  }
  return 0;
}

/** Acha o jogo da API para "mandante x visitante". Devolve {fx, invertido} ou null. */
function acharFixture_(mandante, visitante, fixtures, alias) {
  let melhor = null, melhorNota = 0;
  fixtures.forEach(function (fx) {
    const h = fx.teams.home.name, a = fx.teams.away.name;
    const n1 = [notaTime_(mandante, h, alias), notaTime_(visitante, a, alias)];
    const n2 = [notaTime_(mandante, a, alias), notaTime_(visitante, h, alias)];
    if (Math.min(n1[0], n1[1]) >= 1 && n1[0] + n1[1] > melhorNota) { melhor = { fx: fx, invertido: false }; melhorNota = n1[0] + n1[1]; }
    if (Math.min(n2[0], n2[1]) >= 1 && n2[0] + n2[1] > melhorNota) { melhor = { fx: fx, invertido: true }; melhorNota = n2[0] + n2[1]; }
  });
  return melhor;
}

function ultimaLinha_(sh, coluna) {
  const n = sh.getLastRow();
  if (n < 2) return 1;
  const v = sh.getRange(2, coluna, n - 1, 1).getValues();
  for (let i = v.length - 1; i >= 0; i--) if (v[i][0] !== '' && v[i][0] !== null) return i + 2;
  return 1;
}

// ---------------------------------------------------------------- API

function chaveApi_() {
  const k = PropertiesService.getScriptProperties().getProperty('API_FOOTBALL_KEY');
  if (!k) throw new Error('Chave da API não configurada. Use o menu Bolão > Configurar chave da API.');
  return k;
}

// ---------------------------------------------------------------- API (disjuntor + proxy)

const SUSPENSA_PROP = 'API_SUSPENSA_ATE';

function apiSuspensa_() {
  const v = Number(PropertiesService.getScriptProperties().getProperty(SUSPENSA_PROP) || 0);
  return v > Date.now() ? v : 0;
}
function pausarApi_(minutos) {
  PropertiesService.getScriptProperties().setProperty(SUSPENSA_PROP, String(Date.now() + minutos * 60000));
}
function reativarApi() {
  PropertiesService.getScriptProperties().deleteProperty(SUSPENSA_PROP);
  avisar_('Pausa removida. Use "Testar conexão com a API" para confirmar.');
}

/** Menu Bolão > Configurar proxy da API. Vazio = chamar a API direto. */
function configurarProxy() {
  const ui = SpreadsheetApp.getUi();
  const p = PropertiesService.getScriptProperties();
  const u = ui.prompt('Proxy da API', 'Cole a URL do serviço Cloud Run (https://....run.app), sem barra no final.\nDeixe vazio para chamar a API direto:', ui.ButtonSet.OK_CANCEL);
  if (u.getSelectedButton() !== ui.Button.OK) return;
  const url = u.getResponseText().trim();
  if (!url) { p.deleteProperty('PROXY_URL'); p.deleteProperty('PROXY_TOKEN'); ui.alert('Proxy removido. As chamadas vão direto para a API.'); return; }
  const t = ui.prompt('Token do proxy', 'Cole o PROXY_TOKEN:', ui.ButtonSet.OK_CANCEL);
  if (t.getSelectedButton() !== ui.Button.OK) return;
  p.setProperty('PROXY_URL', url.replace(/\/+$/, ''));
  p.setProperty('PROXY_TOKEN', t.getResponseText().trim());
  ui.alert('Proxy salvo. Use Bolão > Testar conexão com a API.');
}

function api_(caminho, params) {
  const ate = apiSuspensa_();
  if (ate) {
    throw new Error('API-Football pausada até ' + fmtData_(new Date(ate), 'dd/MM HH:mm') + ' (use Bolão > Reativar API).');
  }
  const p = PropertiesService.getScriptProperties();
  const proxy = (p.getProperty('PROXY_URL') || '').replace(/\/+$/, '');
  const qs = Object.keys(params || {}).map(function (k) {
    return k + '=' + encodeURIComponent(params[k]);
  }).join('&');
  const headers = proxy ? { Authorization: 'Bearer ' + (p.getProperty('PROXY_TOKEN') || '') }
                        : { 'x-apisports-key': chaveApi_() };
  let resp;
  try {
    resp = UrlFetchApp.fetch((proxy || API_BASE) + '/' + caminho + (qs ? '?' + qs : ''),
      { headers: headers, muteHttpExceptions: true });
  } catch (e) {
    throw new Error('Sem resposta da API-Football: ' + e.message);
  }
  if (resp.getResponseCode() === 401 && proxy) throw new Error('O proxy recusou o token (401). Reconfigure em Bolão > Configurar proxy da API.');
  let json;
  try { json = JSON.parse(resp.getContentText()); }
  catch (e) { throw new Error('Resposta inválida da API-Football (HTTP ' + resp.getResponseCode() + ').'); }

  const erros = json.errors;
  const temErros = erros && ((Array.isArray(erros) && erros.length) || (!Array.isArray(erros) && Object.keys(erros).length));
  const texto = (json.access ? String(json.access) : '') + (temErros ? JSON.stringify(erros) : '');
  if (/suspend/i.test(texto)) { pausarApi_(6 * 60); throw new Error('API-Football: conta suspensa. Pausei as consultas por 6 h.'); }
  if (/too many requests|rate limit/i.test(texto)) { pausarApi_(5); throw new Error('API-Football: limite por minuto. Pausei por 5 min.'); }
  if (temErros) throw new Error('API-Football: ' + JSON.stringify(erros));
  if (json.access) throw new Error('API-Football: ' + json.access);
  return json.response || [];
}

// jogosDoDia_ e o revezamento da ESPN estão no fim do arquivo.

function placarApi_(fx) {
  const usar90 = String(aba_(ABA.cfg).getRange('G6').getValue()).indexOf('90') >= 0;
  const ft = fx.score && fx.score.fulltime;
  if (usar90 && ft && ft.home !== null && ft.home !== undefined) return [ft.home, ft.away];
  return [fx.goals.home, fx.goals.away];
}

// ---------------------------------------------------------------- preferências

const PAIS_EN = { 'Brasil': 'Brazil', 'Uruguai': 'Uruguay', 'Colômbia': 'Colombia', 'Argentina': 'Argentina',
  'México': 'Mexico', 'Inglaterra': 'England', 'Espanha': 'Spain', 'Itália': 'Italy', 'Alemanha': 'Germany',
  'França': 'France', 'Portugal': 'Portugal', 'Holanda': 'Netherlands', 'Arábia Saudita': 'Saudi-Arabia', 'Mundo': 'World' };

/** Todas as linhas de liga da aba Preferências (uma liga pode ter várias, cada uma com "Vale a partir de"). */
let LIGAS_CACHE_ = null;
function linhasLigas_() {
  if (LIGAS_CACHE_) return LIGAS_CACHE_;
  const sh = aba_(ABA.pref);
  const n = sh.getLastRow();
  if (n < 4) return [];
  LIGAS_CACHE_ = sh.getRange(4, 1, n - 3, 9).getValues().map(function (r, i) {
    return { linha: i + 4, usar: r[0] === true, nome: r[1], pais: r[2], id: String(r[3] || ''), camp: r[4],
      prio: Number(r[5]) || 3, max: (r[6] === '' ? 99 : Number(r[6])), desde: (r[7] instanceof Date ? r[7] : null) };
  }).filter(function (l) { return l.nome; });
  return LIGAS_CACHE_;
}

/** Mapa id -> linha que vale na data (a de "Vale a partir de" mais recente que não passou da data). */
function ligas_(data) {
  const ref = (data instanceof Date ? data : new Date()).getTime();
  const mapa = {};
  linhasLigas_().forEach(function (l) {
    if (!l.id) return;
    const t = l.desde ? l.desde.getTime() : -Infinity;
    if (t > ref) return;
    const atual = mapa[l.id];
    if (!atual || t >= (atual.desde ? atual.desde.getTime() : -Infinity)) mapa[l.id] = l;
  });
  return mapa;
}

function regras_() {
  const sh = aba_(ABA.pref);
  const v = sh.getRange('L4:L8').getDisplayValues().map(function (r) { return r[0]; });
  const lista = function (col) {
    const n = sh.getLastRow();
    if (n < 4) return [];
    return sh.getRange(4, col, n - 3, 1).getValues().map(function (r) { return r[0]; }).filter(String);
  };
  return {
    dias: Math.min(Number(v[0]) || 2, 7), maxDia: Number(v[1]) || 15,
    hMin: v[2] || '00:00', hMax: v[3] || '23:59',
    incluirSempre: String(v[4]).toLowerCase().indexOf('s') === 0,
    sempre: lista(14), nunca: lista(15)
  };
}

/** Preenche IDs vazios buscando na API e escreve o nome oficial de cada liga para conferência. */
function conferirIds() {
  const sh = aba_(ABA.pref);
  const linhas = linhasLigas_();
  const cache = {};
  let preenchidos = 0, conferidos = 0;
  linhas.forEach(function (l) {
    try {
      if (l.id) {
        if (!cache[l.id]) {
          const r = api_('leagues', { id: l.id });
          cache[l.id] = r.length ? r[0].league.name + ' (' + r[0].country.name + ', ' + r[0].league.type + ')' : 'ID não encontrado';
        }
        sh.getRange(l.linha, 9).setValue(cache[l.id]);
        conferidos++;
        return;
      }
      const pais = PAIS_EN[l.pais] || l.pais;
      const termo = semAcento_(l.nome).replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
      let achados = api_('leagues', { search: termo, country: pais });
      if (!achados.length) achados = api_('leagues', { country: pais, type: 'cup' });
      if (achados.length === 1 || (achados.length && /copa|cup|pernamb|paulo/i.test(termo) && achados.length <= 3)) {
        sh.getRange(l.linha, 4).setValue(achados[0].league.id);
        sh.getRange(l.linha, 9).setValue(achados[0].league.name + ' (' + achados[0].country.name + ')' +
          (achados.length > 1 ? ' | outras: ' + achados.slice(1).map(function (a) { return a.league.id + ' ' + a.league.name; }).join('; ') : ''));
        preenchidos++;
      } else {
        sh.getRange(l.linha, 9).setValue(achados.length ? 'Escolha um: ' + achados.slice(0, 8).map(function (a) {
          return a.league.id + ' ' + a.league.name; }).join('; ') : 'Nada encontrado na API');
      }
    } catch (e) {
      sh.getRange(l.linha, 9).setValue('Erro: ' + e.message);
    }
  });
  avisar_(conferidos + ' IDs conferidos e ' + preenchidos + ' preenchidos. Veja a coluna "Nome na API" em Preferências.');
}

// ---------------------------------------------------------------- placares

function atualizarPlacares() {
  const sh = aba_(ABA.jogos);
  const ult = ultimaLinha_(sh, 5);
  if (ult < 2) return;
  const rng = sh.getRange(2, 2, ult - 1, 12); // B..M
  const dados = rng.getValues();
  const alias = dePara_();
  const minApos = minutosApos_();
  const agora = new Date();
  const hoje = hoje_();
  // plano grátis da API só enxerga ontem, hoje e amanhã
  const limite = fmtData_(new Date(agora.getTime() - 1 * 86400000), 'yyyy-MM-dd');
  let mudou = 0, erros = [];

  dados.forEach(function (r) {
    // r: 0 Data, 1 Hora, 2 Camp, 3 Jogo, 4 Mand, 5 Visit, 6 ID, 7 GM, 8 GV, 9 Status, 10 GM man, 11 GV man
    if (!r[3] || !(r[0] instanceof Date)) return;
    if (r[7] !== '' && r[8] !== '') return;           // já tem placar da API
    if (r[10] !== '' && r[11] !== '') return;         // placar manual manda
    if (SEM_JOGO.indexOf(String(r[9])) >= 0) return;
    const dataIso = fmtData_(r[0], 'yyyy-MM-dd');
    if (dataIso > hoje || dataIso < limite) return;   // mais antigo que ontem: lançar placar manual
    const inicio = inicioJogo_(r[0], horaMin_(r[1]) || [0, 0]);
    if (dataIso === hoje && agora.getTime() < inicio.getTime() + minApos * 60000) return;

    try {
      const fixtures = jogosDoDia_(dataIso);
      let fx = null;
      if (r[6]) fx = fixtures.filter(function (f) { return String(f.fixture.id) === String(r[6]); })[0];
      const mand = r[4] || String(r[3]).split(/\s+x\s+/i)[0];
      const vis = r[5] || String(r[3]).split(/\s+x\s+/i)[1];
      let invertido = false;
      if (!fx) {
        const achado = acharFixture_(mand, vis, fixtures, alias);
        if (!achado) return;
        fx = achado.fx; invertido = achado.invertido;
        r[6] = String(fx.fixture.id);
      } else {
        invertido = notaTime_(mand, fx.teams.away.name, alias) + notaTime_(vis, fx.teams.home.name, alias) >
          notaTime_(mand, fx.teams.home.name, alias) + notaTime_(vis, fx.teams.away.name, alias);
      }
      if (!r[1]) r[1] = fmtData_(new Date(fx.fixture.date), 'HH:mm');
      const ligaDia = ligas_(r[0])[String(fx.league.id)];
      if (!r[2] && ligaDia && ligaDia.camp) r[2] = ligaDia.camp;
      const st = fx.fixture.status.short;
      r[9] = st;
      if (ENCERRADOS.indexOf(st) >= 0) {
        const p = placarApi_(fx);
        r[7] = invertido ? p[1] : p[0];
        r[8] = invertido ? p[0] : p[1];
      }
      mudou++;
    } catch (e) {
      erros.push(e.message);
    }
  });

  rng.setValues(dados);
  aba_(ABA.painel).getRange('F1').setValue(new Date());
  if (erros.length) console.warn(erros.join('\n'));
  return mudou;
}

// ---------------------------------------------------------------- sugestões

function dentroDoHorario_(hora, min, max) { return hora >= min && hora <= max; }

function gerarSugestoes() {
  const curtos = nomesCurtos_();
  const rg = regras_();
  const alias = dePara_();
  const jaNosJogos = idsNosJogos_();
  const existentes = jogosExistentes_();
  const linhas = [];
  const base = new Date();
  let diasLidos = 0, aviso = '';

  for (let d = 0; d < rg.dias; d++) {
    const dia = new Date(base.getTime() + d * 86400000);
    const iso = fmtData_(dia, 'yyyy-MM-dd');
    const cand = [];
    let doDia;
    try {
      doDia = jogosDoDia_(iso);
    } catch (e) {
      aviso = ' A API não liberou ' + fmtData_(dia, 'dd/MM') + ' em diante (limite do plano).';
      break;
    }
    diasLidos++;
    const ligas = ligas_(dia);
    doDia.forEach(function (fx) {
      if (['NS', 'TBD'].indexOf(fx.fixture.status.short) < 0) return;
      if (jaNosJogos[String(fx.fixture.id)]) return;
      if (jaNosJogosPorNome_(fx, iso, existentes, alias)) return;
      const h = fx.teams.home.name, a = fx.teams.away.name;
      const bate = function (lista) {
        return lista.some(function (t) { return notaTime_(t, h, alias) >= 2 || notaTime_(t, a, alias) >= 2; });
      };
      if (bate(rg.nunca)) return;
      const liga = ligas[String(fx.league.id)];
      const sempre = rg.incluirSempre && bate(rg.sempre);
      if (!sempre && !(liga && liga.usar)) return;
      const hora = fmtData_(new Date(fx.fixture.date), 'HH:mm');
      if (!sempre && !dentroDoHorario_(hora, rg.hMin, rg.hMax)) return;
      cand.push({ fx: fx, liga: liga, sempre: sempre, hora: hora, prio: sempre ? 0 : liga.prio });
    });
    cand.sort(function (x, y) { return x.prio - y.prio || (x.hora < y.hora ? -1 : 1); });
    const porLiga = {};
    let total = 0;
    cand.forEach(function (c) {
      const id = String(c.fx.league.id);
      porLiga[id] = (porLiga[id] || 0) + 1;
      if (!c.sempre && (porLiga[id] > (c.liga ? c.liga.max : 99) || total >= rg.maxDia)) return;
      total++;
      const dataSo = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate());
      linhas.push([true, dataSo, c.hora, c.fx.league.name, c.liga ? c.liga.camp : '',
        nomeCurto_(c.fx.teams.home.name, curtos), nomeCurto_(c.fx.teams.away.name, curtos),
        nomeCurto_(c.fx.teams.home.name, curtos) + ' x ' + nomeCurto_(c.fx.teams.away.name, curtos), String(c.fx.fixture.id), c.prio]);
    });
  }

  linhas.sort(function (x, y) { return x[1] - y[1] || (x[2] < y[2] ? -1 : 1); });
  const sh = aba_(ABA.sug);
  sh.getRange('A2:J').clearContent();
  sh.getRange('L2').clearContent();
  if (linhas.length) {
    sh.getRange(2, 1, linhas.length, 10).setValues(linhas);
    sh.getRange(2, 1, linhas.length, 1).insertCheckboxes();
  }
  SpreadsheetApp.getActive().toast(linhas.length + ' jogos sugeridos em ' + diasLidos + ' dia(s).' + aviso, 'Bolão', 10);
}

function idsNosJogos_() {
  const sh = aba_(ABA.jogos);
  const ult = ultimaLinha_(sh, 5);
  const ids = {};
  if (ult < 2) return ids;
  sh.getRange(2, 8, ult - 1, 1).getValues().forEach(function (r) { if (r[0]) ids[String(r[0])] = true; });
  return ids;
}

function enviarSugestoes() {
  const sug = aba_(ABA.sug);
  const n = ultimaLinha_(sug, 8);
  if (n < 2) return;
  const dados = sug.getRange(2, 1, n - 1, 10).getValues();
  const ids = idsNosJogos_();
  const curtos = nomesCurtos_();
  const novos = [];
  dados.forEach(function (r, i) {
    if (r[0] !== true || ids[String(r[8])]) return;
    ids[String(r[8])] = true;
    const hm = horaMin_(r[2]);
    const hora = hm ? ('0' + hm[0]).slice(-2) + ':' + ('0' + hm[1]).slice(-2) : '';
    const mand = nomeCurto_(r[5], curtos), vis = nomeCurto_(r[6], curtos);
    novos.push([r[1] instanceof Date ? r[1] : new Date(r[1]), hora, r[4], mand + ' x ' + vis, mand, vis, String(r[8])]);
    dados[i][0] = false;
  });
  if (!novos.length) { SpreadsheetApp.getActive().toast('Nenhum jogo marcado e novo.', 'Bolão'); return; }
  const jog = aba_(ABA.jogos);
  const ini = ultimaLinha_(jog, 5) + 1;
  jog.getRange(ini, 3, novos.length, 1).setNumberFormat('@');
  jog.getRange(ini, 2, novos.length, 7).setValues(novos);
  sug.getRange(2, 1, dados.length, 1).setValues(dados.map(function (r) { return [r[0]]; }));
  sug.getRange('L2').setValue(textoWhatsApp_(novos));
  try { planejarPulsos(); } catch (e) { console.warn(e.message); }
  SpreadsheetApp.getActive().toast(novos.length + ' jogos enviados para a aba Jogos. Lista pronta em Sugestões!L2.', 'Bolão');
}

/** Monta a lista no formato do grupo: título com asteriscos, campeonato e jogos. */
function textoWhatsApp_(jogos) {
  const porDia = {};
  jogos.forEach(function (j) {
    const d = fmtData_(j[0], 'dd/MM');
    (porDia[d] = porDia[d] || []).push(j);
  });
  const minutos = function (j) { const hm = horaMin_(j[1]); return hm ? hm[0] * 60 + hm[1] : 9999; };
  const partes = [];
  Object.keys(porDia).forEach(function (d) {
    const lista = porDia[d].slice().sort(function (a, b) { return minutos(a) - minutos(b); });
    // título como no grupo: *Bolão Resto do Mundo/Italiano 04/12* (sem a temporada no nome)
    const camps = [];
    lista.forEach(function (j) {
      const c = String(j[2] || '').replace(/\s*\d{2,4}(\/\d{2,4})?\s*$/, '').trim();
      if (c && camps.indexOf(c) < 0) camps.push(c);
    });
    partes.push('*Bolão ' + (camps.length ? camps.join('/') + ' ' : '') + d + '*');
    partes.push('');
    const nomes = lista.map(function (j) { return j[3]; });
    const jogadores = aba_(ABA.cfg).getRange('A4:A20').getValues().map(function (r) { return String(r[0]).trim(); }).filter(String);
    (jogadores.length ? jogadores : ['']).forEach(function (p) {
      partes.push((p ? p + ' - ' : '') + nomes[0]);
      nomes.slice(1).forEach(function (n) { partes.push(n); });
      partes.push('');
    });
  });
  return partes.join('\n').trim();
}

// ---------------------------------------------------------------- nomes curtos

/** Apelidos usados no grupo para nomes compridos da API. A aba De-Para tem prioridade sobre esta lista. */
const APELIDOS = {
  'paris saint germain': 'PSG', 'bayern munchen': 'Bayern', 'bayern munich': 'Bayern', 'sc paderborn 07': 'Paderborn',
  'as roma': 'Roma', 'ac milan': 'Milan', 'inter': 'Inter', 'internazionale': 'Inter', 'ssc napoli': 'Napoli',
  'manchester united': 'Manchester Utd', 'manchester city': 'Manchester City', 'tottenham hotspur': 'Tottenham',
  'wolverhampton wanderers': 'Wolves', 'brighton hove albion': 'Brighton', 'nottingham forest': 'Nottingham Forest',
  'newcastle united': 'Newcastle', 'west ham united': 'West Ham', 'leeds united': 'Leeds',
  'atletico madrid': 'Atl. Madrid', 'athletic club': 'Ath. Bilbao', 'real betis': 'Bétis', 'alaves': 'Alavés',
  'borussia dortmund': 'Dortmund', 'borussia monchengladbach': 'Monchengladbach', 'bayer leverkusen': 'Leverkusen',
  'eintracht frankfurt': 'Frankfurt', 'vfb stuttgart': 'Stuttgart', '1899 hoffenheim': 'Hoffenheim', 'fsv mainz 05': 'Mainz',
  'sporting cp': 'Sporting', 'maritimo': 'Marítimo', 'fc porto': 'Porto', 'sl benfica': 'Benfica',
  'al ahli jeddah': 'Al-Ahli', 'al faisaly fc': 'Al-Faysaly', 'al qadisiyah fc': 'Al-Qadsiah', 'al ittihad fc': 'Al-Ittihad',
  'atletico nacional': 'Atl. Nacional', 'independiente medellin': 'Ind. Medellín', 'liverpool montevideo': 'Liverpool M.',
  'atletico paranaense': 'Athletico-PR', 'atletico mineiro': 'Atlético-MG', 'red bull bragantino': 'Bragantino',
  'vasco da gama': 'Vasco', 'sao paulo': 'São Paulo', 'gremio': 'Grêmio'
};

/** Nome da API (normalizado) -> nome do grupo, a partir da aba De-Para (coluna A = grupo, B = API). */
function nomesCurtos_() {
  const mapa = {};
  Object.keys(APELIDOS).forEach(function (k) { mapa[k] = APELIDOS[k]; });
  const sh = aba_(ABA.depara);
  const n = sh.getLastRow();
  if (n >= 2) sh.getRange(2, 1, n - 1, 2).getValues().forEach(function (r) {
    if (r[0] && r[1]) mapa[semAcento_(r[1]).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()] = String(r[0]).trim();
  });
  return mapa;
}

/** Encurta o nome que vem da API: apelido conhecido, senão tira siglas (FC, SC, CP, AS...) e números do clube. */
function nomeCurto_(nome, mapa) {
  const bruto = String(nome || '').trim();
  const chave = semAcento_(bruto).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (mapa && mapa[chave]) return mapa[chave];
  const limpo = bruto
    .replace(/^(FC|AC|AS|SC|SSC|CD|CF|SL|SV|VfB|VfL|TSG|RCD|UD|SD|CA)\s+/i, '')
    .replace(/\s+(FC|CF|SC|CP|AC|SAD|AFC|Calcio|\d{2,4})$/i, '')
    .replace(/\s+(FC|CF|SC|CP|AC|SAD|AFC|Calcio|\d{2,4})$/i, '')
    .trim();
  return limpo || bruto;
}

// ---------------------------------------------------------------- importar lista do WhatsApp

/**
 * Lê o texto colado e devolve {data, jogos[], palpites[]}.
 * Aceita blocos ("Rodrigo" e embaixo os palpites), linhas ("Rodrigo: Bahia 2x1 Sport, ..."),
 * e palpites só com placar na ordem dos jogos ("Rodrigo: 2x1, 1x0").
 */
function parseLista_(texto, jogadores, anoBase, mesBase) {
  const res = { data: null, jogos: [], palpites: [], ignoradas: [] };
  let jogador = null, camp = '';
  const chaves = {};
  // devolve o jogo já visto (mesmo que escrito invertido) e se veio invertido
  const addJogo = function (m, v, c) {
    const k = norm_(m) + '|' + norm_(v), kInv = norm_(v) + '|' + norm_(m);
    if (chaves[kInv] !== undefined && chaves[k] === undefined) return { j: res.jogos[chaves[kInv]], inv: true };
    if (chaves[k] === undefined) { chaves[k] = res.jogos.length; res.jogos.push({ mandante: m, visitante: v, camp: c }); }
    return { j: res.jogos[chaves[k]], inv: false };
  };
  const limpa = function (s) {
    return s.replace(/[*_~]/g, '')
      .replace(/\(?\b\d{1,2}[:h]\d{2}\)?/g, ' ')
      .replace(/\b\d{1,2}h\b/g, ' ')
      .replace(/\(\s*\)/g, ' ')
      .replace(/^[\s\-•·>]*(\d{1,2}[.)]\s+)?/, '')
      .replace(/\s+/g, ' ').trim();
  };

  texto.split(/\r?\n/).forEach(function (bruta) {
    let linha = bruta.replace(/[*_~]/g, '').trim();
    if (!linha) return;

    if (!res.data) {
      const md = linha.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
      if (md && !/\d\s*[xX×]\s*\d/.test(linha)) {
        let ano = md[3] ? Number(md[3]) : anoBase;
        if (ano < 100) ano += 2000;
        const mes = Number(md[2]);
        if (!md[3] && mes < mesBase - 6) ano += 1;
        res.data = new Date(ano, mes - 1, Number(md[1]));
        return;
      }
    }

    const semEmoji = semAcento_(linha).toLowerCase().replace(/^[^a-z]+/, '');
    const offset = linha.length - linha.replace(/^[^A-Za-zÀ-ÿ]+/, '').length;
    for (let i = 0; i < jogadores.length; i++) {
      const p = semAcento_(jogadores[i]).toLowerCase();
      if (semEmoji === p || (semEmoji.indexOf(p) === 0 && /[^a-z]/.test(semEmoji.charAt(p.length)))) {
        jogador = jogadores[i];
        linha = linha.slice(offset + jogadores[i].length).replace(/^\s*[:\-–]\s*/, '').trim();
        break;
      }
    }
    if (!linha) return;

    let posicao = 0;
    const segmentos = linha.split(/\s*[;,|]\s*|\s+\/\s+/);
    let reconheceu = false;
    segmentos.forEach(function (segBruto) {
      const seg = limpa(segBruto);
      if (!seg) return;
      let m = seg.match(/^(.*?\D)\s*(\d{1,2})\s*[xX×]\s*(\d{1,2})\s*(\D.*)$/);
      if (m && m[1].trim() && m[4].trim()) {
        reconheceu = true;
        const a = addJogo(m[1].trim(), m[4].trim(), camp);
        if (jogador) res.palpites.push({ jogador: jogador, mandante: a.j.mandante, visitante: a.j.visitante,
          gm: Number(a.inv ? m[3] : m[2]), gv: Number(a.inv ? m[2] : m[3]) });
        return;
      }
      m = seg.match(/^(\d{1,2})\s*[xX×]\s*(\d{1,2})$/);
      if (m && jogador) {
        reconheceu = true;
        const j = res.jogos[posicao++];
        if (j) res.palpites.push({ jogador: jogador, mandante: j.mandante, visitante: j.visitante, gm: Number(m[1]), gv: Number(m[2]) });
        return;
      }
      m = seg.match(/^(.+?)\s+[xX×]\s+(.+)$/);
      if (m) { reconheceu = true; addJogo(m[1].trim(), m[2].trim(), camp); }
    });
    if (!reconheceu) {
      if (!/\d/.test(linha) && linha.length <= 40) camp = linha.replace(/:$/, '').trim();
      else res.ignoradas.push(bruta);
    }
  });
  return res;
}

function importarLista() {
  const ss = SpreadsheetApp.getActive();
  const colar = aba_(ABA.colar);
  const texto = String(colar.getRange('A6').getValue() || '');
  if (!texto.trim()) { ss.toast('Cole a lista na célula A6 da aba Colar Lista.', 'Bolão'); return; }
  const dataPadrao = colar.getRange('B2').getValue();
  const campPadrao = String(colar.getRange('B3').getValue() || '');
  const substituir = String(colar.getRange('B4').getValue()).toLowerCase() !== 'não';
  const jogadores = aba_(ABA.cfg).getRange('A4:A20').getValues().map(function (r) { return String(r[0]); }).filter(String);
  const agora = new Date();
  const lido = parseLista_(texto, jogadores, agora.getFullYear(), agora.getMonth() + 1);
  const data = lido.data || (dataPadrao instanceof Date ? dataPadrao : null);
  if (!data) { colar.getRange('D2').setValue('Não achei a data. Preencha B2 e importe de novo.'); return; }
  if (!lido.jogos.length) { colar.getRange('D2').setValue('Nenhum jogo reconhecido no texto.'); return; }

  const alias = dePara_();
  const ligas = ligas_(data);
  const camps = aba_(ABA.camp).getRange('A2:A40').getValues().map(function (r) { return String(r[0]); }).filter(String);
  let fixtures = [];
  try { fixtures = jogosDoDia_(fmtData_(data, 'yyyy-MM-dd')); } catch (e) { console.warn(e.message); }

  // jogos que já existem nesse dia
  const jog = aba_(ABA.jogos);
  const ultJ = ultimaLinha_(jog, 5);
  const existentes = ultJ >= 2 ? jog.getRange(2, 2, ultJ - 1, 6).getValues() : [];
  const dIso = fmtData_(data, 'yyyy-MM-dd');
  const novosJogos = [];
  const chavePorJogo = {};

  lido.jogos.forEach(function (j) {
    let achou = null;
    existentes.concat(novosJogos).forEach(function (e) {
      if (!(e[0] instanceof Date) || fmtData_(e[0], 'yyyy-MM-dd') !== dIso) return;
      if ((notaTime_(j.mandante, e[4], alias) >= 2 && notaTime_(j.visitante, e[5], alias) >= 2) ||
          (notaTime_(j.mandante, e[5], alias) >= 2 && notaTime_(j.visitante, e[4], alias) >= 2)) achou = e;
    });
    if (!achou) {
      const fx = acharFixture_(j.mandante, j.visitante, fixtures, alias);
      let camp = '';
      if (j.camp) {
        const dica = norm_(j.camp).replace(/\b\d+\b/g, '').replace(/\s+/g, ' ').trim();
        camp = camps.filter(function (c) {
          const base = norm_(c).replace(/\b\d+\b/g, '').replace(/\s+/g, ' ').trim();
          return dica && base && (dica === base || dica.indexOf(base) >= 0 || base.indexOf(dica) >= 0);
        })[0] || '';
      }
      if (fx && ligas[String(fx.fx.league.id)] && ligas[String(fx.fx.league.id)].camp) camp = ligas[String(fx.fx.league.id)].camp;
      achou = [data, fx ? fmtData_(new Date(fx.fx.fixture.date), 'HH:mm') : '', camp || campPadrao,
        j.mandante + ' x ' + j.visitante, j.mandante, j.visitante, fx ? String(fx.fx.fixture.id) : ''];
      novosJogos.push(achou);
    }
    chavePorJogo[norm_(j.mandante) + '|' + norm_(j.visitante)] = { chave: chaveJogo_(data, achou[3]), mand: achou[4] };
  });
  if (novosJogos.length) jog.getRange(ultJ + 1, 2, novosJogos.length, 7).setValues(novosJogos);

  // palpites
  const pal = aba_(ABA.palpites);
  const ultP = ultimaLinha_(pal, 1);
  const atuais = ultP >= 2 ? pal.getRange(2, 1, ultP - 1, 4).getValues() : [];
  const indice = {};
  atuais.forEach(function (r, i) { indice[r[0] + '|' + r[1]] = i; });
  const novos = [];
  let trocados = 0;
  lido.palpites.forEach(function (p) {
    const info = chavePorJogo[norm_(p.mandante) + '|' + norm_(p.visitante)];
    if (!info) return;
    const invertido = notaTime_(p.mandante, info.mand, alias) < 2 && notaTime_(p.visitante, info.mand, alias) >= 2;
    const gm = invertido ? p.gv : p.gm, gv = invertido ? p.gm : p.gv;
    const k = info.chave + '|' + p.jogador;
    if (indice[k] !== undefined) {
      if (substituir) { atuais[indice[k]][2] = gm; atuais[indice[k]][3] = gv; trocados++; }
      return;
    }
    indice[k] = -1;
    novos.push([info.chave, p.jogador, gm, gv]);
  });
  if (trocados) pal.getRange(2, 1, atuais.length, 4).setValues(atuais);
  if (novos.length) {
    pal.getRange(ultP + 1, 1, novos.length, 4).setValues(novos);
    pal.getRange(ultP + 1, 5, novos.length, 1).insertCheckboxes();
  }

  const semApi = novosJogos.filter(function (r) { return !r[6]; }).length;
  colar.getRange('D2').setValue(fmtData_(new Date(), 'dd/MM HH:mm') + ': ' + lido.jogos.length + ' jogos (' + novosJogos.length +
    ' novos, ' + semApi + ' sem vínculo com a API), ' + novos.length + ' palpites novos, ' + trocados + ' atualizados.' +
    (lido.ignoradas.length ? ' Linhas não entendidas: ' + lido.ignoradas.slice(0, 5).join(' | ') : ''));
  try { planejarPulsos(); } catch (e) { console.warn(e.message); }
  ss.toast('Importação concluída. Veja o resumo em Colar Lista!D2.', 'Bolão');
}

// ---------------------------------------------------------------- configuração

function configurarChave() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Chave da API-Football', 'Cole a chave do painel dashboard.api-football.com (Account > My Access):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  PropertiesService.getScriptProperties().setProperty('API_FOOTBALL_KEY', r.getResponseText().trim());
  ui.alert('Chave salva. Agora use Bolão > Testar conexão com a API.');
}

function testarApi() {
  try {
    PropertiesService.getScriptProperties().deleteProperty(SUSPENSA_PROP);  // o teste sempre tenta de verdade
    const st = api_('status', {});
    const conta = Array.isArray(st) ? st[0] : st;
    const req = conta && conta.requests ? conta.requests.current + ' de ' + conta.requests.limit_day : '?';
    const plano = conta && conta.subscription ? conta.subscription.plan : '?';
    const hoje = jogosDoDia_(hoje_());
    const ligas = ligas_();
    const nossos = hoje.filter(function (f) { return ligas[String(f.league.id)] && ligas[String(f.league.id)].usar; });
    avisar_('Conexão OK.\nPlano: ' + plano + '\nChamadas hoje: ' + req +
      '\nJogos hoje na API: ' + hoje.length + ' (' + nossos.length + ' das ligas marcadas em Preferências).');
  } catch (e) {
    avisar_('Falhou: ' + e.message);
  }
}

function procurarLiga() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Procurar ID de liga', 'Nome da liga (ex.: Pernambucano, Copa do Nordeste):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  try {
    const lista = api_('leagues', { search: r.getResponseText().trim() }).slice(0, 15).map(function (l) {
      return l.league.id + ' - ' + l.league.name + ' (' + l.country.name + ')';
    });
    ui.alert(lista.length ? lista.join('\n') : 'Nada encontrado.');
  } catch (e) {
    ui.alert('Falhou: ' + e.message);
  }
}

function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('gerarSugestoes').timeBased().everyDays(1).atHour(7).create();
  ScriptApp.newTrigger('rotinaDiaria').timeBased().everyDays(1).atHour(6).create();
  ScriptApp.newTrigger('rotinaDiaria').timeBased().everyDays(1).atHour(23).create();
  const lista = planejarPulsos();
  avisar_('Automações instaladas.\n\n' +
    '- Placar: um pulso ' + minutosApos_() + ' min depois do início de cada jogo (jogos que começam com até 15 min de diferença dividem o mesmo pulso).\n' +
    '- Jogo que ainda não acabou no pulso (prorrogação, atraso) ganha nova tentativa 20 min depois.\n' +
    '- Conferência geral às 6h e às 23h, e sugestões às 7h.\n\n' +
    'Próximos pulsos: ' + (lista.length ? lista.map(function (t) { return fmtData_(new Date(t), 'dd/MM HH:mm'); }).join(', ') : 'nenhum jogo pendente'));
}

function formatarPlanilha() {
  formatar_();
  avisar_('Formatação aplicada.');
}

// ---------------------------------------------------------------- pulsos de placar

const PULSO = 'pulsoPlacar';
const AO_VIVO = ['1H', 'HT', '2H', 'ET', 'BT', 'P', 'INT', 'LIVE'];

/** Minutos depois do início para buscar o placar (Config!G5). Valor até 6 é lido como horas. */
function minutosApos_() {
  const v = Number(aba_(ABA.cfg).getRange('G5').getValue());
  if (!v) return 115;
  return v <= 6 ? Math.round(v * 60) : v;
}

/** Hora do jogo em [h, m], venha ela como texto ("19:30", "19h30") ou como hora da planilha. */
function horaMin_(v) {
  if (v === '' || v === null || v === undefined) return null;
  if (v instanceof Date) {
    const t = Utilities.formatDate(v, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'HH:mm').split(':');
    return [Number(t[0]), Number(t[1])];
  }
  if (typeof v === 'number') { const m = Math.round(v * 1440) % 1440; return [Math.floor(m / 60), m % 60]; }
  const m = String(v).match(/(\d{1,2})\s*[:h]\s*(\d{2})?/i);
  return m ? [Number(m[1]), Number(m[2] || 0)] : null;
}

function inicioJogo_(data, hm) {
  const d = new Date(data.getTime());
  d.setHours(hm[0], hm[1], 0, 0);
  return d;
}

/** Apaga os pulsos antigos e agenda um pulso para cada horário de fim de jogo de hoje e amanhã. */
function planejarPulsos() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === PULSO) ScriptApp.deleteTrigger(t);
  });
  const cfg = aba_(ABA.cfg);

  // sem API não há o que buscar: não gasta gatilhos
  if (apiSuspensa_()) {
    cfg.getRange('F8:G8').setValues([['Próximos pulsos de placar', 'API pausada (conta suspensa): lance os placares na mão']]);
    return [];
  }

  const sh = aba_(ABA.jogos);
  const ult = ultimaLinha_(sh, 5);
  const agora = Date.now();
  const hoje = hoje_(), amanha = fmtData_(new Date(agora + 86400000), 'yyyy-MM-dd');
  const minApos = minutosApos_();
  const horarios = [];
  let reprise = false;
  if (ult >= 2) {
    sh.getRange(2, 2, ult - 1, 12).getValues().forEach(function (r) {
      if (!r[3] || !(r[0] instanceof Date)) return;
      if (r[7] !== '' && r[8] !== '') return;
      if (r[10] !== '' && r[11] !== '') return;
      if (SEM_JOGO.indexOf(String(r[9])) >= 0) return;
      const iso = fmtData_(r[0], 'yyyy-MM-dd');
      if (iso !== hoje && iso !== amanha) return;
      const hm = horaMin_(r[1]);
      if (!hm) return;
      const alvo = inicioJogo_(r[0], hm).getTime() + minApos * 60000;
      if (alvo > agora) { horarios.push(alvo); return; }
      if (agora - alvo < 3 * 3600000 || AO_VIVO.indexOf(String(r[9])) >= 0) reprise = true;
    });
  }
  if (reprise) horarios.push(agora + 20 * 60000);
  horarios.sort(function (a, b) { return a - b; });
  const grupos = [];
  horarios.forEach(function (t) {
    const g = grupos[grupos.length - 1];
    if (g && t - g.ini <= 15 * 60000) g.fim = t; else grupos.push({ ini: t, fim: t });
  });

  // o Google limita ~20 gatilhos por script: descontamos os fixos (6h, 7h, 23h...) e deixamos folga
  const outros = ScriptApp.getProjectTriggers().length;
  const vagas = Math.max(0, Math.min(14, 19 - outros));
  const lista = [];
  grupos.slice(0, vagas).forEach(function (g) {
    try {
      ScriptApp.newTrigger(PULSO).timeBased().at(new Date(g.fim)).create();
      lista.push(g.fim);
    } catch (e) {
      console.warn('Gatilho não criado: ' + e.message);
    }
  });
  // os pulsos que não couberam hoje são reagendados quando um deles disparar (pulsoPlacar chama planejarPulsos de novo)
  cfg.getRange('F8:G8').setValues([['Próximos pulsos de placar',
    lista.length ? lista.map(function (t) { return fmtData_(new Date(t), 'dd/MM HH:mm'); }).join(', ') : 'nenhum jogo pendente']]);
  return lista;
}

/** Disparado no fim de cada jogo (ou grupo de jogos): busca os placares e reagenda o que faltar. */
function pulsoPlacar() {
  try { atualizarPlacares(); } finally { planejarPulsos(); }
}

/** 6h e 23h: confere tudo de ontem e hoje (preenche horas e IDs que faltarem) e refaz a agenda. */
function rotinaDiaria() {
  try { atualizarPlacares(); } finally { planejarPulsos(); }
}

function verPulsos() {
  const lista = planejarPulsos();
  avisar_(lista.length
    ? 'Próximos pulsos de placar:\n' + lista.map(function (t) { return fmtData_(new Date(t), 'dd/MM HH:mm'); }).join('\n')
    : 'Nenhum jogo pendente com horário definido para hoje ou amanhã.');
}

// ---------------------------------------------------------------- formatação

const COR = {
  azul: '#0B1F3A', azul2: '#1E3A66', verde: '#0E7C3A', verdeClaro: '#E6F4EA', ouro: '#B8860B', ouroClaro: '#FFF1C2',
  prata: '#ECEFF3', bronze: '#F6E0CC', faixa: '#F6F8FB', borda: '#D8DEE8', texto: '#1F2937', apagado: '#6B7280',
  entrada: '#FFF8DC', entradaTexto: '#1A56DB', vermelhoClaro: '#FDE2E1', azulClaro: '#E8EEF9'
};
const FONTE = 'Roboto', FONTE_TITULO = 'Montserrat';

function limpar_(sh) {
  sh.getBandings().forEach(function (b) { b.remove(); });
  sh.setConditionalFormatRules([]);
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns())
    .setFontFamily(FONTE).setFontSize(10).setFontColor(COR.texto).setVerticalAlignment('middle');
}
function titulo_(sh, a1, texto) {
  const r = sh.getRange(a1);
  if (texto) r.setValue(texto);
  r.setFontFamily(FONTE_TITULO).setFontSize(18).setFontWeight('bold').setFontColor(COR.azul);
  sh.setRowHeight(r.getRow(), 42);
}
function secao_(sh, a1, larguraA1) {
  sh.getRange(a1).setFontFamily(FONTE_TITULO).setFontSize(12).setFontWeight('bold').setFontColor(COR.azul);
  sh.getRange(larguraA1 || a1).setBorder(null, null, true, null, null, null, COR.ouro, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
}
function cab_(sh, a1) {
  sh.getRange(a1).setBackground(COR.azul).setFontColor('#FFFFFF').setFontWeight('bold')
    .setHorizontalAlignment('center').setWrap(true);
  sh.setRowHeight(sh.getRange(a1).getRow(), 34);
}
function faixas_(sh, a1) {
  const b = sh.getRange(a1).applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, true, false);
  b.setHeaderRowColor(COR.azul).setFirstRowColor('#FFFFFF').setSecondRowColor(COR.faixa);
  return b;
}
function entrada_(sh, a1) { sh.getRange(a1).setBackground(COR.entrada).setFontColor(COR.entradaTexto); }
function larguras_(sh, mapa) {
  Object.keys(mapa).forEach(function (c) {
    const partes = c.split(':');
    const r = sh.getRange(partes[0] + '1:' + (partes[1] || partes[0]) + '1');
    sh.setColumnWidths(r.getColumn(), r.getNumColumns(), mapa[c]);
  });
}
function regra_(sh, a1, formula, fundo, fonte, negrito) {
  let b = SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formula).setRanges([sh.getRange(a1)]);
  if (fundo) b = b.setBackground(fundo);
  if (fonte) b = b.setFontColor(fonte);
  if (negrito) b = b.setBold(true);
  const regras = sh.getConditionalFormatRules();
  regras.push(b.build());
  sh.setConditionalFormatRules(regras);
}
function escala_(sh, a1, corMax) {
  const regras = sh.getConditionalFormatRules();
  regras.push(SpreadsheetApp.newConditionalFormatRule().setGradientMinpoint('#FFFFFF').setGradientMaxpoint(corMax)
    .setRanges([sh.getRange(a1)]).build());
  sh.setConditionalFormatRules(regras);
}

function formatar_() {
  const ss = SpreadsheetApp.getActive();
  const listaCamp = SpreadsheetApp.newDataValidation().requireValueInRange(aba_(ABA.camp).getRange('A2:A40'), true).setAllowInvalid(true).build();

  // ---- Painel
  const p = aba_(ABA.painel); limpar_(p); p.setHiddenGridlines(true); p.setTabColor(COR.ouro);
  titulo_(p, 'A1');
  p.getRange('E1').setFontColor(COR.apagado).setFontSize(9).setHorizontalAlignment('right');
  p.getRange('F1:G1').merge().setNumberFormat('dd/mm/yyyy hh:mm').setFontColor(COR.apagado).setFontSize(9);
  secao_(p, 'A3', 'A3:D3'); secao_(p, 'A14', 'A14:P14'); secao_(p, 'A25', 'A25:D25');
  cab_(p, 'A4:D4'); faixas_(p, 'A4:D11');
  p.getRange('A5:D5').setBackground(COR.ouroClaro).setFontWeight('bold');
  p.getRange('A6:D6').setBackground(COR.prata); p.getRange('A7:D7').setBackground(COR.bronze);
  p.getRange('A5:A11').setHorizontalAlignment('center').setFontWeight('bold');
  p.getRange('C5:D11').setNumberFormat('#,##0').setHorizontalAlignment('center');
  p.getRange('D5:D11').setFontColor(COR.apagado);
  p.getRange('C5').setFontSize(12);
  cab_(p, 'A15:P15'); faixas_(p, 'A15:P22');
  p.getRange('C15:N15').setNumberFormat('mmm');
  p.getRange('B16:P22').setNumberFormat('#,##0').setHorizontalAlignment('center');
  p.getRange('B16:B22').setFontWeight('bold');
  escala_(p, 'C16:N22', '#8FD19E');
  cab_(p, 'A26:D26'); faixas_(p, 'A26:D38');
  p.getRange('A27:A38').setNumberFormat('mmmm'); p.getRange('C27:C38').setNumberFormat('#,##0').setHorizontalAlignment('center');
  p.getRange('B27:B38').setFontWeight('bold');
  regra_(p, 'D27:D38', '=$D27="Encerrado"', COR.verdeClaro, COR.verde, true);
  regra_(p, 'D27:D38', '=$D27="Em andamento"', COR.ouroClaro, COR.ouro, true);
  regra_(p, 'D27:D38', '=$D27="A jogar"', null, COR.apagado, false);
  larguras_(p, { A: 110, B: 120, C: 72, D: 90, 'E:N': 64, O: 110, P: 100 });

  // ---- Mural
  const mu = aba_('Mural dos Campeões'); limpar_(mu); mu.setHiddenGridlines(true); mu.setTabColor(COR.ouro);
  titulo_(mu, 'A1');
  [['A3', 'A3:F3'], ['H3', 'H3:K3'], ['M3', 'M3:N3'], ['H14', 'H14:J14'], ['M17', 'M17:O17'], ['A22', 'A22:F22']]
    .forEach(function (x) { secao_(mu, x[0], x[1]); });
  ['A4:F4', 'H4:K4', 'M4:N4', 'H15:J15', 'M18:O18', 'A23:C23', 'E23:F23'].forEach(function (a) { cab_(mu, a); });
  faixas_(mu, 'A4:F19'); faixas_(mu, 'H4:K11'); faixas_(mu, 'M4:N13'); faixas_(mu, 'H15:J27'); faixas_(mu, 'M18:O28');
  faixas_(mu, 'A23:C40'); faixas_(mu, 'E23:F35');
  mu.getRange('B5:B19').setFontWeight('bold').setFontColor(COR.ouro);
  mu.getRange('B24:B40').setFontWeight('bold').setFontColor(COR.ouro);
  mu.getRange('C5:C19').setNumberFormat('#,##0'); mu.getRange('J16:J27').setNumberFormat('#,##0');
  mu.getRange('O19:O28').setNumberFormat('#,##0'); mu.getRange('C24:C40').setNumberFormat('#,##0');
  mu.getRange('E24:E35').setNumberFormat('mmmm');
  mu.getRange('I5:K11').setHorizontalAlignment('center'); mu.getRange('N5:N13').setHorizontalAlignment('center');
  escala_(mu, 'K5:K11', '#F4D35E'); escala_(mu, 'N5:N13', '#F4D35E');
  mu.getRange('M19:O19').setBackground(COR.ouroClaro).setFontWeight('bold');
  mu.getRange('F5:F19').setFontColor(COR.apagado);
  mu.getRange('A21').setFontColor(COR.apagado).setFontStyle('italic').setFontSize(9);
  mu.getRange('M14').setFontColor(COR.apagado).setFontStyle('italic').setFontSize(9);
  regra_(mu, 'A5:F19', '=$F5="Em andamento"', COR.azulClaro, null, false);
  larguras_(mu, { A: 210, B: 110, C: 80, D: 130, E: 130, F: 200, G: 24, H: 120, 'I:K': 70, L: 24, M: 130, 'N:O': 90 });

  // ---- Campeonatos
  const ca = aba_(ABA.camp); limpar_(ca); ca.setTabColor(COR.ouro); ca.setFrozenRows(1); ca.setFrozenColumns(1);
  cab_(ca, 'A1:M1'); faixas_(ca, 'A1:M40');
  ca.getRange('A2:A40').setFontWeight('bold');
  ca.getRange('B2:C40').setHorizontalAlignment('center');
  ca.getRange('C2:C40').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(['A começar', 'Em andamento', 'Encerrado']).build());
  ca.getRange('D2:M40').setNumberFormat('#,##0').setHorizontalAlignment('center');
  ca.getRange('K2:K40').setFontWeight('bold').setFontColor(COR.ouro);
  regra_(ca, 'D2:J40', '=($A2<>"")*(D2>0)*(D2=MAX($D2:$J2))', COR.ouroClaro, null, true);
  regra_(ca, 'B2:B40', '=$B2="2026/27"', COR.azulClaro, COR.azul2, false);
  regra_(ca, 'B2:B40', '=$B2="2026"', COR.verdeClaro, COR.verde, false);
  regra_(ca, 'B2:B40', '=$B2="2027"', COR.verdeClaro, COR.verde, false);
  regra_(ca, 'B2:B40', '=$B2="2027/28"', COR.ouroClaro, COR.ouro, false);
  regra_(ca, 'C2:C40', '=$C2="Encerrado"', COR.verdeClaro, COR.verde, true);
  regra_(ca, 'C2:C40', '=$C2="A começar"', null, COR.apagado, false);
  regra_(ca, 'A2:M40', '=$C2="A começar"', null, COR.apagado, false);
  larguras_(ca, { A: 220, B: 90, C: 120, 'D:J': 78, K: 140, L: 110, M: 130 });

  // ---- MVP Rodada
  const mv = aba_('MVP Rodada'); limpar_(mv); mv.setTabColor(COR.ouro); mv.setFrozenRows(1);
  cab_(mv, 'A1:L1'); cab_(mv, 'N1:O1'); faixas_(mv, 'A1:L53'); faixas_(mv, 'N1:O8');
  mv.getRange('A2:B53').setNumberFormat('dd/mm/yyyy').setHorizontalAlignment('center');
  mv.getRange('C2:I53').setNumberFormat('#,##0').setHorizontalAlignment('center');
  mv.getRange('J2:J53').setFontWeight('bold').setFontColor(COR.ouro);
  mv.getRange('K2:L53').setHorizontalAlignment('center'); mv.getRange('O2:O8').setHorizontalAlignment('center');
  regra_(mv, 'A2:L53', '=(TODAY()>=$B2)*(TODAY()<=$A2)', COR.ouroClaro, null, true);
  regra_(mv, 'C2:I53', '=(C2>0)*(C2=MAX($C2:$I2))', COR.verdeClaro, COR.verde, true);
  regra_(mv, 'L2:L53', '=$L2="Encerrada"', null, COR.apagado, false);
  escala_(mv, 'O2:O8', '#F4D35E');
  larguras_(mv, { 'A:B': 105, 'C:I': 75, J: 140, K: 70, L: 110, M: 24, N: 110, O: 120 });

  // ---- Palpites
  const pa = aba_(ABA.palpites); limpar_(pa); pa.setTabColor(COR.verde); pa.setFrozenRows(1);
  cab_(pa, 'A1:O1'); faixas_(pa, 'A1:O20000');
  pa.getRange('H1:O1').setBackground(COR.azul2);
  pa.getRange('A2:A').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(aba_(ABA.jogos).getRange('A2:A'), true).setAllowInvalid(true).build());
  pa.getRange('B2:B').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(aba_(ABA.cfg).getRange('A4:A10'), true).build());
  entrada_(pa, 'F2:F20000');
  pa.getRange('C2:F20000').setHorizontalAlignment('center'); pa.getRange('H2:J20000').setHorizontalAlignment('center');
  pa.getRange('L2:O20000').setHorizontalAlignment('center');
  pa.getRange('H2:H20000').setNumberFormat('dd/mm/yyyy'); pa.getRange('I2:I20000').setNumberFormat('mmm/yyyy');
  pa.getRange('J2:J20000').setNumberFormat('dd/mm/yyyy');
  pa.getRange('O2:O20000').setFontWeight('bold');
  regra_(pa, 'O2:O20000', '=ISNUMBER($O2)*($O2=25)', COR.verde, '#FFFFFF', true);
  regra_(pa, 'O2:O20000', '=ISNUMBER($O2)*($O2>=15)*($O2<25)', '#B7E1CD', null, true);
  regra_(pa, 'O2:O20000', '=ISNUMBER($O2)*($O2>=10)*($O2<15)', COR.verdeClaro, null, false);
  regra_(pa, 'O2:O20000', '=ISNUMBER($O2)*($O2=0)', COR.vermelhoClaro, '#9B1C1C', false);
  regra_(pa, 'A2:G20000', '=$E2', '#FFE8CC', null, false);
  larguras_(pa, { A: 250, B: 95, 'C:D': 75, E: 90, F: 95, G: 170, 'H:J': 95, K: 190, 'L:M': 75, N: 90, O: 75 });

  // ---- Jogos
  const j = aba_(ABA.jogos); limpar_(j); j.setTabColor(COR.verde); j.setFrozenRows(1); j.setFrozenColumns(1);
  cab_(j, 'A1:P1'); faixas_(j, 'A1:P3000');
  j.getRange('L1:M1').setBackground(COR.ouro); j.getRange('N1:P1').setBackground(COR.azul2);
  j.getRange('B2:B3000').setNumberFormat('dd/mm/yyyy'); j.getRange('C2:C3000').setNumberFormat('@');
  j.getRange('H2:H3000').setNumberFormat('@');
  j.getRange('B2:C3000').setHorizontalAlignment('center'); j.getRange('H2:P3000').setHorizontalAlignment('center');
  entrada_(j, 'L2:M3000'); j.getRange('D2:D3000').setDataValidation(listaCamp);
  j.getRange('N2:O3000').setFontWeight('bold');
  regra_(j, 'P2:P3000', '=$P2="Encerrado"', COR.verdeClaro, COR.verde, true);
  regra_(j, 'P2:P3000', '=$P2="Manual"', COR.azulClaro, COR.azul2, true);
  const rs = j.getConditionalFormatRules();
  rs.push(SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('Sem').setBackground(COR.vermelhoClaro)
    .setFontColor('#9B1C1C').setRanges([j.getRange('P2:P3000')]).build());
  j.setConditionalFormatRules(rs);
  larguras_(j, { A: 240, 'B:C': 85, D: 190, E: 240, 'F:G': 150, H: 85, 'I:K': 80, 'L:M': 90, 'N:O': 80, P: 170 });

  // ---- Colar Lista
  const c = aba_(ABA.colar); limpar_(c); c.setHiddenGridlines(true); c.setTabColor(COR.verde);
  titulo_(c, 'A1');
  c.getRange('A1').setFontSize(13);
  c.getRange('A2:A5').setFontWeight('bold'); c.getRange('C2').setFontWeight('bold').setFontColor(COR.azul);
  entrada_(c, 'B2:B4'); c.getRange('B2').setNumberFormat('dd/mm/yyyy');
  c.getRange('B3').setDataValidation(listaCamp);
  c.getRange('B4').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Sim', 'Não']).build());
  c.getRange('A5').setValue('Cole a lista aqui embaixo:');
  entrada_(c, 'A6'); c.getRange('A6').setWrap(true).setVerticalAlignment('top')
    .setBorder(true, true, true, true, null, null, COR.entradaTexto, SpreadsheetApp.BorderStyle.DASHED);
  c.getRange('D2').setWrap(true).setVerticalAlignment('top').setFontColor(COR.apagado);
  c.setRowHeight(6, 420);
  larguras_(c, { A: 430, B: 200, C: 190, D: 420 });

  // ---- Sugestões
  const s = aba_(ABA.sug); limpar_(s); s.setTabColor(COR.verde); s.setFrozenRows(1);
  cab_(s, 'A1:J1'); cab_(s, 'L1'); faixas_(s, 'A1:J400');
  s.getRange('B2:B400').setNumberFormat('dd/mm/yyyy');
  s.getRange('A2:C400').setHorizontalAlignment('center'); s.getRange('I2:J400').setHorizontalAlignment('center');
  s.getRange('L2').setWrap(true).setVerticalAlignment('top').setBackground(COR.faixa)
    .setBorder(true, true, true, true, null, null, COR.borda, SpreadsheetApp.BorderStyle.SOLID);
  regra_(s, 'A2:J400', '=NOT($A2)', null, COR.apagado, false);
  larguras_(s, { A: 60, 'B:C': 85, D: 170, E: 190, 'F:G': 150, H: 260, 'I:J': 80, K: 24, L: 400 });

  // ---- Preferências
  const pr = aba_(ABA.pref); limpar_(pr); pr.setTabColor('#9CA3AF'); pr.setFrozenRows(3);
  titulo_(pr, 'A1');
  pr.getRange('A2:I2').merge().setWrap(true).setFontColor(COR.apagado).setFontSize(9);
  pr.setRowHeight(2, 34);
  cab_(pr, 'A3:I3'); cab_(pr, 'K3:L3'); cab_(pr, 'N3:O3');
  faixas_(pr, 'A3:I100'); faixas_(pr, 'K3:L8'); faixas_(pr, 'N3:O40');
  pr.getRange('A4:A100').insertCheckboxes();
  pr.getRange('E4:E100').setDataValidation(listaCamp);
  pr.getRange('F4:F100').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['1', '2', '3']).build());
  pr.getRange('A4:A100').setHorizontalAlignment('center'); pr.getRange('C4:H100').setHorizontalAlignment('center');
  pr.getRange('H4:H100').setNumberFormat('dd/mm/yyyy');
  pr.getRange('I4:I100').setFontColor(COR.apagado).setFontSize(9).setWrap(true);
  entrada_(pr, 'L4:L8'); entrada_(pr, 'N4:O40');
  pr.getRange('L4:L8').setHorizontalAlignment('center');
  regra_(pr, 'B4:I100', '=NOT($A4)', null, COR.apagado, false);
  regra_(pr, 'H4:H100', '=$H4<>""', COR.ouroClaro, COR.ouro, true);
  regra_(pr, 'D4:D100', '=($B4<>"")*($D4="")', COR.vermelhoClaro, null, false);
  larguras_(pr, { A: 55, B: 240, C: 110, D: 75, E: 200, F: 110, G: 95, H: 110, I: 300, J: 24, K: 320, L: 80, M: 24, 'N:O': 170 });

  // ---- Saldo 2026, De-Para, Config
  const sd = aba_('Saldo 2026'); limpar_(sd); sd.setTabColor('#9CA3AF');
  cab_(sd, 'A1:H1'); faixas_(sd, 'A1:H12');
  sd.getRange('B2:H12').setFontColor(COR.entradaTexto).setNumberFormat('#,##0').setHorizontalAlignment('center');
  sd.getRange('A14').setFontStyle('italic').setFontColor(COR.apagado).setFontSize(9);
  larguras_(sd, { A: 220, 'B:H': 85 });
  const dp = aba_(ABA.depara); limpar_(dp); dp.setTabColor('#9CA3AF');
  cab_(dp, 'A1:C1'); faixas_(dp, 'A1:C200'); entrada_(dp, 'A2:B200');
  larguras_(dp, { 'A:B': 220, C: 320 });
  const cf = aba_(ABA.cfg); limpar_(cf); cf.setHiddenGridlines(true); cf.setTabColor('#9CA3AF');
  titulo_(cf, 'A1');
  cab_(cf, 'A3'); cab_(cf, 'C3:D3'); cab_(cf, 'F3:G3');
  faixas_(cf, 'A3:A10'); faixas_(cf, 'C3:D9'); faixas_(cf, 'F3:G7');
  cf.getRange('A4:A10').setFontColor(COR.entradaTexto); cf.getRange('D4:D9').setFontColor(COR.entradaTexto).setHorizontalAlignment('center');
  cf.getRange('G4:G6').setFontColor(COR.entradaTexto);
  cf.getRange('G6').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['90 minutos', 'Com prorrogação']).build());
  larguras_(cf, { A: 120, B: 24, C: 230, D: 80, E: 24, F: 290, G: 440 });

  // ordem das abas: o que se consulta primeiro, depois o que se preenche, por fim o que se configura
  ['Painel', 'Mural dos Campeões', 'Campeonatos', 'MVP Rodada', 'Palpites', 'Jogos', 'Colar Lista', 'Sugestões',
    'Preferências', 'Saldo 2026', 'De-Para', 'Config'].forEach(function (nome, i) {
    const sh = aba_(nome);
    if (sh) { ss.setActiveSheet(sh); ss.moveActiveSheet(i + 1); }
  });
  ss.setActiveSheet(p);
}


/** Mostra o aviso na planilha; rodando pelo editor (sem tela), grava no registro de execução. */
function avisar_(msg) {
  try { SpreadsheetApp.getUi().alert(msg); }
  catch (e) { Logger.log(msg); }
}

// ============================================================================
// REVEZAMENTO DE PLACARES (GitHub -> planilha)
// O robô do GitHub grava os placares da ESPN em placares.json; a planilha lê esse
// arquivo quando a API-Football está pausada ou vazia.
// ============================================================================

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
let CACHE_FX_ = {}, CACHE_ERRO_ = {};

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
function rotinaRelay() {
  pedirAtualizacaoGithub_();
  atualizarPlacares();
}

/**
 * O agendamento do GitHub (cron) pode atrasar ou nem rodar. Se o arquivo de placares está velho
 * e existe um token salvo (Bolão > Configurar acesso ao GitHub), pede ao GitHub para rodar o robô agora.
 */
function pedirAtualizacaoGithub_() {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) return;
  try {
    const j = relayJogos_();
    const idadeMin = (Date.now() - new Date(j.atualizado).getTime()) / 60000;
    if (idadeMin < 25) return;           // publicado há pouco (ou outra planilha já pediu)
  } catch (e) { /* arquivo indisponível: pede mesmo assim */ }
  try {
    const r = UrlFetchApp.fetch('https://api.github.com/repos/Rudigu/BOL-O-DO-HEXA/actions/workflows/placares.yml/dispatches', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      payload: JSON.stringify({ ref: 'main' })
    });
    if (r.getResponseCode() !== 204) { console.warn('GitHub recusou o pedido (' + r.getResponseCode() + '): ' + r.getContentText().slice(0, 200)); return; }
    Utilities.sleep(75000);              // o robô leva ~1 min; depois lemos o arquivo novo
    CACHE_RELAY_.v = null; CACHE_FX_ = {}; CACHE_ERRO_ = {};
  } catch (e) { console.warn('Não consegui pedir a atualização ao GitHub: ' + e.message); }
}

/** Menu Bolão > Configurar acesso ao GitHub: guarda o token que permite pedir a execução do robô. */
function configurarGithub() {
  const ui = SpreadsheetApp.getUi();
  const t = ui.prompt('Acesso ao GitHub',
    'Cole o token (fine-grained, só neste repositório, permissão "Actions: Read and write"). Deixe vazio para remover:', ui.ButtonSet.OK_CANCEL);
  if (t.getSelectedButton() !== ui.Button.OK) return;
  const v = t.getResponseText().trim();
  const p = PropertiesService.getScriptProperties();
  if (!v) { p.deleteProperty('GITHUB_TOKEN'); ui.alert('Token removido.'); return; }
  p.setProperty('GITHUB_TOKEN', v);
  ui.alert('Token salvo. Ele será usado pelo gatilho de 30 minutos quando o arquivo de placares estiver velho.');
}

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
