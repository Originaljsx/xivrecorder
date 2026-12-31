import type { PvpStatsSnapshot } from 'main/types';
import { getStatus, iconUrl } from './gameData';

const SHIELD = '#00e6e6';

const Bar = ({
  height,
  parts,
}: {
  height: number;
  /** In percent. */
  parts: { from: number; to: number; color: string }[];
}) => (
  <div style={{ position: 'relative', background: '#333', height }}>
    {parts.map(({ from, to, color }) => (
      <div
        key={`${from} ${color}`}
        style={{
          position: 'absolute',
          inset: `0 ${100 - to}% 0 ${from}%`,
          background: color,
        }}
      />
    ))}
  </div>
);

const Statuses = ({
  statuses,
  category,
}: Pick<PvpStatsSnapshot, 'statuses'> & { category: number }) => (
  <div className="flex flex-wrap gap-0.5 empty:hidden">
    {statuses.map(([id, stacks]) => {
      const status = getStatus(id);
      if (status?.category !== category) return null;
      const stacked = stacks > 0 && stacks <= (status.maxStacks ?? 0);
      return (
        <img
          key={id}
          src={iconUrl(status.icon + (stacked ? stacks - 1 : 0))}
          alt={status.name}
          height={30}
        />
      );
    })}
  </div>
);

const percent = (n: number, max: number) =>
  Math.min(100, (100 * n) / Math.max(1, max));

/** HP, shield, MP and statuses at a point in time. */
const PlayerSnapshot = ({ snapshot }: { snapshot: PvpStatsSnapshot }) => {
  const { shield, statuses } = snapshot;
  const hp = percent(snapshot.hp, snapshot.maxHp);
  const end = Math.min(100, hp + shield);
  return (
    <div className="flex flex-col gap-0.5" style={{ width: 200 }}>
      <Bar
        height={20}
        parts={[
          { from: 0, to: hp, color: '#82b538' },
          { from: hp, to: end, color: SHIELD },
          // What doesn't fit after the HP starts again at the left.
          { from: 0, to: Math.min(100, hp + shield - end), color: SHIELD },
        ]}
      />
      <Bar
        height={10}
        parts={[
          {
            from: 0,
            to: percent(snapshot.mp, snapshot.maxMp),
            color: '#bd4078',
          },
        ]}
      />
      <Statuses statuses={statuses} category={1} />
      <Statuses statuses={statuses} category={2} />
    </div>
  );
};

export default PlayerSnapshot;
