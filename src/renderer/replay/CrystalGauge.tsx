/**
 * Match gauge, same layout as in game. The frame and clock are cut from the
 * game's texture on XIVAPI, and left out if that fails.
 */
import type {
  PvpStatsMatch,
  PvpStatsProgressPoint,
  PvpStatsTimeline,
} from 'main/types';
import type { CSSProperties } from 'react';
import { iconUrl } from '../stats/gameData';
import { Hover } from '../stats/imgui';
import { arenaTimerAt } from './arena';
import { loadImage } from './floorPlan';
import type { ReplayModel } from './model';
import { cached, newCanvas, useLoaded } from './models';

const ATLAS =
  'https://v2.xivapi.com/api/asset?path=ui/uld/PvPMKSGauge_hr1.tex&format=png';

const BLUE = '#3f8fe8';
const RED = '#e0453c';
const MATCH_SECONDS = 300;

type Box = [x: number, y: number, width: number, height: number];

/** Cuts out one piece and trims transparent edges. */
const cut = (image: HTMLImageElement, [x, y, w, h]: Box) => {
  const canvas = newCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No canvas');
  ctx.drawImage(image, x, y, w, h, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const isEmpty = (column: number, row: number) =>
    (data[(row * w + column) * 4 + 3] ?? 0) < 24;
  const rows = [...Array(h).keys()];
  const columns = [...Array(w).keys()];
  const usedX = columns.filter((i) => rows.some((j) => !isEmpty(i, j)));
  const usedY = rows.filter((j) => columns.some((i) => !isEmpty(i, j)));
  const [left = 0, right = w - 1] = [usedX[0], usedX.at(-1)];
  const [top = 0, bottom = h - 1] = [usedY[0], usedY.at(-1)];
  const out = newCanvas(right - left + 1, bottom - top + 1);
  out.getContext('2d')?.drawImage(canvas, -left, -top);
  return out.toDataURL();
};

const loadArt = cached('Gauge', async (url: string) => {
  const image = await loadImage(url);
  return {
    frame: cut(image, [0, 0, 427, 60]),
    plate: cut(image, [427, 0, 412, 60]),
  };
});

/** 0 before the first point. */
const progressAt = (series: PvpStatsProgressPoint[] = [], epoch: number) =>
  series.findLast(({ t }) => t <= epoch)?.p ?? 0;

const OUTLINE =
  '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 2px 3px rgba(0, 0, 0, 0.8)';

const TeamBand = ({
  name,
  progress,
  color,
  isLeft,
}: {
  name: string;
  progress: string;
  color: string;
  isLeft: boolean;
}) => (
  <div
    className={`flex flex-1 items-center justify-between text-[16px] ${
      isLeft ? 'pl-[22px] pr-[18px]' : 'flex-row-reverse pl-[18px] pr-[22px]'
    }`}
    style={{
      background: `linear-gradient(${isLeft ? 90 : 270}deg, ${color}00, ${color}cc 22%, ${color}66)`,
    }}
  >
    <span>{name.toUpperCase()}</span>
    <span>{progress}</span>
  </div>
);

/** `at` is 0-1 along the track. */
const Diamond = ({
  at,
  color,
  isCrystal = false,
}: {
  at: number;
  color: string;
  isCrystal?: boolean;
}) => {
  const size = isCrystal ? 13 : 10;
  const style: CSSProperties = {
    left: `${at * 100}%`,
    width: size,
    height: size,
    background: isCrystal ? color : '#111',
    border: `2px solid ${isCrystal ? '#fff' : color}`,
    boxShadow: isCrystal ? `0 0 6px ${color}` : undefined,
  };
  return (
    <div
      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rotate-45"
      style={style}
    />
  );
};

const Track = ({
  frame,
  left,
  right,
  crystal,
}: {
  frame: string | undefined;
  left: number;
  right: number;
  crystal: number;
}) => (
  <div className="relative mt-px h-[26px]">
    {frame && (
      <div
        className="absolute inset-0 border-x-[24px] border-solid"
        style={{
          borderImage: `url(${frame}) 0 34 fill / 0 24px stretch`,
        }}
      />
    )}
    <div
      className="absolute inset-x-6 inset-y-1.5 bg-[#101010]"
      style={{ outline: frame ? undefined : '1px solid #ddd' }}
    >
      {/* Best progress of each team, towards the other side. */}
      <div
        className="absolute inset-y-0 right-1/2"
        style={{
          width: `${Math.min(100, right) / 2}%`,
          background: `linear-gradient(${RED}aa, ${RED})`,
        }}
      />
      <div
        className="absolute inset-y-0 left-1/2"
        style={{
          width: `${Math.min(100, left) / 2}%`,
          background: `linear-gradient(${BLUE}aa, ${BLUE})`,
        }}
      />
      <div className="absolute -inset-y-0.5 left-1/2 w-px bg-white/70" />
      <Diamond at={0.25} color={BLUE} />
      <Diamond at={0.75} color={RED} />
      <Diamond
        at={0.5 + Math.max(-100, Math.min(100, crystal)) / 200}
        color={crystal >= 0 ? BLUE : RED}
        isCrystal
      />
    </div>
  </div>
);

type Props = {
  model: ReplayModel;
  match: PvpStatsMatch;
  timeline: PvpStatsTimeline | undefined;
  /** ms since t0. */
  time: number;
  /** Shows the countdown of a heat wave or turbulence. */
  showTimer: boolean;
};

const CrystalGauge = ({ model, match, timeline, time, showTimer }: Props) => {
  const { value: art } = useLoaded(loadArt, ATLAS);

  // Own team on the left, like in game.
  const left = match.localTeam ?? 'Astra';
  const right = left === 'Astra' ? 'Umbra' : 'Astra';
  const epoch = time - model.offset;
  const teams = ([left, right] as const).map((team) => {
    const progress = progressAt(timeline?.teamProgress[team], epoch);
    const mid = progressAt(timeline?.teamMidProgress[team], epoch);
    return {
      progress,
      text: timeline ? `${progress.toFixed(1)}%` : '',
      checkpoint:
        progress >= 50 && mid < 100 ? `checkpoint ${Math.round(mid)}%` : '',
    };
  });
  const [own, enemy] = teams;
  // Positive is towards Astra's goal.
  const crystal = progressAt(timeline?.crystalPosition, epoch);

  const elapsed = Math.max(0, (time - model.start) / 1000);
  const isOvertime = elapsed > MATCH_SECONDS;
  const remaining = Math.ceil(MATCH_SECONDS - elapsed);
  const clock = `${Math.floor(remaining / 60)} : ${String(remaining % 60).padStart(2, '0')}`;
  const timer = showTimer ? arenaTimerAt(model.arena, time) : undefined;

  return (
    <div
      className="pointer-events-none absolute left-1/2 top-1.5 min-w-80 -translate-x-1/2 select-none"
      style={{
        width: 'min(760px, calc(100% - 250px))',
        fontFamily: '"Segoe UI", Tahoma, sans-serif',
        textShadow: OUTLINE,
      }}
    >
      <div className="flex h-[26px] whitespace-nowrap font-extrabold italic tracking-[1.5px] text-white">
        <TeamBand name={left} progress={own?.text ?? ''} color={BLUE} isLeft />
        <div
          className="w-[170px] shrink-0"
          style={{
            background: art
              ? `url(${art.plate}) center / 100% 100% no-repeat`
              : '#222',
            filter: 'brightness(0.32)',
          }}
        />
        <TeamBand
          name={right}
          progress={enemy?.text ?? ''}
          color={RED}
          isLeft={false}
        />
        <span
          className={`absolute left-1/2 top-0 -translate-x-1/2 leading-[26px] ${
            isOvertime ? 'text-[13px] text-[#ffb347]' : 'text-[17px]'
          }`}
        >
          {isOvertime ? 'OVERTIME' : clock}
        </span>
      </div>

      {timeline && (
        <>
          <Track
            frame={art?.frame}
            left={own?.progress ?? 0}
            right={enemy?.progress ?? 0}
            crystal={left === 'Astra' ? crystal : -crystal}
          />
          <div className="flex justify-between px-[22px] pt-px text-[11px] text-[#ddd]">
            <span>{own?.checkpoint}</span>
            <span>{enemy?.checkpoint}</span>
          </div>
        </>
      )}
      {timer && (
        <div className="pointer-events-auto absolute left-1/2 top-full -translate-x-1/2 text-center">
          <Hover tip={timer.tip} block>
            <img
              className="mx-auto mt-0.5 block"
              src={iconUrl(timer.icon)}
              alt={timer.name}
              width={27}
              height={36}
            />
            <span className="whitespace-nowrap text-[13px] font-bold text-white">
              {timer.text}
            </span>
          </Hover>
        </div>
      )}
    </div>
  );
};

export default CrystalGauge;
