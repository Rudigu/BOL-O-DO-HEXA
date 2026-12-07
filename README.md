# Bolão do Hexa

Identidade visual do bolão entre amigos: troféu com seis estrelas, preto "noite" e ouro.
Por enquanto vale para as planilhas; depois, para o app Android.

- Guia da marca: https://claude.ai/artifact/F5bqH5d2NRsRGLt7NvVwTi (o código-fonte está em `brand/guia/index.html`)
- Planilhas: [2026](https://docs.google.com/spreadsheets/d/16IO9NayyXh3TwrAWBPNBkpclwcT33xPdZ4QqddVKLg4/edit) e [2027](https://docs.google.com/spreadsheets/d/1NIjvYp1zRRkEDp47TdfxYQDg4ZDEALH9vDlIYANbbM0/edit), ambas já com o tema escuro

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `brand/logo/` | Logo horizontal e vertical e o símbolo, em 5 variações (escuro, claro, ouro, branco, preto); o monograma H6; o ícone do app |
| `brand/logo/png/` | Todos os logos em PNG com fundo transparente, em 512 e 1024 px |
| `brand/android/` | Ícone adaptativo, `colors.xml`, `themes.xml` (Material 3), `Color.kt` e `Type.kt` (Compose) |
| `brand/tokens.json` | Cores, fontes, tamanhos, raios e espaçamentos |
| `brand/fontes/` | Bebas Neue (licença OFL); a Inter está no Google Fonts |
| `brand/ferramentas/` | Scripts que geram os logos, os PNGs e o guia |

## Paleta

| Nome | Hex | Uso |
|---|---|---|
| Noite | `#0B0D0C` | Fundo |
| Superfície | `#15181A` / `#1E2225` | Cartões, linhas alternadas, cabeçalhos |
| Ouro | `#D4A537` | Cor da marca |
| Ouro claro | `#F2CC6B` | Destaques, células de digitar |
| Ouro escuro | `#8A6A1F` | Bordas; ouro sobre fundo claro |
| Verde campo | `#1FA35B` | Acerto, em andamento |
| Vermelho | `#E5484D` | Erro |
| Texto | `#F4F1E8` / `#A7A29A` | Texto principal / secundário |

Fontes: **Bebas Neue** em títulos e placares, **Inter** no resto.

## Como regenerar

```bash
pip install fonttools
python3 brand/ferramentas/gerar_logos.py   # SVGs (texto convertido em curvas)
node brand/ferramentas/exportar_png.js     # PNGs (requer playwright)
python3 brand/ferramentas/gerar_guia.py    # brand/guia/index.html
```

## Placares automáticos (ESPN)

O Apps Script não consegue ler a ESPN (ela bloqueia o IP do Google), então um robô do GitHub faz a coleta:

- `.github/workflows/placares.yml` roda a cada 30 min, executa `automacao/placares/coletar_espn.mjs` e publica `placares.json` na branch `dados-placares` (só quando algo mudou).
- `automacao/placares/apps-script-relay.gs` é o trecho que se cola no `Código.gs` da planilha: lê esse arquivo e entrega os jogos no formato da API-Football.
- A fonte é uma API **não oficial** da ESPN; ela pode mudar ou bloquear o GitHub sem aviso. Se o fluxo ficar vermelho, é isso.
- Para incluir outra liga, acrescente o código dela em `LIGAS` no `coletar_espn.mjs`.
