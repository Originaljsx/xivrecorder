import { t } from '../lang';
import type { ProgressPoint, TeamName } from '../types';
import { useState, type ReactNode } from 'react';
import Chart from './Chart';
import { Knockout, LimitBreak } from './describe';
import { ActionIcon, ImCheckbox, JobIcon } from './imgui';
import { alignLogDeaths } from './log';
import { useFlag } from './settings';
import {
  CC,
  findPlayer,
  hasCrystal,
  startOfMatch,
  teamColor,
  TEAMS,
  timeSpan,
} from './match';
import { limitBreakTime, shownLimitBreaks } from './Timeline';
import type { TabProps, Video } from './view';

type Point = { x: number; y: number };
type Series = {
  label: string;
  color: string;
  width: number;
  opacity: number;
  points: Point[];
};

const ICON = 25;
const OVERTIME = 300;

/** Crystal position and progress, with knockouts and limit breaks on it. */
const Graphs = ({
  match,
  timeline,
  log,
  view: { knockoutIcons, limitBreakIcons, onImpact },
  change,
  onSeek,
}: TabProps & { onSeek: Video['seekTo'] | undefined }) => {
  const [hidden, setHidden] = useState<string[]>([]);
  const [showResources] = useFlag('showKnockoutResources');
  const deaths = showResources
    ? alignLogDeaths(timeline.kills, log?.deaths ?? [])
    : undefined;
  const start = startOfMatch(match);
  const end = match.matchEnd ?? start + (match.duration ?? OVERTIME) * 1000;
  const seconds = (epoch: number) => (epoch - start) / 1000;
  const xMax = Math.max(
    OVERTIME,
    Math.min(900, Math.ceil(seconds(end) / 60) * 60),
  );
  /** Own progress goes up. */
  const signOf = (team?: TeamName) =>
    team === (match.localTeam ?? 'Astra') ? 1 : -1;

  const pointsOf = (sign: number, progress: ProgressPoint[] = []) => {
    const points = progress.map(({ t, p }) => ({ x: seconds(t), y: sign * p }));
    const last = points.at(-1);
    return last ? [...points, { x: seconds(end), y: last.y }] : [];
  };

  const progress = (
    kind: 'Progress' | 'Checkpoint',
    team: TeamName,
  ): Series => {
    const main = kind === 'Progress';
    const from = main ? timeline.teamProgress : timeline.teamMidProgress;
    return {
      label: `${t(team)} ${t(kind)}`,
      color: teamColor(match.localTeam, team),
      width: main ? 3 : 2,
      opacity: main ? 1 : 0.4,
      points: pointsOf(signOf(team), from[team]),
    };
  };

  const series: Series[] = [
    {
      label: t('Overtime'),
      color: CC.orange,
      width: 1,
      opacity: 1,
      points: [
        { x: OVERTIME, y: -100 },
        { x: OVERTIME, y: 100 },
      ],
    },
    {
      label: t('Crystal Position'),
      color: CC.white,
      width: 1,
      opacity: 1,
      points: [
        ...(hasCrystal(timeline) ? [{ x: 0, y: 0 }] : []),
        ...pointsOf(signOf('Astra'), timeline.crystalPosition),
      ],
    },
    ...TEAMS.map((team) => progress('Progress', team)),
    ...TEAMS.map((team) => progress('Checkpoint', team)),
  ];

  const icons: {
    key: string;
    t: number;
    y: number;
    icon: ReactNode;
    tip: ReactNode;
  }[] = [
    ...(knockoutIcons ? timeline.kills : []).map((kill) => {
      const victim = findPlayer(
        match,
        `${kill.victim} ${kill.victimWorld ?? ''}`.trim(),
      );
      return {
        key: `ko ${kill.timestamp} ${kill.victim}`,
        t: kill.timestamp,
        y: -25 * signOf(victim?.team),
        icon: <JobIcon job={victim?.job} size={ICON} />,
        tip: <Knockout match={match} kill={kill} death={deaths?.get(kill)} />,
      };
    }),
    ...(limitBreakIcons ? shownLimitBreaks(timeline) : []).map((lb) => ({
      key: `lb ${lb.timestamp} ${lb.actor}`,
      t: limitBreakTime(lb, onImpact),
      y: 75 * signOf(findPlayer(match, `${lb.actor} ${lb.actorWorld}`)?.team),
      icon: <ActionIcon id={lb.actionId} size={ICON} />,
      tip: <LimitBreak match={match} limitBreak={lb} onImpact={onImpact} />,
    })),
  ].filter(({ t }) => seconds(t) >= 0 && seconds(t) <= xMax);

  const isHidden = ({ label }: Series) => hidden.includes(label);
  const toggle = (s: Series) =>
    setHidden(
      isHidden(s)
        ? hidden.filter((label) => label !== s.label)
        : [...hidden, s.label],
    );

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex gap-3 mb-1.5">
        <ImCheckbox
          checked={knockoutIcons}
          onChange={(on) => change({ knockoutIcons: on })}
          label="Knockouts"
        />
        <ImCheckbox
          checked={limitBreakIcons}
          onChange={(on) => change({ limitBreakIcons: on })}
          label="Limit Breaks"
        />
      </div>
      <div className="im-child flex-1">
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 mb-1">
          {series.map((s) => (
            <span
              key={s.label}
              className={`inline-flex items-center gap-1 cursor-default ${isHidden(s) ? 'im-disabled' : ''}`}
              onClick={() => toggle(s)}
            >
              <span
                style={{
                  width: 10,
                  height: 10,
                  background: isHidden(s) ? CC.grey3 : s.color,
                  opacity: s.opacity,
                }}
              />
              {s.label}
            </span>
          ))}
        </div>
        <div style={{ height: 500 }}>
          <Chart
            xRange={[0, xMax]}
            yRange={[-100, 100]}
            xTicks={Array.from({ length: xMax / 60 + 1 }, (_, i) => ({
              at: i * 60,
              label: timeSpan(i * 60),
            }))}
            yTicks={[-100, -50, 0, 50, 100].map((at) => ({
              at,
              label: String(at),
            }))}
            xLabel={t('Match Time')}
            verticalLines
            drawing={({ x, y }) =>
              series
                .filter((s) => !isHidden(s) && s.points.length)
                .map((s) => (
                  <path
                    key={s.label}
                    d={s.points
                      .map((p, i) =>
                        i === 0
                          ? `M${x(p.x)},${y(p.y)}`
                          : `H${x(p.x)} V${y(p.y)}`,
                      )
                      .join(' ')}
                    stroke={s.color}
                    strokeOpacity={s.opacity}
                    strokeWidth={s.width}
                  />
                ))
            }
            icons={({ x, y, hover }) =>
              icons.map((icon) => (
                <div
                  key={icon.key}
                  style={{
                    position: 'absolute',
                    left: x(seconds(icon.t)) - ICON / 2,
                    top: y(icon.y) - ICON / 2,
                    cursor: onSeek && 'pointer',
                  }}
                  onClick={() => onSeek?.(icon.t)}
                  {...hover(icon.tip)}
                >
                  {icon.icon}
                </div>
              ))
            }
          />
        </div>
      </div>
    </div>
  );
};

export default Graphs;
