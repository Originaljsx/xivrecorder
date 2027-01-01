/** Events of a match as text. The words are the same as in the plugin. */
import {
  KeyActionKind,
  type CCLogDeath,
  type PvpStatsArenaEvent,
  type PvpStatsKill,
  type PvpStatsLimitBreak,
  type PvpStatsMatch,
  type PvpStatsSnapshot,
} from 'main/types';
import { createContext, useContext, type ReactNode } from 'react';
import { limitBreakName } from '../videos';
import { getAction, getStatus } from './gameData';
import { ActionIcon, Hover, JobIcon, StatusIcon } from './imgui';
import { extraDamage, guardLeft, RECUPERATE_MP, type KeyAction } from './log';
import { CC, findPlayer, isLocal, num, shortName, teamColor } from './match';
import PlayerSnapshot from './PlayerSnapshot';

export const GUARD = 29054;

export const actionName = (id: number) =>
  getAction(id)?.name ?? limitBreakName(id);

const Line = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex items-center flex-wrap gap-1">{children}</span>
);

type Snapshots = Partial<Record<string, PvpStatsSnapshot>>;

/** First name and last initial, for the replay's narrow list. */
export const ShortNames = createContext(false);

export const PlayerTag = ({
  match,
  name,
  snapshot,
  highlight = false,
}: {
  match: PvpStatsMatch;
  /** With or without world. */
  name: string;
  /** On hover. */
  snapshot?: PvpStatsSnapshot | undefined;
  /** Gives the local player their own color. */
  highlight?: boolean;
}) => {
  const isShort = useContext(ShortNames);
  const player = findPlayer(match, name);
  const shown = player?.name ?? name;
  const color =
    highlight && player && isLocal(match, player)
      ? CC.yellow
      : teamColor(match.localTeam, player?.team);
  return (
    <Hover
      tip={snapshot && <PlayerSnapshot snapshot={snapshot} />}
      className="inline-flex items-center gap-1 align-middle"
    >
      {player && <JobIcon job={player.job} size={20} />}
      <span style={{ color }}>{isShort ? shortName(shown) : shown}</span>
    </Hover>
  );
};

/** The first one, with the rest on hover. */
const Players = ({
  match,
  names: [first, ...rest],
  snapshots = {},
}: {
  match: PvpStatsMatch;
  names: string[];
  snapshots?: Snapshots | undefined;
}) => {
  if (!first) return null;
  const others = rest.map((name) => {
    const snapshot = snapshots[name];
    return (
      <div key={name}>
        <PlayerTag match={match} name={name} />
        {snapshot && <PlayerSnapshot snapshot={snapshot} />}
      </div>
    );
  });
  return (
    <>
      <PlayerTag match={match} name={first} snapshot={snapshots[first]} />
      {rest.length > 0 && (
        <Hover
          className="im-disabled"
          tip={<div className="flex flex-col gap-0.5">{others}</div>}
        >
          +{rest.length}
        </Hover>
      )}
    </>
  );
};

const Resources = ({ death }: { death: CCLogDeath }) => {
  const { mp, guardAgo } = death;
  const left = Math.ceil(guardLeft(death));
  const guard = () => {
    if (guardAgo === undefined) return 'Guard was ready.';
    return guardAgo < 4
      ? `Guard was used ${guardAgo}s before the knockout.`
      : `Guard was on cooldown: ${left}s left (used ${guardAgo}s before the knockout).`;
  };
  return (
    <span className="inline-flex items-center gap-1 ml-1.5">
      {mp !== undefined && (
        <Hover
          tip={`MP when knocked out: ${num(mp)} / 10,000.`}
          style={{ color: mp >= RECUPERATE_MP ? CC.orange : CC.grey3 }}
        >
          {num(mp)} MP
        </Hover>
      )}
      <Hover tip={guard()} className="inline-flex items-center gap-0.5">
        <span
          className="inline-flex"
          style={{ opacity: guardAgo === undefined ? 1 : 0.3 }}
        >
          <ActionIcon id={GUARD} size={18} />
        </span>
        {guardAgo !== undefined && <span className="im-disabled">{left}s</span>}
      </Hover>
    </span>
  );
};

export const Knockout = ({
  match,
  kill,
  death,
}: {
  match: PvpStatsMatch;
  kill: PvpStatsKill;
  /** From the log. Shows their MP and Guard. */
  death?: CCLogDeath | undefined;
}) => (
  <Line>
    {kill.killer ? (
      <PlayerTag
        match={match}
        name={`${kill.killer} ${kill.killerWorld ?? ''}`.trim()}
        snapshot={kill.killerSnapshot}
      />
    ) : (
      <span>A gentle breeze somehow</span>
    )}
    <span>knocked out</span>
    <PlayerTag
      match={match}
      name={`${kill.victim} ${kill.victimWorld ?? ''}`.trim()}
      snapshot={kill.victimSnapshot}
    />
    {death && <Resources death={death} />}
  </Line>
);

const Action = ({ id }: { id: number }) => (
  <>
    <ActionIcon id={id} size={20} />
    <span>{actionName(id)}</span>
  </>
);

