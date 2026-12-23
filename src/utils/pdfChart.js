// Sizing for the PDF's summary chart. The captured image has wide empty
// margins around the pie; trimming them lets the chart itself print larger in
// the same space.

const PAGE_W = 552;  // LETTER 612pt minus 30pt padding left+right
const MAX_H = 320;
const MIN_H = 105;

/** Smallest box holding every visible pixel, or null for a blank image. */
export function contentBounds(rgba, width, height) {
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] === 0) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** Largest size, at the chart's own proportions, that fits the height left. */
export function fitChart(width, height, available) {
  const h = Math.max(MIN_H, Math.min(MAX_H, available));
  const scale = Math.min(h / height, PAGE_W / width);
  return { width: Math.floor(width * scale), height: Math.floor(height * scale) };
}
