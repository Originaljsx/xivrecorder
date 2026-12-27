/**
 * The match gauge shown over the replay, laid out like the game's own:
 * team names and progress, the clock, and a track with each team's best
 * progress, the checkpoints and the crystal.
 *
 * The frame and clock plate are cut from the game's gauge texture, fetched
 * from XIVAPI (public game data) like the job icons; if that is unavailable
 * the gauge is drawn without them.
 */
import React, { useEffect, useState } from 'react';
import {
  PvpStatsMatch,
  PvpStatsProgressPoint,
  PvpStatsTimeline,
} from 'main/types';
import { TeamName } from '../ccData';
import { Hover } from '../imgui';
import { iconUrl } from '../xivGameData';
import { ReplayModel, arenaTimerAt } from './replayModel';

const ATLAS =
  'https://v2.xivapi.com/api/asset?path=ui/uld/PvPMKSGauge_hr1.tex&format=png';
/** Where the pieces sit in the texture: x, y, width, height. */
const FRAME_BOX = [0, 0, 427, 60] as const;
const PLATE_BOX = [427, 0, 412, 60] as const;

/** The Heat Wave and Blackfeather Boost statuses. */
const TIMER_ICON = { heat: 214990, wind: 214981 };

const BLUE = '#3f8fe8';
const RED = '#e0453c';
const MATCH_SECONDS = 300;

type Sprites = { frame: string; plate: string };
let sprites: Promise<Sprites | null> | undefined;

/** Cut one piece out of the texture, trimmed to what is actually drawn. */
const cut = (img: HTMLImageElement, box: readonly number[]) => {
  const [x, y, w, h] = box;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  let x0 = w;
  let y0 = h;
  let x1 = 0;
  let y1 = 0;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      if (data[(j * w + i) * 4 + 3] < 24) continue;
      if (i < x0) x0 = i;
      if (i > x1) x1 = i;
      if (j < y0) y0 = j;
      if (j > y1) y1 = j;
    }
  }
  if (x1 <= x0 || y1 <= y0) return c.toDataURL();
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out
    .getContext('2d')!
    .drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL();
};

const loadSprites = () => {
  if (!sprites) {
    sprites = new Promise<Sprites | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          resolve({ frame: cut(img, FRAME_BOX), plate: cut(img, PLATE_BOX) });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        sprites = undefined;
        resolve(null);
      };
      img.src = ATLAS;
    });
  }
  return sprites;
};

/** Value of a stepped series at `epoch` (0 before its first point). */
export const progressAt = (
  series: PvpStatsProgressPoint[] | undefined,
  epoch: number,
) => {
  if (!series || series.length === 0) return 0;
  let lo = 0;
  let hi = series.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].t <= epoch) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found < 0 ? 0 : series[found].p;
};

const outline =
  '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 2px 3px rgba(0, 0, 0, 0.8)';

const Diamond = ({
  at,
  color,
  filled,
  size,
}: {
  at: number;
  color: string;
  filled: boolean;
  size: number;
}) => (
  <div
    style={{
      position: 'absolute',
      left: `${at * 100}%`,
      top: '50%',
      width: size,
      height: size,
      transform: 'translate(-50%, -50%) rotate(45deg)',
      background: filled ? color : '#111',
      border: `2px solid ${filled ? '#fff' : color}`,
      boxShadow: filled ? `0 0 6px ${color}` : undefined,
    }}
  />
);

type Props = {
  model: ReplayModel;
  match: PvpStatsMatch;
  timeline?: PvpStatsTimeline | null;
  /** Replay time in ms since t0. */
  time: number;
  /** Whether arena events are shown. */
  arena?: boolean;
};

