/**
 * The "Graphs" tab of the PvpStats match window: an ImPlot-style stairs
 * chart of crystal position, team progress and checkpoint progress, with
 * knockout and Limit Break icons.
 */
import React, { ReactNode, useLayoutEffect, useRef, useState } from 'react';
import {
  PvpStatsMatch,
  PvpStatsProgressPoint,
  PvpStatsTimeline,
} from 'main/types';
import { CC, TeamName, findPlayer, teamColor, timeSpan } from './ccData';
import { ActionIcon, JobIcon } from './imgui';

type Props = {
  match: PvpStatsMatch;
  timeline: PvpStatsTimeline;
  showKnockouts: boolean;
  showLimitBreaks: boolean;
  /** Timestamp used for LB icons (cast or impact). */
  lbTime: (lb: PvpStatsTimeline['limitBreaks'][number]) => number;
  describeKill: (k: PvpStatsTimeline['kills'][number]) => ReactNode;
  describeLb: (lb: PvpStatsTimeline['limitBreaks'][number]) => ReactNode;
  onSeekToEpoch?: (epochMs: number) => void;
};

type Series = {
  key: string;
  label: string;
  color: string;
  width: number;
  pts: { x: number; y: number }[];
};

const HEIGHT = 500;
const PAD = { l: 44, r: 12, t: 10, b: 40 };
const ICON = 25;

