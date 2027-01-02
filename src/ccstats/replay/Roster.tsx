import { t as tr } from '../lang';
import type { ReactNode } from 'react';
import { iconUrl } from '../stats/gameData';
import { Hover, JobIcon } from '../stats/imgui';
import { CC, shortName, withAlpha } from '../stats/match';
import { getSettings } from '../stats/settings';
import { RED, SHIELD, gaugeOf, limitGaugeColor, mpColor } from './draw';
import {
  GUARDIAN_ACTION_ICON,
  GUARD_ACTION_ICON,
  guardCooldownAt,
  guardianCooldownAt,
  playerIconsAt,
} from './icons';
import type { Actor, ReplayModel } from './model';
import type { ViewOptions } from './options';
import { stateAt, type ActorState } from './track';

/** From one height to another in the bars, in pixels. `value` is 0-1. */
const Bar = ({
  from,
  to,
  value,
  color,
}: {
  from: number;
  to: number;
  value: number;
  color: string;
}) => (
  <div
    className="absolute left-0"
    style={{
      top: from,
      height: to - from,
      width: `${Math.min(1, value) * 100}%`,
      background: color,
    }}
  />
);

/** With whole seconds on it. */
const Icon = ({
  icon,
  left,
  tip,
  isDim = false,
}: {
  icon: number;
  left: number;
  tip: ReactNode;
  isDim?: boolean;
}) => (
  <Hover className="relative" tip={tip}>
    <img
      className="block h-[18px]"
      src={iconUrl(icon)}
      alt=""
      style={{ filter: isDim ? 'brightness(0.35)' : undefined }}
    />
    {left > 0 && (
      <span
        className="absolute inset-x-0 -bottom-px text-center text-[12px] leading-[12px]"
        style={{
          textShadow:
            '1px 1px #000, -1px -1px #000, 1px -1px #000, -1px 1px #000',
        }}
      >
        {left}
      </span>
    )}
  </Hover>
);

const cooldownText = (life: ActorState['life'], left: number) => {
  if (life === 'left') return tr('Left the match.');
  if (life === 'dead') return tr('Knocked out.');
  return left ? tr('{0}s left.', left) : tr('Ready.');
};

const COOLDOWN_TIPS = {
  Guard:
    'Reduces damage taken by 99% and grants immunity to Stun, Heavy, Bind, Silence, Deep Freeze, and knockback and draw-in effects.\nDuration: 4s\nRecast: 30s',
  Guardian:
    "Rush to a target party member's side.\nAdditional Effect: Take all damage intended for the targeted party member\nDuration: 8s\nRecast: 30s",
};
const CooldownIcon = ({
  skill,
  icon,
  left,
  life,
}: {
  skill: keyof typeof COOLDOWN_TIPS;
  icon: number;
  left: number;
  life: ActorState['life'];
}) => {
  const shown = life === 'alive' ? left : 0;
  return (
    <Icon
      icon={icon}
      left={shown}
      tip={`${tr('{0} cooldown', tr(skill))}: ${cooldownText(life, shown)}\n${tr(COOLDOWN_TIPS[skill])}`}
      isDim={life !== 'alive' || shown > 0}
    />
  );
};

const HP_TEXT = {
  alive: ({ hp }: ActorState) => `${(hp / 1000).toFixed(1)}k`,
  dead: () => <span style={{ color: RED }}>{tr('KO')}</span>,
  left: () => tr('Left'),
};
const SHADES = { alive: 0.3, dead: 0.12, left: 0.3 };

const Bars = ({
  actor,
  state,
  gauge,
}: {
  actor: Actor;
  state: ActorState;
  gauge: number | undefined;
}) => {
  const isAlive = state.life === 'alive';
  return (
    <div className="relative h-2.5">
      {isAlive && (
        <div
          className="absolute inset-x-0 top-0 bg-black/70"
          style={{ height: gauge === undefined ? 7 : 10 }}
        />
      )}
      {gauge !== undefined && (
        <>
          <Bar from={8} to={10} value={1} color="rgba(0, 0, 0, 0.7)" />
          <Bar from={8} to={10} value={gauge} color={limitGaugeColor(gauge)} />
        </>
      )}
      {isAlive && (
        <>
          <Bar
            from={0}
            to={4.5}
            value={state.hp / (state.maxHp || 1)}
            color={actor.color}
          />
          <Bar from={0} to={1.5} value={state.shield / 100} color={SHIELD} />
          <Bar
            from={5}
            to={7}
            value={state.mp / 10000}
            color={mpColor(state.mp)}
          />
        </>
      )}
    </div>
  );
};

const Player = ({
  model,
  actor,
  t,
  options,
  isSelected,
  onClick,
}: {
  model: ReplayModel;
  actor: Actor;
  t: number;
  options: ViewOptions;
  isSelected: boolean;
  onClick: () => void;
}) => {
  const state = stateAt(actor.track, t);
  const { life } = state;
  const isAlive = life === 'alive';
  const { localPlayer } = getSettings().colors;
  const icons = isAlive
    ? playerIconsAt(actor, t, { ...options, amps: false })
    : [];
  const guardian = guardianCooldownAt(model, actor, t);
  const otherColor = isAlive ? CC.white : '#909090';
  return (
    <div
      className="mb-0.5 flex h-8 cursor-pointer gap-[5px] pl-[3px] pr-1"
      onClick={onClick}
      style={{
        background: withAlpha(
          life === 'left' ? CC.grey3 : actor.color,
          SHADES[life],
        ),
        outline: isSelected ? `1px solid ${localPlayer}` : undefined,
        outlineOffset: -1,
      }}
    >
      <div className="mt-1" style={{ opacity: isAlive ? 1 : 0.5 }}>
        <JobIcon job={actor.job} size={22} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex h-[21px] gap-[3px] leading-[18px]">
          <span
            className="flex-1 overflow-hidden whitespace-nowrap"
            title={actor.name}
            style={{ color: actor.isLocal ? localPlayer : otherColor }}
          >
            {shortName(actor.name)}
          </span>
          {icons.length > 0 && (
            <span className="flex gap-px">
              {icons.map(({ name, icon, left, tip }) => (
                <Icon
                  key={name}
                  icon={icon}
                  left={left}
                  tip={`${tr(name)}: ${tr('{0}s left.', left)}\n${tr(tip)}`}
                />
              ))}
            </span>
          )}
          {guardian !== undefined && (
            <CooldownIcon
              skill="Guardian"
              icon={GUARDIAN_ACTION_ICON}
              left={guardian}
              life={life}
            />
          )}
          <CooldownIcon
            skill="Guard"
            icon={GUARD_ACTION_ICON}
            left={guardCooldownAt(model, actor, t)}
            life={life}
          />
          <span className="min-w-[35px] text-right">
            {HP_TEXT[life](state)}
          </span>
        </div>
        <Bars actor={actor} state={state} gauge={gaugeOf(actor, state, t)} />
      </div>
    </div>
  );
};

const Roster = ({
  model,
  t,
  options,
  selected,
  onSelect,
}: {
  model: ReplayModel;
  t: number;
  options: ViewOptions;
  selected: Actor | undefined;
  onSelect: (actor: Actor | undefined) => void;
}) => (
  <div className="min-h-0 overflow-y-auto">
    {model.players.map((actor) => (
      <Player
        key={actor.index}
        model={model}
        actor={actor}
        t={t}
        options={options}
        isSelected={actor === selected}
        onClick={() => onSelect(actor === selected ? undefined : actor)}
      />
    ))}
  </div>
);

export default Roster;
