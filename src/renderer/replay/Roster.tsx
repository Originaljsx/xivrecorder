import type { ReactNode } from 'react';
import { iconUrl } from '../stats/gameData';
import { Hover, JobIcon } from '../stats/imgui';
import { CC, shortName, withAlpha } from '../stats/match';
import {
  DAMAGE,
  LIMIT_GAUGE,
  SELECT,
  SHIELD,
  gaugeOf,
  mpColor,
  shortNumber,
} from './draw';
import {
  GUARDIAN_ACTION_ICON,
  GUARD_ACTION_ICON,
  VULNS,
  guardCooldownAt,
  guardianCooldownAt,
  playerIconsAt,
} from './icons';
import type { Actor, ReplayModel } from './model';
import type { ViewOptions } from './options';
import { stateAt, type ActorState } from './track';

const percent = (value: number) => `${Math.min(1, value) * 100}%`;

const Bar = ({
  value,
  color,
  height = 2,
  shield = 0,
}: {
  /** 0-1 */
  value: number;
  color: string;
  height?: number;
  shield?: number;
}) => (
  <div className="relative z-[1] bg-black/60" style={{ height }}>
    <div
      className="h-full"
      style={{ width: percent(value), background: color }}
    />
    <div
      className="absolute top-0 h-0.5"
      style={{ width: percent(shield), background: SHIELD }}
    />
  </div>
);

/** With whole seconds on it. */
const Icon = ({
  name,
  icon,
  left,
  state,
  tip,
  isDim = false,
}: {
  name: string;
  icon: number;
  left: number;
  state: string;
  tip: ReactNode;
  isDim?: boolean;
}) => (
  <Hover
    className="relative -top-0.5 h-[15px]"
    tip={
      <div className="max-w-[260px]">
        <div>
          {name} <span style={{ color: CC.grey }}>{state}</span>
        </div>
        {tip}
      </div>
    }
  >
    <img
      className="block h-4"
      src={iconUrl(icon)}
      alt={name}
      style={{ filter: isDim ? 'grayscale(1) brightness(0.5)' : undefined }}
    />
    {left > 0 && (
      <span
        className="absolute inset-x-0 -bottom-px text-center text-[10px] font-bold leading-[10px]"
        style={{
          textShadow: '0 0 2px #000, 1px 1px 1px #000, -1px -1px 1px #000',
        }}
      >
        {left}
      </span>
    )}
  </Hover>
);

const cooldownText = (life: ActorState['life'], left: number) => {
  if (life === 'left') return 'left the match';
  if (life === 'dead') return 'knocked out';
  return left ? `${left}s left` : 'ready';
};

const CooldownIcon = ({
  skill,
  icon,
  left,
  life,
}: {
  skill: string;
  icon: number;
  left: number;
  life: ActorState['life'];
}) => {
  const shown = life === 'alive' ? left : 0;
  return (
    <Icon
      name={`${skill} cooldown`}
      icon={icon}
      left={shown}
      state={cooldownText(life, shown)}
      tip={`${skill} can be used every 30s. A knockout resets it.`}
      isDim={life !== 'alive' || shown > 0}
    />
  );
};

const HP_TEXT = {
  alive: ({ hp }: ActorState) => shortNumber(hp),
  dead: () => <span style={{ color: DAMAGE }}>KO</span>,
  left: () => 'Left',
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
  const hasLeft = life === 'left';
  const gauge = gaugeOf(actor, state, t);
  // Only the vulns. All the amps would leave no room for the name.
  const icons = isAlive ? playerIconsAt(actor, t, options, VULNS) : [];
  const guardian = guardianCooldownAt(model, actor, t);
  return (
    <div
      className="im-row-hover mb-px flex cursor-pointer items-center gap-[5px] px-1 py-0.5"
      onClick={onClick}
      style={{
        background: withAlpha(hasLeft ? CC.grey3 : actor.color, 0.3),
        outline: isSelected ? `1px solid ${SELECT}` : undefined,
        opacity: isAlive ? 1 : 0.55,
      }}
    >
      <JobIcon job={actor.job} size={20} />
      <div className="min-w-0 flex-1">
        <div className="flex justify-between gap-1.5 leading-[15px]">
          <span
            className="flex-1 truncate"
            title={actor.name}
            style={{ color: actor.isLocal ? CC.yellow : CC.white }}
          >
            {shortName(actor.name)}
          </span>
          {icons.length > 0 && (
            <span className="flex h-[15px] gap-px">
              {icons.map((icon) => (
                <Icon key={icon.name} {...icon} state={`${icon.left}s left`} />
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
          <span className="min-w-[37px] text-right tabular-nums">
            {HP_TEXT[life](state)}
          </span>
        </div>
        <Bar
          value={hasLeft ? 0 : state.hp / (state.maxHp || 1)}
          color={actor.barColor}
          height={5}
          shield={isAlive ? state.shield / 100 : 0}
        />
        <Bar value={hasLeft ? 0 : state.mp / 10000} color={mpColor(state.mp)} />
        {gauge !== undefined &&
          (gauge >= 1 ? (
            <div className="full-gauge" />
          ) : (
            <Bar value={gauge} color={LIMIT_GAUGE} />
          ))}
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
  <div>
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
