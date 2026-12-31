import { useState, type ReactNode } from 'react';
import {
  DURATIONS,
  QUEUES,
  RESULTS,
  SIDES,
  TIME_RANGES,
  type CCFilters,
} from './compute';
import { HelpMarker, Hover, ImCheckbox, ImCombo, ImInput } from './imgui';
import { ARENA_NAMES, arenaName, getJob, JOBS, ROLES } from './match';

const ABBRS = JOBS.map((job) => job.abbr);
const LOCAL_JOBS = ['All Jobs', ...ROLES, ...ABBRS];
const OTHER_JOBS = ['Any Job', ...ABBRS];
const ARENAS = ['All', ...Object.keys(ARENA_NAMES)];

const jobLabel = (option: string) => getJob(option)?.name ?? option;

const Filters = ({
  filters,
  change,
}: {
  filters: CCFilters;
  change: (changes: Partial<CCFilters>) => void;
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const { queues } = filters;
  const rows: { name: string; control: ReactNode; help?: string }[] = [
    {
      name: 'Queue',
      control: (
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
          {QUEUES.map((queue) => (
            <ImCheckbox
              key={queue}
              checked={queues[queue]}
              label={queue}
              onChange={(on) => change({ queues: { ...queues, [queue]: on } })}
            />
          ))}
        </>
      ),
    },
    {
      name: 'Arena',
      control: (
        <ImCombo
          value={filters.arena}
          options={ARENAS}
          label={arenaName}
          onChange={(arena) => change({ arena })}
          width={200}
        />
      ),
    },
    {
      name: 'Time',
      control: (
        <ImCombo
          value={filters.time}
          options={TIME_RANGES}
          onChange={(time) => change({ time })}
          width={200}
        />
      ),
    },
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
          label={jobLabel}
          onChange={(localJob) => change({ localJob })}
          width={200}
        />
      ),
    },
    {
      name: 'Player',
      help: 'Search for matches containing this player.',
      control: (
        <>
          <ImInput
            value={filters.otherPlayer}
            onChange={(otherPlayer) => change({ otherPlayer })}
            hint="Enter player name and world"
            width={220}
          />
          <ImCombo
            value={filters.otherSide}
            options={SIDES}
            onChange={(otherSide) => change({ otherSide })}
            width={120}
          />
          <ImCombo
            value={filters.otherJob}
            options={OTHER_JOBS}
            label={jobLabel}
            onChange={(otherJob) => change({ otherJob })}
            width={140}
          />
        </>
      ),
    },
    {
      name: 'Result',
      control: (
        <ImCombo
          value={filters.result}
          options={RESULTS}
          onChange={(result) => change({ result })}
          width={200}
        />
      ),
    },
    {
      name: 'Duration',
      control: (
        <>
          <ImCombo
            value={filters.duration}
            options={DURATIONS}
            onChange={(duration) => change({ duration })}
            width={120}
          />
          {filters.duration !== 'Any' && (
            <ImInput
              value={filters.durationValue}
              onChange={(durationValue) => change({ durationValue })}
              hint="m:ss"
              width={70}
            />
          )}
        </>
      ),
    },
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
      help: 'Comma-separate tags. Matches must have all listed tags.',
      control: (
        <ImInput
          value={filters.tags}
          onChange={(tags) => change({ tags })}
          hint="Enter tags..."
          width={220}
        />
      ),
    },
    {
      name: 'Misc',
      control: (
        <ImCheckbox
          checked={filters.recordedOnly}
          label="Recorded matches only"
          onChange={(on) => change({ recordedOnly: on })}
        />
      ),
    },
  ];

  return (
    <>
      {!collapsed && (
        <div className="im-child shrink-0 !p-1" style={{ height: 210 }}>
          <table className="im-table im-borders w-full">
            <tbody>
              {rows.map(({ name, control, help }) => (
                <tr key={name}>
                  <td className="!text-right" style={{ width: 130 }}>
                    {help && (
                      <span className="float-left">
                        <HelpMarker text={help} />
                      </span>
                    )}
                    {name}:
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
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
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? '▼' : '▲'}
        </button>
      </Hover>
    </>
  );
};

export default Filters;
