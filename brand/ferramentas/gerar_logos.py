"""Gera os SVGs da marca Bolão do Hexa.

Uso:  python3 brand/ferramentas/gerar_logos.py
Requer: fonttools (pip install fonttools)

O texto do logotipo é convertido em curvas a partir de brand/fontes/BebasNeue-Regular.ttf,
então os SVGs gerados não dependem de fonte instalada.
"""
import math
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

RAIZ = Path(__file__).resolve().parents[1]
FONTE = TTFont(RAIZ / "fontes" / "BebasNeue-Regular.ttf")
GLYPHS = FONTE.getGlyphSet()
CMAP = FONTE.getBestCmap()
UPM = FONTE["head"].unitsPerEm
HMTX = FONTE["hmtx"]
CAP = FONTE["OS/2"].sCapHeight  # 700

# Paleta
NOITE = "#0B0D0C"
OURO = "#D4A537"
OURO_CL = "#F2CC6B"
OURO_ESC = "#8A6A1F"
TEXTO = "#F4F1E8"


def texto_em_curvas(texto, x, y_base, altura_cap, espaco=0.0):
    """Devolve (path_d, largura) do texto com a linha de base em y_base.
    altura_cap = altura das maiúsculas em px; espaco = tracking em fração da altura."""
    esc = altura_cap / CAP
    pen = SVGPathPen(GLYPHS)
    cx = 0.0
    for i, ch in enumerate(texto):
        nome = CMAP[ord(ch)]
        tp = TransformPen(pen, (esc, 0, 0, -esc, x + cx, y_base))
        GLYPHS[nome].draw(tp)
        cx += HMTX[nome][0] * esc
        if i < len(texto) - 1:
            cx += espaco * altura_cap
    return pen.getCommands(), cx


def estrela(cx, cy, r, rot=0.0):
    pts = []
    for i in range(10):
        ang = math.radians(rot - 90 + i * 36)
        rr = r if i % 2 == 0 else r * 0.42
        pts.append(f"{cx + rr * math.cos(ang):.1f},{cy + rr * math.sin(ang):.1f}")
    return "M" + " L".join(pts) + " Z"


def simbolo(cor_taca, cor_estrelas, cor_brilho=None, cor_fundo_recorte=None):
    """Taça + arco de 6 estrelas, em caixa 512x512. Devolve o conteúdo do <g>."""
    partes = []
    # Arco de 6 estrelas (o hexa)
    cx, cy, r = 256, 340, 255
    for ang in [-45, -27, -9, 9, 27, 45]:
        a = math.radians(ang)
        x = cx + r * math.sin(a)
        y = cy - r * math.cos(a)
        partes.append(f'<path d="{estrela(x, y, 25, ang)}" fill="{cor_estrelas}"/>')
    # Alças
    alca = ('M176 178 H134 C121 178 114 187 115 200 C118 238 142 266 184 276'
            ' M336 178 H378 C391 178 398 187 397 200 C394 238 370 266 328 276')
    partes.append(f'<path d="{alca}" fill="none" stroke="{cor_taca}" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>')
    # Bojo da taça
    bojo = 'M164 150 H348 V214 C348 280 308 326 256 334 C204 326 164 280 164 214 Z'
    partes.append(f'<path d="{bojo}" fill="{cor_taca}"/>')
    # Brilho lateral (volume)
    if cor_brilho:
        partes.append(f'<path d="M188 168 H206 V214 C206 254 222 284 246 304 C214 296 188 262 188 220 Z" fill="{cor_brilho}"/>')
    # Haste e base
    partes.append(f'<path d="M240 330 H272 L280 372 H232 Z" fill="{cor_taca}"/>')
    partes.append(f'<rect x="200" y="372" width="112" height="20" rx="4" fill="{cor_taca}"/>')
    partes.append(f'<rect x="178" y="398" width="156" height="34" rx="6" fill="{cor_taca}"/>')
    # Friso no pedestal
    if cor_fundo_recorte:
        partes.append(f'<rect x="196" y="412" width="120" height="6" rx="3" fill="{cor_fundo_recorte}"/>')
    return "\n    ".join(partes)


def svg(w, h, corpo, fundo=None, titulo="Bolão do Hexa"):
    bg = f'<rect width="{w}" height="{h}" fill="{fundo}"/>\n  ' if fundo else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="{titulo}">\n'
            f'  <title>{titulo}</title>\n  {bg}{corpo}\n</svg>\n')


