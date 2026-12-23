import { describe, it, expect } from 'vitest';
import { displayName, summarySections } from '../../src/data/styleMapping';
import { labelLines } from '../../src/utils/pieGeometry';
import {
  TAU, normalizeAngle, buildSlices, frontArcSegments, sideWalls,
  sliceTopPath, sideWallPath, ellipsePoint, layoutPie,
} from '../../src/utils/pieGeometry.js';

const near = (a, b) => expect(a).toBeCloseTo(b, 9);

describe('normalizeAngle', () => {
  it.each([
    [0, 0],
    [-Math.PI / 2, (3 * Math.PI) / 2],
    [TAU, 0],
    [TAU + 1, 1],
    [-TAU - 1, TAU - 1],
  ])('%s -> %s', (input, expected) => near(normalizeAngle(input), expected));

  it('always lands in [0, TAU)', () => {
    for (const a of [-20, -7.3, -0.001, 0, 3, 6.28, 100]) {
      const n = normalizeAngle(a);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(TAU);
    }
  });
});

describe('buildSlices', () => {
  const data = [{ value: 50 }, { value: 30 }, { value: 20 }];

  it('starts at the top and runs clockwise', () => {
    near(buildSlices(data)[0].startAngle, -Math.PI / 2);
  });

  it('sweeps proportionally and closes the circle', () => {
    const slices = buildSlices(data);
    near(slices[0].sweep, TAU * 0.5);
    near(slices[2].endAngle - slices[0].startAngle, TAU);
  });

  it('runs from the biggest slice to the smallest, whatever order it is given', () => {
    expect(buildSlices([{ value: 20 }, { value: 50 }, { value: 30 }]).map(s => s.value)).toEqual([50, 30, 20]);
  });

  it('chains each slice onto the previous one', () => {
    const slices = buildSlices(data);
    near(slices[1].startAngle, slices[0].endAngle);
    near(slices[2].startAngle, slices[1].endAngle);
  });

  it('puts midAngle in the middle', () => {
    const s = buildSlices(data)[1];
    near(s.midAngle, (s.startAngle + s.endAngle) / 2);
  });

  it('exposes each slice share so callers need no separate total', () => {
    const shares = buildSlices(data).map(s => s.share);
    expect(shares).toEqual([0.5, 0.3, 0.2]);
    near(shares.reduce((a, b) => a + b, 0), 1);
  });

  it('reports a zero share rather than NaN when the total is zero', () => {
    expect(buildSlices([{ value: 0 }])[0].share).toBe(0);
  });

  it.each([
    ['no data', []],
    ['undefined', undefined],
  ])('handles %s', (_l, input) => expect(buildSlices(input)).toEqual([]));

  it('gives every slice zero sweep when the total is zero', () => {
    expect(buildSlices([{ value: 0 }, { value: 0 }]).every(s => s.sweep === 0)).toBe(true);
  });
});

