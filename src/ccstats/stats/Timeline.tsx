import { t } from '../lang';
import {
  KeyActionKind,
  type ArenaEventInfo,
  type Kill,
  type LimitBreakUse,
  type Match,
  type KitPickupInfo,
  type PlayerDeath,
  type ProgressPoint,
  type MatchTimeline,
  type TeamName,
} from '../types';
import { useMemo, useState } from 'react';
import {
  ActionUse,
  ArenaEvent,
  arenaEventLabel,
  actionName,
  KitPickup,
  Knockout,
  LimitBreak,
} from './describe';
import {
  HelpMarker,
  Phrase,
  ImButton,
  ImCheckbox,
  ImCombo,
  ImInput,
  ImPopup,
} from './imgui';
import { alignLogDeaths, unpackActions, type KeyAction } from './log';
import {
  CC,
  matchDuration,
  percent,
  startOfMatch,
  teamColor,
  TEAMS,
  timeSpan,
} from './match';
import { useFlag } from './settings';
import type { TabProps, Video, View } from './view';

const SPECIAL_EVENTS: Partial<Record<string, string>> = {
  VolcanicHeart: 'Igneous matter spews forth!',
  CloudNine: 'The winds whip and churn!',
  ClockworkCastleTown: 'The pneumatic parade is underway!',
  RedSands: 'The desert heat intensifies!',
};

const specialEventName = (arena = '') =>
  SPECIAL_EVENTS[arena] ?? 'A special map event has occurred.';

type Event = {
  /** Epoch ms. */
  t: number;
} & (
  | {
      kind: 'map';
      /** `{0}` in the text. */
      team?: TeamName;
      text: string;
      isEnd?: boolean;
    }
  | { kind: 'ko'; kill: Kill }
  | { kind: 'lb'; limitBreak: LimitBreakUse }
  | { kind: 'action'; action: KeyAction }
  | { kind: 'kit'; pickup: KitPickupInfo }
  | { kind: 'arena'; event: ArenaEventInfo }
);

const OVERTIME_S = 300;
const UNCHAINED_MS = 20_000;

/** The plugin counts these with the cast before them. */
const FOLLOW_UPS = new Set([29499, 29469, 29267]);

export const shownLimitBreaks = (timeline: MatchTimeline) =>
  timeline.limitBreaks.filter((lb) => !FOLLOW_UPS.has(lb.actionId));

export const limitBreakTime = (lb: LimitBreakUse, onImpact: boolean) =>
  (onImpact ? lb.effectTimestamp : undefined) ?? lb.timestamp;

const endEvent = ({ winner }: Match) =>
  winner === 'Unknown'
    ? { text: 'The match has ended...' }
    : { team: winner, text: '{0} is victorious!' };

const mapEvents = (match: Match, timeline: MatchTimeline): Event[] => {
  const { matchStart, matchEnd, arena } = match;
  const events: Event[] = timeline.mapEvents.map((e) => ({
    kind: 'map',
    t: e.timestamp,
    text: specialEventName(arena),
  }));
  if (matchStart && (matchDuration(match) ?? 0) > OVERTIME_S) {
    const t = matchStart + OVERTIME_S * 1000;
    events.push({ kind: 'map', t, text: 'Overtime has started.' });
  }
  if (matchEnd) {
    events.push({ kind: 'map', t: matchEnd, isEnd: true, ...endEvent(match) });
  }
  if (matchStart) {
    const t = matchStart + UNCHAINED_MS;
    events.push({ kind: 'map', t, text: 'The crystal has been unchained.' });
  }
  for (const team of TEAMS) {
    const breach = timeline.teamMidProgress[team]?.find(({ p }) => p >= 100);
    if (!breach) continue;
    const text = '{0} has breached the checkpoint.';
    events.push({ kind: 'map', t: breach.t, team, text });
  }
  return events;
};

