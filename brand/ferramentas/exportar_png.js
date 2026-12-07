// Exporta os SVGs de brand/logo para PNG (512 e 1024 px de largura).
// Uso: node brand/ferramentas/exportar_png.js   (requer o pacote "playwright")
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const dir = path.resolve(__dirname, '..', 'logo');
  const out = path.join(dir, 'png');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.svg'))) {
    const svg = fs.readFileSync(path.join(dir, f), 'utf8');
    const [, w, h] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).map(Number);
    for (const largura of [512, 1024]) {
      const altura = Math.round((h / w) * largura);
      await page.setViewportSize({ width: largura, height: altura });
      await page.setContent(
        `<html><body style="margin:0;background:transparent">` +
          svg.replace(/width="[\d.]+" height="[\d.]+"/, `width="${largura}" height="${altura}"`) +
          `</body></html>`
      );
      await page.screenshot({
        path: path.join(out, f.replace('.svg', `-${largura}.png`)),
        omitBackground: true,
        clip: { x: 0, y: 0, width: largura, height: altura },
      });
    }
  }
  await browser.close();
  console.log('PNGs gerados em', out);
})();
