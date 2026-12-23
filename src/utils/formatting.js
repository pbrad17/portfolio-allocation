export function formatCurrency(value) {
  if (value == null || isNaN(value)) return '$0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(Math.round(value));
  return sign + '$' + abs.toLocaleString('en-US');
}

export function formatPercent(value) {
  if (value == null || isNaN(value)) return '0.0%';
  return (value * 100).toFixed(1) + '%';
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

export function formatDateFile(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-');
  return `${Number(m)}-${Number(d)}-${y}`;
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
