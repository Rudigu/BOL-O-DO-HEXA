#!/usr/bin/env python3
"""Importador e validador oficial da planilha Bolão do Hexa 2026 (.xlsx)."""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
import unicodedata
import uuid
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
from typing import Any

NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
NS = {'m': NS_MAIN}
UUID_NS = uuid.UUID('8f14e45f-ceea-467a-8b9f-7b2f3f0c2026')
BOLAO_HEXA_ID = '11111111-1111-5111-8111-111111112026'

JOGADORES_ATIVOS = ['Bryan', 'Danilo', 'Diego', 'Leo', 'Paulo', 'Rodrigo', 'Yuri']
MESES_ABREV = [
    'jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.',
    'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.',
]
MESES_COMPLETOS = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
]


def stable_uuid(kind: str, key: str) -> str:
    return str(uuid.uuid5(UUID_NS, f'{kind}:{key}'))


def slugify(text: str) -> str:
    norm = unicodedata.normalize('NFKD', text)
    ascii_text = ''.join(ch for ch in norm if not unicodedata.combining(ch))
    slug = re.sub(r'[^a-zA-Z0-9]+', '-', ascii_text).strip('-').lower()
    return slug or 'item'


def make_sigla(team_name: str) -> str:
    norm = unicodedata.normalize('NFKD', team_name)
    ascii_text = ''.join(ch for ch in norm if not unicodedata.combining(ch))
    clean = re.sub(r'[^a-zA-Z0-9\s]', ' ', ascii_text).strip()
    tokens = [t for t in clean.split() if t.lower() not in {'fc', 'sc', 'ec', 'ac', 'cf', 'de', 'da', 'do', 'al', 'el', 'sv', 'rb'}]
    if not tokens:
        tokens = clean.split() or [team_name]
    joined = ''.join(tokens)
    if len(joined) >= 3:
        return joined[:3].upper()
    return (joined + 'XXX')[:3].upper()


def excel_serial_to_date(serial_val: float | str) -> dt.date:
    days = int(float(serial_val))
    return dt.date(1899, 12, 30) + dt.timedelta(days=days)


def excel_serial_to_iso_sp(serial_val: float | str) -> str:
    val = float(serial_val)
    days = int(val)
    frac = val - days
    base = dt.datetime(1899, 12, 30, 0, 0, 0) + dt.timedelta(days=days, seconds=round(frac * 86400))
    return base.strftime('%Y-%m-%dT%H:%M:%S-03:00')


def calc_semana_fim(date_obj: dt.date) -> dt.date:
    # Mesma fórmula da planilha: H + 7 - WEEKDAY(H), onde dom=1 .. sáb=7
    weekday_excel = (date_obj.weekday() + 1) % 7 + 1  # Mon=2..Sat=7, Sun=1
    return date_obj + dt.timedelta(days=7 - weekday_excel)


def calcular_pontuacao_oficial(
    p_m: int,
    p_v: int,
    r_m: int,
    r_v: int,
    cfg: dict[str, Any],
) -> tuple[int, str]:
    if p_m == r_m and p_v == r_v:
        return int(cfg['placarExato']), 'exato'
    if p_m == p_v and r_m == r_v:
        return int(cfg['empateDiferente']), 'empate_diferente'
    sign_p = (p_m > p_v) - (p_m < p_v)
    sign_r = (r_m > r_v) - (r_m < r_v)
    if sign_p != sign_r:
        return int(cfg['erro']), 'erro'
    if (p_m == r_m) if r_m > r_v else (p_v == r_v):
        return int(cfg['vencedorGolsVencedor']), 'vencedor_gols_vencedor'
    if (p_m - p_v) == (r_m - r_v):
        return int(cfg['vencedorSaldoGols']), 'vencedor_saldo'
    if (p_v == r_v) if r_m > r_v else (p_m == r_m):
        return int(cfg['vencedorGolsPerdedor']), 'vencedor_gols_perdedor'
    return int(cfg['soVencedor']), 'vencedor'


def parse_int_opt(val: str | None) -> int | None:
    if val is None or val == '':
        return None
    return int(round(float(val)))


def parse_api_fixture_id(val: str | None) -> int | None:
    if val is None or val == '':
        return None
    s = str(val).strip()
    if s.lower().startswith('espn:'):
        s = s[5:].strip()
    if not s:
        return None
    return int(round(float(s)))


def load_workbook_sheets(xlsx_path: Path) -> dict[str, dict[int, dict[str, str]]]:
    with zipfile.ZipFile(xlsx_path) as z:
        sst: list[str] = []
        if 'xl/sharedStrings.xml' in z.namelist():
            root = ET.fromstring(z.read('xl/sharedStrings.xml'))
            for si in root.findall('m:si', NS):
                sst.append(''.join(t.text or '' for t in si.iter(f'{{{NS_MAIN}}}t')))

        rels_root = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
        rels = {rel.attrib['Id']: rel.attrib['Target'] for rel in rels_root}

        wb_root = ET.fromstring(z.read('xl/workbook.xml'))
        sheet_targets: dict[str, str] = {}
        for sh in wb_root.findall('.//m:sheet', NS):
            name = sh.attrib['name']
            rid = sh.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']
            target = rels[rid]
            if not target.startswith('xl/'):
                target = 'xl/' + target.lstrip('/')
            sheet_targets[name] = target

        parsed: dict[str, dict[int, dict[str, str]]] = {}
        for name, target in sheet_targets.items():
            sroot = ET.fromstring(z.read(target))
            rows: dict[int, dict[str, str]] = {}
            for row in sroot.findall('.//m:sheetData/m:row', NS):
                rnum = int(row.attrib.get('r', 0))
                cells: dict[str, str] = {}
                for c in row.findall('m:c', NS):
                    ref = c.attrib.get('r', '')
                    col = ''.join(ch for ch in ref if ch.isalpha())
                    t = c.attrib.get('t')
                    v_el = c.find('m:v', NS)
                    is_el = c.find('m:is', NS)
                    val = ''
                    if t == 's' and v_el is not None and v_el.text is not None:
                        val = sst[int(v_el.text)]
                    elif t == 'inlineStr' and is_el is not None:
                        val = ''.join(x.text or '' for x in is_el.iter(f'{{{NS_MAIN}}}t'))
                    elif v_el is not None and v_el.text is not None:
                        val = v_el.text
                    if val != '':
                        cells[col] = val
                if cells:
                    rows[rnum] = cells
            parsed[name] = rows
        return parsed


