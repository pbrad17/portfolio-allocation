// Geometry for the 3D summary pie.
//
// The chart is an ellipse (rx wide, ry tall) with a vertical extrusion, so the
// visible side wall is the FRONT rim only: the half of the ellipse where
// sin(angle) > 0, i.e. angles in [0, PI]. Everything here is pure so the
// slice/wall maths can be tested instead of eyeballed.

export const TAU = Math.PI * 2;
const FRONT_START = 0;
const FRONT_END = Math.PI;
// Nearest point of the front rim to the viewer — used for depth sorting
const NEAREST = Math.PI / 2;

/** Normalize any angle into [0, TAU). */
export function normalizeAngle(angle) {
  return ((angle % TAU) + TAU) % TAU;
}

export function ellipsePoint(cx, cy, rx, ry, angle) {
  return { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) };
}

/**
 * Turn values into slices, biggest first, running clockwise from `start`
 * (the top unless told otherwise).
 * Uses an explicit loop rather than a running total captured inside .map(),
 * which is both clearer and avoids mutating a closed-over accumulator.
 */
export function buildSlices(unsorted, start = -Math.PI / 2) {
  const data = [...(unsorted || [])].sort((a, b) => (b.value || 0) - (a.value || 0));
  const total = data.reduce((sum, d) => sum + (d.value || 0), 0);
  const slices = [];
  let cursor = start;
  for (let i = 0; i < data.length; i++) {
    const sweep = total > 0 ? ((data[i].value || 0) / total) * TAU : 0;
    slices.push({
      ...data[i],
      index: i,
      startAngle: cursor,
      endAngle: cursor + sweep,
      midAngle: cursor + sweep / 2,
      sweep,
      // Fraction of the whole, so callers (e.g. the label threshold) don't
      // have to recompute the total themselves
      share: total > 0 ? (data[i].value || 0) / total : 0,
    });
    cursor += sweep;
  }
  return slices;
}

/**
 * The portions of a slice that sit on the FRONT rim, as normalized
 * [start, end] pairs inside [0, PI].
 *
 * A slice can contribute zero segments (entirely at the back), one, or two
 * (when it wraps past 0 and re-enters the front arc). The previous
 * implementation normalized both endpoints and then compared them, which
 * collapsed to nothing whenever a slice wrapped — most visibly for a single
 * 100% slice, whose start and end normalize to the same angle and which
 * therefore rendered with no side wall at all.
 */
export function frontArcSegments(startAngle, endAngle) {
  const sweep = Math.min(endAngle - startAngle, TAU);
  if (!(sweep > 0)) return [];

  const start = normalizeAngle(startAngle);
  const end = start + sweep;
  // Walk the interval as one or two pieces in normalized space
  const pieces = end <= TAU ? [[start, end]] : [[start, TAU], [0, end - TAU]];

  const segments = [];
  for (const [from, to] of pieces) {
    const lo = Math.max(from, FRONT_START);
    const hi = Math.min(to, FRONT_END);
    if (hi > lo) segments.push([lo, hi]);
  }
  return segments;
}

/**
 * Every side wall to draw, ordered back-to-front.
 *
 * Painter's algorithm: walls nearer the viewer must be painted last so their
 * edges sit on top. Distance from PI/2 (the closest point of the front rim) is
 * the depth key. The old code drew walls in data order and only claimed to
 * sort in a comment.
 */
export function sideWalls(slices) {
  const walls = [];
  for (const slice of slices) {
    for (const [start, end] of frontArcSegments(slice.startAngle, slice.endAngle)) {
      walls.push({ slice, start, end, depthKey: Math.abs((start + end) / 2 - NEAREST) });
    }
  }
  return walls.sort((a, b) => b.depthKey - a.depthKey);
}

/** A slice's name as one line, or two when it is too long to fit beside the pie. */
export function labelLines(name) {
  if (name.length <= 20) return [name];
  const spaces = [...name.matchAll(/ /g)].map(m => m.index);
  if (spaces.length === 0) return [name];
  const offCenter = i => Math.abs(i - name.length / 2);
  const at = spaces.reduce((best, i) => (offCenter(i) < offCenter(best) ? i : best));
  return [name.slice(0, at), name.slice(at + 1)];
}

/** Height of one line of a label's name. */
export const LABEL_LINE = 11;

// Slices below this share get a one-line label ("Cash 0.4%"): sorted by size
// they sit side by side, and there is no room there for a line each
const COMPACT_SHARE = 0.03;
const GAP = 4;    // between two labels
const EDGE = 4;   // between a label and the chart's top or bottom
const REACH = 24; // from the pie to its labels

/**
 * A label for every slice, moved apart so none touch, and the chart height they
 * need: the usual one, or more when a side is too full. Each label carries its
 * own position (x, y is the last line of the name) and its line to the pie.
 */