export const LimitBreak = ({
  match,
  limitBreak: lb,
  onImpact,
}: {
  match: PvpStatsMatch;
  limitBreak: PvpStatsLimitBreak;
  onImpact: boolean;
}) => {
  const snapshots = onImpact ? lb.effectSnapshots : lb.castSnapshots;
  const verb = onImpact ? 'used' : 'cast';
  return (
    <Line>
      <PlayerTag
        match={match}
        name={`${lb.actor} ${lb.actorWorld}`}
        snapshot={snapshots?.[lb.actor]}
      />
      <span>{lb.ghosted ? 'ghosted' : verb}</span>
      <Action id={lb.actionId} />
      {lb.targets.length > 0 && <span>on</span>}
      <Players match={match} names={lb.targets} snapshots={snapshots} />
      {lb.ghosted && <span className="-ml-1">...</span>}
    </Line>
  );
};

const effectOf = ({ kind, status }: KeyAction) => {
  switch (kind) {
    case KeyActionKind.GuardCrack:
      return 'Guard cracked';
    case KeyActionKind.Vulnerability:
      return `+${extraDamage(status)}% damage taken`;
    case KeyActionKind.Amplification:
      return `+${extraDamage(status)}% damage dealt`;
    default:
      return getStatus(status)?.name;
  }
};

export const ActionUse = ({
  match,
  action,
}: {
  match: PvpStatsMatch;
  action: KeyAction;
}) => {
  const effect = effectOf(action);
  return (
    <Line>
      <PlayerTag match={match} name={action.actor} />
      <span>used</span>
      <Action id={action.actionId} />
      {action.targets.length > 0 && <span>on</span>}
      <Players match={match} names={action.targets} />
      {action.kind === KeyActionKind.GuardCrack && (
        <StatusIcon id={action.status} size={20} />
      )}
      {effect && <span className="im-disabled">({effect})</span>}
    </Line>
  );
};

const STANDARD_ISSUE_ELIXIR = 29055;

export const KitPickup = ({
  match,
  player,
}: {
  match: PvpStatsMatch;
  player: string;
}) => (
  <Line>
    <PlayerTag match={match} name={player} />
    <span>picked up</span>
    <ActionIcon id={STANDARD_ISSUE_ELIXIR} size={20} />
    <span>Medicine Kit</span>
  </Line>
);

type ArenaText = {
  /** For the search. */
  label: string;
  /** If it's not known who, or it's not about players. */
  text: string;
  /** Before and after the players. */
  players?: (value: number) => [before: string, after: string];
};

const ARENA_EVENTS: Partial<Record<string, ArenaText>> = {
  Eruption: {
    label: 'Eruption',
    text: 'The volcano erupts: bomb cores are falling.',
  },
  BombCore: {
    label: 'Bomb Core',
    text: 'A bomb core was picked up.',
    players: (stacks) => ['', `picked up a bomb core (Hardcore x${stacks}).`],
  },
  Feathers: {
    label: 'Black Chocobo Feathers',
    text: 'Black chocobo feathers appear: turbulence in 20s.',
  },
  Turbulence: {
    label: 'Turbulence',
    text: 'Turbulence: nobody caught a feather.',
    players: () => ['Turbulence:', 'caught a feather.'],
  },
  PneumaticParade: {
    label: 'Pneumatic Parade',
    text: 'The pneumatic parade begins.',
  },
  Tsujigiri: {
    label: 'Clockwork Yojimbo',
    text: 'The clockwork yojimbo struck.',
    players: () => ['The clockwork yojimbo cut', '.'],
  },
  Onmyojutsu: {
    label: 'Clockwork Onmyoji',
    text: 'The clockwork onmyoji gazed.',
    players: () => ['The clockwork onmyoji shrank', '.'],
  },
  HeatWave: {
    label: 'Heat Wave',
    text: 'A heat wave begins: geysers at the sandpits for 40s.',
  },
  Antlion: {
    label: 'Red Sands Antlion',
    text: 'An antlion rose from the sandpit and caught nobody.',
    players: () => ['An antlion devoured', '.'],
  },
  Sabotender: {
    label: 'Sabotender',
    text: "A sabotender's 100,000 Needles hit nobody.",
    players: (damage) => [
      "A sabotender's 100,000 Needles hit",
      damage > 0 ? `for ${damage.toLocaleString()} each.` : '.',
    ],
  },
  Acutender: {
    label: 'Acutender',
    text: 'An acutender shielded nobody.',
    players: () => ['An acutender shielded', '.'],
  },
  TatamiTwist: {
    label: 'Trick Floor',
    text: 'A trick floor flipped.',
    players: () => ['A trick floor flipped under', '.'],
  },
};

export const arenaEventLabel = (kind: string) =>
  ARENA_EVENTS[kind]?.label ?? '';

export const ArenaEvent = ({
  match,
  event: { kind, players, value },
}: {
  match: PvpStatsMatch;
  event: PvpStatsArenaEvent;
}) => {
  const info = ARENA_EVENTS[kind];
  if (!info?.players || players.length === 0) return info?.text ?? kind;
  const [before, after] = info.players(value);
  return (
    <Line>
      {before && <span>{before}</span>}
      <Players match={match} names={players} />
      <span>{after}</span>
    </Line>
  );
};