def split_teams(jogo_nome: str, mandante_col: str | None, visitante_col: str | None) -> tuple[str, str]:
    if mandante_col and visitante_col:
        return mandante_col.strip(), visitante_col.strip()
    parts = re.split(r'\s+[xX×]\s+', jogo_nome.strip(), maxsplit=1)
    if len(parts) == 2:
        return parts[0].strip(), parts[1].strip()
    return jogo_nome.strip(), 'Visitante'


def sql_str(val: str | None) -> str:
    if val is None:
        return 'NULL'
    return "'" + val.replace("'", "''") + "'"


def sql_int(val: int | None) -> str:
    return 'NULL' if val is None else str(int(val))


def sql_bool(val: bool) -> str:
    return 'TRUE' if val else 'FALSE'


def importar(xlsx_path: Path, app_json_out: Path | None, sql_out: Path | None) -> None:
    sheets = load_workbook_sheets(xlsx_path)

    # 1. Config
    cfg_rows = sheets['Config']
    jogadores_cfg = [cfg_rows[r]['A'].strip() for r in range(4, 11) if r in cfg_rows and 'A' in cfg_rows[r]]
    if sorted(jogadores_cfg) != sorted(JOGADORES_ATIVOS):
        raise SystemExit(f'ERRO Config!A4:A10 inesperado: {jogadores_cfg}')

    config_oficial = {
        'placarExato': parse_int_opt(cfg_rows[4]['D']) or 25,
        'empateDiferente': parse_int_opt(cfg_rows[5]['D']) or 15,
        'vencedorGolsVencedor': parse_int_opt(cfg_rows[6]['D']) or 18,
        'vencedorSaldoGols': parse_int_opt(cfg_rows[7]['D']) or 15,
        'vencedorGolsPerdedor': parse_int_opt(cfg_rows[8]['D']) or 12,
        'soVencedor': parse_int_opt(cfg_rows[9]['D']) or 10,
        'erro': 0,
        'placarQueVale': 'com_prorrogacao',
        'minutosAposInicioParaBuscarPlacar': parse_int_opt(cfg_rows[5]['G']) or 120,
        'fusoHorario': cfg_rows[4]['G'].strip(),
        'regrasConfirmadas': True,
        'observacao': 'Regras oficiais importadas da aba Config da planilha de 2026.',
    }

    # 2. Painel
    painel = sheets['Painel']
    atualizado_em_iso = excel_serial_to_iso_sp(painel[1]['F'])
    atualizado_data = atualizado_em_iso[:10]

    painel_ranking_esperado: dict[str, int] = {}
    for r in range(5, 12):
        row = painel[r]
        painel_ranking_esperado[row['B'].strip()] = parse_int_opt(row['C']) or 0

    mes_cols = ['C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N']
    painel_mensais: list[dict[str, Any]] = []
    totais_gerais: dict[str, int] = {}
    mvps_rodada_painel: dict[str, int] = {}
    mvps_mes_contagem: dict[str, int] = {}
    for r in range(16, 23):
        row = painel[r]
        nome = row['A'].strip()
        jid = f'jog-{slugify(nome)}'
        meses = [parse_int_opt(row.get(col, '0')) or 0 for col in mes_cols]
        total_ano = parse_int_opt(row['B']) or 0
        mvp_r = parse_int_opt(row.get('O', '0')) or 0
        mvp_m = parse_int_opt(row.get('P', '0')) or 0
        totais_gerais[jid] = total_ano
        mvps_rodada_painel[jid] = mvp_r
        mvps_mes_contagem[jid] = mvp_m
        painel_mensais.append({
            'jogadorId': jid,
            'nome': nome,
            'meses': meses,
            'totalAcumulado': total_ano,
            'estimado': False,
        })

    mvps_mes_lista: list[dict[str, Any]] = []
    for idx, r in enumerate(range(27, 39), start=1):
        row = painel[r]
        nome_mvp = row['B'].strip()
        pontos_mvp = parse_int_opt(row['C']) or 0
        status_raw = row['D'].strip()
        mvps_mes_lista.append({
            'mes': idx,
            'mesAbrev': MESES_ABREV[idx - 1],
            'mesNome': MESES_COMPLETOS[idx - 1],
            'jogadorId': f'jog-{slugify(nome_mvp)}',
            'jogadorNome': nome_mvp,
            'pontos': pontos_mvp,
            'status': 'encerrado' if status_raw == 'Encerrado' else 'em_andamento',
        })

    # 3. Saldo 2026
    saldo_rows = sheets['Saldo 2026']
    saldo_hdr = saldo_rows[1]
    saldos_campeonatos: dict[str, dict[str, int]] = {}
    ajuste_mvps_jan_fev: dict[str, int] = {}
    for rnum in sorted(saldo_rows):
        if rnum <= 1:
            continue
        row = saldo_rows[rnum]
        nome = row.get('A', '').strip()
        if not nome or nome.startswith('Saldo dos') or nome.startswith('Campeonatos encerrados'):
            continue
        valores = {
            saldo_hdr[col].strip(): (parse_int_opt(row.get(col, '0')) or 0)
            for col in ('B', 'C', 'D', 'E', 'F', 'G', 'H')
            if col in saldo_hdr
        }
        if nome == 'MVPs da rodada jan-fev':
            ajuste_mvps_jan_fev = valores
        else:
            saldos_campeonatos[nome] = valores

    # 4. Campeonatos & Mural dos Campeões
    camp_rows = sheets['Campeonatos']
    camp_hdr = camp_rows[1]
    campeonatos_lista: list[dict[str, Any]] = []
    titulos_mural: list[dict[str, Any]] = []
    campeonatos_esperados: dict[str, dict[str, int]] = {}

    for ordem, rnum in enumerate(sorted(camp_rows), start=1):
        if rnum <= 1:
            continue
        row = camp_rows[rnum]
        nome = row.get('A', '').strip()
        if not nome:
            continue
        temporada_label = row.get('B', '').strip()
        status_raw = row.get('C', '').strip()
        status = 'encerrado' if status_raw == 'Encerrado' else 'ativo'
        pts_por_nome: dict[str, int] = {}
        pts_por_id: dict[str, int] = {}
        for col in ('D', 'E', 'F', 'G', 'H', 'I', 'J'):
            pl_nome = camp_hdr[col].strip()
            val = parse_int_opt(row.get(col, '0')) or 0
            pts_por_nome[pl_nome] = val
            pts_por_id[f'jog-{slugify(pl_nome)}'] = val
        campeonatos_esperados[nome] = pts_por_nome

        ordenados = sorted(pts_por_nome.items(), key=lambda x: (-x[1], x[0]))
        lider_nome = row.get('K', ordenados[0][0]).strip()
        pontos_lider = parse_int_opt(row.get('L')) or ordenados[0][1]
        vantagem_segundo = parse_int_opt(row.get('M'))
        if vantagem_segundo is None:
            vantagem_segundo = ordenados[0][1] - ordenados[1][1]

        camp_id = f'camp-{slugify(nome)}'
        campeonatos_lista.append({
            'id': camp_id,
            'nome': nome,
            'slug': slugify(nome),
            'temporadaLabel': temporada_label,
            'status': status,
            'ordem': ordem,
            'liderNome': lider_nome,
            'pontosLider': pontos_lider,
            'segundoNome': ordenados[1][0],
            'segundoPontos': ordenados[1][1],
            'terceiroNome': ordenados[2][0],
            'terceiroPontos': ordenados[2][1],
            'vantagemSegundo': vantagem_segundo,
            'pontosPorJogador': pts_por_id,
        })

        if status == 'encerrado':
            camp_pl = ordenados[0][0]
            vice_pl = ordenados[1][0]
            terc_pl = ordenados[2][0]
            titulos_mural.append({
                'id': f'tit-{slugify(nome)}',
                'campeonatoId': camp_id,
                'campeonatoNome': nome,
                'temporadaAno': 2026,
                'campeaoJogadorId': f'jog-{slugify(camp_pl)}',
                'campeaoNome': camp_pl,
                'campeaoPontos': ordenados[0][1],
                'viceJogadorId': f'jog-{slugify(vice_pl)}',
                'viceNome': vice_pl,
                'vicePontos': ordenados[1][1],
                'terceiroJogadorId': f'jog-{slugify(terc_pl)}',
                'terceiroNome': terc_pl,
                'terceiroPontos': ordenados[2][1],
            })

    # Validar Mural dos Campeões contra a aba Mural dos Campeões
    mural_rows = sheets['Mural dos Campeões']
    mural_map = {t['campeonatoNome']: t for t in titulos_mural}
    for rnum in range(5, 21):
        row = mural_rows.get(rnum, {})
        nome = row.get('A', '').strip()
        if not nome or row.get('F', '').strip() != 'Encerrado':
            continue
        t = mural_map.get(nome)
        if not t:
            raise SystemExit(f'ERRO Mural: campeonato encerrado "{nome}" ausente em Campeonatos.')
        if t['campeaoNome'] != row.get('B', '').strip() or t['campeaoPontos'] != (parse_int_opt(row.get('C')) or 0):
            raise SystemExit(f'ERRO Mural em "{nome}": planilha={row}, calculado={t}')

    # 5. Preferências
    pref_rows = sheets['Preferências']
    ligas_preferencias: list[dict[str, Any]] = []
    for rnum in sorted(pref_rows):
        if rnum < 4:
            continue
        row = pref_rows[rnum]
        liga = row.get('B', '').strip()
        api_id = parse_int_opt(row.get('D'))
        camp_bolao = row.get('E', '').strip()
        if not liga or api_id is None or not camp_bolao:
            continue
        vale_raw = row.get('H')
        vale_iso = excel_serial_to_date(vale_raw).isoformat() if vale_raw else None
        ligas_preferencias.append({
            'id': f'pref-{api_id}-{slugify(camp_bolao)}',
            'usar': row.get('A', '0').strip() == '1',
            'liga': liga,
            'pais': row.get('C', '').strip(),
            'apiLeagueId': api_id,
            'campeonatoBolao': camp_bolao,
            'prioridade': parse_int_opt(row.get('F')) or 2,
            'maxJogosDia': parse_int_opt(row.get('G')) or 5,
            'valeAPartirDe': vale_iso,
            'nomeNaApi': row.get('I', liga).strip(),
        })

    # 6. De-Para
    de_para_rows = sheets['De-Para']
    aliases_times: list[dict[str, Any]] = []
    for rnum in sorted(de_para_rows):
        if rnum < 2:
            continue
        row = de_para_rows[rnum]
        grupo = row.get('A', '').strip()
        api_nome = row.get('B', '').strip()
        if not grupo or not api_nome:
            continue
        aliases_times.append({
            'nomeGrupo': grupo,
            'nomeApi': api_nome,
            'obs': row.get('C', '').strip() or None,
        })

    # 7. Jogos (com deduplicação de api_fixture_id = 1603089)
    jogos_rows = sheets['Jogos']
    raw_jogos: list[dict[str, Any]] = []
    by_api_id: dict[int, list[dict[str, Any]]] = defaultdict(list)

    for rnum in sorted(jogos_rows):
        if rnum <= 1:
            continue
        row = jogos_rows[rnum]
        chave = row.get('A', '').strip()
        if not chave:
            continue
        data_date = excel_serial_to_date(row['B'])
        hora_str = row.get('C', '').strip() or '12:00'
        if re.match(r'^\d+\.\d+$', hora_str):
            frac = float(hora_str)
            mins = round(frac * 24 * 60)
            hora_str = f'{mins // 60:02d}:{mins % 60:02d}'
        campeonato_nome = row.get('D', '').strip()
        jogo_nome = row.get('E', '').strip()
        mandante, visitante = split_teams(jogo_nome, row.get('F'), row.get('G'))
        api_id = parse_api_fixture_id(row.get('H'))
        gols_m_api = parse_int_opt(row.get('I'))
        gols_v_api = parse_int_opt(row.get('J'))
        status_api = row.get('K', '').strip() or None
        gols_m_man = parse_int_opt(row.get('L'))
        gols_v_man = parse_int_opt(row.get('M'))
        gols_m_fin = parse_int_opt(row.get('N'))
        gols_v_fin = parse_int_opt(row.get('O'))
        situacao = row.get('P', '').strip()

        if gols_m_fin is not None and gols_v_fin is not None:
            status = 'encerrado'
        elif situacao in ('Encerrado', 'Excel', 'Manual') or status_api in ('FT', 'AET', 'PEN', 'Excel'):
            status = 'encerrado'
        else:
            status = 'agendado'

        data_iso = data_date.isoformat()
        data_hora_iso = f'{data_iso}T{hora_str}:00-03:00'
        semana_fim = calc_semana_fim(data_date).isoformat()
        mes_ref = data_date.replace(day=1).isoformat()

        item = {
            'rowNum': rnum,
            'chavePlanilha': chave,
            'dataIso': data_iso,
            'hora': hora_str,
            'dataHora': data_hora_iso,
            'fechaEm': data_hora_iso,
            'semanaFim': semana_fim,
            'mesReferencia': mes_ref,
            'campeonatoNome': campeonato_nome,
            'jogoNome': jogo_nome,
            'mandante': mandante,
            'mandanteSigla': make_sigla(mandante),
            'visitante': visitante,
            'visitanteSigla': make_sigla(visitante),
            'apiFixtureId': api_id,
            'statusApi': status_api,
            'golsMandanteApi': gols_m_api,
            'golsVisitanteApi': gols_v_api,
            'golsMandanteManual': gols_m_man,
            'golsVisitanteManual': gols_v_man,
            'golsMandante': gols_m_fin,
            'golsVisitante': gols_v_fin,
            'origemManual': gols_m_man is not None and gols_v_man is not None,
            'status': status,
            'situacaoPlanilha': situacao,
        }
        raw_jogos.append(item)
        if api_id is not None:
            by_api_id[api_id].append(item)

    key_to_canonical_chave: dict[str, str] = {}
    canonical_jogos: list[dict[str, Any]] = []
    skip_chaves: set[str] = set()

    for api_id, group in by_api_id.items():
        if len(group) > 1:
            # Mantém a última linha (ex.: "04/12/26 Al-Ahli x Al-Faisaly") e remapa as anteriores
            canon = group[-1]
            for other in group[:-1]:
                key_to_canonical_chave[other['chavePlanilha']] = canon['chavePlanilha']
                skip_chaves.add(other['chavePlanilha'])

    for item in raw_jogos:
        ch = item['chavePlanilha']
        if ch in skip_chaves:
            continue
        key_to_canonical_chave[ch] = ch
        item['id'] = stable_uuid('jogo', ch)
        canonical_jogos.append(item)

    jogos_by_chave = {j['chavePlanilha']: j for j in canonical_jogos}

    # 8. Palpites + validação estrita da fórmula
    palp_rows = sheets['Palpites']
    palpites_list: list[dict[str, Any]] = []
    seen_palp_keys: set[tuple[str, str]] = set()
    players_seen: set[str] = set()

    palpites_validados = 0
    divergencias_formula = 0
    soma_mensal_calc: dict[str, list[int]] = {nome: [0] * 12 for nome in JOGADORES_ATIVOS}
    soma_camp_calc: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    soma_semana_calc: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))

    for rnum in sorted(palp_rows):
        if rnum <= 1:
            continue
        row = palp_rows[rnum]
        chave_orig = row.get('A', '').strip()
        if not chave_orig:
            continue
        chave_canon = key_to_canonical_chave.get(chave_orig)
        if not chave_canon:
            print(
                f'AVISO Palpites R{rnum}: jogo "{chave_orig}" não encontrado em Jogos (ignorado, igual ao Painel).',
                file=sys.stderr,
            )
            continue
        jogo = jogos_by_chave[chave_canon]

        jogador_nome = row.get('B', '').strip()
        players_seen.add(jogador_nome)
        dedup_key = (jogo['id'], jogador_nome)
        if dedup_key in seen_palp_keys:
            raise SystemExit(f'ERRO Palpites R{rnum}: palpite duplicado após deduplicação em {dedup_key}')
        seen_palp_keys.add(dedup_key)

        p_m = parse_int_opt(row.get('C'))
        p_v = parse_int_opt(row.get('D'))
        fora_prazo = row.get('E', '0').strip() not in ('', '0', '0.0')
        pontos_manual = parse_int_opt(row.get('F'))
        obs = row.get('G', '').strip() or None
        pontos_calc_sheet = parse_int_opt(row.get('N'))
        pontos_final_sheet = parse_int_opt(row.get('O'))

        tipo_acerto: str | None = None
        pontos_final = pontos_final_sheet

        if p_m is not None and p_v is not None and jogo['golsMandante'] is not None and jogo['golsVisitante'] is not None:
            pts_calc, tipo_calc = calcular_pontuacao_oficial(
                p_m, p_v, jogo['golsMandante'], jogo['golsVisitante'], config_oficial
            )
            palpites_validados += 1
            if pontos_calc_sheet is not None and pts_calc != pontos_calc_sheet:
                divergencias_formula += 1
                print(
                    f'DIVERGÊNCIA R{rnum} {chave_canon} {jogador_nome}: '
                    f'palpite={p_m}x{p_v} real={jogo["golsMandante"]}x{jogo["golsVisitante"]} '
                    f'calc={pts_calc} planilha={pontos_calc_sheet}',
                    file=sys.stderr,
                )
            if pontos_manual is not None:
                pontos_final = pontos_manual
                tipo_acerto = 'erro' if fora_prazo else tipo_calc
            elif fora_prazo:
                pontos_final = 0
                tipo_acerto = 'erro'
            else:
                pontos_final = pts_calc
                tipo_acerto = tipo_calc
        elif pontos_manual is not None:
            pontos_final = pontos_manual

        mes_num = int(jogo['mesReferencia'][5:7])
        pts_eff = pontos_final or 0
        if jogador_nome in soma_mensal_calc:
            soma_mensal_calc[jogador_nome][mes_num - 1] += pts_eff
        soma_camp_calc[jogo['campeonatoNome']][jogador_nome] += pts_eff
        if jogador_nome in JOGADORES_ATIVOS:
            soma_semana_calc[jogo['semanaFim']][jogador_nome] += pts_eff

        palpites_list.append({
            'id': stable_uuid('palpite', f'{jogo["id"]}:{jogador_nome}'),
            'jogoId': jogo['id'],
            'chavePlanilha': chave_canon,
            'jogadorId': f'jog-{slugify(jogador_nome)}',
            'jogadorNome': jogador_nome,
            'golsMandante': p_m,
            'golsVisitante': p_v,
            'foraDoPrazo': fora_prazo,
            'pontosManual': pontos_manual,
            'obs': obs,
            'pontos': pontos_final,
            'tipoAcerto': tipo_acerto,
            'atualizadoEm': f'{jogo["dataIso"]}T12:00:00-03:00',
        })

    if divergencias_formula > 0:
        raise SystemExit(f'ABORTADO: {divergencias_formula} divergências na fórmula de pontuação!')

    # Validação 2: totais mensais e anuais do Painel
    for row_m in painel_mensais:
        nome = row_m['nome']
        if soma_mensal_calc[nome] != row_m['meses']:
            raise SystemExit(
                f'ABORTADO: divergência mensal para {nome}: calc={soma_mensal_calc[nome]} vs Painel={row_m["meses"]}'
            )
        if sum(soma_mensal_calc[nome]) != painel_ranking_esperado[nome]:
            raise SystemExit(
                f'ABORTADO: divergência total anual para {nome}: {sum(soma_mensal_calc[nome])} vs {painel_ranking_esperado[nome]}'
            )

    # Validação 3: Saldo 2026 + Palpites por Campeonato == Campeonatos
    for nome_camp, esperado in campeonatos_esperados.items():
        for pl in JOGADORES_ATIVOS:
            got = saldos_campeonatos.get(nome_camp, {}).get(pl, 0) + soma_camp_calc[nome_camp][pl]
            if got != esperado[pl]:
                raise SystemExit(
                    f'ABORTADO: divergência em Campeonato "{nome_camp}" / {pl}: calc={got} vs planilha={esperado[pl]}'
                )

    # Validação 4: MVPs da rodada (semanas encerradas >= 2026-03-07 até 2026-11-28 + ajuste jan-fev)
    mvp_rows = sheets['MVP Rodada']
    mvp_count_calc = {pl: ajuste_mvps_jan_fev.get(pl, 0) for pl in JOGADORES_ATIVOS}
    for rnum in sorted(mvp_rows):
        if rnum <= 1:
            continue
        row = mvp_rows[rnum]
        if 'A' not in row:
            continue
        if row.get('L', '').strip() != 'Encerrada':
            continue
        sem_date = excel_serial_to_date(row['A']).isoformat()
        pts_sem = {pl: soma_semana_calc[sem_date][pl] for pl in JOGADORES_ATIVOS}
        max_pts = max(pts_sem.values())
        if max_pts > 0:
            for pl, v in pts_sem.items():
                if v == max_pts:
                    mvp_count_calc[pl] += 1

    for pl in JOGADORES_ATIVOS:
        jid = f'jog-{slugify(pl)}'
        if mvp_count_calc[pl] != mvps_rodada_painel[jid]:
            raise SystemExit(
                f'ABORTADO: divergência MVP rodada para {pl}: calc={mvp_count_calc[pl]} vs Painel={mvps_rodada_painel[jid]}'
            )

    # Lista completa de jogadores (7 ativos + históricos como Allan, Lucas, Natã)
    historicos = sorted(p for p in players_seen if p not in JOGADORES_ATIVOS)
    todos_jogadores = [
        {
            'id': f'jog-{slugify(nome)}',
            'nome': nome,
            'papel': 'admin' if nome == 'Rodrigo' else 'jogador',
            'ativo': True,
        }
        for nome in ['Danilo', 'Leo', 'Rodrigo', 'Diego', 'Yuri', 'Paulo', 'Bryan']
    ] + [
        {
            'id': f'jog-{slugify(nome)}',
            'nome': nome,
            'papel': 'jogador',
            'ativo': False,
        }
        for nome in historicos
    ]

    # 15 jogos recentes com API ID (de 03/12 e 04/12) para o modo demonstração local do app
    jogos_recentes_api = [
        {
            'id': j['id'],
            'campeonatoId': f'camp-{slugify(j["campeonatoNome"])}',
            'campeonatoNome': j['campeonatoNome'],
            'rodadaNumero': 40,
            'rodadaNome': f'Semana {j["semanaFim"]}',
            'mandante': j['mandante'],
            'mandanteSigla': j['mandanteSigla'],
            'visitante': j['visitante'],
            'visitanteSigla': j['visitanteSigla'],
            'dataHora': j['dataHora'],
            'fechaEm': j['fechaEm'],
            'placarReal': (
                {'golsMandante': j['golsMandante'], 'golsVisitante': j['golsVisitante']}
                if j['golsMandante'] is not None and j['golsVisitante'] is not None
                else None
            ),
            'status': j['status'],
            'apiFixtureId': j['apiFixtureId'],
            'statusApi': j['statusApi'],
            'chavePlanilha': j['chavePlanilha'],
            'origemManual': j['origemManual'],
        }
        for j in canonical_jogos
        if j['apiFixtureId'] is not None
    ]
    recentes_ids = {j['id'] for j in jogos_recentes_api}
    palpites_recentes_api = [
        {
            'id': p['id'],
            'jogoId': p['jogoId'],
            'jogadorId': p['jogadorId'],
            'golsMandante': p['golsMandante'],
            'golsVisitante': p['golsVisitante'],
            'foraDoPrazo': p['foraDoPrazo'],
            'pontosManual': p['pontosManual'],
            'obs': p['obs'],
            'atualizadoEm': p['atualizadoEm'],
        }
        for p in palpites_list
        if p['jogoId'] in recentes_ids and p['golsMandante'] is not None and p['golsVisitante'] is not None
    ]

    resumo_importacao = {
        'atualizadoEm': atualizado_em_iso,
        'totalJogos': len(canonical_jogos),
        'totalPalpites': len(palpites_list),
        'jogosComApi': len(jogos_recentes_api),
        'palpitesValidados': palpites_validados,
        'divergencias': divergencias_formula,
        'totalLigasPreferencias': len(ligas_preferencias),
        'ligasAtivas': sum(1 for l in ligas_preferencias if l['usar']),
        'totalAliasesDePara': len(aliases_times),
    }

    if app_json_out:
        app_json_out.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            'bolao': {
                'id': 'bolao-do-hexa',
                'slug': 'bolao-do-hexa',
                'nome': 'Bolão do Hexa',
                'codigoConvite': 'HEXA2026',
                'plano': 'pro',
                'ativo': True,
            },
            'temporada': {
                'id': 'temp-2026',
                'bolaoId': 'bolao-do-hexa',
                'ano': 2026,
                'titulo': 'The Best 2026',
                'ativa': True,
                'atualizadoEm': atualizado_data,
                'atualizadoEmIso': atualizado_em_iso,
                'config': config_oficial,
            },
            'jogadores': todos_jogadores,
            'totaisGerais': totais_gerais,
            'mvpsRodada': mvps_rodada_painel,
            'mvpsMesContagem': mvps_mes_contagem,
            'pontosMensais': painel_mensais,
            'mvpsMes': mvps_mes_lista,
            'campeonatos': campeonatos_lista,
            'titulosMural': titulos_mural,
            'ligasPreferencias': ligas_preferencias,
            'aliasesTimes': aliases_times,
            'jogosRecentesApi': jogos_recentes_api,
            'palpitesRecentesApi': palpites_recentes_api,
            'resumoImportacao': resumo_importacao,
        }
        app_json_out.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

    if sql_out:
        sql_out.parent.mkdir(parents=True, exist_ok=True)
        write_sql_seed(
            sql_out=sql_out,
            temporada_id=stable_uuid('temporada', '2026'),
            atualizado_em_iso=atualizado_em_iso,
            config_oficial=config_oficial,
            todos_jogadores=todos_jogadores,
            campeonatos_lista=campeonatos_lista,
            canonical_jogos=canonical_jogos,
            palpites_list=palpites_list,
            saldos_campeonatos=saldos_campeonatos,
            ajuste_mvps_jan_fev=ajuste_mvps_jan_fev,
            titulos_mural=titulos_mural,
            mvps_mes_lista=mvps_mes_lista,
            ligas_preferencias=ligas_preferencias,
            aliases_times=aliases_times,
        )

    print(
        f'Importação validada com 0 divergências: '
        f'{len(canonical_jogos)} jogos ({len(jogos_recentes_api)} com API-Football), '
        f'{len(palpites_list)} palpites ({palpites_validados} recalculados), '
        f'{len(campeonatos_lista)} campeonatos, {len(titulos_mural)} títulos no mural.'
    )


