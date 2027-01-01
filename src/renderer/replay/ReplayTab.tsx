/** "Replay" tab of the match details. */
import { Pause, Play, SkipBack } from 'lucide-react';
import type {
  CCLogStats,
  CCReplay,
  PvpStatsMatch,
  PvpStatsTimeline,
} from 'main/types';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { api } from '../ipc';
import { useGameData } from '../stats/gameData';
import { ImButton, ImCheckbox, ImCombo, ImTabBar } from '../stats/imgui';
import { CC, matchDuration, shortName, startOfMatch } from '../stats/match';
import type { View as MatchView } from '../stats/view';
import { trackPointer } from '../utils';
import CrystalGauge from './CrystalGauge';
import { SELECT, gaugeOf } from './draw';
import Feed from './Feed';
import { planFromTerrain, useFloorPlan } from './floorPlan';
import { buildModel, matchClock, type Actor, type ReplayModel } from './model';
import { useArenaModel, useModels } from './models';
import { DEFAULT_OPTIONS, type ViewOptions } from './options';
import Replay2D from './Replay2D';
import Replay3D from './Replay3D';
import Roster from './Roster';
import { modelNames } from './scene';
import { buildTerrain } from './terrain';
import { spansAt, stateAt } from './track';

const SPEEDS = ['0.25x', '0.5x', '1x', '2x', '4x', '8x'] as const;
const MODES = ['3D', '2D', 'Simple 2D'] as const;

type View = {
  mode: (typeof MODES)[number];
  speed: (typeof SPEEDS)[number];
  /** Actor index. */
  selected: number | undefined;
  options: ViewOptions;
  /** 3D only. Off uses the plain floor plan. */
  gameArena: boolean;
  /** Cuts off ceilings above head height. */
  hideRoof: boolean;
};

const DEFAULT_VIEW: View = {
  mode: '3D',
  speed: '1x',
  selected: undefined,
  options: DEFAULT_OPTIONS,
  gameArena: true,
  hideRoof: true,
};

/** By match, so reopening a replay continues where it was. */
const views = new Map<string, View>();
const times = new Map<string, number>();

/** Shown before the gates open and after the match ends. */
const LEAD_IN_MS = 3000;
const LEAD_OUT_MS = 4000;

/** Undefined while loading, null if there's none. */
const useReplay = (match: PvpStatsMatch) => {
  const { id } = match;
  const [replay, setReplay] = useState<CCReplay | null>();
  const start = startOfMatch(match);
  const end = match.matchEnd ?? start + (matchDuration(match) ?? 0) * 1000;
  useEffect(() => {
    let live = true;
    setReplay(undefined);
    const load = async () =>
      end > start ? api.getReplay({ id, start, end }) : null;
    void load()
      .catch(() => null)
      .then((result) => live && setReplay(result));
    return () => {
      live = false;
    };
  }, [id, start, end]);
  return replay;
};

