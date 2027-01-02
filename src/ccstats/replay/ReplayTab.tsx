/** "Replay" tab of the match details. */
import { t as tr } from '../lang';
import type { Match, MatchStats, MatchTimeline, Replay } from '../types';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { api } from '../api';
import { withPluginCrystal } from '../data/plugin';
import {
  Hover,
  ImButton,
  ImCheckbox,
  ImCombo,
  Lines,
  Tooltip,
} from '../stats/imgui';
import {
  CC,
  hasCrystal,
  matchDuration,
  NO_CRYSTAL,
  startOfMatch,
} from '../stats/match';
import { changeSettings, useSettings } from '../stats/settings';
import type { Video, View as MatchView } from '../stats/view';
import { trackPointer } from '../utils';
import CrystalGauge from './CrystalGauge';
import MiniTimeline from './MiniTimeline';
import { planFromTerrain, useFloorPlan } from './floorPlan';
import {
  buildModel,
  knockoutText,
  matchClock,
  type Actor,
  type ReplayModel,
} from './model';
import { useArenaModel, useModels } from './models';
import { DEFAULT_OPTIONS, type ViewOptions } from './options';
import Replay2D from './Replay2D';
import Replay3D from './Replay3D';
import Roster from './Roster';
import { modelNames } from './scene';
import { buildTerrain, heightAt } from './terrain';

const SPEEDS = ['0.5x', '1x', '2x', '4x', '8x'] as const;
const MODES = ['2D', 'Simple 2D', '3D'] as const;

type View = {
  speed: (typeof SPEEDS)[number];
  /** Actor index. */
  selected: number | undefined;
  options: ViewOptions;
  /** 3D only. Off uses the plain floor plan. */
  gameArena: boolean;
  /** Cuts off ceilings above head height. */
  hideRoof: boolean;
  /** Times the view was reset. */
  resets: number;
};

const DEFAULT_VIEW: View = {
  speed: '1x',
  selected: undefined,
  options: DEFAULT_OPTIONS,
  gameArena: true,
  hideRoof: true,
  resets: 0,
};

/** By match, so reopening a replay continues where it was. */
const views = new Map<string, View>();
const times = new Map<string, number>();

/** Shown before the gates open and after the match ends. */
const LEAD_MS = 3000;
/** How long the last knockout is next to the controls. */
const KNOCKOUT_MS = 6000;