def write_sql_seed(
    sql_out: Path,
    temporada_id: str,
    atualizado_em_iso: str,
    config_oficial: dict[str, Any],
    todos_jogadores: list[dict[str, Any]],
    campeonatos_lista: list[dict[str, Any]],
    canonical_jogos: list[dict[str, Any]],
    palpites_list: list[dict[str, Any]],
    saldos_campeonatos: dict[str, dict[str, int]],
    ajuste_mvps_jan_fev: dict[str, int],
    titulos_mural: list[dict[str, Any]],
    mvps_mes_lista: list[dict[str, Any]],
    ligas_preferencias: list[dict[str, Any]],
    aliases_times: list[dict[str, Any]],
) -> None:
    jogador_uuid = {j['nome']: stable_uuid('jogador', j['nome']) for j in todos_jogadores}
    dono_id = jogador_uuid.get('Rodrigo')

    lines: list[str] = [
        '-- Bolão do Hexa 2026 — Carga histórica completa da planilha',
        '-- Gerado por scripts/import-planilha.py',
        'BEGIN;',
        '',
        'INSERT INTO public.jogadores (id, nome, papel, ativo) VALUES',
    ]
    vals = [
        f"  ({sql_str(jogador_uuid[j['nome']])}, {sql_str(j['nome'])}, {sql_str(j['papel'])}, {sql_bool(j['ativo'])})"
        for j in todos_jogadores
    ]
    lines.append(',\n'.join(vals))
    lines.append('ON CONFLICT (nome) DO UPDATE SET papel = EXCLUDED.papel, ativo = EXCLUDED.ativo;')
    lines.append('')

    lines.extend([
        'INSERT INTO public.boloes (id, slug, nome, codigo_convite, plano, dono_jogador_id, ativo)',
        f"VALUES ({sql_str(BOLAO_HEXA_ID)}, 'bolao-do-hexa', 'Bolão do Hexa', 'HEXA2026', 'pro', {sql_str(dono_id)}, TRUE)",
        'ON CONFLICT (slug) DO UPDATE SET',
        '  nome = EXCLUDED.nome,',
        '  plano = EXCLUDED.plano,',
        '  dono_jogador_id = COALESCE(public.boloes.dono_jogador_id, EXCLUDED.dono_jogador_id),',
        '  ativo = EXCLUDED.ativo;',
        '',
        'INSERT INTO public.bolao_membros (bolao_id, jogador_id, papel, ativo) VALUES',
    ])
    membro_vals = [
        f"  ({sql_str(BOLAO_HEXA_ID)}, {sql_str(jogador_uuid[j['nome']])}, {sql_str(j['papel'])}, {sql_bool(j['ativo'])})"
        for j in todos_jogadores
    ]
    lines.append(',\n'.join(membro_vals))
    lines.append('ON CONFLICT (bolao_id, jogador_id) DO UPDATE SET papel = EXCLUDED.papel, ativo = EXCLUDED.ativo;')
    lines.append('')

    lines.extend([
        'INSERT INTO public.temporadas (id, bolao_id, ano, titulo, ativa, config_pontuacao, atualizado_em)',
        f"VALUES ({sql_str(temporada_id)}, {sql_str(BOLAO_HEXA_ID)}, 2026, 'The Best 2026', TRUE, {sql_str(json.dumps(config_oficial, ensure_ascii=False))}::jsonb, {sql_str(atualizado_em_iso)})",
        'ON CONFLICT (bolao_id, ano) DO UPDATE SET',
        '  titulo = EXCLUDED.titulo,',
        '  config_pontuacao = EXCLUDED.config_pontuacao,',
        '  atualizado_em = EXCLUDED.atualizado_em;',
        '',
    ])

    # Campeonatos (24 oficiais + históricos referenciados por Jogos + ligas de Preferências)
    camp_uuid: dict[str, str] = {}
    camp_rows_sql: list[str] = []
    seen_slugs: set[str] = set()

    for c in campeonatos_lista:
        slug = c['slug']
        seen_slugs.add(slug)
        cid = stable_uuid('campeonato', f'2026:{slug}')
        camp_uuid[c['nome']] = cid
        camp_rows_sql.append(
            f"  ({sql_str(cid)}, {sql_str(temporada_id)}, {sql_str(c['nome'])}, {sql_str(slug)}, 1.00, {sql_str(c['status'])}, {c['ordem']}, TRUE)"
        )

    extra_ordem = 100
    extra_names = sorted({j['campeonatoNome'] for j in canonical_jogos} | {l['campeonatoBolao'] for l in ligas_preferencias})
    for nome in extra_names:
        if nome in camp_uuid:
            continue
        slug = slugify(nome)
        if slug in seen_slugs:
            slug = f'{slug}-{extra_ordem}'
        seen_slugs.add(slug)
        cid = stable_uuid('campeonato', f'2026:{slug}')
        camp_uuid[nome] = cid
        eh_historico = nome.startswith('Histórico')
        st = 'encerrado' if eh_historico else 'ativo'
        exibir = not eh_historico
        camp_rows_sql.append(
            f"  ({sql_str(cid)}, {sql_str(temporada_id)}, {sql_str(nome)}, {sql_str(slug)}, 1.00, {sql_str(st)}, {extra_ordem}, {sql_bool(exibir)})"
        )
        extra_ordem += 1

    lines.append('INSERT INTO public.campeonatos (id, temporada_id, nome, slug, peso, status, ordem, exibir_ranking) VALUES')
    lines.append(',\n'.join(camp_rows_sql))
    lines.append('ON CONFLICT (temporada_id, slug) DO UPDATE SET nome = EXCLUDED.nome, status = EXCLUDED.status, ordem = EXCLUDED.ordem, exibir_ranking = EXCLUDED.exibir_ranking;')
    lines.append('')

    # Saldos base por campeonato (Saldo 2026)
    saldo_vals: list[str] = []
    for camp_nome, por_jog in saldos_campeonatos.items():
        if camp_nome not in camp_uuid:
            continue
        cid = camp_uuid[camp_nome]
        for pl_nome, pts in por_jog.items():
            saldo_vals.append(
                f"  ({sql_str(temporada_id)}, {sql_str(cid)}, {sql_str(jogador_uuid[pl_nome])}, {pts}, 'excel_2026')"
            )
    if saldo_vals:
        lines.append('INSERT INTO public.saldos_campeonatos (temporada_id, campeonato_id, jogador_id, pontos_base, origem) VALUES')
        lines.append(',\n'.join(saldo_vals))
        lines.append('ON CONFLICT (temporada_id, campeonato_id, jogador_id) DO UPDATE SET pontos_base = EXCLUDED.pontos_base;')
        lines.append('')

    # Ajuste MVPs jan-fev
    if ajuste_mvps_jan_fev:
        adj_vals = [
            f"  ({sql_str(temporada_id)}, {sql_str(jogador_uuid[pl_nome])}, {pts}, 'MVPs da rodada jan-fev (Saldo 2026)')"
            for pl_nome, pts in ajuste_mvps_jan_fev.items()
        ]
        lines.append('INSERT INTO public.saldos_mvps_ajuste (temporada_id, jogador_id, ajuste_mvps, obs) VALUES')
        lines.append(',\n'.join(adj_vals))
        lines.append('ON CONFLICT (temporada_id, jogador_id) DO UPDATE SET ajuste_mvps = EXCLUDED.ajuste_mvps;')
        lines.append('')

    # Mural dos Campeões (14 encerrados)
    if titulos_mural:
        mural_vals = [
            f"  ({sql_str(camp_uuid[t['campeonatoNome']])}, {sql_str(jogador_uuid[t['campeaoNome']])}, {t['campeaoPontos']}, {sql_str(jogador_uuid[t['viceNome']])}, {t['vicePontos']}, {sql_str(jogador_uuid[t['terceiroNome']])}, {t['terceiroPontos']})"
            for t in titulos_mural
        ]
        lines.append('INSERT INTO public.campeonatos_resultados (campeonato_id, campeao_jogador_id, campeao_pontos, vice_jogador_id, vice_pontos, terceiro_jogador_id, terceiro_pontos) VALUES')
        lines.append(',\n'.join(mural_vals))
        lines.append('ON CONFLICT (campeonato_id) DO UPDATE SET campeao_jogador_id = EXCLUDED.campeao_jogador_id, campeao_pontos = EXCLUDED.campeao_pontos, vice_jogador_id = EXCLUDED.vice_jogador_id, vice_pontos = EXCLUDED.vice_pontos, terceiro_jogador_id = EXCLUDED.terceiro_jogador_id, terceiro_pontos = EXCLUDED.terceiro_pontos;')
        lines.append('')

    # MVP do mês
    mvp_mes_vals = [
        f"  ({sql_str(temporada_id)}, {m['mes']}, {sql_str(jogador_uuid[m['jogadorNome']])}, {m['pontos']}, {sql_str(m['status'])})"
        for m in mvps_mes_lista
    ]
    lines.append('INSERT INTO public.mvp_meses (temporada_id, mes, jogador_id, pontos, status) VALUES')
    lines.append(',\n'.join(mvp_mes_vals))
    lines.append('ON CONFLICT (temporada_id, mes, jogador_id) DO UPDATE SET pontos = EXCLUDED.pontos, status = EXCLUDED.status;')
    lines.append('')

    # Preferências
    pref_vals = [
        f"  ({sql_str(temporada_id)}, {sql_bool(l['usar'])}, {sql_str(l['liga'])}, {sql_str(l['pais'])}, {l['apiLeagueId']}, {sql_str(l['campeonatoBolao'])}, {l['prioridade']}, {l['maxJogosDia']}, {sql_str(l['valeAPartirDe'])}, {sql_str(l['nomeNaApi'])})"
        for l in ligas_preferencias
    ]
    lines.append('INSERT INTO public.ligas_preferencias (temporada_id, usar, liga, pais, api_league_id, campeonato_bolao, prioridade, max_jogos_dia, vale_a_partir_de, nome_na_api) VALUES')
    lines.append(',\n'.join(pref_vals))
    lines.append('ON CONFLICT (temporada_id, api_league_id, campeonato_bolao) DO UPDATE SET usar = EXCLUDED.usar, prioridade = EXCLUDED.prioridade, max_jogos_dia = EXCLUDED.max_jogos_dia, vale_a_partir_de = EXCLUDED.vale_a_partir_de, nome_na_api = EXCLUDED.nome_na_api;')
    lines.append('')

    # De-Para
    dp_vals = [
        f"  ({sql_str(a['nomeGrupo'])}, {sql_str(a['nomeApi'])}, {sql_str(a['obs'])})"
        for a in aliases_times
    ]
    lines.append('INSERT INTO public.de_para_times (nome_grupo, nome_api, obs) VALUES')
    lines.append(',\n'.join(dp_vals))
    lines.append('ON CONFLICT (nome_grupo) DO UPDATE SET nome_api = EXCLUDED.nome_api, obs = EXCLUDED.obs;')
    lines.append('')

    # Jogos em lotes de 500
    batch_size = 500
    for i in range(0, len(canonical_jogos), batch_size):
        chunk = canonical_jogos[i:i + batch_size]
        lines.append(
            'INSERT INTO public.jogos (id, campeonato_id, chave_planilha, api_fixture_id, status_api, mandante, mandante_sigla, visitante, visitante_sigla, data_hora, fecha_em, semana_fim, mes_referencia, gols_mandante_api, gols_visitante_api, gols_mandante_manual, gols_visitante_manual, gols_mandante, gols_visitante, status) VALUES'
        )
        j_vals = []
        for j in chunk:
            cid = camp_uuid[j['campeonatoNome']]
            j_vals.append(
                f"  ({sql_str(j['id'])}, {sql_str(cid)}, {sql_str(j['chavePlanilha'])}, {sql_int(j['apiFixtureId'])}, {sql_str(j['statusApi'])}, {sql_str(j['mandante'])}, {sql_str(j['mandanteSigla'])}, {sql_str(j['visitante'])}, {sql_str(j['visitanteSigla'])}, {sql_str(j['dataHora'])}, {sql_str(j['fechaEm'])}, {sql_str(j['semanaFim'])}, {sql_str(j['mesReferencia'])}, {sql_int(j['golsMandanteApi'])}, {sql_int(j['golsVisitanteApi'])}, {sql_int(j['golsMandanteManual'])}, {sql_int(j['golsVisitanteManual'])}, {sql_int(j['golsMandante'])}, {sql_int(j['golsVisitante'])}, {sql_str(j['status'])})"
            )
        lines.append(',\n'.join(j_vals))
        lines.append('ON CONFLICT (chave_planilha) DO UPDATE SET api_fixture_id = EXCLUDED.api_fixture_id, status_api = EXCLUDED.status_api, gols_mandante_api = EXCLUDED.gols_mandante_api, gols_visitante_api = EXCLUDED.gols_visitante_api, gols_mandante_manual = EXCLUDED.gols_mandante_manual, gols_visitante_manual = EXCLUDED.gols_visitante_manual, gols_mandante = EXCLUDED.gols_mandante, gols_visitante = EXCLUDED.gols_visitante, status = EXCLUDED.status;')
        lines.append('')

    # Palpites em lotes de 500
    for i in range(0, len(palpites_list), batch_size):
        chunk = palpites_list[i:i + batch_size]
        lines.append(
            'INSERT INTO public.palpites (id, bolao_id, jogo_id, jogador_id, gols_mandante, gols_visitante, fora_do_prazo, pontos_manual, obs, pontos, tipo_acerto, atualizado_em) VALUES'
        )
        p_vals = [
            f"  ({sql_str(p['id'])}, {sql_str(BOLAO_HEXA_ID)}, {sql_str(p['jogoId'])}, {sql_str(jogador_uuid[p['jogadorNome']])}, {sql_int(p['golsMandante'])}, {sql_int(p['golsVisitante'])}, {sql_bool(p['foraDoPrazo'])}, {sql_int(p['pontosManual'])}, {sql_str(p['obs'])}, {sql_int(p['pontos'])}, {sql_str(p['tipoAcerto'])}, {sql_str(p['atualizadoEm'])})"
            for p in chunk
        ]
        lines.append(',\n'.join(p_vals))
        lines.append('ON CONFLICT (bolao_id, jogo_id, jogador_id) DO UPDATE SET gols_mandante = EXCLUDED.gols_mandante, gols_visitante = EXCLUDED.gols_visitante, fora_do_prazo = EXCLUDED.fora_do_prazo, pontos_manual = EXCLUDED.pontos_manual, obs = EXCLUDED.obs, pontos = EXCLUDED.pontos, tipo_acerto = EXCLUDED.tipo_acerto;')
        lines.append('')

    lines.append('COMMIT;')
    sql_out.write_text('\n'.join(lines) + '\n', encoding='utf-8')


def main() -> None:
    parser = argparse.ArgumentParser(description='Importador oficial da planilha Bolão do Hexa 2026')
    parser.add_argument('xlsx', type=Path, help='Caminho para o arquivo .xlsx da planilha')
    parser.add_argument('--app-json', type=Path, default=None, help='Saída JSON compacta para o app')
    parser.add_argument('--sql-out', type=Path, default=None, help='Saída SQL idempotente para o Supabase')
    args = parser.parse_args()

    if not args.xlsx.exists():
        raise SystemExit(f'Arquivo não encontrado: {args.xlsx}')

    importar(args.xlsx, args.app_json, args.sql_out)


if __name__ == '__main__':
    main()
