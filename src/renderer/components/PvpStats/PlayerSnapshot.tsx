/**
 * How a player was at a moment on the timeline: HP with the shield over it,
 * MP, then their buffs and debuffs. Laid out like the plugin's
 * WindowManager.DrawPlayerSnapshot.
 */
import React from 'react';
import { PvpStatsSnapshot } from 'main/types';
import { getStatus, iconUrl } from './xivGameData';

const WIDTH = 200;
const SHIELD = '#00e6e6';

const PlayerSnapshot = ({ snapshot }: { snapshot: PvpStatsSnapshot }) => {
  const share = (n: number, of: number) =>
    Math.min(100, (100 * n) / Math.max(1, of));
  const hp = share(snapshot.hp, snapshot.maxHp);
  // What does not fit after the HP starts again from the left.
  const after = Math.min(snapshot.shield, 100 - hp);
  const before = Math.min(100, snapshot.shield - after);
  const bar = (left: number, width: number, background: string) => (
    <div
      style={{
        position: 'absolute',
        left: `${left}%`,
        top: 0,
        bottom: 0,
        width: `${width}%`,
        background,
      }}
    />
  );
  const icons = (category: number) => {
    const list = snapshot.statuses.flatMap(([id, stacks]) => {
      const row = getStatus(id);
      if (!row || row.category !== category) return [];
      const stacked = stacks > 0 && stacks <= (row.maxStacks ?? 0);
      return [
        { id, name: row.name, icon: row.icon + (stacked ? stacks - 1 : 0) },
      ];
    });
    if (list.length === 0) return null;
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
        {list.map((s, i) => (
          <img
            // eslint-disable-next-line react/no-array-index-key
            key={`${s.id}-${i}`}
            src={iconUrl(s.icon)}
            alt={s.name}
            height={30}
          />
        ))}
      </div>
    );
  };
  const frame = { position: 'relative', background: '#333' } as const;
  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', gap: 2, width: WIDTH }}
    >
      <div style={{ ...frame, height: 20 }}>
        {bar(0, hp, '#82b538')}
        {after > 0 && bar(hp, after, SHIELD)}
        {before > 0 && bar(0, before, SHIELD)}
      </div>
      <div style={{ ...frame, height: 10 }}>
        {bar(0, share(snapshot.mp, snapshot.maxMp), '#bd4078')}
      </div>
      {icons(1)}
      {icons(2)}
    </div>
  );
};

export default PlayerSnapshot;
