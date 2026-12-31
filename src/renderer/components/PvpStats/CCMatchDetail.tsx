/** Port of PvpStats' CrystallineConflictMatchDetail.cs. */
import React, { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Clipboard, Film } from 'lucide-react';
import {
  CCLogDeath,
  CCLogShieldStat,
  PvpStatsActionSummary,
  PvpStatsArenaEvent,
  PvpStatsKill,
  PvpStatsLimitBreak,
  PvpStatsPickup,
  PvpStatsMatch,
  PvpStatsPlayer,
  PvpStatsSnapshot,
  PvpStatsTimeline,
} from 'main/types';
import {
  CC,
  TeamName,
  arenaName,
  findPlayer,
  jobOrder,
  localDateTimeLong,
  matchPlayers,
  matchResult,
  num,
  pct,
  playerAlias,
  playerRankString,
  rankString,
  resultColor,
  teamColor,
  timeSpan,
  withAlpha,
} from './ccData';
import { derived, teamBoard } from './ccStats';
import {
  ActionIcon,
  HelpMarker,
  Hover,
  ImButton,
  ImCheckbox,
  ImColumn,
  ImCombo,
  ImInput,
  ImPopup,
  ImTabBar,
  ImTable,
  ImToggle,
  ImWindow,
  JobIcon,
  MedkitIcon,
} from './imgui';
import { getAction, getStatus, iconUrl, useGameData } from './xivGameData';
import PlayerSnapshot from './PlayerSnapshot';
import { ACTION_SETS, combineActions, setParts } from './ccActionSets';
import {
  getLimitBreakName,
  getSpecialEventLabel,
} from '../../pvpStatsConstants';
import CCProgressGraph from './CCProgressGraph';
import CCReplayTab from './replay/CCReplayTab';
import {
  COLUMN_TIPS,
  setAdvancedScoreboard,
  setShowKnockoutResources,
  useAdvancedScoreboard,
  useShowKnockoutResources,
  MITIGATION_GUARD_NOTE,
  EFFECTIVE_HEALING_NOTE,
  HEALING_REDUCED_NOTE,
  AMPLIFICATION_NOTE,
  amplifiedByOf,
  setDamageCountsAmplification,
  useDamageCountsAmplification,
  SHIELD_DAMAGE_NOTE,
  setDamageCountsShields,
  useDamageCountsShields,
  healingReducedByOf,
  healingReducedOf,
  HEALING_RECUPERATE_NOTE,
  effectiveHealingByOf,
  effectiveHealingOf,
  healedByOf,
  recuperateOff,
  setHealingCountsRecuperate,
  useHealingCountsRecuperate,
  mitigatedByOf,
  mitigatedOf,
  setMitigationCountsGuard,
  useLogShields,
  useMitigationCountsGuard,
} from './ccLogShields';
import {
  AMPLIFICATION_PERCENT,
  KA_AMPLIFICATION,
  KA_CONTROL,
  KA_DEFENSIVE,
  KA_GUARD,
  KA_GUARD_CRACK,
  KA_VULNERABILITY,
  VULNERABILITY_PERCENT,
  KA_HINDER,
  KeyAction,
  unpackActions,
  useLogActions,
} from './ccLogActions';
import {
  DeathAgg,
  GUARD_ACTION_ID,
  RECUPERATE_MP,
  addDeath,
  alignLogDeaths,
  avgMp,
  guardLeft,
  guardReady,
  newDeathAgg,
  useLogDeaths,
  logClockOffset,
} from './ccLogDeaths';

const TEAMS: TeamName[] = ['Astra', 'Umbra'];
/** Standard-issue Elixir */
const KIT_ICON_ACTION = 29055;

/** For the timeline search. */
const ARENA_LABELS: Record<string, string> = {
  Eruption: 'Eruption',
  BombCore: 'Bomb Core',
  Feathers: 'Black Chocobo Feathers',
  Turbulence: 'Turbulence',
  PneumaticParade: 'Pneumatic Parade',
  Tsujigiri: 'Clockwork Yojimbo',
  Onmyojutsu: 'Clockwork Onmyoji',
  HeatWave: 'Heat Wave',
  Antlion: 'Red Sands Antlion',
  Sabotender: 'Sabotender',
  Acutender: 'Acutender',
  TatamiTwist: 'Trick Floor',
};

const KEY_ACTIONS: [
  number,
  keyof NonNullable<PvpStatsTimeline['keyCasts'][string]>,
][] = [
  [29711, 'recuperate'],
  [29054, 'guard'],
  [29056, 'purify'],
  [29055, 'elixir'],
  [29057, 'sprint'],
];
const LOG_NOTE =
  'MP and Guard at each knockout come from your IINACT log, not PvpStats ' +
  '(its snapshot is taken after death, when MP is already 0). MP is the ' +
  'last value seen while the player was still alive; orange means at least ' +
  'one Recuperate (2,500 MP) went unused. A faded Guard icon means Guard was ' +
  'still on its 30s cooldown.';
const RADIANT_AEGIS = 29670;
const PER_GUARD_NOTE =
  'Average damage prevented by each Guard, including unused ones.\n\n' +
  'Calculated per hit from the damage that got through. Direct hits only, no ' +
  'damage over time. From your IINACT log.';
const WASTED_NOTE =
  "The Warden's Paean: didn't remove or block anything.\n" +
  'Radiant Aegis: the barrier ran out before it was used up.';
const ABSORBED_NOTE =
  `Guard: ${PER_GUARD_NOTE}\n\n` +
  'Radiant Aegis: average damage absorbed by the barrier, without the 25% ' +
  'damage reduction.';
/** PvpStats merges these into their parent cast. */
const SKIPPED_LBS = new Set([29499, 29469, 29267]);
const NO_SHIELDS: CCLogShieldStat = {
  given: 0,
  effective: 0,
  absorbed: 0,
  blocked: 0,
  by: {},
};

type Props = {
  match: PvpStatsMatch;
  onSeekToEpoch?: (epochMs: number) => void;
  onWatchVideo?: () => void;
  /** Requests a wider window for the Replay tab. */
  onWantWide?: () => void;
  /** Epoch ms the recording is at, if one is open. */
  getVideoEpoch?: () => number | undefined;
  onShowVideo?: () => void;
  collapsed?: boolean;
};

/** Last open tab by match id. */
const lastTab = new Map<string, string>();

type Tab = 'Scoreboard' | 'Timeline' | 'Graphs' | 'Actions' | 'Replay';

const useTimeline = (match: PvpStatsMatch) => {
  const [tl, setTl] = useState<PvpStatsTimeline | null | undefined>(
    match.timeline,
  );
  useEffect(() => {
    let live = true;
    setTl(match.timeline);
    // Saved before snapshots were recorded.
    const old = match.timeline?.kills.some((k) => !k.victimSnapshot);
    if ((!match.timeline || old) && match.timelineId) {
      window.electron.ipcRenderer
        .getPvpStatsTimeline(match.timelineId)
        .then((t) => live && setTl(t ?? match.timeline ?? null))
        .catch(() => live && setTl(match.timeline ?? null));
    }
    return () => {
      live = false;
    };
  }, [match]);
  return tl ?? null;
};

// Header and roster, shared with the side drawer

export const matchDurationSec = (match: PvpStatsMatch) =>
  match.matchStart && match.matchEnd
    ? (match.matchEnd - match.matchStart) / 1000
    : match.duration;

