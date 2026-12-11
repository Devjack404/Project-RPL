// Membangkitkan token warna M3 dari satu warna seed (#6750A4, ungu baseline M3 sesuai desain Pen.dev) memakai
// @material/material-color-utilities (pustaka yang sama dengan Material Theme Builder).
// Jalankan: npm run tokens  →  menulis theme/m3-colors.json (dibaca tailwind.config.js)
import { writeFileSync, mkdirSync } from 'node:fs';
import {
  argbFromHex, hexFromArgb, Hct, SchemeTonalSpot, MaterialDynamicColors,
  TonalPalette, Blend, DynamicScheme,
} from '@material/material-color-utilities';

const SEED = '#6750A4';
// Warna kustom (fitur "Custom colors" di Theme Builder), diharmonikan ke seed.
// chroma: kekuatan warna palet. Sengaja rendah agar warna status kalem dan tidak bersaing dengan
// primary (paket 1 tinjauan M3). Kuning tetap terbaca kuning untuk pita offline (G1 5.2),
// mendekati warning-container desain Pen.dev (#FFE7B8). harmonize: false untuk kuning karena
// diharmonikan ke seed ungu ia bergeser jadi jingga (sama dengan sakelar "Harmonize" Theme Builder).
const CUSTOM = {
  success: { hex: '#1B873F', chroma: 20, harmonize: true },
  warning: { hex: '#E0A100', chroma: 30, harmonize: false },
};

// Skema "Tonal Spot" (bawaan M3) untuk secondary/tertiary/neutral, tetapi palet primary
// memakai chroma asli seed supaya primary tetap ungu #6750A4 (seperti skema baseline
// Theme Builder), bukan ungu pucat hasil Tonal Spot murni.
const source = Hct.fromInt(argbFromHex(SEED));
const base = new SchemeTonalSpot(source, false, 0);
const scheme = new DynamicScheme({
  sourceColorArgb: source.toInt(),
  variant: base.variant,
  contrastLevel: 0,
  isDark: false,
  primaryPalette: TonalPalette.fromHueAndChroma(source.hue, source.chroma),
  secondaryPalette: base.secondaryPalette,
  tertiaryPalette: base.tertiaryPalette,
  neutralPalette: base.neutralPalette,
  neutralVariantPalette: base.neutralVariantPalette,
});

const roles = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
  'secondary', 'onSecondary', 'secondaryContainer', 'onSecondaryContainer',
  'tertiary', 'onTertiary', 'tertiaryContainer', 'onTertiaryContainer',
  'error', 'onError', 'errorContainer', 'onErrorContainer',
  'surface', 'onSurface', 'onSurfaceVariant', 'surfaceDim', 'surfaceBright',
  'surfaceContainerLowest', 'surfaceContainerLow', 'surfaceContainer',
  'surfaceContainerHigh', 'surfaceContainerHighest',
  'outline', 'outlineVariant', 'inverseSurface', 'inverseOnSurface', 'inversePrimary',
  'scrim', 'shadow',
];
const kebab = (s) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
const out = {};
for (const r of roles) out[kebab(r)] = hexFromArgb(MaterialDynamicColors[r].getArgb(scheme));

// Custom color: resep lama Theme Builder (tone 40 / 100 / 90 / 10), hue diharmonikan ke seed bila diminta.
for (const [name, { hex, chroma, harmonize }] of Object.entries(CUSTOM)) {
  const argb = harmonize ? Blend.harmonize(argbFromHex(hex), argbFromHex(SEED)) : argbFromHex(hex);
  const hct = Hct.fromInt(argb);
  const pal = TonalPalette.fromHueAndChroma(hct.hue, chroma);
  out[name] = hexFromArgb(pal.tone(40));
  out[`on-${name}`] = hexFromArgb(pal.tone(100));
  out[`${name}-container`] = hexFromArgb(pal.tone(90));
  out[`on-${name}-container`] = hexFromArgb(pal.tone(10));
}

mkdirSync(new URL('../theme/', import.meta.url), { recursive: true });
writeFileSync(new URL('../theme/m3-colors.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log(out);