const eventsOf = (
  match: Match,
  timeline: MatchTimeline,
  actions: KeyAction[],
  onImpact: boolean,
) => {
  const events: Event[] = [
    ...timeline.kills.map((kill) => ({
      kind: 'ko' as const,
      t: kill.timestamp,
      kill,
    })),
    ...mapEvents(match, timeline),
    ...shownLimitBreaks(timeline).map((limitBreak) => ({
      kind: 'lb' as const,
      t: limitBreakTime(limitBreak, onImpact),
      limitBreak,
    })),
    ...actions.map((action) => ({
      kind: 'action' as const,
      t: action.t,
      action,
    })),
    ...(timeline.pickups ?? []).map((pickup) => ({
      kind: 'kit' as const,
      t: pickup.timestamp,
      pickup,
    })),
    ...(timeline.arenaEvents ?? [])
      .filter((e) => e.timestamp >= (match.matchStart ?? 0))
      .map((event) => ({ kind: 'arena' as const, t: event.timestamp, event })),
  ];
  return events.sort((a, b) => a.t - b.t);
};

type EventFilter = keyof View['events'];

const ACTION_FILTERS: Record<KeyActionKind, EventFilter> = {
  [KeyActionKind.Defensive]: 'defensive',
  [KeyActionKind.CrowdControl]: 'control',
  [KeyActionKind.Hinder]: 'hinder',
  [KeyActionKind.Guard]: 'guard',
  [KeyActionKind.GuardCrack]: 'guardCrack',
  [KeyActionKind.Vulnerability]: 'vulnerability',
  [KeyActionKind.Amplification]: 'amplification',
};

const filterOf = (e: Event) => {
  if (e.kind === 'action') return ACTION_FILTERS[e.action.kind];
  return e.kind === 'kit' ? 'kits' : e.kind;
};

/** What the search looks at. */
const searchTexts = (e: Event, on: View['events']): string[] => {
  switch (e.kind) {
    case 'map':
      return [];
    case 'ko': {
      const { victim, victimWorld = '', killer, killerWorld = '' } = e.kill;
      return [
        ...(on.deaths ? [`${victim} ${victimWorld}`] : []),
        ...(on.kills && killer ? [`${killer} ${killerWorld}`] : []),
      ];
    }
    case 'lb': {
      const { actor, actorWorld, targets, actionId } = e.limitBreak;
      return [
        actionName(actionId),
        ...(on.lbUses ? [`${actor} ${actorWorld}`] : []),
        ...(on.lbAffected ? targets : []),
      ];
    }
    case 'action': {
      const { actor, targets, actionId } = e.action;
      return [actor, ...targets, actionName(actionId)];
    }
    case 'kit':
      return [
        `${e.pickup.player} ${e.pickup.playerWorld ?? ''}`,
        t('Medicine Kit'),
      ];
    case 'arena':
      return [t(arenaEventLabel(e.event.kind)), ...e.event.players];
  }
};

const isShown = (event: Event, { events, search }: View) => {
  if (!events[filterOf(event)]) return false;
  if (event.kind === 'map') return true;
  const texts = searchTexts(event, events).map((text) => text.toLowerCase());
  return search
    .toLowerCase()
    .split(',')
    .some((phrase) => texts.some((text) => text.includes(phrase.trim())));
};

/** With the filters picked in this tab, but not the search. */
export const filteredEvents = ({
  match,
  timeline,
  log,
  view,
}: Omit<TabProps, 'change'>) =>
  eventsOf(
    match,
    timeline,
    unpackActions(log, timeline.kills),
    view.onImpact,
  ).filter((e) => isShown(e, { ...view, search: '' }));

const progressAt = (points: ProgressPoint[] = [], t: number) =>
  points.findLast((point) => point.t <= t)?.p ?? 0;

const scoresAt = (
  event: Event,
  { teams }: Match,
  { crystalPosition, teamProgress }: MatchTimeline,
) => {
  const isEnd = event.kind === 'map' && event.isEnd;
  const team = (name: TeamName) =>
    isEnd ? teams[name]?.progress : progressAt(teamProgress[name], event.t);
  if (!crystalPosition.length)
    return isEnd ? { astra: team('Astra'), umbra: team('Umbra') } : {};
  return {
    crystal: progressAt(crystalPosition, isEnd ? Infinity : event.t),
    astra: team('Astra'),
    umbra: team('Umbra'),
  };
};

type FilterBox = { id: EventFilter; label: string; tip?: string };

