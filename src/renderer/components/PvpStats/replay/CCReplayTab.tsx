/** "Replay" tab of the match details. */
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Pause, Play, SkipBack } from 'lucide-react';
import { CCReplay, PvpStatsMatch, PvpStatsTimeline } from 'main/types';
import { CC, withAlpha } from '../ccData';
import { Hover, ImButton, ImCheckbox, ImCombo, JobIcon } from '../imgui';
import { iconUrl, useGameData } from '../xivGameData';
import { useArenaMap } from './arenaMap';
import { useArenaPicture, useArenaScenery, useThings } from './arenaScenery';
import {
  ActorState,
  ReplayModel,
  buildModel,
  buildTerrain,
  firstEventAt,
  limitGaugeAt,
  matchClock,
  newActorState,
  GUARD_ACTION_ICON,
  guardCooldownAt,
  playerIconsAt,
  sampleActor,
  spansAt,
  limitModel,
  MODEL_KINDS,
} from './replayModel';
import {
  DAMAGE,
  HEAL,
  MP,
  SELECT,
  SHIELD,
  ViewOptions,
  limitGaugeColor,
  shortNumber,
} from './replayDraw';
import Replay2D from './Replay2D';
import Replay3D from './Replay3D';
import CrystalGauge from './CrystalGauge';

type Props = {
  match: PvpStatsMatch;
  timeline?: PvpStatsTimeline | null;
  onSeekToEpoch?: (epochMs: number) => void;
  /** Epoch ms the recording is at, if one is open. */
  getVideoEpoch?: () => number | undefined;
  onShowVideo?: () => void;
  /** Start time on the plugin's clock. Overrides the saved position. */
  openAt?: number;
  paused?: boolean;
};

const SPEEDS = ['0.25x', '0.5x', '1x', '2x', '4x', '8x'] as const;
type Speed = (typeof SPEEDS)[number];
const MODES = ['3D', '2D', 'Simple 2D'] as const;
type Mode = (typeof MODES)[number];

/** Saved position by match, so reopening a replay continues where it was. */
type Place = {
  t: number;
  mode: Mode;
  speed: Speed;
  selected: number | null;
  options: ViewOptions;
  gameArena: boolean;
  hideRoof: boolean;
};
const places = new Map<string, Place>();

/** Shown before the gates open and after the match ends. */
const LEAD_IN_MS = 3000;
const LEAD_OUT_MS = 4000;

const useReplay = (match: PvpStatsMatch) => {
  const [replay, setReplay] = useState<CCReplay | null | undefined>();
  const start = match.matchStart ?? match.dutyStart;
  const end =
    match.matchEnd ??
    (start && match.duration ? start + match.duration * 1000 : 0);
  useEffect(() => {
    let live = true;
    setReplay(undefined);
    if (!start || !end) {
      setReplay(null);
      return undefined;
    }
    window.electron.ipcRenderer
      .getPvpStatsReplay({ id: match.id, start, end })
      .then((r) => live && setReplay(r))
      .catch(() => live && setReplay(null));
    return () => {
      live = false;
    };
  }, [match.id, start, end]);
  return replay;
};

type FeedRow = {
  t: number;
  key: string;
  node: React.ReactNode;
};

const Bar = ({
  value,
  color,
  height,
  shield = 0,
}: {
  value: number;
  color: string;
  height: number;
  shield?: number;
}) => (
  <div
    style={{ height, background: 'rgba(0, 0, 0, 0.6)', position: 'relative' }}
  >
    <div
      style={{
        height: '100%',
        width: `${Math.max(0, Math.min(1, value)) * 100}%`,
        background: color,
      }}
    />
    {shield > 0 && (
      <div
        style={{
          position: 'absolute',
          top: 0,
          height: 2,
          width: `${Math.min(1, shield) * 100}%`,
          background: SHIELD,
        }}
      />
    )}
  </div>
);

/** The number on an icon in the player list. */
/** Clear of the HP bar below. */
const ROSTER_ICON: React.CSSProperties = { position: 'relative', top: -2 };

const ICON_SECONDS: React.CSSProperties = {
  position: 'absolute',
  left: 0,
  right: 0,
  bottom: -1,
  fontSize: 10,
  lineHeight: '10px',
  fontWeight: 'bold',
  textAlign: 'center',
  textShadow: '0 0 2px #000, 1px 1px 1px #000, -1px -1px 1px #000',
};

const guardState = (dead: boolean, gone: boolean, left: number) => {
  if (gone) return 'left the match';
  if (dead) return 'knocked out';
  return left ? `${left}s left` : 'ready';
};