export const CCMatchHeader = ({
  match,
  buttons,
  compact = false,
}: {
  match: PvpStatsMatch;
  buttons?: ReactNode;
  compact?: boolean;
}) => {
  const local = match.localTeam;
  const result = matchResult(match);
  const resultText = result === 'OTHER' ? 'UNKNOWN' : result;
  const durationSec = matchDurationSec(match);
  const isLocal = (p?: PvpStatsPlayer) =>
    Boolean(p && playerAlias(p) === match.localPlayer);
  const sortedTeam = (t: TeamName) =>
    [...(match.teams[t]?.players ?? [])].sort(
      (a, b) => jobOrder(a.job) - jobOrder(b.job),
    );
  const rankW = compact ? 70 : 90;
  const iconSize = compact ? 20 : 24;

  return (
    <>
      <table style={{ width: '100%', tableLayout: 'fixed' }}>
        <tbody>
          <tr>
            <td>{arenaName(match.arena)}</td>
            <td style={{ textAlign: 'center' }}>
              <span style={{ display: 'inline-flex', gap: 4 }}>{buttons}</span>
            </td>
            <td style={{ textAlign: 'right' }}>
              {localDateTimeLong(match.dutyStart)}
            </td>
          </tr>
          <tr style={{ height: 5 }} />
          <tr>
            <td>{match.matchType ?? 'Unknown'}</td>
            <td style={{ textAlign: 'center', color: resultColor(result) }}>
              {resultText}
            </td>
            <td style={{ textAlign: 'right' }}>{timeSpan(durationSec)}</td>
          </tr>
        </tbody>
      </table>

      <table style={{ width: '100%', tableLayout: 'fixed', marginTop: 4 }}>
        <tbody>
          <tr>
            {TEAMS.map((t) => (
              <td key={t} style={{ textAlign: 'center' }}>
                {t}
              </td>
            ))}
          </tr>
          <tr>
            {TEAMS.map((t) => (
              <td key={t} style={{ textAlign: 'center' }}>
                {(match.teams[t]?.progress ?? 0).toFixed(1)}%
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      <table style={{ width: '100%', borderSpacing: 0 }}>
        <colgroup>
          <col style={{ width: rankW }} />
          <col />
          <col style={{ width: 28 }} />
          <col style={{ width: 28 }} />
          <col />
          <col style={{ width: rankW }} />
        </colgroup>
        <tbody>
          {Array.from({
            length: Math.max(
              sortedTeam('Astra').length,
              sortedTeam('Umbra').length,
            ),
          }).map((_, i) => {
            const a = sortedTeam('Astra')[i];
            const u = sortedTeam('Umbra')[i];
            const nameColor = (p: PvpStatsPlayer) =>
              isLocal(p) ? CC.localPlayer : teamColor(local, p.team);
            return (
              // eslint-disable-next-line react/no-array-index-key
              <tr key={i} style={{ height: iconSize + 2 }}>
                <td style={{ textAlign: 'right', paddingRight: 6 }}>
                  {a ? playerRankString(a) : ''}
                </td>
                <td style={{ textAlign: 'right' }}>
                  {a && (
                    <Hover tip={a.world} style={{ color: nameColor(a) }}>
                      {a.name}
                    </Hover>
                  )}
                </td>
                <td style={{ textAlign: 'right', paddingLeft: 4 }}>
                  {a && <JobIcon job={a.job} size={iconSize} />}
                </td>
                <td style={{ paddingLeft: 4 }}>
                  {u && <JobIcon job={u.job} size={iconSize} />}
                </td>
                <td style={{ paddingLeft: 16 }}>
                  {u && (
                    <Hover tip={u.world} style={{ color: nameColor(u) }}>
                      {u.name}
                    </Hover>
                  )}
                </td>
                <td style={{ paddingLeft: 6 }}>
                  {u ? playerRankString(u) : ''}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div style={{ height: compact ? 8 : 18 }} />
      {(match.matchType === 'Ranked' || match.matchType === 'Unknown') &&
        match.rankBefore &&
        match.rankAfter && (
          <div>
            {rankString(match.rankBefore)} → {rankString(match.rankAfter)}
          </div>
        )}
      <div style={{ height: compact ? 8 : 18 }} />
    </>
  );
};

const CCMatchDetail = ({
  match,
  onSeekToEpoch,
  onWatchVideo,
  onWantWide,
  getVideoEpoch,
  onShowVideo,
  collapsed,
}: Props) => {
  const timeline = useTimeline(match);
  const [tab, setTabState] = useState<Tab>(
    () => (lastTab.get(match.id) as Tab | undefined) ?? 'Scoreboard',
  );
  /** Time clicked in the timeline. Reset when switching tabs. */
  const [replayAt, setReplayAt] = useState<number>();
  const setTab = (t: Tab) => {
    setReplayAt(undefined);
    lastTab.set(match.id, t);
    setTabState(t);
  };
  useEffect(() => {
    if (tab === 'Replay') onWantWide?.();
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const logDeaths = useLogDeaths(useMemo(() => [match], [match]));
  const logShields = useLogShields(useMemo(() => [match], [match]));
  /** By character name, undefined if no log covers the match. */
  const allShields = logShields?.[match.id] ?? undefined;
  const advanced = useAdvancedScoreboard();
  const shields = advanced ? allShields : undefined;
  const showResources = useShowKnockoutResources();
  const mitGuard = useMitigationCountsGuard();
  const healRecup = useHealingCountsRecuperate();
  const dmgAmp = useDamageCountsAmplification();
  const dmgShields = useDamageCountsShields();
  const logList = logDeaths?.[match.id];
  /** MP and Guard on knockouts, from the log. */
  const koLog = useMemo(
    () => alignLogDeaths(timeline?.kills ?? [], logList ?? []),
    [timeline, logList],
  );
  const logActions = useLogActions(match);
  /** From the log, on PvpStats' clock. */
  const keyActions = useMemo(
    () =>
      unpackActions(
        logActions,
        logClockOffset(timeline?.kills ?? [], logList ?? []) ?? 0,
      ),
    [logActions, timeline, logList],
  );
  /** By character name. */
  const deathAggs = useMemo(() => {
    const m = new Map<string, DeathAgg>();
    koLog.forEach((d) => {
      if (!m.has(d.name)) m.set(d.name, newDeathAgg());
      addDeath(m.get(d.name)!, d);
    });
    return m;
  }, [koLog]);
  const local = match.localTeam;
  const start = match.matchStart ?? match.dutyStart ?? 0;

  const sortedTeam = (t: TeamName) =>
    [...(match.teams[t]?.players ?? [])].sort(
      (a, b) => jobOrder(a.job) - jobOrder(b.job),
    );

  const isLocal = (p?: PvpStatsPlayer) =>
    Boolean(p && playerAlias(p) === match.localPlayer);

  // Action names and icons
  const actionIds = useMemo(() => {
    const ids = new Set<number>(KEY_ACTIONS.map(([id]) => id));
    timeline?.limitBreaks.forEach((lb) => ids.add(lb.actionId));
    Object.values(timeline?.actions ?? {}).forEach((list) =>
      list.forEach((a) => !a.isStatus && !a.isMedkit && ids.add(a.id)),
    );
    keyActions.forEach((a) => ids.add(a.actionId));
    ACTION_SETS.forEach((_, i) =>
      setParts(i).forEach((p) => !p.isStatus && ids.add(p.id)),
    );
    return [...ids].sort((a, b) => a - b);
  }, [timeline, keyActions]);
  const statusIds = useMemo(() => {
    const ids = new Set<number>();
    Object.values(timeline?.actions ?? {}).forEach((list) =>
      list.forEach((a) => a.isStatus && ids.add(a.id)),
    );
    keyActions.forEach((a) => a.status && ids.add(a.status));
    ACTION_SETS.forEach((_, i) =>
      setParts(i).forEach((p) => p.isStatus && ids.add(p.id)),
    );
    [
      ...(timeline?.kills ?? []).flatMap((k) => [
        k.victimSnapshot,
        k.killerSnapshot,
      ]),
      ...(timeline?.limitBreaks ?? []).flatMap((lb) => [
        ...Object.values(lb.castSnapshots ?? {}),
        ...Object.values(lb.effectSnapshots ?? {}),
      ]),
    ].forEach((s) => s?.statuses.forEach(([id]) => ids.add(id)));
    return [...ids].sort((a, b) => a - b);
  }, [timeline, keyActions]);
  useGameData(actionIds, statusIds);

  const actionName = (id: number) =>
    getAction(id)?.name ?? getLimitBreakName(id);

  // Port of DrawPlayer. `snapshot` goes in the tooltip, or below if `open`.
  const playerTag = (
    name?: string,
    highlightLocal = false,
    snapshot?: PvpStatsSnapshot,
    open = false,
  ) => {
    const p = findPlayer(match, name);
    let color = teamColor(local, p?.team);
    if (highlightLocal && isLocal(p)) color = CC.localPlayer;
    const tag = (
      <Hover
        key={name}
        tip={!open && snapshot && <PlayerSnapshot snapshot={snapshot} />}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          verticalAlign: 'middle',
        }}
      >
        {p && <JobIcon job={p.job} size={20} />}
        <span style={{ color }}>{p?.name ?? name}</span>
      </Hover>
    );
    if (!open || !snapshot) return tag;
    return (
      <div key={name}>
        {tag}
        <PlayerSnapshot snapshot={snapshot} />
      </div>
    );
  };

  // Header
  const durationSec = matchDurationSec(match);

  const copyCsv = () => {
    let csv =
      'Id,Start Time,Arena,Queue,Winner,Duration,Astra Progress,Umbra Progress,\n';
    csv += `${match.id},${localDateTimeLong(match.dutyStart)},${arenaName(match.arena)},${
      match.matchType ?? ''
    },${match.winner},${timeSpan(durationSec)},${match.teams.Astra?.progress ?? ''},${
      match.teams.Umbra?.progress ?? ''
    },\n\n\n\n`;
    csv +=
      'Name,HomeWorld,Job,Team,Kills,Deaths,Assists,Damage Dealt,Damage Taken,HP Restored,';
    if (shields) csv += 'Total Shielding,Effective Shielding,';
    csv += 'Time on Crystal,\n';
    matchPlayers(match).forEach((p) => {
      csv += `${p.name},${p.world},${p.job},${p.team},${p.kills ?? ''},${p.deaths ?? ''},${
        p.assists ?? ''
      },${p.damageDealt ?? ''},${p.damageTaken ?? ''},${p.hpRestored ?? ''},`;
      if (shields) {
        const s = shields[p.name] ?? NO_SHIELDS;
        csv += `${Math.round(s.given)},${Math.round(s.effective)},`;
      }
      csv += `${timeSpan(p.timeOnCrystal)},\n`;
    });
    navigator.clipboard?.writeText(csv);
  };

  // Scoreboard
  const [showPct, setShowPct] = useState(false);
  const [showTeams, setShowTeams] = useState(true);
  const [teamFilter, setTeamFilter] = useState<Record<TeamName, boolean>>({
    Astra: true,
    Umbra: true,
  });

  type SbRow = {
    key: string;
    isTeam: boolean;
    team: TeamName;
    player?: PvpStatsPlayer;
    b: ReturnType<typeof teamBoard>;
    teamB: ReturnType<typeof teamBoard>;
    /** From the IINACT log. */
    da?: DeathAgg;
    /** From the IINACT log, missing if no log covers the match. */
    sh?: CCLogShieldStat;
    teamSh?: CCLogShieldStat;
  };

  const teamShields = (t: TeamName): CCLogShieldStat => {
    const sum: CCLogShieldStat = { ...NO_SHIELDS, by: {} };
    (match.teams[t]?.players ?? []).forEach((p) => {
      const s = shields?.[p.name];
      if (!s) return;
      sum.given += s.given;
      sum.effective += s.effective;
      sum.absorbed += s.absorbed;
      sum.blocked += s.blocked;
      sum.mitigated = (sum.mitigated ?? 0) + (s.mitigated ?? 0);
      sum.mitigatedGuard = (sum.mitigatedGuard ?? 0) + (s.mitigatedGuard ?? 0);
      sum.healedRecuperate =
        (sum.healedRecuperate ?? 0) + (s.healedRecuperate ?? 0);
    });
    return sum;
  };

  const sbRows = useMemo<SbRow[]>(() => {
    const rows: SbRow[] = [];
    TEAMS.forEach((t) => {
      if (!teamFilter[t]) return;
      const tb = teamBoard(match.teams[t]);
      const teamSh = shields ? teamShields(t) : undefined;
      tb.hpRestored = Math.max(
        0,
        tb.hpRestored - recuperateOff(teamSh, healRecup),
      );
      let teamDa: DeathAgg | undefined;
      (match.teams[t]?.players ?? []).forEach((p) => {
        const a = deathAggs.get(p.name);
        if (!a) return;
        teamDa = teamDa ?? newDeathAgg();
        (Object.keys(a) as (keyof DeathAgg)[]).forEach((k) => {
          teamDa![k] += a[k];
        });
      });
      if (showTeams && match.teams[t])
        rows.push({
          key: `team-${t}`,
          isTeam: true,
          team: t,
          b: tb,
          teamB: tb,
          da: teamDa,
          sh: teamSh,
          teamSh,
        });
    });
    TEAMS.forEach((t) => {
      if (!teamFilter[t]) return;
      const tb = teamBoard(match.teams[t]);
      const teamSh = shields ? teamShields(t) : undefined;
      tb.hpRestored = Math.max(
        0,
        tb.hpRestored - recuperateOff(teamSh, healRecup),
      );
      (match.teams[t]?.players ?? []).forEach((p) => {
        rows.push({
          key: playerAlias(p),
          isTeam: false,
          team: t,
          player: p,
          teamB: tb,
          da: deathAggs.get(p.name),
          sh: shields ? (shields[p.name] ?? NO_SHIELDS) : undefined,
          teamSh,
          b: {
            kills: p.kills ?? 0,
            deaths: p.deaths ?? 0,
            assists: p.assists ?? 0,
            damageDealt: p.damageDealt ?? 0,
            damageTaken: p.damageTaken ?? 0,
            hpRestored: Math.max(
              0,
              (p.hpRestored ?? 0) - recuperateOff(shields?.[p.name], healRecup),
            ),
            timeOnCrystal: p.timeOnCrystal ?? 0,
            killsAndAssists: (p.kills ?? 0) + (p.assists ?? 0),
          },
        });
      });
    });
    return rows;
  }, [match, showTeams, teamFilter, deathAggs, shields, healRecup]);

  const sbText = (r: SbRow) =>
    !r.isTeam && isLocal(r.player) ? CC.localPlayer : CC.white;

  const statCol = (
    id: keyof SbRow['b'],
    header: string,
    width: number,
    isTime = false,
  ): ImColumn<SbRow> => ({
    id,
    header,
    width,
    sort: (r) =>
      showPct && !r.isTeam ? r.b[id] / (r.teamB[id] || 1) : r.b[id],
    render: (r) => {
      let text: string;
      if (showPct && !r.isTeam)
        text = pct(r.teamB[id] ? r.b[id] / r.teamB[id] : 0);
      else text = isTime ? timeSpan(r.b[id]) : String(r.b[id]);
      return <span style={{ color: sbText(r) }}>{text}</span>;
    },
  });

  const shieldCol = (
    id: 'given' | 'effective' | 'absorbed' | 'blocked',
    header: string,
    width: number,
    what: string,
    defaultHide = false,
  ): ImColumn<SbRow> => ({
    id: `shield.${id}`,
    header,
    tip: COLUMN_TIPS[id],
    width,
    defaultHide,
    sort: (r) => {
      if (!r.sh) return -1;
      return showPct && !r.isTeam ? r.sh[id] / (r.teamSh?.[id] || 1) : r.sh[id];
    },
    render: (r) => {
      if (!r.sh) return '';
      const text =
        showPct && !r.isTeam
          ? pct(r.teamSh?.[id] ? r.sh[id] / r.teamSh[id] : 0)
          : String(r.sh[id]);
      const actions = Object.entries(r.sh.by)
        .filter(([, v]) => v[0] > 0)
        .sort((a, b) => b[1][1] - a[1][1]);
      return (
        <Hover
          tip={
            <div>
              <div>{what}</div>
              {(id === 'effective' || id === 'given') &&
                actions.map(([name, [given, effective, casts]]) => (
                  <div key={name}>
                    {name}: {num(effective)} absorbed of {num(given)} given
                    {casts > 0 &&
                      ` (${casts} cast${casts === 1 ? '' : 's'}, ${num(
                        effective / casts,
                      )} of ${num(given / casts)} each)`}
                  </div>
                ))}
            </div>
          }
        >
          <span style={{ color: sbText(r) }}>{text}</span>
        </Hover>
      );
    },
  });

  const dmgBase = statCol('damageDealt', 'Damage\nDealt', 65);
  const dealt = (r: SbRow): number =>
    r.b.damageDealt +
    (dmgAmp && !r.isTeam ? (r.sh?.amplified ?? 0) : 0) +
    (dmgShields ? (r.sh?.blocked ?? 0) : 0);
  const teamDealt = (r: SbRow): number =>
    r.teamB.damageDealt + (dmgShields ? (r.teamSh?.blocked ?? 0) : 0);
  const dmgCol: ImColumn<SbRow> = {
    ...dmgBase,
    sort: (r) =>
      showPct && !r.isTeam ? dealt(r) / (teamDealt(r) || 1) : dealt(r),
    render: (r) => {
      const amplified = r.isTeam ? 0 : (r.sh?.amplified ?? 0);
      const blocked = r.sh?.blocked ?? 0;
      if (!amplified && !blocked) return dmgBase.render(r);
      const text =
        showPct && !r.isTeam
          ? pct(teamDealt(r) ? dealt(r) / teamDealt(r) : 0)
          : String(dealt(r));
      return (
        <Hover
          tip={
            <div>
              <div>Own damage: {num(r.b.damageDealt)}</div>
              {blocked > 0 && (
                <div>Absorbed by enemy shields: {num(blocked)}</div>
              )}
              {amplified > 0 && (
                <div>Added to other players&apos; damage: {num(amplified)}</div>
              )}
              {amplifiedByOf(r.sh).map(([name, amount]) => (
                <div key={name} style={{ paddingLeft: 12 }}>
                  {name}: {num(amount)}
                </div>
              ))}
            </div>
          }
        >
          <span style={{ color: sbText(r) }}>{text}</span>
        </Hover>
      );
    },
  };

  const hpBase = statCol('hpRestored', 'HP\nRestored', 65);
  const hpCol: ImColumn<SbRow> = {
    ...hpBase,
    render: (r) => {
      const cell = hpBase.render(r);
      if (r.isTeam || !r.sh?.healedBy) return cell;
      const by = healedByOf(r.sh, healRecup, r.player?.hpRestored ?? 0);
      if (by.length === 0) return cell;
      return (
        <Hover
          tip={
            <div>
              {by.map(([name, amount]) => (
                <div key={name}>
                  {name}: {num(amount)}
                </div>
              ))}
            </div>
          }
        >
          {cell}
        </Hover>
      );
    },
  };

  const effHealing = (r: SbRow): number =>
    r.isTeam
      ? (match.teams[r.team]?.players ?? []).reduce(
          (sum, p) => sum + effectiveHealingOf(shields?.[p.name], healRecup),
          0,
        )
      : effectiveHealingOf(r.sh, healRecup);
  const effHealingShare = (r: SbRow) =>
    effHealing(r) / (effHealing({ ...r, isTeam: true }) || 1);

  const effHpCol: ImColumn<SbRow> = {
    id: 'shield.hpEffective',
    header: 'Effective HP\nRestored',
    tip: EFFECTIVE_HEALING_NOTE,
    width: 90,
    sort: (r) => {
      if (!r.sh) return -1;
      return showPct && !r.isTeam ? effHealingShare(r) : effHealing(r);
    },
    render: (r) => {
      if (!r.sh) return '';
      const text =
        showPct && !r.isTeam ? pct(effHealingShare(r)) : String(effHealing(r));
      const cell = <span style={{ color: sbText(r) }}>{text}</span>;
      if (r.isTeam) return cell;
      return (
        <Hover
          tip={
            <div>
              <div>HP this player restored, without the overheal.</div>
              {effectiveHealingByOf(r.sh, healRecup).map(([name, eff, all]) => (
                <div key={name}>
                  {name}: {num(eff)} of {num(all)}
                </div>
              ))}
            </div>
          }
        >
          {cell}
        </Hover>
      );
    },
  };

  const mitigatedCol: ImColumn<SbRow> = {
    id: 'shield.mitigated',
    header: 'Damage\nMitigated',
    tip: COLUMN_TIPS.mitigated,
    width: 75,
    sort: (r) => {
      if (!r.sh) return -1;
      const v = mitigatedOf(r.sh, mitGuard);
      return showPct && !r.isTeam
        ? v / (mitigatedOf(r.teamSh, mitGuard) || 1)
        : v;
    },
    render: (r) => {
      if (!r.sh) return '';
      const v = mitigatedOf(r.sh, mitGuard);
      const teamV = mitigatedOf(r.teamSh, mitGuard);
      const text =
        showPct && !r.isTeam ? pct(teamV ? v / teamV : 0) : String(v);
      const by = mitigatedByOf(r.sh, mitGuard);
      return (
        <Hover
          tip={
            <div>
              <div>
                Damage prevented by this player&apos;s damage reductions, on
                anyone.
              </div>
              {by.map(([name, amount]) => (
                <div key={name}>
                  {name}: {num(amount)}
                </div>
              ))}
            </div>
          }
        >
          <span style={{ color: sbText(r) }}>{text}</span>
        </Hover>
      );
    },
  };

  const reduced = (r: SbRow): number =>
    r.isTeam
      ? (match.teams[r.team]?.players ?? []).reduce(
          (sum, p) => sum + healingReducedOf(shields?.[p.name]),
          0,
        )
      : healingReducedOf(r.sh);
  const reducedShare = (r: SbRow) =>
    reduced(r) / (reduced({ ...r, isTeam: true }) || 1);

  const reducedCol: ImColumn<SbRow> = {
    id: 'shield.healingReduced',
    header: 'Healing\nReduced',
    tip: HEALING_REDUCED_NOTE,
    width: 70,
    defaultHide: true,
    sort: (r) => {
      if (!r.sh) return -1;
      return showPct && !r.isTeam ? reducedShare(r) : reduced(r);
    },
    render: (r) => {
      if (!r.sh) return '';
      const text =
        showPct && !r.isTeam ? pct(reducedShare(r)) : String(reduced(r));
      const cell = <span style={{ color: sbText(r) }}>{text}</span>;
      if (r.isTeam) return cell;
      return (
        <Hover
          tip={
            <div>
              <div>
                Healing on enemies that this player&apos;s healing reductions
                took away.
              </div>
              {healingReducedByOf(r.sh).map(([name, amount]) => (
                <div key={name}>
                  {name}: {num(amount)}
                </div>
              ))}
            </div>
          }
        >
          {cell}
        </Hover>
      );
    },
  };

  const derivedCol = (
    id: keyof ReturnType<typeof derived>,
    header: string,
    width: number,
    digits = 0,
  ): ImColumn<SbRow> => ({
    id,
    header,
    width,
    defaultHide: true,
    sort: (r) => derived(r.b)[id],
    render: (r) => (
      <span style={{ color: sbText(r) }}>{num(derived(r.b)[id], digits)}</span>
    ),
  });

  const sbColumns: ImColumn<SbRow>[] = [
    {
      id: 'name',
      header: 'Name',
      align: 'left',
      width: 120,
      noHide: true,
      stretch: true,
      sort: (r) => (r.isTeam ? r.team : r.player!.name),
      render: (r) => (
        <span style={{ color: sbText(r) }}>
          {r.isTeam ? r.team : r.player!.name}
        </span>
      ),
    },
    {
      id: 'world',
      header: 'Home World',
      align: 'left',
      width: 110,
      defaultHide: true,
      sort: (r) => r.player?.world ?? '',
      render: (r) => (
        <span style={{ color: sbText(r) }}>{r.player?.world ?? ''}</span>
      ),
    },
    {
      id: 'job',
      header: 'Job',
      align: 'center',
      width: 50,
      sort: (r) => jobOrder(r.player?.job),
      render: (r) => (
        <span style={{ color: sbText(r) }}>{r.player?.job ?? ''}</span>
      ),
    },
    statCol('kills', 'Kills', 52),
    statCol('deaths', 'Deaths', 52),
    statCol('assists', 'Assists', 52),
    dmgCol,
    statCol('damageTaken', 'Damage\nTaken', 65),
    hpCol,
    ...(shields
      ? [
          effHpCol,
          shieldCol(
            'given',
            'Total\nShielding',
            70,
            'All shield this player cast, on anyone, whether or not it absorbed anything.',
          ),
          shieldCol(
            'effective',
            'Effective\nShielding',
            75,
            'Damage absorbed by shields this player cast, on anyone.',
          ),
          shieldCol(
            'absorbed',
            'Absorbed\nby Shields',
            70,
            'Damage that shields (from anyone) absorbed for this player.',
            true,
          ),
          shieldCol(
            'blocked',
            'Damage into\nShields',
            75,
            'Damage this player dealt that enemy shields absorbed.',
            true,
          ),
          mitigatedCol,
          reducedCol,
        ]
      : []),
    statCol('timeOnCrystal', 'Time on\nCrystal', 60, true),
    derivedCol('damagePerKA', 'Damage Dealt\nper Kill/Assist', 100),
    derivedCol('damagePerLife', 'Damage Dealt\nper Life', 100),
    derivedCol('damageTakenPerLife', 'Damage Taken\nper Life', 100),
    derivedCol('hpRestoredPerLife', 'HP Restored\nper Life', 100),
    derivedCol('kda', 'KDA\nRatio', 50, 2),
    {
      id: 'mpOnDeath',
      header: 'Avg. MP\non Death',
      tip: LOG_NOTE,
      width: 70,
      sort: (r) => (r.da ? avgMp(r.da) || 0 : -1),
      render: (r) =>
        r.da && r.da.mpDeaths ? (
          <Hover
            tip={`${r.da.recuperate} of ${r.da.mpDeaths} knockouts with enough MP left for a Recuperate.`}
          >
            <span style={{ color: sbText(r) }}>{num(avgMp(r.da))}</span>
          </Hover>
        ) : (
          ''
        ),
    },
    {
      id: 'guardOnDeath',
      header: 'Guard Ready\non Death',
      width: 80,
      sort: (r) => (r.da && r.da.deaths ? r.da.guardReady / r.da.deaths : -1),
      render: (r) =>
        r.da && r.da.deaths ? (
          <span style={{ color: sbText(r) }}>
            {r.da.guardReady} / {r.da.deaths}
          </span>
        ) : (
          ''
        ),
    },
  ];

  const renderScoreboard = () => (
    <div style={{ overflow: 'auto', minHeight: 0 }}>
      <div style={{ height: 18 }} />
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 20,
          marginBottom: 6,
          flexWrap: 'wrap',
        }}
      >
        <HelpMarker text="Right-click table header to show and hide columns including extra metrics." />
        <ImToggle
          checked={showPct}
          onChange={setShowPct}
          label="Show team contributions"
        />
        <ImCheckbox
          checked={showTeams}
          onChange={setShowTeams}
          label="Show team totals"
        />
        {shields && (
          <span style={{ display: 'inline-flex', alignItems: 'center' }}>
            <ImCheckbox
              checked={mitGuard}
              onChange={setMitigationCountsGuard}
              label="Guard in mitigated"
            />
            <HelpMarker text={MITIGATION_GUARD_NOTE} />
          </span>
        )}
        {shields && (
          <span style={{ display: 'inline-flex', alignItems: 'center' }}>
            <ImCheckbox
              checked={dmgAmp}
              onChange={setDamageCountsAmplification}
              label="Amplification in Damage Dealt"
            />
            <HelpMarker text={AMPLIFICATION_NOTE} />
          </span>
        )}
        {shields && (
          <span style={{ display: 'inline-flex', alignItems: 'center' }}>
            <ImCheckbox
              checked={dmgShields}
              onChange={setDamageCountsShields}
              label="Include damage to shields"
            />
            <HelpMarker text={SHIELD_DAMAGE_NOTE} />
          </span>
        )}
        {shields && (
          <span style={{ display: 'inline-flex', alignItems: 'center' }}>
            <ImCheckbox
              checked={healRecup}
              onChange={setHealingCountsRecuperate}
              label="Recuperate in HP Restored"
            />
            <HelpMarker
              text={`${HEALING_RECUPERATE_NOTE}\n\nHover HP Restored for a breakdown.`}
            />
          </span>
        )}
        <span style={{ display: 'inline-flex', gap: 10 }}>
          {TEAMS.map((t) => (
            <ImCheckbox
              key={t}
              checked={teamFilter[t]}
              onChange={(v) => setTeamFilter((f) => ({ ...f, [t]: v }))}
              label={<span style={{ color: teamColor(local, t) }}>{t}</span>}
            />
          ))}
        </span>
        {allShields && (
          <span style={{ display: 'inline-flex', alignItems: 'center' }}>
            <ImCheckbox
              checked={advanced}
              onChange={setAdvancedScoreboard}
              label="Advanced"
            />
            <HelpMarker text="Adds shielding, effective HP restored and damage mitigated, with extra options. Right-click the table header to also show healing reduced. From your IINACT log." />
          </span>
        )}
      </div>
      <ImTable
        tableId="cc-scoreboard"
        columns={sbColumns}
        rows={sbRows}
        rowKey={(r) => r.key}
        pinTop={(r) => r.isTeam}
        defaultSort={{ id: 'name', asc: true }}
        style={{ width: '100%' }}
        rowStyle={(r) => ({
          background: withAlpha(
            teamColor(local, r.team),
            r.isTeam ? CC.teamRowAlpha : CC.playerRowAlpha,
          ),
        })}
      />
    </div>
  );

  // Timeline
  const [filtersOpen, setFiltersOpen] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [evFilter, setEvFilter] = useState({
    map: true,
    ko: true,
    lb: true,
    kills: true,
    deaths: true,
    lbUses: true,
    lbAffected: true,
    defensive: true,
    control: false,
    hinder: false,
    guard: false,
    guardCrack: true,
    vulnerability: false,
    amplification: true,
    kits: true,
    arena: true,
  });
  const [search, setSearch] = useState('');
  const [timing, setTiming] = useState<'On Cast' | 'On Impact'>('On Impact');

  const lbTime = (lb: PvpStatsLimitBreak) =>
    timing === 'On Impact'
      ? (lb.effectTimestamp ?? lb.timestamp)
      : lb.timestamp;

  /** "4,500 MP [Guard]" */
  const koDetail = (d: CCLogDeath): ReactNode => {
    const recups = Math.floor((d.mp ?? 0) / RECUPERATE_MP);
    const ready = guardReady(d);
    const left = Math.ceil(guardLeft(d));
    let guardTip = 'Guard was ready.';
    if (!ready) {
      guardTip =
        (d.guardAgo ?? 0) < 4
          ? `Guard was used ${d.guardAgo}s before the knockout.`
          : `Guard was on cooldown: ${left}s left (used ${d.guardAgo}s before the knockout).`;
    }
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          marginLeft: 6,
        }}
      >
        {d.mp !== undefined && (
          <Hover tip={`MP when knocked out: ${num(d.mp)} / 10,000.`}>
            <span style={{ color: recups > 0 ? CC.orange : CC.grey3 }}>
              {num(d.mp)} MP
            </span>
          </Hover>
        )}
        <Hover tip={guardTip}>
          <span
            style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}
          >
            <span style={{ opacity: ready ? 1 : 0.3, display: 'inline-flex' }}>
              <ActionIcon id={GUARD_ACTION_ID} size={18} />
            </span>
            {!ready && <span className="im-disabled">{left}s</span>}
          </span>
        </Hover>
      </span>
    );
  };

  const describeKill = (k: PvpStatsKill): ReactNode => (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 4,
      }}
    >
      {k.killer ? (
        playerTag(
          k.killerWorld ? `${k.killer} ${k.killerWorld}` : k.killer,
          false,
          k.killerSnapshot,
        )
      ) : (
        <span>A gentle breeze somehow</span>
      )}
      <span>knocked out</span>
      {playerTag(
        k.victimWorld ? `${k.victim} ${k.victimWorld}` : k.victim,
        false,
        k.victimSnapshot,
      )}
      {showResources && koLog.has(k) && koDetail(koLog.get(k)!)}
    </span>
  );

  const describeLb = (lb: PvpStatsLimitBreak): ReactNode => {
    const verb = lb.ghosted
      ? 'ghosted'
      : timing === 'On Impact'
        ? 'used'
        : 'cast';
    const [first, ...rest] = lb.targets;
    const snapshots =
      timing === 'On Impact' ? lb.effectSnapshots : lb.castSnapshots;
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 4,
        }}
      >
        {playerTag(
          `${lb.actor} ${lb.actorWorld}`,
          false,
          snapshots?.[lb.actor],
        )}
        <span>{verb}</span>
        <ActionIcon id={lb.actionId} size={20} />
        <span>{actionName(lb.actionId)}</span>
        {first && (
          <>
            <span>on</span>
            {playerTag(first, false, snapshots?.[first])}
          </>
        )}
        {rest.length > 0 && (
          <Hover
            className="im-disabled"
            tip={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {rest.map((n) => playerTag(n, false, snapshots?.[n], true))}
              </div>
            }
          >
            +{rest.length}
          </Hover>
        )}
        {lb.ghosted && <span style={{ marginLeft: -4 }}>...</span>}
      </span>
    );
  };

  const describeKa = (a: KeyAction): ReactNode => {
    const [first, ...rest] = a.targets;
    const statusName = a.status ? getStatus(a.status)?.name : undefined;
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 4,
        }}
      >
        {playerTag(a.actor)}
        <span>used</span>
        <ActionIcon id={a.actionId} size={20} />
        <span>{actionName(a.actionId)}</span>
        {first && (
          <>
            <span>on</span>
            {playerTag(first)}
          </>
        )}
        {rest.length > 0 && (
          <Hover
            className="im-disabled"
            tip={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {rest.map((n) => playerTag(n))}
              </div>
            }
          >
            +{rest.length}
          </Hover>
        )}
        {a.kind === KA_GUARD_CRACK ? (
          <>
            <ActionIcon id={a.status} status size={20} />
            <span className="im-disabled">(Guard cracked)</span>
          </>
        ) : a.kind === KA_VULNERABILITY ? (
          <span className="im-disabled">
            (+{VULNERABILITY_PERCENT[a.status] ?? 10}% damage taken)
          </span>
        ) : a.kind === KA_AMPLIFICATION ? (
          <span className="im-disabled">
            (+{AMPLIFICATION_PERCENT[a.status] ?? 10}% damage dealt)
          </span>
        ) : (
          statusName && <span className="im-disabled">({statusName})</span>
        )}
      </span>
    );
  };

  /** Same text as in the plugin. */
  const describeArena = (a: PvpStatsArenaEvent): ReactNode => {
    const [first, ...rest] = a.players;
    const players = first && (
      <>
        {playerTag(first)}
        {rest.length > 0 && (
          <Hover
            className="im-disabled"
            tip={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {rest.map((n) => playerTag(n))}
              </div>
            }
          >
            +{rest.length}
          </Hover>
        )}
      </>
    );
    const line = (before: string, after: string, nobody: string) => (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 4,
        }}
      >
        {players ? (
          <>
            {before && <span>{before}</span>}
            {players}
            {after && <span>{after}</span>}
          </>
        ) : (
          <span>{nobody}</span>
        )}
      </span>
    );
    switch (a.kind) {
      case 'Eruption':
        return <span>The volcano erupts: bomb cores are falling.</span>;
      case 'BombCore':
        return line(
          '',
          `picked up a bomb core (Hardcore x${a.value}).`,
          'A bomb core was picked up.',
        );
      case 'Feathers':
        return <span>Black chocobo feathers appear: turbulence in 20s.</span>;
      case 'Turbulence':
        return line(
          'Turbulence:',
          'caught a feather.',
          'Turbulence: nobody caught a feather.',
        );
      case 'PneumaticParade':
        return <span>The pneumatic parade begins.</span>;
      case 'Tsujigiri':
        return line(
          'The clockwork yojimbo cut',
          '.',
          'The clockwork yojimbo struck.',
        );
      case 'Onmyojutsu':
        return line(
          'The clockwork onmyoji shrank',
          '.',
          'The clockwork onmyoji gazed.',
        );
      case 'HeatWave':
        return (
          <span>A heat wave begins: geysers at the sandpits for 40s.</span>
        );
      case 'Antlion':
        return line(
          'An antlion devoured',
          '.',
          'An antlion rose from the sandpit and caught nobody.',
        );
      case 'Sabotender':
        return line(
          "A sabotender's 100,000 Needles hit",
          a.value > 0 ? `for ${a.value.toLocaleString()} each.` : '.',
          "A sabotender's 100,000 Needles hit nobody.",
        );
      case 'Acutender':
        return line(
          'An acutender shielded',
          '.',
          'An acutender shielded nobody.',
        );
      case 'TatamiTwist':
        return line(
          'A trick floor flipped under',
          '.',
          'A trick floor flipped.',
        );
      default:
        return <span>{a.kind}</span>;
    }
  };

  type Ev =
    | {
        kind: 'map';
        t: number;
        type: 'unchained' | 'overtime' | 'end' | 'special';
      }
    | { kind: 'progress'; t: number; team: TeamName }
    | { kind: 'ko'; t: number; k: PvpStatsKill }
    | { kind: 'lb'; t: number; lb: PvpStatsLimitBreak }
    | { kind: 'ka'; t: number; a: KeyAction }
    | { kind: 'kit'; t: number; p: PvpStatsPickup }
    | { kind: 'arena'; t: number; a: PvpStatsArenaEvent };

  const events = useMemo<Ev[]>(() => {
    if (!timeline) return [];
    const evs: Ev[] = [];
    timeline.kills.forEach((k) => evs.push({ kind: 'ko', t: k.timestamp, k }));
    timeline.mapEvents.forEach((e) =>
      evs.push({ kind: 'map', t: e.timestamp, type: 'special' }),
    );
    if ((durationSec ?? 0) > 300 && match.matchStart) {
      evs.push({
        kind: 'map',
        t: match.matchStart + 300_000,
        type: 'overtime',
      });
    }
    if (match.matchEnd)
      evs.push({ kind: 'map', t: match.matchEnd, type: 'end' });
    if (match.matchStart)
      evs.push({
        kind: 'map',
        t: match.matchStart + 20_000,
        type: 'unchained',
      });
    TEAMS.forEach((t) => {
      const breach = timeline.teamMidProgress?.[t]?.find((p) => p.p >= 100);
      if (breach) evs.push({ kind: 'progress', t: breach.t, team: t });
    });
    timeline.limitBreaks
      .filter((lb) => !SKIPPED_LBS.has(lb.actionId))
      .forEach((lb) => evs.push({ kind: 'lb', t: lbTime(lb), lb }));
    keyActions.forEach((a) => evs.push({ kind: 'ka', t: a.t, a }));
    (timeline.pickups ?? []).forEach((p) =>
      evs.push({ kind: 'kit', t: p.timestamp, p }),
    );
    (timeline.arenaEvents ?? []).forEach((a) => {
      if (match.matchStart && a.timestamp < match.matchStart) return;
      evs.push({ kind: 'arena', t: a.timestamp, a });
    });
    return evs.sort((a, b) => a.t - b.t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeline, match, timing, keyActions]);

  const pointsAt = (e: Ev) => {
    const last = (arr: { t: number; p: number }[] | undefined) => {
      if (!arr || arr.length === 0) return 0;
      if (e.kind === 'map' && e.type === 'end') return arr[arr.length - 1].p;
      let v = 0;
      for (const p of arr) {
        if (p.t <= e.t) v = p.p;
        else break;
      }
      return v;
    };
    if (e.kind === 'map' && e.type === 'end') {
      return {
        crystal: last(timeline?.crystalPosition),
        astra: match.teams.Astra?.progress ?? 0,
        umbra: match.teams.Umbra?.progress ?? 0,
      };
    }
    return {
      crystal: last(timeline?.crystalPosition),
      astra: last(timeline?.teamProgress?.Astra),
      umbra: last(timeline?.teamProgress?.Umbra),
    };
  };

  const filteredEvents = useMemo(() => {
    const frags = search
      .trim()
      .split(',')
      .map((s) => s.trim().toLowerCase());
    const has = (s: string | undefined, f: string) =>
      (s ?? '').toLowerCase().includes(f);
    return events.filter((e) => {
      if (e.kind === 'map' || e.kind === 'progress') return evFilter.map;
      if (e.kind === 'ko') {
        if (!evFilter.ko) return false;
        const victim = `${e.k.victim} ${e.k.victimWorld ?? ''}`;
        const killer = `${e.k.killer ?? ''} ${e.k.killerWorld ?? ''}`;
        return frags.some(
          (f) =>
            (has(victim, f) && evFilter.deaths) ||
            (Boolean(e.k.killer) && has(killer, f) && evFilter.kills),
        );
      }
      if (e.kind === 'ka') {
        const on =
          (e.a.kind === KA_DEFENSIVE && evFilter.defensive) ||
          (e.a.kind === KA_CONTROL && evFilter.control) ||
          (e.a.kind === KA_HINDER && evFilter.hinder) ||
          (e.a.kind === KA_GUARD && evFilter.guard) ||
          (e.a.kind === KA_GUARD_CRACK && evFilter.guardCrack) ||
          (e.a.kind === KA_VULNERABILITY && evFilter.vulnerability) ||
          (e.a.kind === KA_AMPLIFICATION && evFilter.amplification);
        if (!on) return false;
        return frags.some(
          (f) =>
            has(e.a.actor, f) ||
            e.a.targets.some((t) => has(t, f)) ||
            has(actionName(e.a.actionId), f),
        );
      }
      if (e.kind === 'arena') {
        if (!evFilter.arena) return false;
        return frags.some(
          (f) =>
            (e.a.players.length === 0 && f.length === 0) ||
            e.a.players.some((p) => has(p, f)) ||
            has(ARENA_LABELS[e.a.kind] ?? '', f),
        );
      }
      if (e.kind === 'kit') {
        if (!evFilter.kits) return false;
        return frags.some(
          (f) =>
            has(`${e.p.player} ${e.p.playerWorld ?? ''}`, f) ||
            has('Medicine Kit', f),
        );
      }
      if (!evFilter.lb) return false;
      const actor = `${e.lb.actor} ${e.lb.actorWorld}`;
      return frags.some(
        (f) =>
          (has(actor, f) && evFilter.lbUses) ||
          (e.lb.targets.some((t) => has(t, f)) && evFilter.lbAffected) ||
          has(actionName(e.lb.actionId), f),
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, evFilter, search]);

  const renderEventText = (e: Ev): ReactNode => {
    if (e.kind === 'ko') return describeKill(e.k);
    if (e.kind === 'lb') return describeLb(e.lb);
    if (e.kind === 'ka') return describeKa(e.a);
    if (e.kind === 'arena') return describeArena(e.a);
    if (e.kind === 'kit') {
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {playerTag(e.p.player)}
          <span>picked up</span>
          <ActionIcon id={KIT_ICON_ACTION} size={20} />
          <span>Medicine Kit</span>
        </span>
      );
    }
    if (e.kind === 'progress') {
      return (
        <span>
          <span style={{ color: teamColor(local, e.team) }}>Team {e.team}</span>{' '}
          has breached the checkpoint.
        </span>
      );
    }
    switch (e.type) {
      case 'unchained':
        return 'The crystal has been unchained.';
      case 'overtime':
        return 'Overtime has started.';
      case 'special':
        return match.arena &&
          [
            'VolcanicHeart',
            'CloudNine',
            'ClockworkCastleTown',
            'RedSands',
          ].includes(match.arena)
          ? getSpecialEventLabel(match.arena)
          : 'A special map event has occurred.';
      default:
        if (match.winner === 'Astra' || match.winner === 'Umbra') {
          return (
            <span>
              <span style={{ color: teamColor(local, match.winner) }}>
                Team {match.winner}
              </span>{' '}
              is victorious!
            </span>
          );
        }
        return 'The match has ended...';
    }
  };

  const renderTimeline = () => {
    const astraC = teamColor(local, 'Astra');
    const umbraC = teamColor(local, 'Umbra');
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          flex: 1,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 6,
          }}
        >
          <ImButton
            onClick={(ev) => {
              const r = ev.currentTarget.getBoundingClientRect();
              setFiltersOpen({ x: r.left, y: r.bottom + 2 });
            }}
          >
            Filters
          </ImButton>
          <ImInput
            value={search}
            onChange={setSearch}
            hint="Search for players and actions..."
            width={260}
          />
          <HelpMarker text="Comma separate multiple phrases." />
          <ImCombo
            value={timing}
            options={['On Cast', 'On Impact'] as const}
            onChange={setTiming}
            width={120}
          />
          <span>Action timing</span>
          <HelpMarker text="Affects the ordering of action events and which character snapshots are shown on hover." />
          <ImCheckbox
            checked={showResources}
            onChange={setShowKnockoutResources}
            label="MP and Guard"
          />
          <HelpMarker
            text={`Show each player's MP and Guard availability when they were knocked out.\n\n${LOG_NOTE}`}
          />
          <span className="im-disabled" style={{ marginLeft: 'auto' }}>
            {logDeaths === undefined
              ? 'Reading IINACT log...'
              : logList
                ? ''
                : 'No IINACT log for this match'}
          </span>
        </div>
        {filtersOpen && (
          <ImPopup
            x={filtersOpen.x}
            y={filtersOpen.y}
            onClose={() => setFiltersOpen(null)}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, auto)',
                gap: '4px 16px',
              }}
            >
              <ImCheckbox
                checked={evFilter.map}
                onChange={(v) => setEvFilter((f) => ({ ...f, map: v }))}
                label="Map Events"
              />
              <ImCheckbox
                checked={evFilter.ko}
                onChange={(v) => setEvFilter((f) => ({ ...f, ko: v }))}
                label="Knockouts"
              />
              <ImCheckbox
                checked={evFilter.lb}
                onChange={(v) => setEvFilter((f) => ({ ...f, lb: v }))}
                label="Limit Breaks"
              />
              <span />
              <span />
              <span />
              <ImCheckbox
                checked={evFilter.kills}
                onChange={(v) => setEvFilter((f) => ({ ...f, kills: v }))}
                label="Kills"
              />
              <ImCheckbox
                checked={evFilter.deaths}
                onChange={(v) => setEvFilter((f) => ({ ...f, deaths: v }))}
                label="Deaths"
              />
              <span />
              <ImCheckbox
                checked={evFilter.lbUses}
                onChange={(v) => setEvFilter((f) => ({ ...f, lbUses: v }))}
                label="Limit Break Uses"
              />
              <ImCheckbox
                checked={evFilter.lbAffected}
                onChange={(v) => setEvFilter((f) => ({ ...f, lbAffected: v }))}
                label="Limit Break Affected"
              />
              <span />
              <span />
              <span />
              <span />
              <Hover tip="Defensive cooldowns: Guardian, the Warden's Paean, Heart of Corundum, Chiten and so on. From the IINACT log.">
                <ImCheckbox
                  checked={evFilter.defensive}
                  onChange={(v) => setEvFilter((f) => ({ ...f, defensive: v }))}
                  label="Defensives"
                />
              </Hover>
              <Hover tip="Any action that landed a stun, silence, deep freeze, transformation, knockback or draw-in on an enemy. From the IINACT log.">
                <ImCheckbox
                  checked={evFilter.control}
                  onChange={(v) => setEvFilter((f) => ({ ...f, control: v }))}
                  label="Crowd Control"
                />
              </Hover>
              <Hover tip="Any action that landed a bind or heavy on an enemy.">
                <ImCheckbox
                  checked={evFilter.hinder}
                  onChange={(v) => setEvFilter((f) => ({ ...f, hinder: v }))}
                  label="Bind and Heavy"
                />
              </Hover>
              <ImCheckbox
                checked={evFilter.guard}
                onChange={(v) => setEvFilter((f) => ({ ...f, guard: v }))}
                label="Guard and Purify"
              />
              <Hover tip="Shield Smite or Chain Stratagem used on an enemy in Guard, which halves what the Guard takes off. From the IINACT log.">
                <ImCheckbox
                  checked={evFilter.guardCrack}
                  onChange={(v) =>
                    setEvFilter((f) => ({ ...f, guardCrack: v }))
                  }
                  label="Guard Cracks"
                />
              </Hover>
              <Hover tip="Actions that raise the damage allies deal, and who got it: Expedient, Embolden, Saber Dance, Dance of the Dawn and Star Prism. From the IINACT log.">
                <ImCheckbox
                  checked={evFilter.amplification}
                  onChange={(v) =>
                    setEvFilter((f) => ({ ...f, amplification: v }))
                  }
                  label="Amplifications"
                />
              </Hover>
              {timeline?.arenaEvents && (
                <>
                  <Hover tip="The arena's own events: eruptions and bomb cores picked up on the Volcanic Heart, turbulence on Cloud Nine, the pneumatic parade on the Clockwork Castletown, and heat waves and sandpit creatures on the Red Sands. From the plugin.">
                    <ImCheckbox
                      checked={evFilter.arena}
                      onChange={(v) => setEvFilter((f) => ({ ...f, arena: v }))}
                      label="Arena Events"
                    />
                  </Hover>
                </>
              )}
              {timeline?.pickups && (
                <Hover tip="A medicine kit picked up off the ground. From the plugin, for matches played since it started keeping these.">
                  <ImCheckbox
                    checked={evFilter.kits}
                    onChange={(v) => setEvFilter((f) => ({ ...f, kits: v }))}
                    label="Medicine Kits"
                  />
                </Hover>
              )}
              <Hover tip="Any action that landed a debuff raising the damage an enemy takes: Shield Smite, Onslaught, Chain Stratagem, Toxikon, Dokumori and so on. From the IINACT log.">
                <ImCheckbox
                  checked={evFilter.vulnerability}
                  onChange={(v) =>
                    setEvFilter((f) => ({ ...f, vulnerability: v }))
                  }
                  label="Vulnerabilities"
                />
              </Hover>
            </div>
          </ImPopup>
        )}
        <div className="im-child" style={{ flex: 1 }}>
          {match.dutyStart &&
            match.matchStart &&
            match.dutyStart >= match.matchStart && (
              <div style={{ color: CC.red }}>
                Timeline incomplete due to duty joined in progress.
              </div>
            )}
          <table className="im-table" style={{ width: '100%' }}>
            <colgroup>
              <col style={{ width: 52 }} />
              <col style={{ width: 38 }} />
              <col style={{ width: 38 }} />
              <col style={{ width: 38 }} />
              <col />
            </colgroup>
            <tbody>
              {filteredEvents.map((e, i) => {
                const pts = pointsAt(e);
                const crystalC =
                  pts.crystal > 0
                    ? astraC
                    : pts.crystal < 0
                      ? umbraC
                      : CC.white;
                return (
                  <tr
                    // eslint-disable-next-line react/no-array-index-key
                    key={i}
                    className={onSeekToEpoch ? 'im-row-hover' : undefined}
                    style={{
                      height: 26,
                      cursor: onSeekToEpoch ? 'pointer' : undefined,
                    }}
                    title={
                      onSeekToEpoch
                        ? 'Click to jump to this moment in the recording'
                        : undefined
                    }
                    onClick={
                      onSeekToEpoch ? () => onSeekToEpoch(e.t) : undefined
                    }
                  >
                    <td
                      className="im-num"
                      style={logList ? { cursor: 'pointer' } : undefined}
                      title={
                        logList ? 'Show this moment in the replay' : undefined
                      }
                      onClick={
                        logList
                          ? (click) => {
                              click.stopPropagation();
                              setTab('Replay');
                              setReplayAt(e.t);
                              onWantWide?.();
                            }
                          : undefined
                      }
                    >
                      {timeSpan((e.t - start) / 1000)} :
                    </td>
                    <td className="im-num" style={{ color: astraC }}>
                      {pts.astra.toFixed(1)}
                    </td>
                    <td className="im-num" style={{ color: crystalC }}>
                      {Math.abs(pts.crystal).toFixed(1)}
                    </td>
                    <td className="im-num" style={{ color: umbraC }}>
                      {pts.umbra.toFixed(1)}
                    </td>
                    <td style={{ whiteSpace: 'normal' }}>
                      {renderEventText(e)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // Graphs
  const [koIcons, setKoIcons] = useState(true);
  const [lbIcons, setLbIcons] = useState(true);

  const renderGraphs = () => (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        flex: 1,
      }}
    >
      <div style={{ display: 'flex', gap: 12, marginBottom: 6 }}>
        <ImCheckbox checked={koIcons} onChange={setKoIcons} label="Knockouts" />
        <ImCheckbox
          checked={lbIcons}
          onChange={setLbIcons}
          label="Limit Breaks"
        />
      </div>
      <div className="im-child" style={{ flex: 1 }}>
        {timeline && (
          <CCProgressGraph
            match={match}
            timeline={{
              ...timeline,
              limitBreaks: timeline.limitBreaks.filter(
                (lb) => !SKIPPED_LBS.has(lb.actionId),
              ),
            }}
            showKnockouts={koIcons}
            showLimitBreaks={lbIcons}
            lbTime={lbTime}
            describeKill={describeKill}
            describeLb={describeLb}
            onSeekToEpoch={onSeekToEpoch}
          />
        )}
      </div>
    </div>
  );

  // Actions
  const [source, setSource] = useState('ALL');
  const [combine, setCombine] = useState(true);
  const allPlayers = useMemo(
    () => [...sortedTeam('Astra'), ...sortedTeam('Umbra')],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [match],
  );

  const perGuard = (p: PvpStatsPlayer) => {
    const guards = timeline?.keyCasts?.[playerAlias(p)]?.guard;
    if (!allShields || !guards) return undefined;
    return Math.round((allShields[p.name]?.mitigatedGuard ?? 0) / guards);
  };

  const renderWasted = (on: Record<string, number>) => {
    const each = Object.entries(on).sort((a, b) => b[1] - a[1]);
    const tip = each.map(([name, n]) => {
      const p = allPlayers.find((x) => x.name === name);
      return (
        <div
          key={name}
          style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}
        >
          {p ? playerTag(playerAlias(p)) : name}
          <span>{n}</span>
        </div>
      );
    });
    return (
      <Hover tip={each.length ? tip : null}>
        {each.reduce((sum, [, n]) => sum + n, 0)}
      </Hover>
    );
  };

  const renderAbilityUses = () => {
    const p = allPlayers.find((x) => playerAlias(x) === source);
    const stats = p && allShields?.[p.name];
    if (!stats) return null;
    const uses = Object.entries(stats.uses ?? {});
    const guard = perGuard(p);
    const rows: {
      id: number;
      total: number;
      wasted?: Record<string, number>;
      absorbed?: number;
    }[] = uses.map(([id, [total, wasted]]) => ({
      id: Number(id),
      total,
      wasted,
      absorbed: Number(id) === RADIANT_AEGIS ? stats.aegisAbsorbed : undefined,
    }));
    if (guard !== undefined) {
      rows.unshift({
        id: GUARD_ACTION_ID,
        total: timeline?.keyCasts?.[source]?.guard ?? 0,
        absorbed: guard,
      });
    }
    if (!rows.length) return null;
    const absorbs = rows.some((r) => r.absorbed !== undefined);
    return (
      <table
        className="im-table im-borders"
        style={{ width: '45%', marginTop: 12 }}
      >
        <thead>
          <tr>
            <th style={{ textAlign: 'left' }}>Ability</th>
            <th style={{ width: 50, textAlign: 'right' }}>Uses</th>
            {uses.length > 0 && (
              <th style={{ width: 60, textAlign: 'right' }}>
                <Hover tip={WASTED_NOTE}>Wasted</Hover>
              </th>
            )}
            {absorbs && (
              <th style={{ width: 75, textAlign: 'right' }}>
                <Hover tip={ABSORBED_NOTE}>
                  Absorbed
                  <br />
                  per Use
                </Hover>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <ActionIcon id={r.id} />
                  {actionName(r.id)}
                </span>
              </td>
              <td className="im-num">{r.total}</td>
              {uses.length > 0 && (
                <td className="im-num">{r.wasted && renderWasted(r.wasted)}</td>
              )}
              {absorbs && <td className="im-num">{r.absorbed}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  const renderKeyCasts = () => (
    <table className="im-table im-borders" style={{ width: '65%' }}>
      <thead>
        <tr>
          <th />
          {KEY_ACTIONS.map(([id]) => (
            <th key={id} style={{ width: 32, textAlign: 'center' }}>
              <Hover tip={actionName(id)}>
                <ActionIcon id={id} />
              </Hover>
            </th>
          ))}
          <th style={{ width: 32, textAlign: 'center' }}>
            <Hover tip="Medicine Kits">
              <MedkitIcon />
            </Hover>
          </th>
          {allShields && (
            <th style={{ width: 75, textAlign: 'right' }}>
              <Hover tip={PER_GUARD_NOTE}>
                Absorbed
                <br />
                per Guard
              </Hover>
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {allPlayers.map((p) => {
          const kc = timeline?.keyCasts?.[playerAlias(p)];
          return (
            <tr key={playerAlias(p)}>
              <td>{playerTag(playerAlias(p), true)}</td>
              {KEY_ACTIONS.map(([id, k]) => (
                <td key={id} className="im-num">
                  {kc ? kc[k] : ''}
                </td>
              ))}
              <td className="im-num">{kc ? kc.medkits : ''}</td>
              {allShields && <td className="im-num">{perGuard(p)}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  const actionCols: ImColumn<PvpStatsActionSummary>[] = [
    {
      id: 'action',
      header: 'Action/Status',
      align: 'left',
      width: 200,
      noHide: true,
      stretch: true,
      sort: (a) => a.id,
      render: (a) => {
        let name: string;
        let icon: ReactNode;
        if (a.set !== undefined) {
          const [label, setIcon] = ACTION_SETS[a.set];
          return (
            <Hover
              tip={setParts(a.set).map((p) => (
                <div
                  key={`${p.isStatus}${p.id}`}
                  style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  <ActionIcon id={p.id} status={p.isStatus} />
                  {p.isStatus
                    ? (getStatus(p.id)?.name ?? `Status ${p.id}`)
                    : actionName(p.id)}
                </div>
              ))}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                color: CC.header,
              }}
            >
              <img src={iconUrl(setIcon)} alt="" width={24} height={24} />
              {label}
            </Hover>
          );
        }
        if (a.isMedkit) {
          name = 'Medicine Kits';
          icon = <MedkitIcon />;
        } else if (a.isStatus) {
          name = getStatus(a.id)?.name ?? `Status ${a.id}`;
          icon = <ActionIcon id={a.id} status />;
        } else {
          name = actionName(a.id);
          icon = <ActionIcon id={a.id} />;
        }
        return (
          <Hover
            tip={`ID: ${a.id}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            {icon}
            {name}
          </Hover>
        );
      },
    },
    {
      id: 'casts',
      header: 'Casts',
      width: 52,
      sort: (a) => a.casts,
      render: (a) => a.casts,
    },
    {
      id: 'targets',
      header: 'Total\nHits',
      width: 65,
      sort: (a) => a.targets,
      render: (a) => (a.isMedkit ? '' : a.targets),
    },
    {
      id: 'avgTargets',
      header: 'Average\nHits',
      width: 65,
      sort: (a) => (a.casts ? a.targets / a.casts : 0),
      render: (a) =>
        a.isMedkit || !a.casts ? '' : (a.targets / a.casts).toFixed(1),
    },
    {
      id: 'damage',
      header: 'Total\nDamage',
      width: 65,
      sort: (a) => a.damage,
      render: (a) => (a.isMedkit ? '' : a.damage),
    },
    {
      id: 'avgDamage',
      header: 'Average\nDamage',
      width: 65,
      sort: (a) => (a.casts ? a.damage / a.casts : 0),
      render: (a) =>
        a.isMedkit || !a.casts ? '' : Math.round(a.damage / a.casts),
    },
    {
      id: 'heal',
      header: 'Total\nHeal',
      width: 65,
      sort: (a) => a.heal,
      render: (a) => a.heal,
    },
    {
      id: 'avgHeal',
      header: 'Average\nHeal',
      width: 65,
      sort: (a) => (a.casts ? a.heal / a.casts : 0),
      render: (a) => (a.casts ? Math.round(a.heal / a.casts) : ''),
    },
    {
      id: 'statusHits',
      header: 'Status\nHits',
      width: 65,
      sort: (a) => a.statusHits,
      render: (a) => (a.isMedkit || a.isStatus ? '' : a.statusHits),
    },
    {
      id: 'statusRate',
      header: 'Status\nRate',
      width: 65,
      sort: (a) => {
        const n = a.statusHits + a.statusMisses;
        return n ? a.statusHits / n : -1;
      },
      render: (a) => {
        const n = a.statusHits + a.statusMisses;
        return a.isMedkit || a.isStatus || !n ? '' : pct(a.statusHits / n);
      },
    },
  ];

  const renderActions = () => {
    const options = [
      { value: 'ALL', label: 'ALL' },
      ...allPlayers.map((p) => ({
        value: playerAlias(p),
        label: playerAlias(p),
      })),
    ];
    const own = source === 'ALL' ? null : (timeline?.actions?.[source] ?? []);
    const list = own && combine ? combineActions(own) : own;
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          flex: 1,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 6,
          }}
        >
          <ImCombo
            value={source}
            options={options}
            onChange={setSource}
            width="25%"
          />
          <span>Source</span>
          <ImCheckbox
            checked={combine}
            onChange={setCombine}
            label="Combine related actions"
          />
        </div>
        <div style={{ overflow: 'auto', flex: 1, minHeight: 0 }}>
          {list === null && renderKeyCasts()}
          {list !== null && list.length === 0 && (
            <span className="im-disabled">No actions by actor.</span>
          )}
          {list !== null && list.length > 0 && (
            <ImTable
              tableId="cc-actions"
              columns={actionCols}
              rows={list}
              rowKey={(a) =>
                `${a.set !== undefined ? 'set' : a.isStatus ? 's' : a.isMedkit ? 'm' : 'a'}${a.id}`
              }
              borders
              defaultSort={{ id: 'casts', asc: false }}
              style={{ width: '100%' }}
            />
          )}
          {list !== null && renderAbilityUses()}
        </div>
      </div>
    );
  };

  const hasPostMatch = matchPlayers(match).some((p) => p.kills !== undefined);
  const tabs: Tab[] = timeline
    ? [
        'Scoreboard',
        'Timeline',
        'Graphs',
        ...(Object.keys(timeline.actions ?? {}).length
          ? (['Actions'] as Tab[])
          : []),
        'Replay',
      ]
    : ['Scoreboard', 'Replay'];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        flex: 1,
        overflow: 'hidden',
      }}
    >
      <CCMatchHeader
        match={match}
        buttons={
          <>
            <ImButton icon tip="Copy CSV to clipboard" onClick={copyCsv}>
              <Clipboard size={13} />
            </ImButton>
            {onWatchVideo && (
              <ImButton icon tip="Watch recording" onClick={onWatchVideo}>
                <Film size={13} />
              </ImButton>
            )}
          </>
        }
      />
      {!hasPostMatch ? (
        <div>Post game statistics unavailable.</div>
      ) : (
        <>
          {tabs.length > 1 && (
            <ImTabBar
              tabs={tabs}
              active={tab}
              onChange={(t) => {
                setTab(t);
                if (t === 'Replay') onWantWide?.();
              }}
            />
          )}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
              flex: 1,
            }}
          >
            {tab === 'Scoreboard' && renderScoreboard()}
            {tab === 'Timeline' && renderTimeline()}
            {tab === 'Graphs' && renderGraphs()}
            {tab === 'Actions' && renderActions()}
            {tab === 'Replay' && (
              <CCReplayTab
                match={match}
                timeline={timeline}
                onSeekToEpoch={onSeekToEpoch}
                getVideoEpoch={getVideoEpoch}
                onShowVideo={onShowVideo}
                openAt={replayAt}
                paused={collapsed}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
};

// Floating window

/** Nothing clickable may be under this. */
const APP_TITLE_BAR = 34;

export const CCMatchDetailWindow = ({
  match,
  onClose,
  onSeekToEpoch,
  onWatchVideo,
  getVideoEpoch,
}: Props & { onClose: () => void }) => {
  const [collapsed, setCollapsed] = useState(false);
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;
  const rootRef = useRef<HTMLDivElement>(null);
  /** Keep the title bar on screen, so the buttons can always be clicked. */
  const clampPos = (p: { x: number; y: number }) => {
    const w = rootRef.current?.offsetWidth ?? 780;
    return {
      x: Math.max(0, Math.min(p.x, Math.max(0, window.innerWidth - w))),
      y: Math.max(APP_TITLE_BAR, Math.min(p.y, window.innerHeight - 30)),
    };
  };
  const [pos, setPos] = useState(() => ({
    x: Math.max(20, (window.innerWidth - 780) / 2),
    y: Math.max(APP_TITLE_BAR + 8, (window.innerHeight - 900) / 2),
  }));
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const [width, setWidth] = useState(780);
  const widen = () => {
    const w = Math.min(1280, window.innerWidth - 40);
    if (w <= width) return;
    setWidth(w);
    setPos((p) => ({
      ...p,
      x: Math.max(10, Math.min(p.x, window.innerWidth - w - 20)),
    }));
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // When collapsed, leave Esc to the video.
      if (e.key === 'Escape' && !collapsedRef.current) onClose();
    };
    const move = (e: MouseEvent) => {
      if (!drag.current) return;
      // The button was released outside the app, so stop dragging.
      if (e.buttons === 0) {
        drag.current = null;
        return;
      }
      setPos(
        clampPos({
          x: e.clientX - drag.current.dx,
          y: e.clientY - drag.current.dy,
        }),
      );
    };
    const refit = () => setPos((p) => clampPos(p));
    const blur = () => {
      drag.current = null;
    };
    window.addEventListener('resize', refit);
    window.addEventListener('blur', blur);
    const up = () => {
      drag.current = null;
    };
    window.addEventListener('keydown', key);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      window.removeEventListener('resize', refit);
      window.removeEventListener('blur', blur);
    };
  }, [onClose]);

  // Keep it on screen after a size change.
  useEffect(() => {
    setPos((p) => clampPos(p));
  }, [collapsed, width]);

  return (
    <ImWindow
      rootRef={rootRef}
      title={`Match Details: ${match.id}`}
      onClose={onClose}
      collapsed={collapsed}
      onToggleCollapse={() => setCollapsed((c) => !c)}
      onTitleMouseDown={(e) => {
        drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
      }}
      style={{
        position: 'fixed',
        left: pos.x,
        top: pos.y,
        width: collapsed ? 360 : width,
        height: collapsed ? 'auto' : Math.min(900, window.innerHeight - 40),
        minWidth: collapsed ? 0 : 650,
        minHeight: collapsed ? 0 : 420,
        maxWidth: '98vw',
        maxHeight: '98vh',
        zIndex: 50,
        resize: collapsed ? 'none' : 'both',
        overflow: 'hidden',
        boxShadow: '0 8px 30px rgba(0,0,0,0.6)',
      }}
    >
      <CCMatchDetail
        match={match}
        onSeekToEpoch={onSeekToEpoch}
        onWatchVideo={onWatchVideo}
        onWantWide={widen}
        getVideoEpoch={getVideoEpoch}
        onShowVideo={onSeekToEpoch ? () => setCollapsed(true) : undefined}
        collapsed={collapsed}
      />
    </ImWindow>
  );
};

export default CCMatchDetail;
