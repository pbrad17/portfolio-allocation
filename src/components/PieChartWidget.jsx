import { useMemo, useState } from 'react';
import { useAppContext } from '../AppContext';
import { TARGET_PROFILES } from '../data/targetProfiles';
import { getSummaryData } from '../utils/calculations';
import { PIE_COLORS } from '../data/colors';
import { measureText } from '../utils/pdfColumns';
import { LABEL_LINE, contentBox, layoutPie, sideWalls, sliceTopPath, sideWallPath } from '../utils/pieGeometry';

const WIDTH = 600;
const HEIGHT = 460;
const CX = 300;
const CY = 200;
const DEPTH = 30; // 3D depth in pixels
const PIE = { height: HEIGHT, cx: CX, cy: CY, rx: 150, ry: 100, depth: DEPTH }; // rx, ry: the ellipse
// On screen the pie is bigger beside its labels; in print the page is wide enough
const SCREEN_PIE = { ...PIE, rx: 175, ry: 125 };

function darkenColor(hex, factor = 0.6) {
  const r = Math.round(parseInt(hex.slice(1, 3), 16) * factor);
  const g = Math.round(parseInt(hex.slice(3, 5), 16) * factor);
  const b = Math.round(parseInt(hex.slice(5, 7), 16) * factor);
  return `rgb(${r},${g},${b})`;
}

// Geometry lives in utils/pieGeometry.js so the slice and wall maths can be
// unit-tested rather than eyeballed.

function Pie3DChart({ data, theme, fluid }) {
  const textColor = theme === 'light' ? '#1A2E3D' : '#FFFFFF';

  const pie = fluid ? SCREEN_PIE : PIE;
  const { rx: RX, ry: RY } = pie;
  const { slices, labels, height } = layoutPie(data, pie);
  const box = fluid ? contentBox(labels, height, pie, measureText) : { x: 0, y: 0, width: WIDTH, height };
  for (const s of slices) s.color = PIE_COLORS[s.index % PIE_COLORS.length];
  // Back-to-front so nearer walls paint over farther ones
  const walls = sideWalls(slices);

  return (
    <svg width={box.width} height={box.height} viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`} style={fluid ? { width: '100%', height: 'auto' } : undefined}>
      {/* Extruded side walls — front rim only, painted back to front */}
      {walls.map((wall, i) => {
        const d = sideWallPath(CX, CY, RX, RY, DEPTH, wall.start, wall.end);
        if (!d) return null;
        return (
          <path
            key={`wall-${wall.slice.index}-${i}`}
            d={d}
            fill={darkenColor(wall.slice.color, 0.55)}
            stroke={darkenColor(wall.slice.color, 0.4)}
            strokeWidth={0.5}
          />
        );
      })}

      {/* Outer rim - ellipse at bottom for depth illusion */}
      <ellipse cx={CX} cy={CY + DEPTH} rx={RX} ry={RY} fill="none" stroke="rgba(0,0,0,0.15)" strokeWidth={1} />

      {/* Top face slices */}
      {slices.map((slice) => (
        <path
          key={`top-${slice.index}`}
          d={sliceTopPath(CX, CY, RX, RY, slice.startAngle, slice.endAngle)}
          fill={slice.color}
          stroke={theme === 'dark' ? '#1A2E3D' : '#F0F4F8'}
          strokeWidth={1.5}
        />
      ))}

      {/* Top face highlight */}
      <ellipse cx={CX} cy={CY} rx={RX * 0.3} ry={RY * 0.3} fill="white" opacity={0.05} />

      {labels.map(l => {
        const pct = (l.slice.value * 100).toFixed(1);
        return (
          <g key={`label-${l.slice.index}`}>
            <polyline
              points={`${l.edgeX},${l.edgeY} ${l.elbowX},${l.elbowY} ${l.x + (l.right ? -3 : 3)},${l.y - 3}`}
              stroke={textColor} strokeWidth={0.8} opacity={0.4} fill="none"
            />
            {l.lines.map((line, i) => (
              <text key={line} x={l.x} y={l.y - LABEL_LINE * (l.lines.length - 1 - i)} fill={textColor} textAnchor={l.anchor} fontSize={10} fontWeight="600">
                {line}
                {l.compact && i === l.lines.length - 1 && <tspan fontSize={9} fontWeight="400" fillOpacity={0.65}> {pct}%</tspan>}
              </text>
            ))}
            {!l.compact && (
              <text x={l.x} y={l.y + 11} fill={textColor} textAnchor={l.anchor} fontSize={9} opacity={0.65}>
                {pct}%
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export default function PieChartWidget({ visible = true }) {
  const { accounts, assumptions, theme, customSecurities, summaryView } = useAppContext();
  const targetProfile = TARGET_PROFILES[assumptions.targetProfile] || {};
  const [scope, setScope] = useState('managed');
  // Hidden PDF-capture instance always uses the managed scope
  const effectiveScope = visible ? scope : 'managed';

  const { rows } = useMemo(
    () => getSummaryData(accounts, targetProfile, customSecurities, summaryView),
    [accounts, targetProfile, customSecurities, summaryView]
  );

  // Use own-only percentages so a rollup parent (Investment Grade) and its
  // sub-rows (Municipal Bonds) appear as separate slices without double-
  // counting the parent's combined display value.
  const pctKey = effectiveScope === 'managed' ? 'portfolioPct' : 'overallPct';
  const ownKey = effectiveScope === 'managed' ? 'ownPortfolioPct' : 'ownOverallPct';
  const pieData = rows
    .map(r => ({ name: r.label, value: r[ownKey] ?? r[pctKey] }))
    .filter(d => d.value > 0);

  return (
    <div
      id="summary-pie-chart"
      style={visible
        ? { flex: '99 1 440px', maxWidth: 760 } // takes the room the table does not need, or drops below it
        : { position: 'absolute', left: '-9999px', top: 0 }
      }
    >
      {visible && (
        <div className="flex justify-center mb-2">
          <div className="flex rounded border border-border overflow-hidden">
            {[
              { key: 'managed', label: 'Managed' },
              { key: 'all', label: 'All Accounts' },
            ].map(({ key, label }) => (
              <button
                key={key}
                onClick={() => setScope(key)}
                className={`px-3 py-1 text-xs transition-colors ${
                  scope === key
                    ? 'bg-steel-blue/30 text-accent font-semibold'
                    : 'bg-dark-bg text-text-primary/60 hover:text-text-primary hover:bg-alt-bg'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {visible && <h3 className="text-center text-steel-blue text-sm mb-2">Asset Allocation</h3>}
      {pieData.length > 0 ? (
        <Pie3DChart data={pieData} theme={theme} fluid={visible} />
      ) : (
        visible && <div className="text-text-primary/40 text-center py-20">No holdings entered</div>
      )}
    </div>
  );
}