const ReplayPlayer = ({
  replay,
  match,
  timeline,
  onSeekToEpoch,
  getVideoEpoch,
  onShowVideo,
  openAt,
  paused,
}: Props & { replay: CCReplay }) => {
  const jump = useRef(openAt);
  const place = useMemo(() => places.get(match.id), [match.id]);
  const model: ReplayModel = useMemo(
    () =>
      buildModel(
        replay,
        match,
        timeline?.pickups,
        { markers: timeline?.markers, events: timeline?.arenaEvents },
        timeline?.limitGauge,
      ),
    [replay, match, timeline],
  );
  const terrain = useMemo(() => buildTerrain(replay), [replay]);
  const used = useMemo(
    () => [...new Set(model.uses.flat().map((u) => u.id))],
    [model],
  );
  useGameData(used);
  const arena = useArenaMap(replay.zone, terrain);
  /** 3D only. Off uses the plain floor plan. */
  const [gameArena, setGameArena] = useState(place?.gameArena ?? true);
  /** Cuts off ceilings above head height. */
  const [hideRoof, setHideRoof] = useState(place?.hideRoof ?? true);

  const minT = Math.max(0, model.start - LEAD_IN_MS);
  const maxT = Math.min(replay.length, model.end + LEAD_OUT_MS);

  const timeRef = useRef(minT);
  const [uiTime, setUiTime] = useState(minT);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>(place?.speed ?? '1x');
  const [mode, setMode] = useState<Mode>(place?.mode ?? '3D');
  const [selected, setSelected] = useState<number | null>(
    place?.selected ?? null,
  );
  const [options, setOptions] = useState<ViewOptions>(
    place?.options ?? {
      names: true,
      trails: true,
      targets: false,
      effects: true,
      follow: false,
    },
  );
  const playRef = useRef({ playing, rate: 1 });
  playRef.current = { playing, rate: parseFloat(speed) };

  const seek = useCallback(
    (t: number) => {
      timeRef.current = Math.max(minT, Math.min(maxT, t));
      setUiTime(timeRef.current);
    },
    [minT, maxT],
  );

  useEffect(() => {
    if (jump.current !== undefined) {
      seek(jump.current - replay.t0 + model.clockOffset);
      jump.current = undefined;
    } else {
      seek(places.get(match.id)?.t ?? minT);
    }
    setPlaying(false);
    // match.id changes with the model.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, minT, seek]);

  // Save the position when leaving.
  const placeRef = useRef<Omit<Place, 't'>>();
  placeRef.current = { mode, speed, selected, options, gameArena, hideRoof };
  useEffect(() => {
    places.set(match.id, { ...placeRef.current!, t: timeRef.current });
  }, [match.id, mode, speed, selected, options, gameArena, hideRoof, uiTime]);
  useEffect(
    () => () => {
      places.set(match.id, { ...placeRef.current!, t: timeRef.current });
    },
    [match.id],
  );

  useEffect(() => {
    if (paused) setPlaying(false);
  }, [paused]);

  const toVideo = () =>
    onSeekToEpoch?.(replay.t0 + timeRef.current - model.clockOffset);
  const fromVideo = () => {
    const epoch = getVideoEpoch?.();
    if (epoch !== undefined) seek(epoch - replay.t0 + model.clockOffset);
  };

  // The time ref updates every frame, but React state only a few times a
  // second.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let shown = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(100, now - last);
      last = now;
      if (!playRef.current.playing) return;
      timeRef.current = Math.min(
        maxT,
        timeRef.current + dt * playRef.current.rate,
      );
      if (timeRef.current >= maxT) setPlaying(false);
      if (now - shown > 100 || timeRef.current >= maxT) {
        shown = now;
        setUiTime(timeRef.current);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [maxT]);

  const togglePlay = () => {
    if (!playing && timeRef.current >= maxT) seek(minT);
    setPlaying(!playing);
  };

  // Roster
  const states = useMemo(() => {
    const out = new Map<number, ActorState>();
    model.players.forEach((i) =>
      out.set(i, sampleActor(model.actors[i].actor, uiTime, newActorState())),
    );
    return out;
  }, [model, uiTime]);

  const actorTag = (i: number, fallback = 'Unknown') => {
    const a = i >= 0 ? model.actors[i] : undefined;
    if (!a) return <span style={{ color: CC.grey }}>{fallback}</span>;
    return (
      <span style={{ color: a.isLocal ? CC.localPlayer : a.textColor }}>
        {a.name}
      </span>
    );
  };

  // Feed
  const lbIds = useMemo(
    () => new Set((timeline?.limitBreaks ?? []).map((lb) => lb.actionId)),
    [timeline],
  );
  const feed = useMemo(() => {
    const rows: FeedRow[] = [];
    model.deaths.forEach((d, n) =>
      rows.push({
        t: d.t,
        key: `d${n}`,
        node: (
          <>
            {actorTag(d.s)} <span style={{ color: DAMAGE }}>knocked out</span>
            {d.g >= 0 && <> by {actorTag(d.g)}</>}
          </>
        ),
      }),
    );
    model.actions.forEach((a, n) => {
      const mine = selected !== null && a.s === selected;
      const onMe =
        selected !== null &&
        a.g.some(([gi, , kind]) => gi === selected && kind);
      const lb = lbIds.has(a.id);
      if (!mine && !onMe && !lb) return;
      if (!lb && !a.g.some(([, , kind]) => kind)) return;
      const hits = a.g.filter(
        ([gi, , kind]) => kind && (mine || lb || gi === selected),
      );
      rows.push({
        t: a.t,
        key: `a${n}`,
        node: (
          <>
            {actorTag(a.s, 'Something')}{' '}
            <span style={{ color: lb ? CC.header : CC.white }}>{a.n}</span>
            {hits.slice(0, 4).map(([gi, amount, kind]) => (
              <span key={gi}>
                {' '}
                → {actorTag(gi)}{' '}
                <span style={{ color: kind === 1 ? DAMAGE : HEAL }}>
                  {kind === 2 ? '+' : ''}
                  {shortNumber(amount)}
                </span>
              </span>
            ))}
            {hits.length > 4 && ` +${hits.length - 4} more`}
          </>
        ),
      });
    });
    return rows.sort((a, b) => a.t - b.t);
    // actorTag only depends on the model.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, selected, lbIds]);
  const feedEnd = firstEventAt(feed, uiTime + 1);
  const visibleFeed = feed.slice(Math.max(0, feedEnd - 40), feedEnd).reverse();

  const selectedInfo = selected !== null ? model.actors[selected] : undefined;
  const selectedStatuses =
    selected !== null
      ? spansAt(model.statuses[selected], uiTime).filter((s) => s.name)
      : [];

  const selectedGauge =
    selected !== null ? limitGaugeAt(model, selected, uiTime) : undefined;

  // Scrubber
  const trackRef = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);
  const scrubTo = (clientX: number) => {
    const r = trackRef.current!.getBoundingClientRect();
    seek(minT + ((clientX - r.left) / r.width) * (maxT - minT));
  };
  useEffect(() => {
    const move = (e: MouseEvent) => scrubbing.current && scrubTo(e.clientX);
    const up = () => {
      scrubbing.current = false;
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seek, minT, maxT]);
  const at = (t: number) => `${((t - minT) / Math.max(1, maxT - minT)) * 100}%`;

  const setOption = (k: keyof ViewOptions) => (v: boolean) =>
    setOptions((o) => ({ ...o, [k]: v }));

  // Simple 2D doesn't download the arena.
  const wanted = mode === '2D' || (mode === '3D' && gameArena);
  const scenery = useArenaScenery(wanted ? replay.zone : undefined);
  const picture = useArenaPicture(
    mode === '2D' ? scenery : null,
    terrain.minX + ((terrain.w - 1) * terrain.cell) / 2,
    terrain.minY + ((terrain.h - 1) * terrain.cell) / 2,
  );

  const names = useMemo(() => {
    const kinds = [
      ...(model.creatures ?? []).map((c) => c.kind),
      ...(model.markers ?? [])
        .map((m) => m.kind)
        .filter((kind) => MODEL_KINDS.includes(kind)),
      ...(model.heatWaves?.length ? ['geyser'] : []),
      ...model.limitCircles.map(limitModel),
      ...model.limitUses.map((u) => u.model),
    ];
    return ['crystal', ...new Set(kinds.map((k) => k.toLowerCase()))];
  }, [model]);
  const things = useThings(wanted ? names : []);

  const View = mode === '3D' ? Replay3D : Replay2D;

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      tabIndex={-1}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        flex: 1,
        minHeight: 0,
        outline: 'none',
      }}
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).tagName === 'SELECT') return;
        if (e.key === ' ') {
          e.preventDefault();
          togglePlay();
        } else if (e.key === 'ArrowLeft') seek(timeRef.current - 5000);
        else if (e.key === 'ArrowRight') seek(timeRef.current + 5000);
      }}
    >
      {/* controls */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <span style={{ display: 'inline-flex' }}>
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              className={`im-tab${m === mode ? ' active' : ''}`}
              onClick={() => setMode(m)}
            >
              {m}
            </button>
          ))}
        </span>
        <ImButton icon tip="Back to the start" onClick={() => seek(minT)}>
          <SkipBack size={12} />
        </ImButton>
        <ImButton icon tip="Play / pause (Space)" onClick={togglePlay}>
          {playing ? <Pause size={12} /> : <Play size={12} />}
        </ImButton>
        <ImCombo
          value={speed}
          options={SPEEDS}
          onChange={setSpeed}
          width={68}
        />
        <span style={{ fontVariantNumeric: 'tabular-nums', minWidth: 86 }}>
          {matchClock(model, uiTime)} / {matchClock(model, model.end)}
        </span>
        <ImCheckbox
          checked={options.names}
          onChange={setOption('names')}
          label="Names"
        />
        <ImCheckbox
          checked={options.trails}
          onChange={setOption('trails')}
          label="Trails"
        />
        <ImCheckbox
          checked={options.effects}
          onChange={setOption('effects')}
          label="Actions"
        />
        {(model.limitUses.length > 0 ||
          model.limitCircles.some((c) => c.lb)) && (
          <Hover tip="The circles of Mesotes and Advent of Chocobastion, with the seconds left. Also the animations of the other limit breaks.">
            <ImCheckbox
              checked={options.lbs ?? true}
              onChange={setOption('lbs')}
              label="LBs"
            />
          </Hover>
        )}
        {model.limitCircles.some((c) => !c.lb) && (
          <Hover tip="The circles of Seraph, Bishop Autoturret, Doton and Salted Earth, with the seconds left.">
            <ImCheckbox
              checked={options.abilities ?? true}
              onChange={setOption('abilities')}
              label="Abilities"
            />
          </Hover>
        )}
        {Boolean(model.markers?.length || model.heatWaves?.length) && (
          <Hover tip="The arena's events: bombs and the orbs they leave, feathers, tornadoes and green orbs, the clockwork yojimbo and onmyoji and Kageyama's gold, geysers and sandpit creatures. A number is the seconds until it goes off.">
            <ImCheckbox
              checked={options.arena ?? true}
              onChange={setOption('arena')}
              label="Events"
            />
          </Hover>
        )}
        <Hover tip="Guard, Chiten, Snake Scales, Mesotes and Lype from the sage's limit break, the Warden's Paean and Warden's Grace, Resilience from Purify, the paladin's and dark knight's invulnerability, Death Link from the ninja's limit break, and crowd control, with the seconds left.">
          <ImCheckbox
            checked={options.statuses ?? true}
            onChange={setOption('statuses')}
            label="Buffs and CC"
          />
        </Hover>
        {model.signs.some((s) => s.length > 0) && (
          <Hover tip="Target marks, like Attack 1. Only your team's, since the game doesn't show you the enemy's.">
            <ImCheckbox
              checked={options.signs ?? true}
              onChange={setOption('signs')}
              label="Marks"
            />
          </Hover>
        )}
        <Hover tip="Everything that makes a player deal or take more damage, such as Embolden, Celestial River, Chain Stratagem and Kuzushi, with the seconds left.">
          <ImCheckbox
            checked={options.amps ?? false}
            onChange={setOption('amps')}
            label="Amps and vulns"
          />
        </Hover>
        {used.length > 0 && (
          <Hover tip="The last action each player used, right of their HP bar.">
            <ImCheckbox
              checked={options.uses ?? true}
              onChange={setOption('uses')}
              label="Last action"
            />
          </Hover>
        )}
        {model.kits && (
          <Hover tip="Medicine kits. One shows while it is on the ground, and counts down 30s after someone takes it.">
            <ImCheckbox
              checked={options.kits ?? true}
              onChange={setOption('kits')}
              label="Kits"
            />
          </Hover>
        )}
        <ImCheckbox
          checked={options.targets}
          onChange={setOption('targets')}
          label="Targets"
        />
        <ImCheckbox
          checked={options.follow}
          onChange={setOption('follow')}
          label="Follow"
        />
        {mode === '3D' && (
          <ImCheckbox
            checked={gameArena}
            onChange={setGameArena}
            label="Game arena"
          />
        )}
        {mode === '3D' && gameArena && (
          <ImCheckbox
            checked={hideRoof}
            onChange={setHideRoof}
            label="Hide roof"
          />
        )}
        {onSeekToEpoch && (
          <ImButton
            tip="Jump the recording to this moment and get this window out of the way. Expand it again from its title bar; the replay stays where you left it."
            onClick={() => {
              toVideo();
              setPlaying(false);
              onShowVideo?.();
            }}
          >
            Watch video
          </ImButton>
        )}
        {onSeekToEpoch && (
          <ImButton
            tip="Jump the recording to this moment, keeping this window open"
            onClick={toVideo}
          >
            Sync video
          </ImButton>
        )}
        {getVideoEpoch && (
          <ImButton
            tip="Jump the replay to where the recording is now"
            onClick={fromVideo}
          >
            From video
          </ImButton>
        )}
      </div>

      {/* view and side panel */}
      <div style={{ display: 'flex', gap: 6, flex: 1, minHeight: 0 }}>
        <div
          style={{
            flex: 1,
            minWidth: 0,
            border: '1px solid var(--im-border)',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          <View
            model={model}
            arena={arena}
            terrain={terrain}
            timeRef={timeRef}
            selected={selected}
            onSelect={setSelected}
            options={options}
            scenery={scenery}
            picture={picture}
            things={things}
            hideRoof={hideRoof}
          />
          <CrystalGauge
            model={model}
            match={match}
            timeline={timeline}
            time={uiTime}
            arena={options.arena ?? true}
          />
          {scenery === undefined && (
            <div
              style={{
                position: 'absolute',
                left: 8,
                bottom: 6,
                color: CC.grey,
                pointerEvents: 'none',
              }}
            >
              Loading the arena…
            </div>
          )}
        </div>

        <div
          style={{
            width: 236,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            minHeight: 0,
          }}
        >
          <div>
            {model.players.map((i) => {
              const a = model.actors[i];
              const s = states.get(i)!;
              const hp = s.maxHp && !s.left ? s.hp / s.maxHp : 0;
              const gauge = s.left ? undefined : limitGaugeAt(model, i, uiTime);
              const icons = s.dead
                ? []
                : playerIconsAt(model, i, uiTime, {
                    statuses: options.statuses ?? true,
                    arena: options.arena ?? true,
                  });
              const guard = s.dead ? 0 : guardCooldownAt(model, i, uiTime);
              return (
                // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
                <div
                  key={i}
                  className="im-row-hover"
                  onClick={() => setSelected(selected === i ? null : i)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '2px 4px',
                    marginBottom: 1,
                    cursor: 'pointer',
                    background: withAlpha(
                      a.color.startsWith('#') && !s.left ? a.color : '#808080',
                      CC.playerRowAlpha,
                    ),
                    outline: selected === i ? `1px solid ${SELECT}` : undefined,
                    opacity: s.dead ? 0.55 : 1,
                  }}
                >
                  <JobIcon job={a.job} size={20} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 6,
                        lineHeight: '15px',
                      }}
                    >
                      <span
                        style={{
                          color: a.isLocal ? CC.localPlayer : CC.white,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          flex: 1,
                        }}
                      >
                        {a.name}
                      </span>
                      {icons.length > 0 && (
                        <span style={{ display: 'flex', gap: 1, height: 15 }}>
                          {icons.map(({ name, icon, tip, left }) => (
                            <Hover
                              key={name}
                              tip={
                                <div style={{ maxWidth: 260 }}>
                                  <div>
                                    {name}{' '}
                                    <span style={{ color: CC.grey }}>
                                      {left}s left
                                    </span>
                                  </div>
                                  {tip}
                                </div>
                              }
                              style={ROSTER_ICON}
                            >
                              <img
                                src={iconUrl(icon)}
                                alt={name}
                                style={{ display: 'block', height: 16 }}
                              />
                              <span style={ICON_SECONDS}>{left}</span>
                            </Hover>
                          ))}
                        </span>
                      )}
                      <Hover
                        tip={
                          <div style={{ maxWidth: 260 }}>
                            <div>
                              Guard cooldown{' '}
                              <span style={{ color: CC.grey }}>
                                {guardState(s.dead, s.left, guard)}
                              </span>
                            </div>
                            Guard can be used every 30s. A knockout resets it.
                          </div>
                        }
                        style={{ ...ROSTER_ICON, height: 15 }}
                      >
                        <img
                          src={iconUrl(GUARD_ACTION_ICON)}
                          alt="Guard cooldown"
                          style={{
                            display: 'block',
                            height: 16,
                            filter:
                              s.dead || guard
                                ? 'grayscale(1) brightness(0.5)'
                                : undefined,
                          }}
                        />
                        {guard > 0 && <span style={ICON_SECONDS}>{guard}</span>}
                      </Hover>
                      <span
                        style={{
                          fontVariantNumeric: 'tabular-nums',
                          minWidth: 37,
                          textAlign: 'right',
                        }}
                      >
                        {s.left ? (
                          'Left'
                        ) : s.dead ? (
                          <span style={{ color: DAMAGE }}>KO</span>
                        ) : (
                          shortNumber(s.hp)
                        )}
                      </span>
                    </div>
                    <Bar
                      value={hp}
                      color={a.barColor}
                      height={5}
                      shield={s.dead ? 0 : s.shield / 100}
                    />
                    <Bar
                      value={s.left ? 0 : s.mp / 10000}
                      color={MP}
                      height={2}
                    />
                    {gauge !== undefined && (
                      <Bar
                        value={gauge}
                        color={limitGaugeColor(gauge)}
                        height={2}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {selectedInfo && (
            <div style={{ lineHeight: '16px' }}>
              <span style={{ color: CC.header }}>{selectedInfo.name}</span>
              {' · MP '}
              {states.get(selectedInfo.index)?.mp ?? 0}
              {selectedGauge !== undefined &&
                ` · Limit gauge ${Math.round(selectedGauge * 100)}%`}
              <div style={{ color: CC.grey }}>
                {selectedStatuses.length
                  ? selectedStatuses
                      .map((s) =>
                        Number.isFinite(s.to)
                          ? `${s.name} ${((s.to - uiTime) / 1000).toFixed(0)}s`
                          : s.name,
                      )
                      .join(', ')
                  : 'No statuses'}
              </div>
            </div>
          )}

          <div
            className="im-child"
            style={{ flex: 1, padding: 4, minHeight: 60 }}
          >
            {visibleFeed.length === 0 && (
              <span style={{ color: CC.grey }}>
                {selectedInfo
                  ? 'Nothing yet.'
                  : 'Knockouts and limit breaks show here. Select a player to see their actions.'}
              </span>
            )}
            {visibleFeed.map((row) => (
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
              <div
                key={row.key}
                className="im-row-hover"
                style={{
                  cursor: 'pointer',
                  lineHeight: '16px',
                  padding: '1px 2px',
                }}
                onClick={() => seek(row.t - 1500)}
              >
                <span
                  style={{ color: CC.grey, fontVariantNumeric: 'tabular-nums' }}
                >
                  {matchClock(model, row.t)}
                </span>{' '}
                {row.node}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* scrubber */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        ref={trackRef}
        onMouseDown={(e) => {
          scrubbing.current = true;
          scrubTo(e.clientX);
        }}
        style={{
          position: 'relative',
          height: 22,
          background: 'var(--im-frame-bg)',
          cursor: 'pointer',
          flexShrink: 0,
          userSelect: 'none',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: at(model.start),
            background: 'rgba(0, 0, 0, 0.45)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: at(model.end),
            right: 0,
            top: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.45)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: at(uiTime),
            background: 'rgba(255, 255, 255, 0.14)',
          }}
        />
        {model.deaths.map((d, n) => (
          <div
            // eslint-disable-next-line react/no-array-index-key
            key={n}
            title={`${matchClock(model, d.t)} ${model.actors[d.s]?.name} knocked out`}
            style={{
              position: 'absolute',
              left: at(d.t),
              top: d.s === selected ? 0 : 5,
              bottom: d.s === selected ? 0 : 5,
              width: 2,
              marginLeft: -1,
              background: d.s === selected ? SELECT : model.actors[d.s]?.color,
            }}
          />
        ))}
        <div
          style={{
            position: 'absolute',
            left: at(uiTime),
            top: -2,
            bottom: -2,
            width: 2,
            marginLeft: -1,
            background: '#ffffff',
          }}
        />
      </div>
    </div>
  );
};

const CCReplayTab = (props: Props) => {
  const replay = useReplay(props.match);
  if (replay === undefined) return <div>Reading the IINACT log…</div>;
  if (replay === null) {
    return (
      <div style={{ color: CC.grey }}>
        No replay for this match. Replays are built from the IINACT network log,
        and no log in the configured IINACT folder covers this match.
      </div>
    );
  }
  return <ReplayPlayer {...props} replay={replay} />;
};

export default CCReplayTab;