/** A ref with the time for the views, and a state a few times a second. */
const usePlayback = (
  key: string,
  first: number,
  last: number,
  rate: number,
) => {
  const time = useRef(times.get(key) ?? first);
  const [shownTime, setShownTime] = useState(time.current);
  const [isPlaying, setPlaying] = useState(false);

  const seek = useCallback(
    (t: number) => {
      time.current = Math.max(first, Math.min(last, t));
      times.set(key, time.current);
      setShownTime(time.current);
    },
    [key, first, last],
  );
  useEffect(() => {
    if (!isPlaying) return undefined;
    let frame = 0;
    let before = performance.now();
    let shown = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const passed = Math.min(100, now - before);
      before = now;
      time.current = Math.min(last, time.current + passed * rate);
      const isOver = time.current >= last;
      if (isOver) setPlaying(false);
      if (!isOver && now - shown <= 100) return;
      shown = now;
      seek(time.current);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [isPlaying, last, rate, seek]);

  const togglePlay = () => {
    if (!isPlaying && time.current >= last) seek(first);
    setPlaying(!isPlaying);
  };
  const pause = () => setPlaying(false);
  return { time, shownTime, isPlaying, seek, togglePlay, pause };
};

type Checkbox = {
  option: keyof ViewOptions;
  label: string;
  tip?: string;
  /** Hidden if there's nothing to show. Always there if not set. */
  isUsed?: (model: ReplayModel) => boolean;
};

const CHECKBOXES: Checkbox[] = [
  { option: 'names', label: 'Names' },
  { option: 'trails', label: 'Trails' },
  { option: 'effects', label: 'Actions' },
  {
    option: 'lbs',
    label: 'LBs',
    tip: 'The circles of Mesotes and Advent of Chocobastion, with the seconds left. Also the animations of the other limit breaks.',
    isUsed: ({ limitUses, limitCircles }) =>
      limitUses.length > 0 || limitCircles.some((c) => c.isLimitBreak),
  },
  {
    option: 'abilities',
    label: 'Abilities',
    tip: 'The circles of Seraph, Bishop Autoturret, Doton and Salted Earth, with the seconds left.',
    isUsed: ({ limitCircles }) => limitCircles.some((c) => !c.isLimitBreak),
  },
  {
    option: 'arena',
    label: 'Events',
    tip: "The arena's events: bombs and the orbs they leave, feathers, tornadoes and green orbs, the clockwork yojimbo and onmyoji and Kageyama's gold, geysers and sandpit creatures. A number is the seconds until it goes off.",
    isUsed: ({ arena: { markers, casts, heatWaves } }) =>
      markers.length + casts.length + heatWaves.length > 0,
  },
  {
    option: 'statuses',
    label: 'Buffs and CC',
    tip: "Guard, Chiten, Snake Scales, Mesotes and Lype from the sage's limit break, the Warden's Paean and Warden's Grace, Resilience from Purify, the paladin's and dark knight's invulnerability, Death Link from the ninja's limit break, and crowd control, with the seconds left.",
  },
  {
    option: 'signs',
    label: 'Marks',
    tip: "Target marks, like Attack 1. Only your team's, since the game doesn't show you the enemy's.",
    isUsed: ({ actors }) => actors.some((a) => a.signs.length > 0),
  },
  {
    option: 'amps',
    label: 'Amps and vulns',
    tip: 'Everything that makes a player deal or take more damage, such as Embolden, Celestial River, Chain Stratagem and Kuzushi, with the seconds left.',
  },
  {
    option: 'uses',
    label: 'Last action',
    tip: 'The last action each player used, right of their HP bar.',
    isUsed: ({ actors }) => actors.some((a) => a.uses.length > 0),
  },
  {
    option: 'kits',
    label: 'Kits',
    tip: 'Medicine kits. One shows while it is on the ground, and counts down 30s after someone takes it.',
    isUsed: ({ kits }) => kits !== undefined,
  },
  { option: 'targets', label: 'Targets' },
  { option: 'follow', label: 'Follow' },
];

const SelectedPlayer = ({ actor, t }: { actor: Actor; t: number }) => {
  const state = stateAt(actor.track, t);
  const gauge = gaugeOf(actor, state, t);
  const statuses = spansAt(actor.statuses, t)
    .filter((s) => s.name)
    .map(({ name, to }) =>
      Number.isFinite(to) ? `${name} ${((to - t) / 1000).toFixed(0)}s` : name,
    );
  return (
    <div className="leading-4">
      <span style={{ color: CC.yellow }}>{shortName(actor.name)}</span> · MP{' '}
      {state.mp}
      {gauge !== undefined && ` · Limit gauge ${Math.round(gauge * 100)}%`}
      <div style={{ color: CC.grey }}>
        {statuses.join(', ') || 'No statuses'}
      </div>
    </div>
  );
};

const Scrubber = ({
  model,
  t,
  first,
  last,
  selected,
  onSeek,
}: {
  model: ReplayModel;
  t: number;
  first: number;
  last: number;
  selected: Actor | undefined;
  onSeek: (t: number) => void;
}) => {
  const at = (time: number) => `${((time - first) / (last - first)) * 100}%`;
  const press = (e: PointerEvent<HTMLDivElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    const seek = ({ clientX }: { clientX: number }) =>
      onSeek(first + ((clientX - left) / width) * (last - first));
    seek(e);
    trackPointer(seek);
  };
  return (
    <div
      className="relative h-[22px] shrink-0 cursor-pointer select-none bg-[var(--im-frame-bg)]"
      onPointerDown={press}
    >
      <div
        className="absolute inset-y-0 left-0 bg-black/45"
        style={{ width: at(model.start) }}
      />
      <div
        className="absolute inset-y-0 right-0 bg-black/45"
        style={{ left: at(model.end) }}
      />
      <div
        className="absolute inset-y-0 left-0 bg-white/15"
        style={{ width: at(t) }}
      />
      {model.deaths.map((death) => {
        const actor = model.actors[death.s];
        const isSelected = actor === selected;
        return (
          <div
            key={`${death.s} ${death.t}`}
            title={`${matchClock(model, death.t)} ${actor?.name} knocked out`}
            className={`absolute -ml-px w-0.5 ${isSelected ? 'inset-y-0' : 'inset-y-[5px]'}`}
            style={{
              left: at(death.t),
              background: isSelected ? SELECT : actor?.color,
            }}
          />
        );
      })}
      <div
        className="absolute -inset-y-0.5 -ml-px w-0.5 bg-white"
        style={{ left: at(t) }}
      />
    </div>
  );
};

type Props = {
  match: PvpStatsMatch;
  timeline: PvpStatsTimeline | undefined;
  log: CCLogStats | null | undefined;
  /** What's chosen in the other tabs. */
  view: MatchView;
  changeView: (changes: Partial<MatchView>) => void;
  /** Epoch ms on the plugin's clock, like the other times here. */
  onSeek?: ((epoch: number) => void) | undefined;
  /** Where the recording is, if one is open. */
  getVideoTime?: (() => number | undefined) | undefined;
  onShowVideo: () => void;
  /** Where to start, instead of where it was left. */
  openAt?: number | undefined;
  paused: boolean;
};

const Player = ({
  replay,
  match,
  timeline,
  log,
  view: matchView,
  changeView,
  onSeek,
  getVideoTime,
  onShowVideo,
  openAt,
  paused,
}: Props & { replay: CCReplay }) => {
  const model = useMemo(
    () => buildModel(replay, match, timeline),
    [replay, match, timeline],
  );
  const terrain = useMemo(() => buildTerrain(replay), [replay]);
  const walked = useMemo(() => planFromTerrain(terrain), [terrain]);
  const plan = useFloorPlan(replay.zone) ?? walked;
  const limitBreaks = useMemo(
    () => new Set(timeline?.limitBreaks.map((lb) => lb.actionId)),
    [timeline],
  );
  useGameData(
    useMemo(
      () => [...new Set(model.actors.flatMap((a) => a.uses.map((u) => u.id)))],
      [model],
    ),
  );

  const [view, setView] = useState(views.get(match.id) ?? DEFAULT_VIEW);
  const change = (changes: Partial<View>) => {
    const next = { ...view, ...changes };
    views.set(match.id, next);
    setView(next);
  };
  const { mode, speed, options, gameArena, hideRoof } = view;
  const selected = model.actors[view.selected ?? -1];
  const isSimple = mode === 'Simple 2D' || (mode === '3D' && !gameArena);

  const names = useMemo(
    () => (isSimple ? [] : modelNames(model)),
    [model, isSimple],
  );
  useModels(names);
  const arena = useArenaModel(isSimple ? undefined : replay.zone);

  const first = Math.max(0, model.start - LEAD_IN_MS);
  const last = Math.min(replay.length, model.end + LEAD_OUT_MS);
  const [isAway, setAway] = useState(false);
  const playback = usePlayback(match.id, first, last, parseFloat(speed));
  const { time, shownTime, isPlaying, pause } = playback;
  const seek = useCallback(
    (t: number) => {
      playback.seek(t);
      setAway(false);
    },
    [playback.seek],
  );
  const togglePlay = () => {
    if (!isPlaying) setAway(false);
    playback.togglePlay();
  };
  useEffect(() => {
    if (openAt !== undefined) seek(openAt + model.offset);
  }, [openAt, model, seek]);
  useEffect(() => {
    if (paused) pause();
  }, [paused]);

  const toVideo = () => onSeek?.(time.current - model.offset);
  const fromVideo = () => {
    const epoch = getVideoTime?.();
    if (epoch !== undefined) seek(epoch + model.offset);
  };

  const onSelect = (actor: Actor | undefined) =>
    change({ selected: actor?.index });
  const shared = {
    model,
    terrain,
    plan,
    arena: arena.value,
    isSimple,
    time,
    selected,
    onSelect,
    options,
  };

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-1.5 outline-none"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLSelectElement) return;
        if (e.key === ' ') {
          e.preventDefault();
          togglePlay();
        }
        if (e.key === 'ArrowLeft') seek(time.current - 5000);
        if (e.key === 'ArrowRight') seek(time.current + 5000);
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <ImTabBar
          tabs={MODES}
          active={mode}
          onChange={(next) => change({ mode: next })}
        />
        <ImButton icon tip="Back to the start" onClick={() => seek(first)}>
          <SkipBack size={12} />
        </ImButton>
        <ImButton icon tip="Play / pause (Space)" onClick={togglePlay}>
          {isPlaying ? <Pause size={12} /> : <Play size={12} />}
        </ImButton>
        <ImCombo
          value={speed}
          options={SPEEDS}
          onChange={(next) => change({ speed: next })}
          width={68}
        />
        <span className="min-w-[86px] tabular-nums">
          {matchClock(model, shownTime)} / {matchClock(model, model.end)}
        </span>
        {CHECKBOXES.filter(({ isUsed }) => !isUsed || isUsed(model)).map(
          ({ option, label, tip }) => (
            <ImCheckbox
              key={option}
              checked={options[option]}
              onChange={(isOn) =>
                change({ options: { ...options, [option]: isOn } })
              }
              label={label}
              {...(tip && { tip })}
            />
          ),
        )}
        {mode === '3D' && (
          <ImCheckbox
            checked={gameArena}
            onChange={(isOn) => change({ gameArena: isOn })}
            label="Game arena"
          />
        )}
        {mode === '3D' && gameArena && (
          <ImCheckbox
            checked={hideRoof}
            onChange={(isOn) => change({ hideRoof: isOn })}
            label="Hide roof"
          />
        )}
        {onSeek && (
          <>
            <ImButton
              tip="Jump the recording to this moment and get this window out of the way. Expand it again from its title bar; the replay stays where you left it."
              onClick={() => {
                toVideo();
                pause();
                onShowVideo();
              }}
            >
              Watch video
            </ImButton>
            <ImButton
              tip="Jump the recording to this moment, keeping this window open"
              onClick={toVideo}
            >
              Sync video
            </ImButton>
          </>
        )}
        {getVideoTime && (
          <ImButton
            tip="Jump the replay to where the recording is now"
            onClick={fromVideo}
          >
            From video
          </ImButton>
        )}
      </div>

      <div className="flex min-h-0 flex-1 gap-1.5">
        <div className="relative min-w-0 flex-1 overflow-hidden border border-solid border-[var(--im-border)]">
          {mode === '3D' ? (
            <Replay3D {...shared} hideRoof={hideRoof} />
          ) : (
            <Replay2D {...shared} />
          )}
          <CrystalGauge
            model={model}
            match={match}
            timeline={timeline}
            time={shownTime}
            showTimer={options.arena}
          />
          {arena.isLoading && (
            <div
              className="pointer-events-none absolute bottom-1.5 left-2"
              style={{ color: CC.grey }}
            >
              Loading the arena…
            </div>
          )}
        </div>
        <div className="flex min-h-0 w-[236px] flex-col gap-1.5">
          <Roster
            model={model}
            t={shownTime}
            options={options}
            selected={selected}
            onSelect={onSelect}
          />
          {selected && <SelectedPlayer actor={selected} t={shownTime} />}
          <Feed
            model={model}
            t={shownTime}
            selected={selected}
            limitBreaks={limitBreaks}
            match={match}
            timeline={timeline}
            log={log}
            view={matchView}
            change={changeView}
            onSeek={seek}
            isAway={isAway}
            setAway={setAway}
          />
        </div>
      </div>

      <Scrubber
        model={model}
        t={shownTime}
        first={first}
        last={last}
        selected={selected}
        onSeek={seek}
      />
    </div>
  );
};

const ReplayTab = (props: Props) => {
  const replay = useReplay(props.match);
  if (replay === undefined) return <div>Reading the IINACT log…</div>;
  if (replay === null)
    return (
      <div style={{ color: CC.grey }}>
        No replay for this match. Replays are built from the IINACT network log,
        and no log in the configured IINACT folder covers this match.
      </div>
    );
  return <Player {...props} replay={replay} />;
};

export default ReplayTab;
