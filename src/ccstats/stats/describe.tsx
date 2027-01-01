/** Events of a match as text. The words are the same as in the plugin. */
import { createContext, useContext } from 'react';
import { t } from '../lang';
import {
  KeyActionKind,
  type PlayerDeath,
  type ArenaEventInfo,
  type Kill,
  type LimitBreakUse,
  type Match,
  type PlayerState,
} from '../types';
import { getAction, getStatus } from './gameData';
import { ActionIcon, Hover, JobIcon, Phrase, StatusIcon } from './imgui';
import { extraDamage, guardLeft, RECUPERATE_MP, type KeyAction } from './log';
import { CC, findPlayer, isLocal, num, shortName, teamColor } from './match';
import { npcName } from './npcs';
import { getSettings } from './settings';
import PlayerSnapshot from './PlayerSnapshot';

export const GUARD = 29054;

export const actionName = (id: number) => getAction(id)?.name ?? `#${id}`;

type Snapshots = Partial<Record<string, PlayerState>>;

/** First name and last initial, for the replay's narrow list. */
export const ShortNames = createContext(false);

export const PlayerTag = ({
  match,
  name,
  snapshot,
  highlight = false,
}: {
  match: Match;
  /** With or without world. */
  name: string;
  /** On hover. */
  snapshot?: PlayerState | undefined;
  /** Gives the local player their own color. */
  highlight?: boolean;
}) => {
  const isShort = useContext(ShortNames);
  const player = findPlayer(match, name);
  const shown = player?.name ?? name;
  const color =
    highlight && player && isLocal(match, player)
      ? getSettings().colors.localPlayer
      : teamColor(match.localTeam, player?.team);
  return (
    <Hover
      tip={snapshot && <PlayerSnapshot snapshot={snapshot} />}
      className="inline-flex items-center gap-1 align-middle"
    >
      {player && <JobIcon job={player.job} size={isShort ? 20 : 24} />}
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
  match: Match;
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

const Resources = ({ death }: { death: PlayerDeath }) => {
  const { mp, guardAgo } = death;
  const left = Math.ceil(guardLeft(death));
  const guard = () => {
    if (guardAgo === undefined) return t('Guard was ready.');
    return t(
      'Guard was on cooldown: {0}s left (used {1}s before the knockout).',
      left,
      num(guardAgo, 1),
    );
  };
  return (
    <span className="inline-flex items-center gap-1 ml-1.5">
      {mp !== undefined && (
        <Hover
          tip={t('MP when knocked out: {0} / 10000.', num(mp))}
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
          <ActionIcon id={GUARD} size={20} />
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
  match: Match;
  kill: Kill;
  /** Shows their MP and Guard. */
  death?: PlayerDeath | undefined;
}) => {
  const victim = (
    <PlayerTag
      match={match}
      name={`${kill.victim} ${kill.victimWorld ?? ''}`.trim()}
      snapshot={kill.victimSnapshot}
    />
  );
  const player = kill.killer && (
    <PlayerTag
      match={match}
      name={`${kill.killer} ${kill.killerWorld ?? ''}`.trim()}
      snapshot={kill.killerSnapshot}
    />
  );
  const npc = kill.killerNpc && t(npcName(kill.killerNpc));
  const killer = npc ? (
    <span className="inline-flex items-center">
      {npc}
      {player && <> ({player})</>}
    </span>
  ) : (
    player
  );
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {killer ? (
        <Phrase text="{0} knocked out {1}" parts={[killer, victim]} />
      ) : (
        <Phrase
          text="A gentle breeze somehow knocked out {0}"
          parts={[victim]}
        />
      )}
      {death && <Resources death={death} />}
    </span>
  );
};

const Action = ({ id }: { id: number }) => (
  <span className="inline-flex items-center gap-1">
    <ActionIcon id={id} size={24} />
    <span>{actionName(id)}</span>
  </span>
);

const USES = {
  cast: ['{0} cast {1}', '{0} cast {1} on {2}'],
  used: ['{0} used {1}', '{0} used {1} on {2}'],
  ghosted: ['{0} ghosted {1}...', '{0} ghosted {1} on {2}...'],
} as const;

export const LimitBreak = ({
  match,
  limitBreak: lb,
  onImpact,
}: {
  match: Match;
  limitBreak: LimitBreakUse;
  onImpact: boolean;
}) => {
  const snapshots = onImpact ? lb.effectSnapshots : lb.castSnapshots;
  const verb = onImpact ? 'used' : 'cast';
  const [alone, onPlayers] = USES[lb.ghosted ? 'ghosted' : verb];
  return (
    <Phrase
      text={lb.targets.length > 0 ? onPlayers : alone}
      parts={[
        <PlayerTag
          key="actor"
          match={match}
          name={`${lb.actor} ${lb.actorWorld}`}
          snapshot={snapshots?.[lb.actor]}
        />,
        <Action key="action" id={lb.actionId} />,
        <Players
          key="targets"
          match={match}
          names={lb.targets}
          snapshots={snapshots}
        />,
      ]}
    />
  );
};

const effectOf = ({ kind, status }: KeyAction) => {
  switch (kind) {
    case KeyActionKind.GuardCrack:
      return t('Guard cracked');
    case KeyActionKind.Vulnerability:
      return t('+{0}% damage taken', extraDamage(status));
    case KeyActionKind.Amplification:
      return t('+{0}% damage dealt', extraDamage(status));
    default:
      return getStatus(status)?.name;
  }
};

export const ActionUse = ({
  match,
  action,
}: {
  match: Match;
  action: KeyAction;
}) => {
  const effect = effectOf(action);
  const [alone, onPlayers] = USES.used;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Phrase
        text={action.targets.length > 0 ? onPlayers : alone}
        parts={[
          <PlayerTag key="actor" match={match} name={action.actor} />,
          <Action key="action" id={action.actionId} />,
          <Players key="targets" match={match} names={action.targets} />,
        ]}
      />
      {action.kind === KeyActionKind.GuardCrack && (
        <StatusIcon id={action.status} size={24} />
      )}
      {effect && <span className="im-disabled">({effect})</span>}
    </span>
  );
};

const STANDARD_ISSUE_ELIXIR = 29055;

export const KitPickup = ({
  match,
  player,
}: {
  match: Match;
  player: string;
}) => (
  <Phrase
    text="{0} picked up {1}"
    parts={[
      <PlayerTag key="player" match={match} name={player} />,
      <span key="kit" className="inline-flex items-center gap-1">
        <ActionIcon id={STANDARD_ISSUE_ELIXIR} size={24} />
        {t('Medicine Kit')}
      </span>,
    ]}
  />
);

type ArenaText = {
  /** For the search. */
  label: string;
  /** If it's not known who, or it's not about players. */
  text: string;
  /** `{0}` is the players, `{1}` the event's value. */
  players?: string;
};

const ARENA_EVENTS: Partial<Record<string, ArenaText>> = {
  Eruption: {
    label: 'Eruption',
    text: 'The volcano erupts: bomb cores are falling.',
  },
  BombCore: {
    label: 'Bomb Core',
    text: 'A bomb core was picked up.',
    players: '{0} picked up a bomb core (Hardcore x{1}).',
  },
  Feathers: {
    label: 'Black Chocobo Feathers',
    text: 'Black chocobo feathers appear: turbulence in 20s.',
  },
  Turbulence: {
    label: 'Turbulence',
    text: 'Turbulence: nobody caught a feather.',
    players: 'Turbulence: {0} caught a feather.',
  },
  PneumaticParade: {
    label: 'Pneumatic Parade',
    text: 'The pneumatic parade begins.',
  },
  Tsujigiri: {
    label: 'Clockwork Yojimbo',
    text: 'The clockwork yojimbo struck.',
    players: 'The clockwork yojimbo cut {0}.',
  },
  Onmyojutsu: {
    label: 'Clockwork Onmyoji',
    text: 'The clockwork onmyoji gazed.',
    players: 'The clockwork onmyoji shrank {0}.',
  },
  HeatWave: {
    label: 'Heat Wave',
    text: 'A heat wave begins: geysers at the sandpits for 40s.',
  },
  Antlion: {
    label: 'Red Sands Antlion',
    text: 'An antlion rose from the sandpit and caught nobody.',
    players: 'An antlion devoured {0}.',
  },
  Sabotender: {
    label: 'Sabotender',
    text: "A sabotender's 100,000 Needles hit nobody.",
    players: "A sabotender's 100,000 Needles hit {0} for {1} each.",
  },
  Acutender: {
    label: 'Acutender',
    text: 'An acutender shielded nobody.',
    players: 'An acutender shielded {0}.',
  },
  TatamiTwist: {
    label: 'Trick Floor',
    text: 'A trick floor flipped.',
    players: 'A trick floor flipped under {0}.',
  },
};

export const arenaEventLabel = (kind: string) =>
  ARENA_EVENTS[kind]?.label ?? '';

export const ArenaEvent = ({
  match,
  event: { kind, players, value },
}: {
  match: Match;
  event: ArenaEventInfo;
}) => {
  const info = ARENA_EVENTS[kind];
  if (!info?.players || players.length === 0) return t(info?.text ?? kind);
  return (
    <Phrase
      text={
        kind === 'Sabotender' && !value
          ? "A sabotender's 100,000 Needles hit {0}."
          : info.players
      }
      parts={[
        <Players key="players" match={match} names={players} />,
        value.toLocaleString('en-US'),
      ]}
    />
  );
};
