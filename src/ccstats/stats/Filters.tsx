import { faArrowRotateLeft } from '@fortawesome/free-solid-svg-icons/faArrowRotateLeft';
import { lang, t } from '../lang';
import { useState, type ReactNode } from 'react';
import FaIcon from './FaIcon';
import {
  DURATIONS,
  isPeriodRange,
  PERIODS,
  QUEUES,
  RELATIONS,
  RESULTS,
  SIDES,
  TAG_LOGIC,
  TIERS,
  TIME_RANGES,
  type CCFilters,
  type PeriodChoice,
  type PeriodRange,
} from './filter';
import {
  HelpMarker,
  Hover,
  ImButton,
  ImCheckbox,
  ImCombo,
  ImInput,
} from './imgui';
import { ARENA_NAMES, arenaName, jobName, JOBS, ROLES } from './match';
import { useSettings } from './settings';

const COLLAPSED_KEY = 'ccstats.filtersCollapsed';

const ABBRS = JOBS.map((job) => job.abbr);
const LOCAL_JOBS = ['All Jobs', ...ROLES, ...ABBRS];
const OTHER_JOBS = ['Any Job', ...ABBRS];
const ARENAS = ['All', ...Object.keys(ARENA_NAMES)];

type Props = {
  filters: CCFilters;
  change: (changes: Partial<CCFilters>) => void;
};

type PageProps = Props & { hasVideos: boolean };

const Queues = ({ filters: { queues }, change }: Props) => (
  <>
    <ImCheckbox
      checked={QUEUES.every((queue) => queues[queue])}
      label="Select All"
      onChange={(on) =>
        change({
          queues: { Casual: on, Ranked: on, Custom: on, Unknown: on },
        })
      }
    />
    <div
      className="grid gap-y-1"
      style={{ gridTemplateColumns: 'repeat(2, minmax(0, 400px))' }}
    >
      {QUEUES.map((queue) => (
        <ImCheckbox
          key={queue}
          checked={queues[queue]}
          label={queue}
          onChange={(on) => change({ queues: { ...queues, [queue]: on } })}
        />
      ))}
    </div>
  </>
);

const Tiers = ({ filters, change }: Props) => (
  <div className="flex items-center gap-2">
    <ImCombo
      value={filters.tierLow}
      options={TIERS}
      onChange={(tierLow) => change({ tierLow })}
      width="50%"
    />
    {t('to')}
    <ImCombo
      value={filters.tierHigh}
      options={TIERS}
      onChange={(tierHigh) => change({ tierHigh })}
      width="calc(50% - 30px)"
    />
  </div>
);

const Period = ({
  range,
  filters: { periods },
  change,
}: Props & { range: PeriodRange }) => {
  const chosen = periods[range];
  const set = (changes: Partial<PeriodChoice>) =>
    change({ periods: { ...periods, [range]: { ...chosen, ...changes } } });
  return (
    <div className="flex gap-2">
      <ImCombo
        value={chosen.relation}
        options={RELATIONS}
        onChange={(relation) => set({ relation })}
        width="50%"
      />
      <ImCombo
        value={chosen.name}
        options={PERIODS[range].map(({ name }) => name)}
        onChange={(name) => set({ name })}
        width={range === 'By ranked season' ? 50 : 'calc(50% - 8px)'}
      />
    </div>
  );
};

const Time = (props: Props) => {
  const { filters, change } = props;
  return (
    <>
      <ImCombo
        value={filters.time}
        options={TIME_RANGES}
        label={(range) =>
          range === 'Custom' && lang === 'ja' ? '期間を指定' : range
        }
        onChange={(time) => change({ time })}
        width="50%"
      />
      {isPeriodRange(filters.time) && (
        <Period {...props} range={filters.time} />
      )}
      {filters.time === 'Custom' && (
        <div className="flex gap-2">
          {(['start', 'end'] as const).map((bound) => (
            <label key={bound} className="flex flex-1 items-center gap-2">
              {t(bound === 'start' ? 'Start:' : 'End:')}
              <ImInput
                value={filters[bound]}
                onChange={(text) => change({ [bound]: text })}
                hint="12/31/2026 20:00"
                width="100%"
              />
            </label>
          ))}
        </div>
      )}
    </>
  );
};

const OtherPlayer = ({ filters, change }: Props) => (
  <>
    <ImInput
      value={filters.otherPlayer}
      onChange={(otherPlayer) => change({ otherPlayer })}
      hint="Enter player name and world"
      width="100%"
    />
    <div className="flex gap-2">
      <ImCombo
        value={filters.otherSide}
        options={SIDES}
        onChange={(otherSide) => change({ otherSide })}
        width="50%"
      />
      <ImCombo
        value={filters.otherJob}
        options={OTHER_JOBS}
        label={jobName}
        onChange={(otherJob) => change({ otherJob })}
        width="50%"
      />
    </div>
  </>
);

