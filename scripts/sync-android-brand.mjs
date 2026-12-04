import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const androidResDir = resolve(rootDir, 'apps/web/android/app/src/main/res');

if (!existsSync(androidResDir)) {
  throw new Error(
    'Projeto Android não encontrado em apps/web/android/. Execute `pnpm --filter @bolao/web exec cap add android` primeiro.',
  );
}

const valuesDir = resolve(androidResDir, 'values');
const drawableDir = resolve(androidResDir, 'drawable');
mkdirSync(valuesDir, { recursive: true });
mkdirSync(drawableDir, { recursive: true });

// 1. Copia brand/android/colors.xml para values/hexa_colors.xml sem duplicar ic_launcher_background
const brandColorsXml = readFileSync(resolve(rootDir, 'brand/android/colors.xml'), 'utf8');
const hexaColorsFiltered = brandColorsXml
  .split('\n')
  .filter((line) => !line.includes('name="ic_launcher_background"'))
  .join('\n');
writeFileSync(resolve(valuesDir, 'hexa_colors.xml'), hexaColorsFiltered, 'utf8');

// 2. Define fundo #0B0D0C para o ícone adaptativo no values/ic_launcher_background.xml do Capacitor
const icBgXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FF0B0D0C</color>
</resources>
`;
writeFileSync(resolve(valuesDir, 'ic_launcher_background.xml'), icBgXml, 'utf8');

// 3. Copia ícone oficial (512 px) para os mipmaps e para o drawable de splash
const icone512 = resolve(rootDir, 'brand/logo/png/icone-app-512.png');
const densities = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];
for (const density of densities) {
  const dir = resolve(androidResDir, density);
  if (!existsSync(dir)) continue;
  copyFileSync(icone512, resolve(dir, 'ic_launcher.png'));
  copyFileSync(icone512, resolve(dir, 'ic_launcher_round.png'));
  copyFileSync(icone512, resolve(dir, 'ic_launcher_foreground.png'));
}

copyFileSync(icone512, resolve(drawableDir, 'splash.png'));

// 4. Splash escura (fundo Noite + ícone centralizado) independente de orientação
const hexaSplashXml = `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:drawable="@color/hexa_noite" />
    <item>
        <bitmap
            android:gravity="center"
            android:src="@drawable/splash" />
    </item>
</layer-list>
`;
writeFileSync(resolve(drawableDir, 'hexa_splash.xml'), hexaSplashXml, 'utf8');

// 5. Atualiza styles.xml com fundo Noite, status bar e navigation bar escuras
const stylesXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>

    <!-- Base application theme. -->
    <style name="AppTheme" parent="Theme.AppCompat.Light.DarkActionBar">
        <item name="colorPrimary">@color/colorPrimary</item>
        <item name="colorPrimaryDark">@color/colorPrimaryDark</item>
        <item name="colorAccent">@color/colorAccent</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
        <item name="android:windowBackground">@color/hexa_noite</item>
        <item name="android:statusBarColor">@color/hexa_noite</item>
        <item name="android:navigationBarColor">@color/hexa_noite</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/hexa_splash</item>
        <item name="android:statusBarColor">@color/hexa_noite</item>
        <item name="android:navigationBarColor">@color/hexa_noite</item>
    </style>
</resources>
`;
writeFileSync(resolve(valuesDir, 'styles.xml'), stylesXml, 'utf8');

// 6. Confere strings.xml
const stringsXml = readFileSync(resolve(valuesDir, 'strings.xml'), 'utf8');
if (!stringsXml.includes('Bolão do Hexa')) {
  throw new Error('apps/web/android/app/src/main/res/values/strings.xml não contém "Bolão do Hexa".');
}

console.log('Tema escuro Noite, ícones e splash do Bolão do Hexa aplicados em apps/web/android/.');