export function layoutLabels(slices, { height, cx, cy, rx, ry, depth }) {
  const labels = slices.map(slice => {
    const lines = labelLines(slice.name);
    const compact = slice.share < COMPACT_SHARE;
    const cos = Math.cos(slice.midAngle);
    const sin = Math.sin(slice.midAngle);
    return {
      slice, lines, compact,
      above: 9 + (lines.length - 1) * LABEL_LINE,
      below: compact ? 3 : 14,
      right: cos > 0,
      anchor: cos > 0 ? 'start' : 'end',
      wanted: cy + (ry + REACH) * sin + (sin > 0 ? depth : 0),
      edgeX: cx + rx * cos,
      edgeY: cy + ry * sin,
      elbowX: cx + (rx + 14) * cos,
      elbowY: cy + (ry + 14) * sin,
    };
  });

  const sides = [true, false].map(right =>
    labels.filter(l => l.right === right).sort((a, b) => a.wanted - b.wanted || a.slice.midAngle - b.slice.midAngle));
  const gap = (upper, lower) => upper.below + GAP + lower.above;
  const needed = side => side.reduce((sum, l) => sum + l.above + l.below + GAP, 2 * EDGE);
  const full = Math.max(height, ...sides.map(needed));

  for (const side of sides) {
    const pushDown = (from) => side.reduce((ys, l, i) => {
      ys.push(Math.max(from[i], i ? ys[i - 1] + gap(side[i - 1], l) : EDGE + l.above));
      return ys;
    }, []);
    const pushUp = (from) => {
      const ys = [...from];
      for (let i = side.length - 1; i >= 0; i--) {
        ys[i] = Math.min(ys[i], i < side.length - 1 ? ys[i + 1] - gap(side[i], side[i + 1]) : full - EDGE - side[i].below);
      }
      return ys;
    };
    const wanted = side.map(l => l.wanted);
    // Halfway between pushing all down and pushing all up keeps a crowd of
    // labels centered on its own slices, so no line has far to go
    const down = pushDown(wanted);
    const up = pushUp(wanted);
    pushUp(pushDown(down.map((y, i) => (y + up[i]) / 2))).forEach((y, i) => {
      const l = side[i];
      l.y = y;
      l.top = y - l.above;
      l.bottom = y + l.below;
      // Follow the pie's outline at this height, wherever the label ended up
      const off = Math.max(0, cy - l.bottom, l.top - cy - depth);
      const reach = (rx + REACH) * Math.sqrt(Math.max(0, 1 - (off / (ry + REACH)) ** 2));
      l.x = cx + (l.right ? 1 : -1) * Math.max(8, reach, Math.abs(l.elbowX - cx) + 4);
    });
  }
  return { labels, height: full };
}

// A line longer than this starts to run across its neighbors
const MAX_LINE = 70;

/**
 * Slices and labels together. The biggest slice starts at the top, but many
 * small slices would all crowd the upper left with long lines, so the pie turns
 * back (as far as 9 o'clock) just until every line is short.
 */
export function layoutPie(data, pie) {
  let best = null;
  for (let turn = 0; turn <= 90; turn += 5) {
    const slices = buildSlices(data, -Math.PI / 2 - (turn * Math.PI) / 180);
    const { labels, height } = layoutLabels(slices, pie);
    const longest = Math.max(0, ...labels.map(l => Math.hypot(l.x - l.edgeX, l.y - l.edgeY)));
    if (!best || longest < best.longest) best = { slices, labels, height, longest };
    if (longest <= MAX_LINE) break;
  }
  return best;
}

/** The part of the drawing that is not blank, so the screen can show it larger. */
export function contentBox(labels, height, { cx, cy, rx, ry, depth }, measure) {
  // The app's font runs up to a tenth wider than the one measured
  const sides = labels.map(l => l.x + (l.right ? 1 : -1) * 1.1 * Math.max(...l.lines.map((line, i) =>
    measure(l.compact && i === l.lines.length - 1 ? `${line} 0.0%` : line, 10, true))));
  const x = Math.min(cx - rx, ...sides) - EDGE;
  const y = Math.max(0, Math.min(cy - ry, ...labels.map(l => l.top)) - EDGE);
  return {
    x, y,
    width: Math.max(cx + rx, ...sides) + EDGE - x,
    height: Math.min(height, Math.max(cy + ry + depth, ...labels.map(l => l.bottom)) + EDGE) - y,
  };
}

/** Wedge on the top face. */
export function sliceTopPath(cx, cy, rx, ry, startAngle, endAngle) {
  const sweep = endAngle - startAngle;
  // A full circle cannot be expressed as a single arc — draw it as two halves
  if (sweep >= TAU - 1e-9) {
    const a = ellipsePoint(cx, cy, rx, ry, 0);
    const b = ellipsePoint(cx, cy, rx, ry, Math.PI);
    return `M ${a.x},${a.y} A ${rx},${ry} 0 1 1 ${b.x},${b.y} A ${rx},${ry} 0 1 1 ${a.x},${a.y} Z`;
  }
  const start = ellipsePoint(cx, cy, rx, ry, startAngle);
  const end = ellipsePoint(cx, cy, rx, ry, endAngle);
  const largeArc = sweep > Math.PI ? 1 : 0;
  return `M ${cx},${cy} L ${start.x},${start.y} A ${rx},${ry} 0 ${largeArc} 1 ${end.x},${end.y} Z`;
}

/** Extruded wall under one front-rim segment. */
export function sideWallPath(cx, cy, rx, ry, depth, start, end) {
  if (!(end > start)) return null;
  const p1 = ellipsePoint(cx, cy, rx, ry, start);
  const p2 = ellipsePoint(cx, cy, rx, ry, end);
  // Segments are clamped to [0, PI], so the arc can never exceed a half turn
  return `M ${p1.x},${p1.y} A ${rx},${ry} 0 0 1 ${p2.x},${p2.y} ` +
         `L ${p2.x},${p2.y + depth} A ${rx},${ry} 0 0 0 ${p1.x},${p1.y + depth} Z`;
}
