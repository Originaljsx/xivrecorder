import { t } from '../lang';
import type { Match } from '../types';
import { useMemo } from 'react';
import Chart from './Chart';
import { computeCredit } from './compute';
import {
  arenaName,
  CC,
  localDateTime,
  rankString,
  winDiffColor,
} from './match';

const SILVER = 'rgba(230,232,250,0.2)';
const TIERS = [
  { from: -5700, to: -4800, color: 'rgba(138,120,84,0.2)' },
  { from: -4800, to: -3900, color: SILVER },
  { from: -3900, to: -2700, color: 'rgba(204,158,51,0.2)' },
  { from: -2700, to: -1500, color: SILVER },
  { from: -1500, to: 0, color: 'rgba(38,245,204,0.2)' },
];

/** Rank over time. */
const CreditGraph = ({
  matches,
  onOpen,
}: {
  matches: Match[];
  onOpen: (match: Match) => void;
}) => {
  const played = useMemo(() => computeCredit(matches), [matches]);
  const first = played[0];
  const last = played.at(-1);
  if (!first || !last) {
    return (
      <span className="im-disabled">
        {t('No ranked matches for given filters.')}
      </span>
    );
  }
  const credits = played.flatMap((p) => [p.before, p.after]);
  const lowest = Math.min(...credits);
  const highest = Math.max(...credits);
  const pad = Math.max(100, (highest - lowest) * 0.08);
  const [y0, y1] = [lowest - pad, highest + pad];
  const [x0, x1] = [first.start, last.end];
  const step = 10 ** Math.floor(Math.log10(y1 - y0)) / 2;
  const lowestTick = Math.ceil(y0 / step);
  const ticks = Math.floor(y1 / step) - lowestTick + 1;
  return (
    <Chart
      xRange={[x0, x1]}
      yRange={[y0, y1]}
      xTicks={[0, 1, 2, 3, 4, 5].map((i) => {
        const at = x0 + ((x1 - x0) * i) / 5;
        return { at, label: new Date(at).toISOString().slice(0, 10) };
      })}
      yTicks={Array.from({ length: ticks }, (_, i) => {
        const at = (lowestTick + i) * step;
        return { at, label: String(Math.round(at)) };
      })}
      xLabel={t('UTC Time')}
      drawing={({ x, y, hover }) => (
        <>
          {TIERS.map(({ from, to, color }) => (
            <rect
              key={from}
              x={x(x0)}
              width={x(x1) - x(x0)}
              y={y(to)}
              height={y(from) - y(to)}
              fill={color}
            />
          ))}
          <polyline
            points={played
              .map(
                (p) => `${x(p.start)},${y(p.before)} ${x(p.end)},${y(p.after)}`,
              )
              .join(' ')}
            stroke={CC.white}
            strokeWidth={5}
            strokeLinejoin="round"
          />
          {played
            .filter((p) => p.after !== p.before)
            .map(({ match, start, end, before, after }) => (
              <line
                key={match.id}
                className="cursor-pointer"
                x1={x(start)}
                y1={y(before)}
                x2={x(end)}
                y2={y(after)}
                stroke={winDiffColor(after - before)}
                strokeWidth={after > before ? 5 : 10}
                onClick={() => onOpen(match)}
                {...hover(
                  <>
                    <div>{localDateTime(start)}</div>
                    <div>{arenaName(match.arena)}</div>
                    <div>
                      {rankString(match.rankBefore)} →{' '}
                      {rankString(match.rankAfter)}
                    </div>
                  </>,
                )}
              />
            ))}
        </>
      )}
    />
  );
};

export default CreditGraph;
