export function formatCurrency(value) {
  if (value == null || isNaN(value)) return '$0';
  const sign = Math.round(value) < 0 ? '-' : '';
  const abs = Math.abs(Math.round(value));
  return sign + '$' + abs.toLocaleString('en-US');
}

export function formatPercent(value) {
  if (value == null || isNaN(value)) return '0.0%';
  return (value * 100).toFixed(1).replace(/^-0\.0$/, '0.0') + '%';
}

export function formatQuantity(value) {
  if (value == null || isNaN(value)) return '0.00';
  return Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatPrice(value) {
  return formatQuantity(value);
}

export function formatDate(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-');
  return `${Number(m)}/${Number(d)}/${y}`;
}

const NOT_A_SURNAME = /[\s,]+(jr|sr|ii|iii|iv|family|household|trust)\.?$/i;

/** "Jay & Angie Norman" is Norman, and so are "The Norman Family" and "Norman, Jay". */
function surname(clientName) {
  let name = (clientName || '').trim();
  while (NOT_A_SURNAME.test(name)) name = name.replace(NOT_A_SURNAME, '');
  return name.split(',')[0].trim().split(/\s+/).at(-1);
}

/** Every file the app saves: "Norman - Portfolio Report - 12.22.26.pdf", dated today. */
export function outputFileName(clientName, label, extension) {
  const [y, m, d] = todayIso().split('-');
  const name = [surname(clientName), label, `${Number(m)}.${Number(d)}.${y.slice(2)}`].filter(Boolean).join(' - ');
  return `${name.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ')}.${extension}`;
}

// Read a typed or pasted amount: "$5,000", "(5,000)", "5,000-" and "-$5,000"
// all work, and blank is 0. Anything else is null so the caller can keep the
// old value; guessing would silently turn a trade into zero.
export function parseAmount(text) {
  let s = text.replace(/[$,\s]/g, '').replace(/\u2212/g, '-');
  if (text.trim() === '') return 0;
  s = s.replace(/^\((.+)\)$/, '-$1').replace(/^(.+)-$/, '-$1');
  const n = s === '' ? NaN : Number(s);
  return Number.isFinite(n) ? n : null;
}

// Today on the advisor's own clock. toISOString() is UTC, which is already
// tomorrow during a US evening.
export function todayIso() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