const FILTER_GROUPS: FilterBox[][] = [
  [
    { id: 'map', label: 'Map Events' },
    { id: 'ko', label: 'Knockouts' },
    { id: 'lb', label: 'Limit Breaks' },
  ],
  [
    { id: 'kills', label: 'Kills' },
    { id: 'deaths', label: 'Deaths' },
  ],
  [
    { id: 'lbUses', label: 'Limit Break Uses' },
    { id: 'lbAffected', label: 'Limit Break Affected' },
  ],
  [
    {
      id: 'defensive',
      label: 'Defensives',
      tip: "Defensive cooldowns: Guardian, the Warden's Paean, Heart of Corundum, Chiten and so on.",
    },
    {
      id: 'control',
      label: 'Crowd Control',
      tip: 'Any action that landed a stun, silence, deep freeze, transformation, knockback or draw-in on an enemy.',
    },
    {
      id: 'hinder',
      label: 'Bind and Heavy',
      tip: 'Any action that landed a bind or heavy on an enemy.',
    },
    { id: 'guard', label: 'Guard and Purify' },
    {
      id: 'vulnerability',
      label: 'Vulnerabilities',
      tip: 'Any action that landed a debuff raising the damage an enemy takes: Shield Smite, Onslaught, Chain Stratagem, Toxikon, Dokumori and so on.',
    },
    {
      id: 'amplification',
      label: 'Amplifications',
      tip: 'Actions that raise the damage allies deal, and who got it: Expedient, Embolden, Saber Dance, Dance of the Dawn and Star Prism.',
    },
    {
      id: 'kits',
      label: 'Medicine Kits',
      tip: 'A medicine kit picked up off the ground.',
    },
    {
      id: 'guardCrack',
      label: 'Guard Cracks',
      tip: 'Shield Smite or Chain Stratagem used on an enemy in Guard, which halves what the Guard takes off.',
    },
    {
      id: 'arena',
      label: 'Arena Events',
      tip: "The arena's own events: eruptions and bomb cores picked up on the Volcanic Heart, turbulence on Cloud Nine, the pneumatic parade on the Clockwork Castletown, and heat waves and sandpit creatures on the Red Sands.",
    },
  ],
];

const TIMINGS = ['On Cast', 'On Impact'] as const;

/** About the width of the filters. */
const FILTERS_WIDTH = 560;

export const FilterButton = ({
  timeline,
  view: { events },
  change,
}: Omit<TabProps, 'match' | 'log'>) => {
  const [menu, setMenu] = useState<{ x: number; y: number }>();
  const isSaved = ({ id }: FilterBox) =>
    (id !== 'arena' || timeline.arenaEvents) &&
    (id !== 'kits' || timeline.pickups);
  return (
    <>
      <ImButton
        onClick={({ currentTarget }) => {
          const { left, bottom } = currentTarget.getBoundingClientRect();
          const x = Math.min(left, window.innerWidth - FILTERS_WIDTH);
          setMenu({ x, y: bottom + 2 });
        }}
      >
        {t('Filters')}
      </ImButton>
      {menu && (
        <ImPopup at={menu} onClose={() => setMenu(undefined)}>
          <div className="flex flex-col gap-2">
            {FILTER_GROUPS.map((group) => (
              <div
                key={group[0]?.id}
                className="grid gap-x-4 gap-y-1"
                style={{ gridTemplateColumns: 'repeat(3, max-content)' }}
              >
                {group.filter(isSaved).map(({ id, label, tip }) => (
                  <ImCheckbox
                    key={id}
                    checked={events[id]}
                    onChange={(on) =>
                      change({ events: { ...events, [id]: on } })
                    }
                    label={label}
                    help={tip}
                  />
                ))}
              </div>
            ))}
          </div>
        </ImPopup>
      )}
    </>
  );
};

const Controls = ({ timeline, view, change }: TabProps) => {
  const [resources, setResources] = useFlag('showKnockoutResources');
  return (
    <div className="flex items-center gap-2 mb-1.5">
      <FilterButton timeline={timeline} view={view} change={change} />
      <ImInput
        value={view.search}
        onChange={(search) => change({ search })}
        hint="Search for players and actions..."
        width={260}
      />
      <HelpMarker text="Comma separate multiple phrases." />
      <ImCombo
        value={view.onImpact ? 'On Impact' : 'On Cast'}
        options={TIMINGS}
        onChange={(timing) => change({ onImpact: timing === 'On Impact' })}
        width={120}
      />
      <span className="whitespace-nowrap">{t('Action timing')}</span>
      <HelpMarker text="Affects the ordering of action events and which character snapshots are shown on hover." />
      <ImCheckbox
        checked={resources}
        onChange={setResources}
        label="MP and Guard"
        help="Show each player's MP and Guard availability when they were knocked out."
      />
    </div>
  );
};

