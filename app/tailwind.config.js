/** Token Material Design 3 untuk DayaMuda.
 *  Warna dibangkitkan dari seed #6750A4 (ungu baseline M3, desain Pen.dev) oleh scripts/generate-tokens.mjs (npm run tokens).
 *  Jangan menulis hex langsung di view: selalu pakai peran warna (bg-primary, text-on-surface, ...).
 *  @type {import('tailwindcss').Config} */
const colors = require('./theme/m3-colors.json');

module.exports = {
  content: ['./views/**/*.ejs', './public/js/**/*.js', './lib/**/*.js'],
  // Kelas varian yang disusun dinamis di partial (mis. 'btn-' + variant) tidak terdeteksi pemindai.
  safelist: [{ pattern: /^(btn|banner|field-surface|seg)-/ }],
  theme: {
    // Window size class M3: compact < 600, medium 600–839, expanded ≥ 840.
    screens: { medium: '600px', expanded: '840px', large: '1200px' },
    // Skala bentuk M3 (hanya 7 langkah ini; nilai lain dilarang).
    borderRadius: {
      none: '0', xs: '4px', sm: '8px', md: '12px', lg: '16px', xl: '28px', full: '9999px',
    },
    extend: {
      colors: { ...colors, transparent: 'transparent', current: 'currentColor' },
      fontFamily: {
        // Google Sans Flex disimpan sendiri (public/fonts, ~50 KB, ikut cache SW); Roboto bawaan Android sebagai cadangan.
        sans: ['"Google Sans Flex"', 'Roboto', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        mono: ['"Roboto Mono"', 'ui-monospace', '"DejaVu Sans Mono"', 'monospace'],
      },
      // Skala tipografi M3 (type scale). Pakai hanya kelas ini untuk ukuran teks.
      fontSize: {
        'display-l': ['57px', { lineHeight: '64px', letterSpacing: '-0.25px', fontWeight: '400' }],
        'display-m': ['45px', { lineHeight: '52px', letterSpacing: '0', fontWeight: '400' }],
        'display-s': ['36px', { lineHeight: '44px', letterSpacing: '0', fontWeight: '400' }],
        'headline-l': ['32px', { lineHeight: '40px', letterSpacing: '0', fontWeight: '400' }],
        'headline-m': ['28px', { lineHeight: '36px', letterSpacing: '0', fontWeight: '400' }],
        'headline-s': ['24px', { lineHeight: '32px', letterSpacing: '0', fontWeight: '400' }],
        'title-l': ['22px', { lineHeight: '28px', letterSpacing: '0', fontWeight: '400' }],
        'title-m': ['16px', { lineHeight: '24px', letterSpacing: '0.15px', fontWeight: '500' }],
        'title-s': ['14px', { lineHeight: '20px', letterSpacing: '0.1px', fontWeight: '500' }],
        'body-l': ['16px', { lineHeight: '24px', letterSpacing: '0.5px', fontWeight: '400' }],
        'body-m': ['14px', { lineHeight: '20px', letterSpacing: '0.25px', fontWeight: '400' }],
        'body-s': ['12px', { lineHeight: '16px', letterSpacing: '0.4px', fontWeight: '400' }],
        'label-l': ['14px', { lineHeight: '20px', letterSpacing: '0.1px', fontWeight: '500' }],
        'label-m': ['12px', { lineHeight: '16px', letterSpacing: '0.5px', fontWeight: '500' }],
        'label-s': ['11px', { lineHeight: '16px', letterSpacing: '0.5px', fontWeight: '500' }],
      },
      // Elevasi M3 level 1–3 (utamakan warna surface-container; bayangan seperlunya).
      boxShadow: {
        'elev-1': '0 1px 2px rgb(0 0 0 / .3), 0 1px 3px 1px rgb(0 0 0 / .15)',
        'elev-2': '0 1px 2px rgb(0 0 0 / .3), 0 2px 6px 2px rgb(0 0 0 / .15)',
        'elev-3': '0 1px 3px rgb(0 0 0 / .3), 0 4px 8px 3px rgb(0 0 0 / .15)',
      },
      // Target sentuh minimal 48 × 48 (REQ-N03).
      minHeight: { touch: '48px', 'touch-lg': '56px' },
      minWidth: { touch: '48px' },
      // Motion M3 (easing & durasi). Dipakai juga oleh public/js/m3.js.
      transitionTimingFunction: {
        standard: 'cubic-bezier(0.2, 0, 0, 1)',
        'standard-decel': 'cubic-bezier(0, 0, 0, 1)',
        'standard-accel': 'cubic-bezier(0.3, 0, 1, 1)',
        emphasized: 'cubic-bezier(0.2, 0, 0, 1)',
        'emphasized-decel': 'cubic-bezier(0.05, 0.7, 0.1, 1)',
        'emphasized-accel': 'cubic-bezier(0.3, 0, 0.8, 0.15)',
      },
      transitionDuration: {
        'short-2': '100ms', 'short-4': '200ms', 'medium-2': '300ms',
        'medium-4': '400ms', 'long-2': '500ms',
      },
    },
  },
  plugins: [],
};