/** Undefined while loading, null if there's none. */
const useReplay = (match: Match) => {
  const { id } = match;
  const [replay, setReplay] = useState<Replay | null>();
  const start = startOfMatch(match);
  const end = match.matchEnd ?? start + (matchDuration(match) ?? 0) * 1000;
  useEffect(() => {
    let live = true;
    setReplay(undefined);
    const load = async () => (end > start ? api.getReplay(id) : null);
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
    option: 'kits',
    label: 'Kits',
    tip: 'Medicine kits. One shows while it is on the ground, and counts down 30s after someone takes it.',
    isUsed: ({ kits }) => kits !== undefined,
  },
  {
    option: 'follow',
    label: 'Follow',
    tip: 'Keep the selected player in the middle. Click a player on the map or in the list to select them.',
  },
];

const Scrubber = ({
  model,
  t,
  first,
  last,
  onSeek,
}: {
  model: ReplayModel;
  t: number;
  first: number;
  last: number;
  onSeek: (t: number) => void;
}) => {
  const [hint, setHint] = useState<{ x: number; y: number; text: string }>();
  const at = (time: number) =>
    `${Math.max(0, Math.min(1, (time - first) / (last - first))) * 100}%`;
  const press = (e: PointerEvent<HTMLDivElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    const seek = ({ clientX }: { clientX: number }) =>
      onSeek(first + ((clientX - left) / width) * (last - first));
    seek(e);
    trackPointer(seek);
  };
  const showHint = (e: PointerEvent<HTMLDivElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    const perPixel = (last - first) / width;
    const hovered = first + (e.clientX - left) * perPixel;
    const near = model.deaths.filter(
      (death) => Math.abs(death.t - hovered) < 4 * perPixel,
    );
    const text = near.map((death) => knockoutText(model, death)).join('\n');
    setHint({
      x: e.clientX,
      y: e.clientY,
      text: text || matchClock(model, hovered),
    });
  };
  return (
    <div
      className="relative h-[18px] shrink-0 cursor-pointer select-none bg-[#3a3a3a]"
      onPointerDown={press}
      onPointerMove={showHint}
      onPointerLeave={() => setHint(undefined)}
    >
      <div
        className="absolute inset-y-0 left-0 bg-black/55"
        style={{ width: at(model.start) }}
      />
      <div
        className="absolute inset-y-0 right-0 bg-black/55"
        style={{ left: at(model.end) }}
      />
      <div
        className="absolute inset-y-0 left-0 bg-white/20"
        style={{ width: at(t) }}
      />
      {model.deaths.map((death) => (
        <div
          key={`${death.s} ${death.t}`}
          className="absolute inset-y-[3px] -ml-px w-0.5"
          style={{
            left: at(death.t),
            background: model.actors[death.s]?.color,
          }}
        />
      ))}
      <div
        className="absolute -inset-y-px -ml-px w-0.5 bg-white"
        style={{ left: at(t) }}
      />
      {hint && (
        <Tooltip x={hint.x} y={hint.y}>
          <Lines text={hint.text} />
        </Tooltip>
      )}
    </div>
  );
};

type Props = {
  match: Match;
  timeline: MatchTimeline | undefined;
  log: MatchStats | null | undefined;
  /** What's chosen in the other tabs. */
  view: MatchView;
  changeView: (changes: Partial<MatchView>) => void;
  /** Where to start, instead of where it was left. */
  openAt?: number | undefined;
  /** The recording, if it's open. */
  video: Video | undefined;
  onShowVideo: () => void;
  paused: boolean;
};

const Player = ({
  replay,
  match,
  timeline,
  log,
  view: matchView,
  changeView,
  openAt,
  video,
  onShowVideo,
  paused,
}: Props & { replay: Replay }) => {
  const terrain = useMemo(() => buildTerrain(replay), [replay]);
  const model = useMemo(() => {
    const whole = withPluginCrystal(replay, match, timeline, (x, y) =>
      heightAt(terrain, x, y),
    );
    return buildModel(whole, match, timeline);
  }, [replay, match, timeline, terrain]);
  const walked = useMemo(() => planFromTerrain(terrain), [terrain]);
  const plan = useFloorPlan(replay.zone) ?? walked;

  const [view, setView] = useState(views.get(match.id) ?? DEFAULT_VIEW);
  const change = (changes: Partial<View>) => {
    const next = { ...view, ...changes };
    views.set(match.id, next);
    setView(next);
  };
  const { replayView: mode } = useSettings();
  const { speed, options, gameArena, hideRoof, resets } = view;
  const selected = model.actors[view.selected ?? -1];
  const isSimple = mode === 'Simple 2D' || (mode === '3D' && !gameArena);

  const names = useMemo(
    () => (isSimple ? [] : modelNames(model)),
    [model, isSimple],
  );
  useModels(names);
  const arena = useArenaModel(isSimple ? undefined : replay.zone);

  const first = Math.max(0, model.start - LEAD_MS);
  const last = Math.min(replay.length, model.end + LEAD_MS);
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
    resets,
    onDrag: () => change({ options: { ...options, follow: false } }),
  };
  const toVideo = () => video?.seekTo(time.current - model.offset);
  const fromVideo = () => {
    const epoch = video?.getTime();
    if (epoch !== undefined) seek(epoch + model.offset);
  };
  const knockout = model.deaths.findLast(
    ({ t }) => t <= shownTime && shownTime - t < KNOCKOUT_MS,
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <ImButton onClick={togglePlay} style={{ width: 60 }}>
          {isPlaying ? 'Pause' : 'Play'}
        </ImButton>
        <ImCombo
          value={speed}
          options={SPEEDS}
          onChange={(next) => change({ speed: next })}
          width={70}
        />
        <span>
          {matchClock(model, shownTime)} / {matchClock(model, last)}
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
        <Hover tip="2D shows the arena from above. Simple 2D shows the game's map.">
          <ImCombo
            value={mode}
            options={MODES}
            onChange={(next) => changeSettings({ replayView: next })}
            width={100}
          />
        </Hover>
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
        <ImButton
          tip="Scroll to zoom, drag to move."
          onClick={() =>
            change({
              resets: resets + 1,
              options: { ...options, follow: false },
            })
          }
        >
          Reset view
        </ImButton>
        {video && (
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
            <ImButton
              tip="Jump the replay to where the recording is now"
              onClick={fromVideo}
            >
              From video
            </ImButton>
          </>
        )}
        {knockout && (
          <span style={{ color: model.actors[knockout.s]?.color }}>
            {knockoutText(model, knockout)}
          </span>
        )}
      </div>

      <Scrubber
        model={model}
        t={shownTime}
        first={first}
        last={last}
        onSeek={seek}
      />

      <div className="flex min-h-0 flex-1 gap-2">
        <div className="relative min-w-0 flex-1 overflow-hidden">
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
          {!hasCrystal(timeline) && (
            <div
              className="pointer-events-none absolute bottom-1.5 right-2"
              style={{ color: CC.grey }}
            >
              {tr(NO_CRYSTAL)}
            </div>
          )}
          {arena.isLoading && (
            <div
              className="pointer-events-none absolute bottom-1.5 left-2"
              style={{ color: CC.grey }}
            >
              {tr('Loading the arena...')}
            </div>
          )}
        </div>
        <div className="flex w-[210px] shrink-0 flex-col">
          <Roster
            model={model}
            t={shownTime}
            options={options}
            selected={selected}
            onSelect={onSelect}
          />
          {timeline && (
            <MiniTimeline
              model={model}
              t={shownTime}
              match={match}
              timeline={timeline}
              log={log}
              view={matchView}
              change={changeView}
              onSeek={seek}
              isAway={isAway}
              setAway={setAway}
            />
          )}
        </div>
      </div>
    </div>
  );
};

const ReplayTab = (props: Props) => {
  const replay = useReplay(props.match);
  if (replay === undefined) return <div>{tr('Reading the log...')}</div>;
  if (replay === null)
    return (
      <div style={{ color: CC.grey }}>{tr('No replay for this match.')}</div>
    );
  return <Player {...props} replay={replay} />;
};

export default ReplayTab;