export const EventText = ({
  match,
  event: e,
  onImpact,
  death,
}: {
  match: Match;
  event: Event;
  onImpact: boolean;
  /** From the log. Shows their MP and Guard. */
  death?: PlayerDeath | undefined;
}) => {
  switch (e.kind) {
    case 'map':
      return (
        <Phrase
          text={e.text}
          parts={[
            e.team && (
              <span
                key="team"
                style={{ color: teamColor(match.localTeam, e.team) }}
              >
                {t('Team {0}', t(e.team))}
              </span>
            ),
          ]}
        />
      );
    case 'ko':
      return <Knockout match={match} kill={e.kill} death={death} />;
    case 'lb':
      return (
        <LimitBreak
          match={match}
          limitBreak={e.limitBreak}
          onImpact={onImpact}
        />
      );
    case 'action':
      return <ActionUse match={match} action={e.action} />;
    case 'kit':
      return <KitPickup match={match} player={e.pickup.player} />;
    case 'arena':
      return <ArenaEvent match={match} event={e.event} />;
  }
};

const Timeline = ({
  onSeek,
  onOpenReplay,
  ...props
}: TabProps & {
  onSeek: Video['seekTo'] | undefined;
  onOpenReplay: (epoch: number) => void;
}) => {
  const { match, timeline, log, view } = props;
  const [showResources] = useFlag('showKnockoutResources');
  const { kills } = timeline;
  const deaths = useMemo(
    () => alignLogDeaths(kills, log?.deaths ?? []),
    [kills, log],
  );
  const events = useMemo(
    () => eventsOf(match, timeline, unpackActions(log, kills), view.onImpact),
    [match, timeline, log, view.onImpact],
  );
  const astra = teamColor(match.localTeam, 'Astra');
  const umbra = teamColor(match.localTeam, 'Umbra');
  const { dutyStart, matchStart } = match;
  const joinedLate = dutyStart && matchStart && dutyStart >= matchStart;

  const rows = events
    .filter((e) => isShown(e, view))
    .map((e, i) => {
      const scores = scoresAt(e, match, timeline);
      const { crystal = 0 } = scores;
      const crystalColor = crystal > 0 ? astra : umbra;
      return (
        <tr
          key={i}
          className={onSeek && 'im-row-hover cursor-pointer'}
          style={{ height: 26 }}
          title={onSeek && t('Click to jump to this moment in the recording')}
          onClick={() => onSeek?.(e.t)}
        >
          <td
            className={`im-num ${log ? 'cursor-pointer' : ''}`}
            title={log ? t('Show this moment in the replay') : undefined}
            onClick={(click) => {
              if (!log) return;
              click.stopPropagation();
              onOpenReplay(e.t);
            }}
          >
            {timeSpan((e.t - startOfMatch(match)) / 1000)} :
          </td>
          <td className="im-num" style={{ color: astra }}>
            {percent(scores.astra)}
          </td>
          <td
            className="im-num"
            style={{ color: crystal ? crystalColor : CC.white }}
          >
            {percent(scores.crystal && Math.abs(crystal))}
          </td>
          <td className="im-num" style={{ color: umbra }}>
            {percent(scores.umbra)}
          </td>
          <td className="!whitespace-normal">
            <EventText
              match={match}
              event={e}
              onImpact={view.onImpact}
              death={
                e.kind === 'ko' && showResources
                  ? deaths.get(e.kill)
                  : undefined
              }
            />
          </td>
        </tr>
      );
    });

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <Controls {...props} />
      <div className="im-child flex-1">
        {joinedLate && (
          <div style={{ color: CC.red }}>
            {t('Timeline incomplete due to duty joined in progress.')}
          </div>
        )}
        <table className="im-table w-full">
          <colgroup>
            <col style={{ width: 52 }} />
            <col style={{ width: 38 }} />
            <col style={{ width: 38 }} />
            <col style={{ width: 38 }} />
          </colgroup>
          <tbody>{rows}</tbody>
        </table>
      </div>
    </div>
  );
};

export default Timeline;
