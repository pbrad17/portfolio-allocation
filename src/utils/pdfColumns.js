// Column widths for the PDF's holdings tables, measured from what is in them.
// Numbers need less room than a fixed share gives them, and a long security
// name needs more: this hands the difference to the name, so it stays on one
// line where it can. Nothing is ever cut off; a name too long even then wraps.

const PAGE_W = 544; // LETTER 612pt minus page padding (30 each side) and row padding (4 each side)
const SLACK = 1;    // measuring and printing differ by a hair
const MIN_SCALE = 0.85;

const gutter = col => (col.align === 'left' ? 6 : 3) + (col.gap || 0); // keep in step with cellGutter in PdfPanel

let canvas;
/** Printed width of text in points. Arial and Helvetica share their metrics. */
export function measureText(text, size, bold) {
  canvas ??= document.createElement('canvas').getContext('2d');
  canvas.font = `${bold ? 'bold ' : ''}100px Helvetica, Arial, sans-serif`;
  return (canvas.measureText(String(text)).width * size) / 100;
}

/**
 * @param ordered  { key, label, width (relative), align, text?, min? }; `text`
 *                 columns may be narrower than their longest entry
 * @param rows     one { [key]: string } per row
 * @param totals   the bold bottom row, same shape
 * @returns { columns with width in points (and `gap`, extra room on the left), fontSize(col, text) }
 */
export function fitColumns(ordered, rows, { fontSize, totals = {}, measure = measureText, width = PAGE_W }) {
  // Text right after a number would touch it: numbers end where text starts
  const columns = ordered.map((col, i) => (
    col.align === 'left' && ordered[i - 1]?.align === 'right' ? { ...col, gap: 8 } : col
  ));
  const need = columns.map(col => Math.max(
    col.min || 0,
    measure(col.label, fontSize, true) + gutter(col) + SLACK,
    measure(totals[col.key] ?? '', fontSize, true) + gutter(col) + SLACK,
    ...rows.map(r => measure(r[col.key] ?? '', fontSize) + gutter(col) + SLACK),
  ));
  const sum = (list, value) => list.reduce((s, i) => s + value(i), 0);
  const all = columns.map((_, i) => i);
  const share = (list, i) => columns[i].width / sum(list, j => columns[j].width);

  const widths = [...need];
  const spare = width - sum(all, i => need[i]);
  if (spare >= 0) {
    for (const i of all) widths[i] += spare * share(all, i);
  } else {
    const texts = all.filter(i => columns[i].text);
    const room = Math.max(width - sum(all.filter(i => !columns[i].text), i => need[i]), width * 0.2);
    // A text column that needs less than its share leaves the rest to the others
    const modest = texts.filter(i => need[i] <= room * share(texts, i));
    const greedy = texts.filter(i => !modest.includes(i));
    const left = room - sum(modest, i => need[i]);
    for (const i of greedy) widths[i] = left * share(greedy, i);
    const scale = width / sum(all, i => widths[i]);
    for (const i of all) widths[i] *= scale;
  }

  return {
    columns: columns.map((col, i) => ({ ...col, width: widths[i] })),
    // A name only slightly too long prints a touch smaller instead of wrapping
    fontSize(col, text) {
      if (!col.text) return fontSize;
      const scale = (col.width - gutter(col) - SLACK) / measure(text ?? '', fontSize);
      return scale >= 1 || scale < MIN_SCALE ? fontSize : fontSize * scale;
    },
  };
}