const Duration = ({ filters, change }: Props) => (
  <div className="flex gap-2">
    <span className="flex gap-2" style={{ width: '50%' }}>
      <ImCombo
        value={filters.duration}
        options={DURATIONS}
        onChange={(duration) => change({ duration })}
        width={50}
      />
      <ImInput
        value={filters.durationValue}
        onChange={(durationValue) => change({ durationValue })}
        width="calc(100% - 58px)"
      />
    </span>
    <ImButton
      icon
      tip="Reset"
      onClick={() => change({ duration: '≥', durationValue: '0:00' })}
    >
      <FaIcon icon={faArrowRotateLeft.icon} />
    </ImButton>
  </div>
);

const Tags = ({ filters, change }: Props) => (
  <>
    <ImInput
      value={filters.tags}
      onChange={(tags) => change({ tags })}
      hint="Enter tags..."
      width="100%"
    />
    <div className="flex gap-2">
      <ImCombo
        value={filters.tagLogic}
        options={TAG_LOGIC}
        onChange={(tagLogic) => change({ tagLogic })}
        width="25%"
      />
      <ImCheckbox
        checked={filters.partialTags}
        label="Partial matches"
        onChange={(on) => change({ partialTags: on })}
      />
    </div>
  </>
);

const Filters = ({ hasVideos, ...props }: PageProps) => {
  const { filters, change } = props;
  const { filterHeight } = useSettings();
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem(COLLAPSED_KEY) === 'true',
  );
  const collapse = (next: boolean) => {
    setCollapsed(next);
    localStorage.setItem(COLLAPSED_KEY, String(next));
  };
  const rows: { name: string; control: ReactNode; help?: string }[] = [
    { name: 'Queue', control: <Queues {...props} /> },
    {
      name: 'Ranked Tier',
      help: 'Ranked match tier is determined by the highest ranked player in each match.',
      control: <Tiers {...props} />,
    },
    {
      name: 'Arena',
      control: (
        <ImCombo
          value={filters.arena}
          options={ARENAS}
          label={arenaName}
          onChange={(arena) => change({ arena })}
          width="50%"
        />
      ),
    },
    { name: 'Time', control: <Time {...props} /> },
    {
      name: 'Local Player',
      control: (
        <ImCheckbox
          checked={filters.currentPlayerOnly}
          label="Current player only"
          onChange={(on) => change({ currentPlayerOnly: on })}
        />
      ),
    },
    {
      name: 'Job',
      control: (
        <ImCombo
          value={filters.localJob}
          options={LOCAL_JOBS}
          label={jobName}
          onChange={(localJob) => change({ localJob })}
          width="50%"
        />
      ),
    },
    { name: 'Player', control: <OtherPlayer {...props} /> },
    {
      name: 'Result',
      control: (
        <ImCombo
          value={filters.result}
          options={RESULTS}
          onChange={(result) => change({ result })}
          width="50%"
        />
      ),
    },
    { name: 'Duration', control: <Duration {...props} /> },
    {
      name: 'Favorites Only',
      control: (
        <ImCheckbox
          checked={filters.favoritesOnly}
          onChange={(on) => change({ favoritesOnly: on })}
        />
      ),
    },
    {
      name: 'Tags',
      help: "Comma-separate multiple tags.\n'AND' will include matches that have all tags.\n'OR' will include matches that have at least one tag.\n'NAND' will include matches that don't have all tags.\n'NOR' will include matches that don't have any of the listed tags.",
      control: <Tags {...props} />,
    },
    {
      name: 'Misc',
      control: (
        <>
          <ImCheckbox
            checked={filters.includeSpectated}
            label="Include spectated matches"
            onChange={(on) => change({ includeSpectated: on })}
          />
          {hasVideos && (
            <ImCheckbox
              checked={filters.recordedOnly}
              label="Recorded matches only"
              onChange={(on) => change({ recordedOnly: on })}
            />
          )}
        </>
      ),
    },
  ];

  return (
    <>
      {!collapsed && (
        <div
          className="im-child shrink-0 !p-1"
          style={{ height: filterHeight, overflowY: 'scroll' }}
        >
          <table className="im-table im-borders im-filters w-full">
            <tbody>
              {rows.map(({ name, control, help }) => (
                <tr key={name}>
                  <td
                    className="!text-right"
                    style={{ width: 118, verticalAlign: 'top' }}
                  >
                    {help && (
                      <span className="float-left">
                        <HelpMarker text={help} />
                      </span>
                    )}
                    {t(name)}:
                  </td>
                  <td>
                    <div className="flex flex-col items-stretch gap-1">
                      {control}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Hover tip={collapsed ? 'Show filters' : 'Hide filters'} block>
        <button
          type="button"
          className="im-button w-full mt-0.5 mb-1"
          style={{ height: 10, fontSize: 8 }}
          onClick={() => collapse(!collapsed)}
        >
          {collapsed ? '▼' : '▲'}
        </button>
      </Hover>
    </>
  );
};

export default Filters;
