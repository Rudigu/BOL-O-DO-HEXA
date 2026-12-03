"""Monta brand/guia/index.html a partir de guia_modelo.html, embutindo os SVGs de brand/logo.

Uso:  python3 brand/ferramentas/gerar_guia.py   (depois de gerar_logos.py)
"""
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
LOGO = RAIZ / "logo"


def svg_inline(nome, estilo=""):
    s = (LOGO / f"{nome}.svg").read_text()
    s = re.sub(r"<title>.*?</title>\s*", "", s)
    s = re.sub(r' width="[\d.]+" height="[\d.]+"', "", s, count=1)
    if estilo:
        s = s.replace("<svg ", f'<svg style="{estilo}" ', 1)
    return s.strip()


ESPECIAIS = {
    "logo-horizontal-escuro-sembg": lambda: re.sub(r'<rect width="[\d.]+" height="[\d.]+" fill="#0B0D0C"/>\s*', "", svg_inline("logo-horizontal-escuro"), count=1),
    "simbolo-escuro-mini": lambda: svg_inline("simbolo-mono-ouro"),
    "simbolo-escuro-stretch": lambda: svg_inline("simbolo-escuro", "width:120px;height:110px;transform:scaleX(1.6)"),
    "simbolo-escuro-hue": lambda: svg_inline("simbolo-escuro", "width:110px;height:110px;filter:hue-rotate(170deg) saturate(1.6)"),
    "simbolo-escuro-rot": lambda: svg_inline("simbolo-escuro", "width:110px;height:110px;transform:rotate(-18deg)"),
    "simbolo-mono-preto-small": lambda: svg_inline("simbolo-mono-preto", "width:110px;height:110px"),
}


def montar():
    modelo = (Path(__file__).parent / "guia_modelo.html").read_text()

    def troca(m):
        chave = m.group(1)
        return ESPECIAIS[chave]() if chave in ESPECIAIS else svg_inline(chave)

    html = re.sub(r"\{\{([a-z0-9-]+)\}\}", troca, modelo)
    destino = RAIZ / "guia" / "index.html"
    destino.parent.mkdir(exist_ok=True)
    destino.write_text(html)
    print("Guia gerado em", destino, f"({len(html) // 1024} KB)")


if __name__ == "__main__":
    montar()