describe('frontArcSegments', () => {
  // The front rim is [0, PI] — the half of the tilted ellipse facing the viewer
  it('returns nothing for a slice entirely at the back', () => {
    expect(frontArcSegments(3.5, 4.5)).toEqual([]);
  });

  it('returns the whole slice when it sits on the front rim', () => {
    const [seg] = frontArcSegments(0.5, 2.0);
    near(seg[0], 0.5);
    near(seg[1], 2.0);
  });

  it('clips a slice that straddles the far edge', () => {
    const [seg] = frontArcSegments(2.0, 4.0);
    near(seg[0], 2.0);
    near(seg[1], Math.PI);
  });

  // REGRESSION: the old code normalized both endpoints then compared them, so
  // a wrapping slice collapsed to nothing.
  it('handles a slice that wraps past zero', () => {
    // Starts at the top (-PI/2 -> 4.712) and sweeps 2.094 rad into the front
    const segs = frontArcSegments(-Math.PI / 2, -Math.PI / 2 + 2.094);
    expect(segs).toHaveLength(1);
    near(segs[0][0], 0);
    near(segs[0][1], 2.094 - Math.PI / 2);
  });

  // REGRESSION: a single 100% slice used to render with NO side wall at all,
  // because its start and end normalize to the same angle.
  it('covers the entire front rim for a full-circle slice', () => {
    const segs = frontArcSegments(-Math.PI / 2, -Math.PI / 2 + TAU);
    expect(segs).toHaveLength(1);
    near(segs[0][0], 0);
    near(segs[0][1], Math.PI);
  });

  it('can produce two segments when a slice enters the front rim twice', () => {
    // From 2.5 rad, sweeping most of the way round: clips at PI, wraps, and
    // re-enters the front rim at 0
    const segs = frontArcSegments(2.5, 2.5 + 5.0);
    expect(segs).toHaveLength(2);
    near(segs[0][0], 2.5);
    near(segs[0][1], Math.PI);
    near(segs[1][0], 0);
    near(segs[1][1], 2.5 + 5.0 - TAU);
  });

  it.each([
    ['zero sweep', 1.0, 1.0],
    ['negative sweep', 2.0, 1.0],
  ])('returns nothing for %s', (_l, a, b) => expect(frontArcSegments(a, b)).toEqual([]));

  it('never returns a segment outside [0, PI]', () => {
    for (let start = -TAU; start < TAU; start += 0.37) {
      for (const sweep of [0.1, 1.0, 3.0, 5.5, TAU]) {
        for (const [lo, hi] of frontArcSegments(start, start + sweep)) {
          expect(lo).toBeGreaterThanOrEqual(0);
          expect(hi).toBeLessThanOrEqual(Math.PI + 1e-9);
          expect(hi).toBeGreaterThan(lo);
        }
      }
    }
  });

  it('tiles the front rim exactly once across a full pie', () => {
    const slices = buildSlices([{ value: 1 }, { value: 2 }, { value: 3 }, { value: 4 }]);
    const covered = slices
      .flatMap(s => frontArcSegments(s.startAngle, s.endAngle))
      .reduce((sum, [lo, hi]) => sum + (hi - lo), 0);
    near(covered, Math.PI);
  });
});

describe('sideWalls', () => {
  const slices = buildSlices([{ value: 25 }, { value: 25 }, { value: 25 }, { value: 25 }]);

  it('orders walls back-to-front so nearer ones paint last', () => {
    const walls = sideWalls(slices);
    expect(walls.length).toBeGreaterThan(0);
    for (let i = 1; i < walls.length; i++) {
      expect(walls[i].depthKey).toBeLessThanOrEqual(walls[i - 1].depthKey);
    }
  });

  it('puts the wall nearest the viewer last', () => {
    const walls = sideWalls(slices);
    const last = walls[walls.length - 1];
    const mid = (last.start + last.end) / 2;
    // Closest point of the front rim to the viewer is PI/2
    expect(Math.abs(mid - Math.PI / 2)).toBeLessThan(Math.PI / 2);
  });

  it('emits no walls for slices entirely at the back', () => {
    // Two slices, the first covering the whole back half
    const back = buildSlices([{ value: 50 }, { value: 50 }]);
    const walls = sideWalls(back);
    expect(walls.every(w => w.end <= Math.PI + 1e-9)).toBe(true);
  });

  it('keeps a reference to the owning slice for colouring', () => {
    expect(sideWalls(slices)[0].slice).toHaveProperty('index');
  });
});