const CCProgressGraph = ({
  match,
  timeline,
  showKnockouts,
  showLimitBreaks,
  lbTime,
  describeKill,
  describeLb,
  onSeekToEpoch,
}: Props) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [tip, setTip] = useState<{
    x: number;
    y: number;
    node: ReactNode;
  } | null>(null);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const start = match.matchStart ?? match.dutyStart ?? 0;
  const end = match.matchEnd ?? start + (match.duration ?? 300) * 1000;
  const durSec = (end - start) / 1000;
  const xMax = durSec <= 300 ? 300 : Math.min(900, Math.ceil(durSec / 60) * 60);
  const local = match.localTeam;

  const dir = (team: TeamName) => {
    if (!local) return team === 'Astra' ? 1 : -1;
    return team === local ? 1 : -1;
  };

  const toPts = (
    raw: PvpStatsProgressPoint[] | undefined,
    sign: number,
    prependZero = false,
  ) => {
    if (!raw || raw.length === 0) return [];
    const pts = raw.map((p) => ({ x: (p.t - start) / 1000, y: sign * p.p }));
    if (prependZero) pts.unshift({ x: 0, y: 0 });
    pts.push({ x: durSec, y: pts[pts.length - 1].y });
    return pts;
  };

  const astraC = teamColor(local, 'Astra');
  const umbraC = teamColor(local, 'Umbra');

  const series: Series[] = [
    {
      key: 'ot',
      label: 'Overtime',
      color: CC.orange,
      width: 1,
      pts: [
        { x: 300, y: -100 },
        { x: 300, y: 100 },
      ],
    },
    {
      key: 'crystal',
      label: 'Crystal Position',
      color: CC.white,
      width: 1,
      pts: toPts(timeline.crystalPosition, local === 'Umbra' ? -1 : 1, true),
    },
    {
      key: 'astra',
      label: 'Astra Progress',
      color: astraC,
      width: 3,
      pts: toPts(timeline.teamProgress?.Astra, dir('Astra')),
    },
    {
      key: 'umbra',
      label: 'Umbra Progress',
      color: umbraC,
      width: 3,
      pts: toPts(timeline.teamProgress?.Umbra, dir('Umbra')),
    },
    {
      key: 'astraMid',
      label: 'Astra Checkpoint',
      color: astraC,
      width: 2,
      pts: toPts(timeline.teamMidProgress?.Astra, dir('Astra')),
    },
    {
      key: 'umbraMid',
      label: 'Umbra Checkpoint',
      color: umbraC,
      width: 2,
      pts: toPts(timeline.teamMidProgress?.Umbra, dir('Umbra')),
    },
  ];

  const plotW = Math.max(100, width - PAD.l - PAD.r);
  const plotH = HEIGHT - PAD.t - PAD.b;
  const xs = (x: number) =>
    PAD.l + (Math.max(0, Math.min(xMax, x)) / xMax) * plotW;
  const ys = (y: number) =>
    PAD.t + ((100 - Math.max(-100, Math.min(100, y))) / 200) * plotH;

  const stairs = (pts: { x: number; y: number }[]) => {
    if (pts.length === 0) return '';
    let d = `M${xs(pts[0].x)},${ys(pts[0].y)}`;
    for (let i = 1; i < pts.length; i += 1) {
      d += ` H${xs(pts[i].x)} V${ys(pts[i].y)}`;
    }
    return d;
  };

  const xTicks: number[] = [];
  for (let s = 0; s <= xMax; s += 60) xTicks.push(s);
  const yTicks = [-100, -50, 0, 50, 100];

  const isLocalSide = (team?: TeamName) =>
    team === local || (!local && team === 'Astra');

  const showTip = (e: React.MouseEvent, node: ReactNode) => {
    const r = wrapRef.current!.getBoundingClientRect();
    setTip({ x: e.clientX - r.left + 14, y: e.clientY - r.top + 14, node });
  };

  const icon = (
    key: string,
    sec: number,
    yVal: number,
    child: ReactNode,
    desc: ReactNode,
    epoch: number,
  ) => {
    if (sec < 0 || sec > xMax) return null;
    return (
      <div
        key={key}
        style={{
          position: 'absolute',
          left: xs(sec) - ICON / 2,
          top: ys(yVal) - ICON / 2,
          width: ICON,
          height: ICON,
          cursor: onSeekToEpoch ? 'pointer' : 'default',
        }}
        onMouseMove={(e) => showTip(e, desc)}
        onMouseLeave={() => setTip(null)}
        onClick={() => onSeekToEpoch?.(epoch)}
      >
        {child}
      </div>
    );
  };

  return (
    <div>
      {/* Legend (ImPlotLegendFlags.Horizontal | Outside, NorthWest) */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '2px 12px',
          marginBottom: 4,
        }}
      >
        {series.map((s) => (
          <span
            key={s.key}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              cursor: 'default',
              color: hidden[s.key] ? 'var(--im-text-disabled)' : undefined,
            }}
            onClick={() => setHidden((h) => ({ ...h, [s.key]: !h[s.key] }))}
          >
            <span
              style={{
                width: 10,
                height: 10,
                background: hidden[s.key] ? 'var(--im-text-disabled)' : s.color,
                opacity: s.key.endsWith('Mid') ? 0.4 : 1,
              }}
            />
            {s.label}
          </span>
        ))}
      </div>
      <div ref={wrapRef} style={{ position: 'relative', height: HEIGHT }}>
        <svg width={width} height={HEIGHT} style={{ display: 'block' }}>
          <rect
            x={PAD.l}
            y={PAD.t}
            width={plotW}
            height={plotH}
            fill="rgba(255,255,255,0.04)"
            stroke="rgba(110,110,128,0.5)"
          />
          {xTicks.map((t) => (
            <g key={`x${t}`}>
              <line
                x1={xs(t)}
                x2={xs(t)}
                y1={PAD.t}
                y2={PAD.t + plotH}
                stroke="rgba(255,255,255,0.12)"
              />
              <text
                x={xs(t)}
                y={PAD.t + plotH + 14}
                fill="#fff"
                fontSize={12}
                textAnchor="middle"
              >
                {timeSpan(t)}
              </text>
            </g>
          ))}
          {yTicks.map((t) => (
            <g key={`y${t}`}>
              <line
                x1={PAD.l}
                x2={PAD.l + plotW}
                y1={ys(t)}
                y2={ys(t)}
                stroke="rgba(255,255,255,0.12)"
              />
              <text
                x={PAD.l - 6}
                y={ys(t) + 4}
                fill="#fff"
                fontSize={12}
                textAnchor="end"
              >
                {t}
              </text>
            </g>
          ))}
          <text
            x={PAD.l + plotW / 2}
            y={HEIGHT - 6}
            fill="#fff"
            fontSize={12}
            textAnchor="middle"
          >
            Match Time
          </text>
          <clipPath id="cc-plot-clip">
            <rect x={PAD.l} y={PAD.t} width={plotW} height={plotH} />
          </clipPath>
          <g clipPath="url(#cc-plot-clip)">
            {series.map((s) =>
              hidden[s.key] || s.pts.length === 0 ? null : (
                <path
                  key={s.key}
                  d={stairs(s.pts)}
                  fill="none"
                  stroke={s.color}
                  strokeOpacity={s.key.endsWith('Mid') ? 0.4 : 1}
                  strokeWidth={s.width}
                />
              ),
            )}
          </g>
        </svg>

        {showKnockouts &&
          timeline.kills.map((k, i) => {
            const victim = findPlayer(
              match,
              k.victimWorld ? `${k.victim} ${k.victimWorld}` : k.victim,
            );
            return icon(
              `ko${i}`,
              (k.timestamp - start) / 1000,
              isLocalSide(victim?.team) ? -25 : 25,
              <JobIcon job={victim?.job} size={ICON} />,
              describeKill(k),
              k.timestamp,
            );
          })}

        {showLimitBreaks &&
          timeline.limitBreaks.map((lb, i) => {
            const actor = findPlayer(match, `${lb.actor} ${lb.actorWorld}`);
            const t = lbTime(lb);
            return icon(
              `lb${i}`,
              (t - start) / 1000,
              isLocalSide(actor?.team) ? 75 : -75,
              <ActionIcon id={lb.actionId} size={ICON} />,
              describeLb(lb),
              t,
            );
          })}

        {tip && (
          <div
            className="im-tooltip"
            style={{ position: 'absolute', left: tip.x, top: tip.y }}
          >
            {tip.node}
          </div>
        )}
      </div>
    </div>
  );
};

export default CCProgressGraph;
