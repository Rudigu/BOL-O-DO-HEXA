import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const targetDir = resolve(rootDir, 'apps/web/public/brand');

const assets = [
  ['brand/fontes/BebasNeue-Regular.ttf', 'BebasNeue-Regular.ttf'],
  ['brand/logo/simbolo-escuro.svg', 'simbolo-escuro.svg'],
  ['brand/logo/simbolo-claro.svg', 'simbolo-claro.svg'],
  ['brand/logo/logo-horizontal-escuro.svg', 'logo-horizontal-escuro.svg'],
  ['brand/logo/logo-horizontal-claro.svg', 'logo-horizontal-claro.svg'],
  ['brand/logo/monograma-h6.svg', 'monograma-h6.svg'],
  ['brand/logo/icone-app.svg', 'icone-app.svg'],
  ['brand/logo/png/icone-app-512.png', 'icone-app-512.png'],
  ['brand/logo/png/icone-app-1024.png', 'icone-app-1024.png'],
];

mkdirSync(targetDir, { recursive: true });

for (const [fromRel, toName] of assets) {
  const src = resolve(rootDir, fromRel);
  const dest = resolve(targetDir, toName);
  copyFileSync(src, dest);
}

console.log(`Sincronizados ${assets.length} arquivos de marca em apps/web/public/brand/`);