const CrystalGauge = ({
  model,
  match,
  timeline,
  time,
  arena = true,
}: Props) => {
  const [art, setArt] = useState<Sprites | null>(null);
  useEffect(() => {
    let live = true;
    loadSprites().then((s) => live && setArt(s));
    return () => {
      live = false;
    };
  }, []);

  // Your team on the left in blue, as the game shows it.
  const left: TeamName = match.localTeam ?? 'Astra';
  const right: TeamName = left === 'Astra' ? 'Umbra' : 'Astra';
  // The timeline is on the PC's clock, the replay on the log's.
  const epoch = model.replay.t0 + time - model.clockOffset;
  const leftProgress = progressAt(timeline?.teamProgress?.[left], epoch);
  const rightProgress = progressAt(timeline?.teamProgress?.[right], epoch);
  const leftMid = progressAt(timeline?.teamMidProgress?.[left], epoch);
  const rightMid = progressAt(timeline?.teamMidProgress?.[right], epoch);
  // Positive crystal position is Astra's direction; each team pushes the
  // crystal away from its own side of the gauge.
  const raw = progressAt(timeline?.crystalPosition, epoch);
  const crystal = left === 'Astra' ? raw : -raw;

  const elapsed = (time - model.start) / 1000;
  const overtime = elapsed > MATCH_SECONDS;
  const remaining = Math.max(
    0,
    Math.ceil(MATCH_SECONDS - Math.max(0, elapsed)),
  );
  const clock = overtime
    ? 'OVERTIME'
    : `${Math.floor(remaining / 60)} : ${String(remaining % 60).padStart(2, '0')}`;

  const timer = arena ? arenaTimerAt(model, time) : undefined;

  const band = (color: string, side: 'left' | 'right') => ({
    flex: 1,
    display: 'flex',
    flexDirection: (side === 'left' ? 'row' : 'row-reverse') as
      | 'row'
      | 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: side === 'left' ? '0 18px 0 22px' : '0 22px 0 18px',
    background: `linear-gradient(${side === 'left' ? 90 : 270}deg, ${color}00, ${color}cc 22%, ${color}66)`,
  });
  const text = {
    fontStyle: 'italic' as const,
    fontWeight: 800,
    letterSpacing: 1.5,
    color: '#fff',
    textShadow: outline,
    whiteSpace: 'nowrap' as const,
  };
  const checkpoint = (progress: number, mid: number) =>
    progress >= 50 && mid < 100 ? ` · checkpoint ${Math.round(mid)}%` : '';

  return (
    <div
      style={{
        position: 'absolute',
        top: 6,
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'min(760px, calc(100% - 250px))',
        minWidth: 320,
        pointerEvents: 'none',
        fontFamily: '"Segoe UI", Tahoma, sans-serif',
        userSelect: 'none',
      }}
    >
      {/* Names, progress and the clock. */}
      <div style={{ display: 'flex', alignItems: 'stretch', height: 26 }}>
        <div style={band(BLUE, 'left')}>
          <span style={{ ...text, fontSize: 16 }}>{left.toUpperCase()}</span>
          <span style={{ ...text, fontSize: 16 }}>
            {timeline ? `${leftProgress.toFixed(1)}%` : ''}
          </span>
        </div>
        <div
          style={{
            width: 170,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: art
              ? `url(${art.plate}) center / 100% 100% no-repeat`
              : '#222',
            filter: 'brightness(0.32)',
          }}
        />
        <div style={band(RED, 'right')}>
          <span style={{ ...text, fontSize: 16 }}>{right.toUpperCase()}</span>
          <span style={{ ...text, fontSize: 16 }}>
            {timeline ? `${rightProgress.toFixed(1)}%` : ''}
          </span>
        </div>
        <span
          style={{
            ...text,
            position: 'absolute',
            left: '50%',
            top: 0,
            height: 26,
            lineHeight: '26px',
            transform: 'translateX(-50%)',
            fontSize: overtime ? 13 : 17,
            color: overtime ? '#ffb347' : '#fff',
          }}
        >
          {clock}
        </span>
      </div>

      {/* The track. */}
      {timeline && (
        <div style={{ position: 'relative', height: 26, marginTop: 1 }}>
          {art && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                borderStyle: 'solid',
                borderWidth: '0 24px',
                borderImage: `url(${art.frame}) 0 34 fill / 0 24px stretch`,
              }}
            />
          )}
          <div
            style={{
              position: 'absolute',
              left: 24,
              right: 24,
              top: 6,
              bottom: 6,
              background: '#101010',
              outline: art ? undefined : '1px solid #ddd',
            }}
          >
            {/* The enemy's best progress runs toward your side, yours
                toward theirs. */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                right: '50%',
                width: `${Math.min(100, rightProgress) / 2}%`,
                background: `linear-gradient(${RED}aa, ${RED})`,
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: '50%',
                width: `${Math.min(100, leftProgress) / 2}%`,
                background: `linear-gradient(${BLUE}aa, ${BLUE})`,
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: -2,
                bottom: -2,
                width: 1,
                background: 'rgba(255, 255, 255, 0.7)',
              }}
            />
            <Diamond at={0.25} color={BLUE} filled={false} size={10} />
            <Diamond at={0.75} color={RED} filled={false} size={10} />
            <Diamond
              at={0.5 + Math.max(-100, Math.min(100, crystal)) / 200}
              color={crystal >= 0 ? BLUE : RED}
              filled
              size={13}
            />
          </div>
        </div>
      )}
      {timeline && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 11,
            color: '#ddd',
            textShadow: outline,
            padding: '1px 22px 0',
          }}
        >
          <span>{checkpoint(leftProgress, leftMid).replace(' · ', '')}</span>
          <span>{checkpoint(rightProgress, rightMid).replace(' · ', '')}</span>
        </div>
      )}
      {/* A heat wave or turbulence, with the seconds it has left. */}
      {timer && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            left: '50%',
            transform: 'translateX(-50%)',
            textAlign: 'center',
            pointerEvents: 'auto',
          }}
        >
          <Hover tip={timer.tip} block>
            <img
              src={iconUrl(TIMER_ICON[timer.kind])}
              alt={timer.kind === 'heat' ? 'Heat Wave' : 'Turbulence'}
              width={27}
              height={36}
              style={{ display: 'block', margin: '2px auto 0' }}
            />
            <span
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: '#fff',
                textShadow: outline,
                whiteSpace: 'nowrap',
              }}
            >
              {timer.text}
            </span>
          </Hover>
        </div>
      )}
    </div>
  );
};

export default CrystalGauge;
