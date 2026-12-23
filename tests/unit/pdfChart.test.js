import { describe, it, expect } from 'vitest';
import { contentBounds, fitChart } from '../../src/utils/pdfChart';

// RGBA pixels, transparent except the given [x, y] points
const image = (w, h, points) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (const [x, y] of points) data[(y * w + x) * 4 + 3] = 255;
  return data;
};

describe('contentBounds', () => {
  it('finds the drawn part of a mostly empty image', () => {
    expect(contentBounds(image(10, 8, [[2, 1], [7, 5], [4, 3]]), 10, 8)).toEqual({ x: 2, y: 1, width: 6, height: 5 });
  });

  it('is null for a blank image', () => {
    expect(contentBounds(image(4, 4, []), 4, 4)).toBeNull();
  });
});

describe('fitChart', () => {
  it('fills the height that is left', () => {
    expect(fitChart(500, 400, 300)).toEqual({ width: 375, height: 300 });
  });

  it('never gets wider than the page', () => {
    expect(fitChart(1000, 400, 300).width).toBeLessThanOrEqual(552);
  });

  it('does not balloon when the table is short, or vanish when it is long', () => {
    expect(fitChart(400, 300, 700).height).toBe(320);
    expect(fitChart(400, 300, 10).height).toBe(105);
  });
});