describe('path builders', () => {
  it('draws a wedge back to the centre', () => {
    const d = sliceTopPath(100, 100, 50, 30, 0, 1);
    expect(d.startsWith('M 100,100')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
  });

  // Arc syntax is "A rx,ry x-rotation large-arc sweep end" — pull the flag out
  // by shape rather than by index
  const largeArcFlag = d => /A [\d.-]+,[\d.-]+ 0 (\d) \d/.exec(d)?.[1];

  it('sets the large-arc flag past a half turn', () => {
    expect(largeArcFlag(sliceTopPath(0, 0, 10, 5, 0, 2))).toBe('0');
    expect(largeArcFlag(sliceTopPath(0, 0, 10, 5, 0, 4))).toBe('1');
  });

  it('never sets the large-arc flag on a side wall', () => {
    // Front-rim segments are clamped to [0, PI], so a wall can never exceed
    // a half turn — a stray 1 here would invert the wall
    for (const [a, b] of [[0, 3.1], [0.2, 2.9], [1, 2]]) {
      expect(largeArcFlag(sideWallPath(0, 0, 10, 5, 8, a, b))).toBe('0');
    }
  });

  // A single arc cannot express a full circle - it would collapse to a point
  it('draws a full circle as two arcs', () => {
    const d = sliceTopPath(100, 100, 50, 30, -Math.PI / 2, -Math.PI / 2 + TAU);
    expect(d.match(/A /g)).toHaveLength(2);
    expect(d).not.toContain('M 100,100 L');
  });

  it('extrudes a wall downward by the depth', () => {
    const d = sideWallPath(100, 100, 50, 30, 20, 0, 1);
    const p1 = ellipsePoint(100, 100, 50, 30, 0);
    expect(d).toContain(`M ${p1.x},${p1.y}`);
    expect(d).toContain(`${p1.y + 20}`);
  });

  it.each([
    ['a zero-width segment', 1, 1],
    ['a reversed segment', 2, 1],
  ])('returns null for %s', (_l, a, b) => expect(sideWallPath(0, 0, 10, 5, 8, a, b)).toBeNull());
});

describe('labelLines', () => {
  it('leaves a short name on one line', () => {
    expect(labelLines('Municipal Bonds')).toEqual(['Municipal Bonds']);
  });

  it('splits long model names so neither line can reach the edge of the chart', () => {
    expect(labelLines('Selectively Hedged Global Income')).toEqual(['Selectively Hedged', 'Global Income']);
    expect(labelLines('International All Cap Value')).toEqual(['International', 'All Cap Value']);
    for (const { categories } of summarySections('model')) {
      for (const c of categories) {
        for (const line of labelLines(displayName(c))) expect(line.length).toBeLessThanOrEqual(20);
      }
    }
  });
});

describe.each([['in print', 150, 100], ['on screen', 175, 125]])('layoutPie %s', (_where, rx, ry) => {
  const pie = { width: 600, height: 460, cx: 300, cy: 200, rx, ry, depth: 30 };
  const names = summarySections('model').flatMap(s => s.categories).map(c => displayName(c));
  const layout = values => layoutPie(values.map((value, i) => ({ name: names[i], value })), pie);
  const cases = {
    'a big slice and a tail of small ones': [61.9, 9, 8.3, 7.2, 3, 2.8, 2.1, 1.7, 1.3, 1, 0.8, 0.3, 0.1],
    'every asset class, all tiny but one': names.map((_, i) => (i ? 0.5 : 90)),
    'every asset class, all equal': names.map(() => 5),
    'three slices': [60, 39, 1],
    'one slice': [100],
  };
  // Roughly 6px a character; the percentage hangs under the name or follows it
  const box = l => {
    const w = 6 * Math.max(...l.lines.map(x => x.length)) + (l.compact ? 30 : 0);
    return { left: l.anchor === 'end' ? l.x - w : l.x, right: l.anchor === 'end' ? l.x : l.x + w, top: l.top, bottom: l.bottom };
  };

  it.each(Object.entries(cases))('labels every slice inside the chart, none touching: %s', (_n, values) => {
    const { labels, height } = layout(values);
    expect(labels).toHaveLength(values.length);
    const boxes = labels.map(box);
    boxes.forEach((a, i) => {
      expect(a.top).toBeGreaterThanOrEqual(0);
      expect(a.bottom).toBeLessThanOrEqual(height);
      for (const b of boxes.slice(i + 1)) {
        expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
      }
    });
  });

  it.each(Object.entries(cases))('keeps the text off the pie: %s', (_n, values) => {
    for (const l of layout(values).labels) {
      for (const y of [l.top, (l.top + l.bottom) / 2, l.bottom]) {
        const cy = Math.min(Math.max(y, pie.cy), pie.cy + pie.depth);
        expect(((l.x - pie.cx) / pie.rx) ** 2 + ((y - cy) / pie.ry) ** 2).toBeGreaterThan(1);
      }
    }
  });

  it('keeps the lines short for a normal household', () => {
    for (const l of layout(cases['a big slice and a tail of small ones']).labels) {
      expect(Math.hypot(l.x - l.edgeX, l.y - l.edgeY)).toBeLessThan(80);
    }
  });

  it('starts the biggest slice at the top when nothing is crowded', () => {
    near(layout(cases['three slices']).slices[0].startAngle, -Math.PI / 2);
  });
});
