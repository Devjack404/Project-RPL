// Ikon Material Symbols Rounded sebagai SVG inline (tanpa font ikon berukuran MB; REQ-N04).
// Hanya ikon yang dipakai yang terkirim ke browser.
const fs = require('node:fs');
const path = require('node:path');

const dir = path.dirname(require.resolve('@material-symbols/svg-400/package.json'));
// Ikon buatan sendiri untuk yang tidak ada di Material Symbols (grid sama: 960, garis 60).
const cache = new Map([
  ['ikan', '<g fill="none" stroke="currentColor" stroke-width="60" stroke-linejoin="round"><path d="M290-480C360-600 455-690 580-690s240 90 300 210c-60 120-175 210-300 210S360-360 290-480L90-640q60 160 0 320Z"/></g><circle cx="700" cy="-520" r="45"/>'],
]);

function readPath(name, fill) {
  const key = `${name}${fill ? '-fill' : ''}`;
  if (!cache.has(key)) {
    const file = path.join(dir, 'rounded', `${key}.svg`);
    const svg = fs.readFileSync(file, 'utf8');
    cache.set(key, svg.replace(/^<svg[^>]*>|<\/svg>$/g, ''));
  }
  return cache.get(key);
}

/** icon('check_circle', { fill: true, cls: 'icon-18', label: 'Hadir' }) */
function icon(name, { fill = false, cls = '', label } = {}) {
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true" focusable="false"';
  return `<svg class="icon ${cls}" viewBox="0 -960 960 960" ${a11y}>${readPath(name, fill)}</svg>`;
}

/** Untuk ikon yang diulang banyak kali (mis. 24 baris presensi): definisikan sekali dengan
 *  iconSprite([...]) lalu pakai iconUse(...) agar HTML tetap kecil di jaringan lambat. */
function iconSprite(list) {
  const symbols = list.map(([name, fill]) =>
    `<symbol id="i-${name}${fill ? '-fill' : ''}" viewBox="0 -960 960 960">${readPath(name, fill)}</symbol>`);
  return `<svg width="0" height="0" class="absolute" aria-hidden="true">${symbols.join('')}</svg>`;
}

function iconUse(name, { fill = false, cls = '' } = {}) {
  return `<svg class="icon ${cls}" aria-hidden="true" focusable="false"><use href="#i-${name}${fill ? '-fill' : ''}"/></svg>`;
}

module.exports = { icon, iconSprite, iconUse };