def gerar():
    out = RAIZ / "logo"
    out.mkdir(exist_ok=True)

    variantes = {
        # nome: (fundo, taça, estrelas, brilho, recorte, texto principal, texto apoio)
        "escuro": (NOITE, OURO, OURO_CL, OURO_CL, NOITE, TEXTO, OURO),
        "claro": (None, OURO_ESC, OURO, OURO, "#FFFFFF", NOITE, OURO_ESC),
        "mono-ouro": (None, OURO, OURO, None, None, OURO, OURO),
        "mono-branco": (None, "#FFFFFF", "#FFFFFF", None, None, "#FFFFFF", "#FFFFFF"),
        "mono-preto": (None, NOITE, NOITE, None, None, NOITE, NOITE),
    }

    for nome, (fundo, taca, estrelas, brilho, recorte, t1, t2) in variantes.items():
        g = simbolo(taca, estrelas, brilho, recorte)

        # Símbolo isolado
        (out / f"simbolo-{nome}.svg").write_text(
            svg(512, 512, f'<g>\n    {g}\n  </g>', fundo, "Bolão do Hexa — símbolo"))

        # Horizontal: símbolo à esquerda, "BOLÃO DO" sobre "HEXA"
        d1, w1 = texto_em_curvas("BOLÃO DO", 0, 0, 64, 0.06)
        d2, w2 = texto_em_curvas("HEXA", 0, 0, 150, 0.03)
        larg_txt = max(w1, w2)
        W, H = 300 + 40 + larg_txt + 40, 300
        x0 = 330
        corpo = (f'<g transform="translate(-6 -6) scale(0.6)">\n    {g}\n  </g>\n'
                 f'  <path transform="translate({x0} 104)" d="{d1}" fill="{t2}"/>\n'
                 f'  <path transform="translate({x0} 268)" d="{d2}" fill="{t1}"/>')
        (out / f"logo-horizontal-{nome}.svg").write_text(
            svg(round(W), H, corpo, fundo))

        # Vertical: símbolo em cima, texto embaixo centralizado
        d1, w1 = texto_em_curvas("BOLÃO DO", 0, 0, 52, 0.08)
        d2, w2 = texto_em_curvas("HEXA", 0, 0, 132, 0.04)
        W, H = 560, 640
        corpo = (f'<g transform="translate(76 0) scale(0.8)">\n    {g}\n  </g>\n'
                 f'  <path transform="translate({(W - w1) / 2:.1f} 432)" d="{d1}" fill="{t2}"/>\n'
                 f'  <path transform="translate({(W - w2) / 2:.1f} 590)" d="{d2}" fill="{t1}"/>')
        (out / f"logo-vertical-{nome}.svg").write_text(svg(W, H, corpo, fundo))

    # Monograma H6 (avatar / favicon pequeno)
    dh, wh = texto_em_curvas("H6", 0, 0, 260, 0.02)
    corpo = (f'<rect width="512" height="512" rx="112" fill="{NOITE}"/>\n'
             f'  <rect x="20" y="20" width="472" height="472" rx="96" fill="none" stroke="{OURO_ESC}" stroke-width="8"/>\n'
             f'  <path transform="translate({(512 - wh) / 2:.1f} 386)" d="{dh}" fill="{OURO}"/>')
    (out / "monograma-h6.svg").write_text(svg(512, 512, corpo, None, "Bolão do Hexa — monograma H6"))

    # Ícone Android adaptativo: camada da frente (108dp => 432 unidades, zona segura 66dp = 264)
    g = simbolo(OURO, OURO_CL, OURO_CL, NOITE)
    fg = f'<g transform="translate(78 83) scale(0.539)">\n    {g}\n  </g>'
    (RAIZ / "android" / "ic_launcher_foreground.svg").write_text(
        svg(432, 432, fg, None, "Bolão do Hexa — ícone (frente)"))
    # Ícone completo para pré-visualização / Play Store
    full = f'<rect width="512" height="512" fill="{NOITE}"/>\n  <g transform="translate(64 70) scale(0.75)">\n    {g}\n  </g>'
    (out / "icone-app.svg").write_text(svg(512, 512, full, None, "Bolão do Hexa — ícone do app"))

    print("SVGs gerados em", out)


if __name__ == "__main__":
    gerar()
