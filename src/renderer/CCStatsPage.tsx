/**
 * "Crystalline Conflict Tracker" — port of PvpStats' CCTrackerWindow with
 * its Matches / Summary / Records / Jobs / Players / Credit tabs.
 */
import React, {
  Dispatch,
  MutableRefObject,
  ReactNode,
  SetStateAction,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Clipboard, Film, Link2, RefreshCw, Search } from 'lucide-react';
import {
  AppState,
  Pages,
  PvpStatsMatch,
  PvpStatsStatus,
  RendererVideo,
} from 'main/types';
import { VideoCategory } from 'types/VideoCategory';
import { findMatchingVideoForMatch } from './pvpStatsConstants';
import {
  ARENA_NAMES,
  CC,
  JOBS,
  arenaName,
  colorScale,
  getJob,
  getLocalPlayer,
  jobColor,
  localDateTime,
  matchResult,
  num,
  pct,
  perMinRange,
  rankString,
  resultColor,
  STAT_RANGES,
  subRoleColor,
  timeSpan,
  winDiffColor,
  withAlpha,
} from './components/PvpStats/ccData';
import {
  Agg,
  CCFilters,
  DEFAULT_FILTERS,
  DURATIONS,
  QUEUES,
  RESULTS,
  ROLE_OPTIONS,
  SIDES,
  StatBlock,
  StatSources,
  TIME_RANGES,
  computeCredit,
  computeJobStats,
  computePlayerStats,
  computeRecords,
  computeSummary,
  derived,
  filterMatches,
  winDiff,
  winRate,
} from './components/PvpStats/ccStats';
import {
  HeaderText,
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
  ImWindow,
  Separator,
} from './components/PvpStats/imgui';
import { CCMatchDetailWindow } from './components/PvpStats/CCMatchDetail';
import {
  avgMp,
  guardReadyRate,
  recuperateRate,
  useLogDeaths,
} from './components/PvpStats/ccLogDeaths';
import {
  SHIELD_NOTE,
  MITIGATION_NOTE,
  absorbedPerMatch,
  blockedPerMatch,
  shieldEfficiency,
  shieldingPerMatch,
  shieldsGivenPerMatch,
  mitigatedPerMatch,
  effectiveHealingPerMatch,
  useLogShields,
  MITIGATION_GUARD_NOTE,
  HEALING_RECUPERATE_NOTE,
  setHealingCountsRecuperate,
  useHealingCountsRecuperate,
  setMitigationCountsGuard,
  useMitigationCountsGuard,
} from './components/PvpStats/ccLogShields';

interface IProps {
  videoState: RendererVideo[];
  appState: AppState;
  setAppState: Dispatch<SetStateAction<AppState>>;
  persistentProgress: MutableRefObject<number>;
}

const ipc = window.electron.ipcRenderer;
const TABS = [
  'Matches',
  'Summary',
  'Records',
  'Jobs',
  'Players',
  'Credit',
] as const;
type Tab = (typeof TABS)[number];
const PAGE_SIZE = 100;
const FILTER_KEY = 'xivr.ccstats.filters.v1';

const loadFilters = (): CCFilters => {
  try {
    const raw = window.localStorage.getItem(FILTER_KEY);
    if (raw) return { ...DEFAULT_FILTERS, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return DEFAULT_FILTERS;
};

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const Num = ({ children, color }: { children: ReactNode; color?: string }) => (
  <div className="im-num" style={{ color }}>
    {children}
  </div>
);

const WinRateCell = ({ a }: { a: Agg }) =>
  a.matches > 0 ? (
    <Num color={winDiffColor(winDiff(a))}>{pct(winRate(a), 2)}</Num>
  ) : null;

const CCStatsPage = ({
  videoState,
  setAppState,
  persistentProgress,
}: IProps) => {
  const [status, setStatus] = useState<PvpStatsStatus | null>(null);
  const [matches, setMatches] = useState<PvpStatsMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [filters, setFiltersState] = useState<CCFilters>(loadFilters);
  const [collapsed, setCollapsed] = useState(false);
  const [tab, setTab] = useState<Tab>('Matches');
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState<PvpStatsMatch | null>(null);
  const [rowMenu, setRowMenu] = useState<{
    x: number;
    y: number;
    m: PvpStatsMatch;
  } | null>(null);

  const setFilters = (f: Partial<CCFilters>) => {
    setFiltersState((prev) => {
      const next = { ...prev, ...f };
      try {
        window.localStorage.setItem(FILTER_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    setPage(0);
  };

  const load = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const st = await ipc.getPvpStatsStatus();
      setStatus(st);
      setMatches(st.available ? await ipc.getPvpStatsMatches(force) : []);
    } catch (e) {
      console.warn('[CCStats] load failed', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  const ccVideos = useMemo(
    () =>
      videoState.filter(
        (v) => v.category === VideoCategory.CrystallineConflict,
      ),
    [videoState],
  );

  const videoFor = useMemo(() => {
    const map = new Map<string, RendererVideo>();
    matches.forEach((m) => {
      const v = findMatchingVideoForMatch(m, ccVideos);
      if (v) map.set(m.id, v);
    });
    return map;
  }, [matches, ccVideos]);

  const watch = useCallback(
    (v: RendererVideo) => {
      persistentProgress.current = 0;
      setAppState((prev) => ({
        ...prev,
        page: Pages.None,
        category: VideoCategory.CrystallineConflict,
        selectedVideos: [v],
        multiPlayerMode: false,
        playing: true,
        videoFilterTags: [],
      }));
    },
    [persistentProgress, setAppState],
  );

  const sortedMatches = useMemo(
    () =>
      [...matches].sort(
        (a, b) =>
          (b.dutyStart ?? b.matchStart ?? 0) -
          (a.dutyStart ?? a.matchStart ?? 0),
      ),
    [matches],
  );
  const currentPlayer = sortedMatches[0]?.localPlayer;

  const filtered = useMemo(
    () =>
      filterMatches(sortedMatches, filters, {
        currentPlayer,
        recordedIds: new Set(videoFor.keys()),
      }),
    [sortedMatches, filters, currentPlayer, videoFor],
  );

  const syncRecordings = async () => {
    setNotice(null);
    try {
      const n = await ipc.backfillPvpStats();
      setNotice(
        n > 0
          ? `Linked ${n} recording${n === 1 ? '' : 's'}.`
          : 'All recordings already linked.',
      );
    } catch {
      setNotice('Failed to link recordings.');
    }
  };

  /* ================================================================ */
  /* Filters                                                          */
  /* ================================================================ */

  const jobOptions = [
    'All Jobs',
    ...ROLE_OPTIONS,
    ...JOBS.map((j) => j.abbr),
  ].map((v) => ({
    value: v,
    label: getJob(v)?.name ?? v,
  }));
  const anyJobOptions = ['Any Job', ...JOBS.map((j) => j.abbr)].map((v) => ({
    value: v,
    label: getJob(v)?.name ?? v,
  }));
  const allQueues = QUEUES.every((q) => filters.queues[q]);

  const filterRows: [string, ReactNode, string?][] = [
    [
      'Queue',
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px' }}>
        <ImCheckbox
          checked={allQueues}
          label="Select All"
          onChange={(v) =>
            setFilters({
              queues: Object.fromEntries(QUEUES.map((q) => [q, v])),
            })
          }
        />
        {QUEUES.map((q) => (
          <ImCheckbox
            key={q}
            checked={filters.queues[q]}
            label={q}
            onChange={(v) =>
              setFilters({ queues: { ...filters.queues, [q]: v } })
            }
          />
        ))}
      </div>,
    ],
    [
      'Arena',
      <ImCombo
        value={filters.arena}
        options={[
          { value: 'All', label: 'All' },
          ...Object.entries(ARENA_NAMES).map(([k, v]) => ({
            value: k,
            label: v,
          })),
        ]}
        onChange={(v) => setFilters({ arena: v })}
        width={200}
      />,
    ],
    [
      'Time',
      <ImCombo
        value={filters.time}
        options={TIME_RANGES}
        onChange={(v) => setFilters({ time: v })}
        width={200}
      />,
    ],
    [
      'Local Player',
      <ImCheckbox
        checked={filters.currentPlayerOnly}
        label="Current player only"
        onChange={(v) => setFilters({ currentPlayerOnly: v })}
      />,
    ],
    [
      'Job',
      <ImCombo
        value={filters.localJob}
        options={jobOptions}
        onChange={(v) => setFilters({ localJob: v })}
        width={200}
      />,
    ],
    [
      'Player',
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <ImInput
          value={filters.otherPlayer}
          onChange={(v) => setFilters({ otherPlayer: v })}
          hint="Enter player name and world"
          width={220}
        />
        <ImCombo
          value={filters.otherSide}
          options={SIDES}
          onChange={(v) => setFilters({ otherSide: v })}
          width={120}
        />
        <ImCombo
          value={filters.otherJob}
          options={anyJobOptions}
          onChange={(v) => setFilters({ otherJob: v })}
          width={140}
        />
      </div>,
      'Search for matches containing this player.',
    ],
    [
      'Result',
      <ImCombo
        value={filters.result}
        options={RESULTS}
        onChange={(v) => setFilters({ result: v })}
        width={200}
      />,
    ],
    [
      'Duration',
      <div style={{ display: 'flex', gap: 6 }}>
        <ImCombo
          value={filters.duration}
          options={DURATIONS}
          onChange={(v) => setFilters({ duration: v })}
          width={120}
        />
        {filters.duration !== 'Any' && (
          <ImInput
            value={filters.durationValue}
            onChange={(v) => setFilters({ durationValue: v })}
            hint="m:ss"
            width={70}
          />
        )}
      </div>,
    ],
    [
      'Favorites Only',
      <ImCheckbox
        checked={filters.favoritesOnly}
        onChange={(v) => setFilters({ favoritesOnly: v })}
      />,
    ],
    [
      'Tags',
      <ImInput
        value={filters.tags}
        onChange={(v) => setFilters({ tags: v })}
        hint="Enter tags..."
        width={220}
      />,
      'Comma-separate tags. Matches must have all listed tags.',
    ],
    [
      'Misc',
      <ImCheckbox
        checked={filters.recordedOnly}
        label="Recorded matches only"
        onChange={(v) => setFilters({ recordedOnly: v })}
      />,
    ],
  ];

  const renderFilters = () => (
    <>
      {!collapsed && (
        <div
          className="im-child"
          style={{
            height: 210,
            flexShrink: 0,
            overflowY: 'scroll',
            padding: 4,
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              {filterRows.map(([name, control, help]) => (
                <tr
                  key={name}
                  style={{
                    borderBottom: '1px solid var(--im-table-border-light)',
                  }}
                >
                  <td
                    style={{
                      width: 120,
                      textAlign: 'right',
                      padding: '3px 6px',
                      borderRight: '1px solid var(--im-table-border-light)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {help && (
                      <span style={{ float: 'left' }}>
                        <HelpMarker text={help} />
                      </span>
                    )}
                    {name}:
                  </td>
                  <td style={{ padding: '3px 6px' }}>{control}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Hover tip={collapsed ? 'Show filters' : 'Hide filters'} block>
        <button
          type="button"
          className="im-button"
          style={{
            width: '100%',
            height: 10,
            fontSize: 8,
            lineHeight: '8px',
            margin: '2px 0 4px',
          }}
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? '▼' : '▲'}
        </button>
      </Hover>
    </>
  );

  /* ================================================================ */
  /* Matches                                                          */
  /* ================================================================ */

  const matchColumns: ImColumn<PvpStatsMatch>[] = [
    {
      id: 'start',
      header: 'Start Time',
      align: 'left',
      width: 125,
      noHide: true,
      render: (m) => localDateTime(m.dutyStart ?? m.matchStart),
    },
    {
      id: 'arena',
      header: 'Arena',
      align: 'left',
      width: 145,
      render: (m) => arenaName(m.arena),
    },
    {
      id: 'job',
      header: 'Job',
      align: 'center',
      width: 40,
      render: (m) => {
        const lp = getLocalPlayer(m);
        return lp ? (
          <span style={{ color: jobColor(lp.job) }}>{lp.job}</span>
        ) : null;
      },
    },
    {
      id: 'queue',
      header: 'Queue',
      align: 'left',
      width: 50,
      render: (m) => m.matchType ?? 'Unknown',
    },
    {
      id: 'duration',
      header: 'Duration',
      width: 40,
      render: (m) => timeSpan(m.duration),
    },
    {
      id: 'result',
      header: 'Result',
      align: 'center',
      width: 40,
      render: (m) => {
        const r = matchResult(m);
        return (
          <span style={{ color: resultColor(r) }}>
            {r === 'OTHER' ? '???' : r}
          </span>
        );
      },
    },
    {
      id: 'rank',
      header: 'RankAfter',
      align: 'left',
      width: 125,
      render: (m) => (m.matchType === 'Ranked' ? rankString(m.rankAfter) : ''),
    },
    {
      id: 'vod',
      header: 'VOD',
      name: 'Recording',
      align: 'center',
      width: 30,
      render: (m) =>
        videoFor.has(m.id) ? (
          <Hover tip="Recorded by XIV Recorder">
            <Film size={13} style={{ display: 'inline' }} />
          </Hover>
        ) : null,
    },
    {
      id: 'tags',
      header: 'Tags',
      align: 'left',
      width: 80,
      stretch: true,
      render: (m) => m.tags ?? '',
    },
  ];

  const copyMatchesCsv = () => {
    let csv = 'Start Time,Arena,Job,Queue,Duration,Result,Rank After,\n';
    filtered.forEach((m) => {
      const r = matchResult(m);
      csv += `${localDateTime(m.dutyStart)},${arenaName(m.arena)},${getLocalPlayer(m)?.job ?? ''},${
        m.matchType ?? ''
      },${timeSpan(m.duration)},${r === 'OTHER' ? '???' : r},${
        m.matchType === 'Ranked' ? rankString(m.rankAfter) : ''
      },\n`;
    });
    navigator.clipboard?.writeText(csv);
  };

  const renderMatches = () => {
    const pageRows = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minHeight: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            marginBottom: 4,
          }}
        >
          <ImButton icon tip="Copy CSV to clipboard" onClick={copyMatchesCsv}>
            <Clipboard size={13} />
          </ImButton>
          <ImButton
            icon
            tip="Reload PvpStats database"
            onClick={() => load(true)}
          >
            <RefreshCw size={13} />
          </ImButton>
          <ImButton
            icon
            tip="Link CC recordings to PvpStats matches"
            onClick={syncRecordings}
          >
            <Link2 size={13} />
          </ImButton>
          {notice && (
            <span className="im-disabled" style={{ marginLeft: 6 }}>
              {notice}
            </span>
          )}
          <span className="im-disabled" style={{ marginLeft: 'auto' }}>
            {filtered.length} match{filtered.length === 1 ? '' : 'es'}
          </span>
        </div>
        <div
          className="im-child"
          style={{ flex: 1, overflowY: 'scroll', padding: 0 }}
        >
          <ImTable
            tableId="cc-matches"
            columns={matchColumns}
            rows={pageRows}
            rowKey={(m) => m.id}
            sortable={false}
            style={{ width: '100%' }}
            rowStyle={(m) =>
              m.isBookmarked
                ? { background: withAlpha(CC.favorite, 0.3) }
                : undefined
            }
            onRowClick={(m) => setDetail(m)}
            onRowContextMenu={(m, e) =>
              setRowMenu({ x: e.clientX, y: e.clientY, m })
            }
          />
        </div>
        <div style={{ display: 'flex', marginTop: 4, height: 22 }}>
          {page > 0 && (
            <ImButton onClick={() => setPage(page - 1)}>
              Previous {PAGE_SIZE}
            </ImButton>
          )}
          {(page + 1) * PAGE_SIZE < filtered.length && (
            <span style={{ marginLeft: 'auto' }}>
              <ImButton onClick={() => setPage(page + 1)}>
                Next {PAGE_SIZE}
              </ImButton>
            </span>
          )}
        </div>
        {rowMenu && (
          <ImPopup x={rowMenu.x} y={rowMenu.y} onClose={() => setRowMenu(null)}>
            <div
              className="im-menu-item"
              onClick={() => {
                setDetail(rowMenu.m);
                setRowMenu(null);
              }}
            >
              Open match details
            </div>
            {videoFor.has(rowMenu.m.id) && (
              <div
                className="im-menu-item"
                onClick={() => {
                  watch(videoFor.get(rowMenu.m.id)!);
                  setRowMenu(null);
                }}
              >
                Watch recording
              </div>
            )}
          </ImPopup>
        )}
      </div>
    );
  };

  /* ================================================================ */
  /* Summary                                                          */
  /* ================================================================ */

  const summary = useMemo(
    () => (tab === 'Summary' ? computeSummary(filtered) : null),
    [tab, filtered],
  );

  const smallTable = (head: string[], rows: ReactNode[][]) => (
    <table className="im-table" style={{ marginBottom: 4 }}>
      <thead>
        <tr>
          {head.map((h, i) => (
            <th
              key={h}
              style={{
                textAlign: i === 0 ? 'left' : 'right',
                minWidth: i === 0 ? 250 : 60,
              }}
            >
              {h.split('\n').map((l) => (
                <div key={l}>{l}</div>
              ))}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          // eslint-disable-next-line react/no-array-index-key
          <tr key={i}>
            {r.map((c, j) => (
              // eslint-disable-next-line react/no-array-index-key
              <td key={j}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );

  const jobTable = (rows: [string, Agg][]) =>
    smallTable(
      ['Name', 'Role', 'Matches', 'Wins', 'Win Rate'],
      rows.map(([job, a]) => [
        getJob(job)?.name ?? job,
        <span style={{ color: subRoleColor(getJob(job)?.subRole) }}>
          {getJob(job)?.subRole ?? ''}
        </span>,
        <Num>{a.matches}</Num>,
        <Num>{a.wins}</Num>,
        <WinRateCell a={a} />,
      ]),
    );

  const playerTable = (rows: NonNullable<typeof summary>['teammates']) =>
    smallTable(
      ['Name', 'Favored\nJob', 'Matches', 'Wins', 'Win Diff.'],
      rows.map((p) => [
        <Hover tip={p.world}>{p.name}</Hover>,
        <div style={{ textAlign: 'center', color: jobColor(p.job) }}>
          {p.job}
        </div>,
        <Num>{p.matches}</Num>,
        <Num>{p.wins}</Num>,
        <Num color={winDiffColor(winDiff(p))}>{winDiff(p)}</Num>,
      ]),
    );

  const renderSummary = () => {
    const s = summary!;
    if (s.all.matches === 0)
      return <span className="im-disabled">No matches for given filters.</span>;
    const l = s.local;
    const cols: [keyof StatBlock['total'], string, boolean, string][] = [
      ['kills', 'Kills', false, '0.00'],
      ['deaths', 'Deaths', true, '0.00'],
      ['assists', 'Assists', false, '0.00'],
      ['damageDealt', 'Damage\nDealt', false, '0'],
      ['damageTaken', 'Damage\nTaken', false, '0'],
      ['hpRestored', 'HP\nRestored', false, '0'],
      ['timeOnCrystal', 'Time on\nCrystal', false, 't'],
    ];
    const fmt = (v: number, f: string) =>
      f === 't' ? timeSpan(v) : f === '0' ? v.toFixed(0) : v.toFixed(2);
    return (
      <div style={{ overflow: 'auto', flex: 1, minHeight: 0 }}>
        <table style={{ marginBottom: 4 }}>
          <tbody>
            {[
              ['Matches: ', s.all.matches, ''],
              ['Wins: ', s.all.wins, pct(winRate(s.all), 2)],
              ['Losses: ', s.all.losses, ''],
              ...(s.other > 0 ? [['Other: ', s.other, '']] : []),
            ].map(([a, b, c]) => (
              <tr key={String(a)}>
                <td className="im-num" style={{ width: 160, paddingRight: 10 }}>
                  {a}
                </td>
                <td className="im-num" style={{ width: 45 }}>
                  {b}
                </td>
                <td className="im-num" style={{ width: 70 }}>
                  {c}
                </td>
              </tr>
            ))}
            <tr style={{ height: 18 }} />
            <tr>
              <td className="im-num" style={{ paddingRight: 10 }}>
                Average match length:{' '}
              </td>
              <td className="im-num">{timeSpan(s.averageDuration)}</td>
            </tr>
          </tbody>
        </table>

        {s.localJobs.length > 0 && (
          <>
            <Separator />
            <HeaderText>Jobs Played:</HeaderText>
            {jobTable(s.localJobs)}
          </>
        )}

        {l.statMatches > 0 && (
          <>
            <Separator />
            <div style={{ display: 'flex', gap: 6 }}>
              <HeaderText>Average Performance:</HeaderText>
              <HelpMarker
                text={
                  '1st row: average per match.\n2nd row: average per minute.\n3rd row: median team contribution per match.'
                }
              />
            </div>
            <div>
              KDA:{' '}
              <span
                style={{
                  color: colorScale(
                    s.localDerived.kda,
                    STAT_RANGES.kda[0],
                    STAT_RANGES.kda[1],
                  ),
                }}
              >
                {s.localDerived.kda.toFixed(2)}
              </span>{' '}
              Kill Participation Rate:{' '}
              <span
                style={{
                  color: colorScale(
                    s.localDerived.killParticipation,
                    STAT_RANGES.killParticipation[0],
                    STAT_RANGES.killParticipation[1],
                  ),
                }}
              >
                {pct(s.localDerived.killParticipation)}
              </span>
            </div>
            <table className="im-table" style={{ marginBottom: 4 }}>
              <thead>
                <tr>
                  {cols.map(([k, h]) => (
                    <th key={k} style={{ textAlign: 'right', minWidth: 76 }}>
                      {h.split('\n').map((x) => (
                        <div key={x}>{x}</div>
                      ))}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {cols.map(([k, , inv, f]) => {
                    const r = STAT_RANGES[
                      k as keyof typeof STAT_RANGES
                    ] as readonly number[];
                    return (
                      <td key={k}>
                        <Num color={colorScale(l.perMatch[k], r[0], r[1], inv)}>
                          {fmt(l.perMatch[k], f)}
                        </Num>
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  {cols.map(([k, , inv, f]) => {
                    const r = perMinRange(
                      STAT_RANGES[
                        k as keyof typeof STAT_RANGES
                      ] as readonly number[],
                    );
                    return (
                      <td key={k}>
                        <Num color={colorScale(l.perMin[k], r[0], r[1], inv)}>
                          {fmt(l.perMin[k], f)}
                        </Num>
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  {cols.map(([k, , inv]) => (
                    <td key={k}>
                      <Num
                        color={colorScale(
                          l.contrib[k],
                          STAT_RANGES.contrib[0],
                          STAT_RANGES.contrib[1],
                          inv,
                        )}
                      >
                        {pct(l.contrib[k])}
                      </Num>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </>
        )}

        {s.arenas.length > 0 && (
          <>
            <Separator />
            <HeaderText>Arenas:</HeaderText>
            {smallTable(
              ['Name', 'Matches', 'Wins', 'Win Rate'],
              s.arenas.map(([a, agg]) => [
                arenaName(a),
                <Num>{agg.matches}</Num>,
                <Num>{agg.wins}</Num>,
                <WinRateCell a={agg} />,
              ]),
            )}
          </>
        )}
        {s.teammateJobs.length > 0 && (
          <>
            <Separator />
            <HeaderText>Teammates&apos; Jobs Played:</HeaderText>
            {jobTable(s.teammateJobs)}
          </>
        )}
        {s.opponentJobs.length > 0 && (
          <>
            <Separator />
            <HeaderText>Opponents&apos; Jobs Played:</HeaderText>
            {jobTable(s.opponentJobs)}
          </>
        )}
        {s.teammates.length > 0 && (
          <>
            <Separator />
            <HeaderText>Top Teammates:</HeaderText>
            {playerTable(s.teammates)}
          </>
        )}
        {s.opponents.length > 0 && (
          <>
            <Separator />
            <HeaderText>Top Opponents:</HeaderText>
            {playerTable(s.opponents)}
          </>
        )}
      </div>
    );
  };

  /* ================================================================ */
  /* Records                                                          */
  /* ================================================================ */

  const records = useMemo(
    () => (tab === 'Records' ? computeRecords(filtered) : []),
    [tab, filtered],
  );

  const renderRecords = () => (
    <div style={{ overflow: 'auto', flex: 1, minHeight: 0 }}>
      <HelpMarker text="Records marked with an asterisk (*) not all matches are eligible for." />
      <Separator />
      {records.map((g) => {
        const lp = getLocalPlayer(g.match);
        const r = matchResult(g.match);
        return (
          <div key={g.match.id}>
            <table>
              <tbody>
                {g.items.map(([label, value], i) => (
                  <tr key={label} style={{ height: 24 }}>
                    <td style={{ width: 230, color: CC.header }}>{label}:</td>
                    <td className="im-num" style={{ width: 80 }}>
                      {value}
                    </td>
                    <td style={{ width: 40, textAlign: 'center' }}>
                      {i === g.items.length - 1 && (
                        <ImButton
                          icon
                          tip="View match details"
                          onClick={() => setDetail(g.match)}
                        >
                          <Search size={12} />
                        </ImButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table>
              <tbody>
                <tr>
                  <td style={{ width: 125 }}>
                    {localDateTime(g.match.dutyStart)}
                  </td>
                  <td style={{ width: 170 }}>{arenaName(g.match.arena)}</td>
                  <td
                    style={{
                      width: 40,
                      textAlign: 'center',
                      color: jobColor(lp?.job),
                    }}
                  >
                    {lp?.job}
                  </td>
                  <td
                    style={{
                      width: 40,
                      textAlign: 'center',
                      color: resultColor(r),
                    }}
                  >
                    {r === 'OTHER' ? '???' : r}
                  </td>
                </tr>
              </tbody>
            </table>
            <Separator />
          </div>
        );
      })}
    </div>
  );

  /* ================================================================ */
  /* Jobs / Players                                                   */
  /* ================================================================ */

  const [jobSrc, setJobSrc] = useState<StatSources>({
    local: true,
    teammates: true,
    opponents: true,
  });
  const [playerSrc, setPlayerSrc] = useState<StatSources>({
    local: false,
    teammates: true,
    opponents: true,
  });
  const [minMatches, setMinMatches] = useState('1');
  const [playerSearch, setPlayerSearch] = useState('');

  // MP / Guard at knockout from the IINACT log. The first load reads the
  // logs for every match (cached by the main process afterwards).
  const logDeaths = useLogDeaths(matches, tab === 'Jobs' || tab === 'Players');
  const logShields = useLogShields(
    matches,
    tab === 'Jobs' || tab === 'Players',
  );
  const logNote =
    'MP / Guard on Death come from your IINACT log (PvpStats only snapshots ' +
    'a player after death, when MP is already 0), so only matches with a log ' +
    'count. MP is the last value seen while alive. "Recuperate Unused" is the ' +
    'share of knockouts with at least 2,500 MP left.';
  const mitGuard = useMitigationCountsGuard();
  const healRecup = useHealingCountsRecuperate();
  const logStatus = (
    <>
      <HelpMarker
        text={`Right-click table header to show and hide columns.\n\n${logNote}\n\n${SHIELD_NOTE}\n\n${MITIGATION_NOTE}`}
      />
      <span style={{ display: 'inline-flex', alignItems: 'center' }}>
        <ImCheckbox
          checked={mitGuard}
          onChange={setMitigationCountsGuard}
          label="Guard in mitigated"
        />
        <HelpMarker text={MITIGATION_GUARD_NOTE} />
      </span>
      <span style={{ display: 'inline-flex', alignItems: 'center' }}>
        <ImCheckbox
          checked={healRecup}
          onChange={setHealingCountsRecuperate}
          label="Recuperate in HP Restored"
        />
        <HelpMarker
          text={`${HEALING_RECUPERATE_NOTE} Only matches with an IINACT log can have it taken off.`}
        />
      </span>
      {(logDeaths === undefined || logShields === undefined) && (
        <span className="im-disabled">Reading IINACT logs...</span>
      )}
    </>
  );

  const jobStats = useMemo(
    () =>
      tab === 'Jobs'
        ? computeJobStats(
            filtered,
            jobSrc,
            logDeaths,
            logShields,
            healRecup,
          ).filter((j) => j.all.matches > 0)
        : [],
    [tab, filtered, jobSrc, logDeaths, logShields, healRecup],
  );
  const playerStats = useMemo(() => {
    if (tab !== 'Players') return [];
    const min = Math.max(0, parseInt(minMatches, 10) || 0);
    const needle = playerSearch.trim().toLowerCase();
    return computePlayerStats(
      filtered,
      playerSrc,
      logDeaths,
      logShields,
      healRecup,
    ).filter(
      (p) =>
        p.all.matches >= min &&
        (!needle || p.alias.toLowerCase().includes(needle)),
    );
  }, [
    tab,
    filtered,
    playerSrc,
    minMatches,
    playerSearch,
    logDeaths,
    logShields,
    healRecup,
  ]);

  type SRow = StatBlock;

  const aggCols = (
    key: 'all' | 'personal' | 'teammate' | 'opponent',
    label: string,
    show: string[],
  ) => {
    const a = (r: SRow) => r[key];
    const mk = (
      id: string,
      header: string,
      sort: (r: SRow) => number,
      render: (r: SRow) => ReactNode,
    ): ImColumn<SRow> => ({
      id: `${key}.${id}`,
      header,
      width: 65,
      defaultHide: !show.includes(id),
      sort,
      render,
    });
    return [
      mk(
        'matches',
        `${label}\nMatches`,
        (r) => a(r).matches,
        (r) => a(r).matches,
      ),
      mk(
        'wins',
        `${label}\nWins`,
        (r) => a(r).wins,
        (r) => a(r).wins,
      ),
      mk(
        'losses',
        `${label}\nLosses`,
        (r) => a(r).losses,
        (r) => a(r).losses,
      ),
      mk(
        'diff',
        `${label}\nWin Diff.`,
        (r) => winDiff(a(r)),
        (r) => (
          <span style={{ color: winDiffColor(winDiff(a(r))) }}>
            {winDiff(a(r))}
          </span>
        ),
      ),
      mk(
        'rate',
        `${label}\nWin Rate`,
        (r) => winRate(a(r)) || 0,
        (r) =>
          a(r).matches ? (
            <span style={{ color: winDiffColor(winDiff(a(r))) }}>
              {pct(winRate(a(r)))}
            </span>
          ) : (
            ''
          ),
      ),
    ];
  };

  const scoreCols = (): ImColumn<SRow>[] => {
    const keys: [keyof SRow['total'], string, boolean][] = [
      ['kills', 'Kills', false],
      ['deaths', 'Deaths', true],
      ['assists', 'Assists', false],
      ['damageDealt', 'Damage Dealt', false],
      ['damageTaken', 'Damage Taken', false],
      ['hpRestored', 'HP Restored', false],
      ['timeOnCrystal', 'Time on Crystal', false],
      ['killsAndAssists', 'Kills/Assists', false],
    ];
    const fmtV = (k: string, v: number, small: boolean) =>
      k === 'timeOnCrystal' ? timeSpan(v) : small ? v.toFixed(2) : v.toFixed(0);
    const isSmall = (k: string) =>
      ['kills', 'deaths', 'assists', 'killsAndAssists'].includes(k);
    const range = (k: string) =>
      (STAT_RANGES as Record<string, readonly number[]>)[k] ?? [
        STAT_RANGES.kills[0] + STAT_RANGES.assists[0],
        STAT_RANGES.kills[1] + STAT_RANGES.assists[1],
      ];
    const cols: ImColumn<SRow>[] = [];
    keys.forEach(([k, label]) =>
      cols.push({
        id: `total.${k}`,
        header: `Total\n${label}`,
        width: 80,
        defaultHide: true,
        sort: (r) => r.total[k],
        render: (r) => fmtV(k, r.total[k], false),
      }),
    );
    keys.forEach(([k, label, inv]) =>
      cols.push({
        id: `perMatch.${k}`,
        header: `${label}\nPer Match`,
        width: 80,
        defaultHide: true,
        sort: (r) => r.perMatch[k],
        render: (r) => {
          const rg = range(k);
          return (
            <span
              style={{ color: colorScale(r.perMatch[k], rg[0], rg[1], inv) }}
            >
              {fmtV(k, r.perMatch[k], isSmall(k))}
            </span>
          );
        },
      }),
    );
    keys.forEach(([k, label, inv]) =>
      cols.push({
        id: `perMin.${k}`,
        header: `${label}\nPer Min`,
        width: 80,
        defaultHide: k === 'killsAndAssists',
        sort: (r) => r.perMin[k],
        render: (r) => {
          const rg = perMinRange(range(k));
          return (
            <span style={{ color: colorScale(r.perMin[k], rg[0], rg[1], inv) }}>
              {fmtV(k, r.perMin[k], isSmall(k))}
            </span>
          );
        },
      }),
    );
    keys.forEach(([k, label, inv]) =>
      cols.push({
        id: `contrib.${k}`,
        header: `Median ${label}\nContrib.`,
        width: 95,
        defaultHide: true,
        sort: (r) => r.contrib[k],
        render: (r) => (
          <span
            style={{
              color: colorScale(
                r.contrib[k],
                STAT_RANGES.contrib[0],
                STAT_RANGES.contrib[1],
                inv,
              ),
            }}
          >
            {pct(r.contrib[k])}
          </span>
        ),
      }),
    );
    const d = (r: SRow) => derived(r.total, r.teamKills);
    const dcol = (
      id: keyof ReturnType<typeof derived>,
      header: string,
      rg: readonly number[],
      f: (v: number) => string,
    ): ImColumn<SRow> => ({
      id: `derived.${id}`,
      header,
      width: 90,
      defaultHide: true,
      sort: (r) => d(r)[id],
      render: (r) => (
        <span style={{ color: colorScale(d(r)[id], rg[0], rg[1]) }}>
          {f(d(r)[id])}
        </span>
      ),
    });
    cols.push(
      dcol(
        'damagePerKA',
        'Damage Dealt\nPer Kill/Assist',
        STAT_RANGES.damagePerKA,
        (v) => num(v),
      ),
      dcol(
        'damagePerLife',
        'Damage Dealt\nPer Life',
        STAT_RANGES.damagePerLife,
        (v) => num(v),
      ),
      dcol(
        'damageTakenPerLife',
        'Damage Taken\nPer Life',
        STAT_RANGES.damageTakenPerLife,
        (v) => num(v),
      ),
      dcol(
        'hpRestoredPerLife',
        'HP Restored\nPer Life',
        STAT_RANGES.hpRestoredPerLife,
        (v) => num(v),
      ),
      dcol('kda', 'KDA\nRatio', STAT_RANGES.kda, (v) => v.toFixed(2)),
      dcol(
        'killParticipation',
        'Kill\nParticipation',
        STAT_RANGES.killParticipation,
        (v) => pct(v),
      ),
    );
    const shieldCol = (
      id: string,
      header: string,
      value: (r: SRow) => number,
      rg: readonly number[],
      f: (v: number) => string,
      defaultHide = false,
    ): ImColumn<SRow> => ({
      id: `shieldLog.${id}`,
      header,
      width: 95,
      defaultHide,
      sort: (r) => (Number.isFinite(value(r)) ? value(r) : -1),
      render: (r) => {
        const v = value(r);
        if (!Number.isFinite(v)) return '';
        return (
          <Hover
            tip={`Over ${r.shieldLog.matches} matches found in the IINACT log.`}
          >
            <span style={{ color: colorScale(v, rg[0], rg[1], false) }}>
              {f(v)}
            </span>
          </Hover>
        );
      },
    });
    cols.push(
      shieldCol(
        'hpEffective',
        'Eff. HP Restored\nPer Match',
        (r) => effectiveHealingPerMatch(r.shieldLog, healRecup),
        [0, 600000],
        (v) => num(v),
      ),
      shieldCol(
        'given',
        'Total Shielding\nPer Match',
        (r) => shieldsGivenPerMatch(r.shieldLog),
        [0, 250000],
        (v) => num(v),
      ),
      shieldCol(
        'effective',
        'Eff. Shielding\nPer Match',
        (r) => shieldingPerMatch(r.shieldLog),
        [0, 200000],
        (v) => num(v),
      ),
      shieldCol(
        'efficiency',
        'Shield\nEfficiency',
        (r) => shieldEfficiency(r.shieldLog),
        [0.5, 1],
        (v) => pct(v),
        true,
      ),
      shieldCol(
        'absorbed',
        'Absorbed by\nShields Per Match',
        (r) => absorbedPerMatch(r.shieldLog),
        [0, 200000],
        (v) => num(v),
        true,
      ),
      shieldCol(
        'blocked',
        'Damage into\nShields Per Match',
        (r) => blockedPerMatch(r.shieldLog),
        [0, 200000],
        (v) => num(v),
        true,
      ),
      shieldCol(
        'mitigated',
        'Dmg. Mitigated\nPer Match',
        (r) => mitigatedPerMatch(r.shieldLog, mitGuard),
        [0, 250000],
        (v) => num(v),
      ),
    );
    const logCol = (
      id: string,
      header: string,
      value: (r: SRow) => number,
      rg: readonly number[],
      f: (v: number) => string,
      defaultHide = false,
    ): ImColumn<SRow> => ({
      id: `deathLog.${id}`,
      header,
      width: 85,
      defaultHide,
      sort: (r) => (Number.isFinite(value(r)) ? value(r) : -1),
      render: (r) => {
        const v = value(r);
        if (!Number.isFinite(v)) return '';
        return (
          <Hover
            tip={`Over ${r.deathLog.deaths} knockouts found in the IINACT log.`}
          >
            <span style={{ color: colorScale(v, rg[0], rg[1], true) }}>
              {f(v)}
            </span>
          </Hover>
        );
      },
    });
    cols.push(
      logCol(
        'mp',
        'Avg. MP\non Death',
        (r) => avgMp(r.deathLog),
        STAT_RANGES.mpOnDeath,
        (v) => num(v),
      ),
      logCol(
        'recuperate',
        'Recuperate\nUnused',
        (r) => recuperateRate(r.deathLog),
        STAT_RANGES.recuperateOnDeath,
        (v) => pct(v),
        true,
      ),
      logCol(
        'guard',
        'Guard Ready\non Death',
        (r) => guardReadyRate(r.deathLog),
        STAT_RANGES.guardOnDeath,
        (v) => pct(v),
      ),
    );
    return cols;
  };

  type JobRow = SRow & { job: string };
  const jobColumns: ImColumn<JobRow>[] = [
    {
      id: 'job',
      header: 'Job',
      align: 'left',
      width: 85,
      noHide: true,
      sort: (r) => getJob(r.job)?.name ?? r.job,
      render: (r) => getJob(r.job)?.name ?? r.job,
    },
    {
      id: 'role',
      header: 'Role',
      align: 'left',
      width: 50,
      sort: (r) => getJob(r.job)?.subRole ?? '',
      render: (r) => (
        <span style={{ color: jobColor(r.job) }}>{getJob(r.job)?.subRole}</span>
      ),
    },
    ...(aggCols('all', 'Job', [
      'matches',
      'wins',
      'losses',
      'diff',
      'rate',
    ]).map((c, i) =>
      i === 0 ? { ...c, header: 'Total\nInstances' } : c,
    ) as ImColumn<JobRow>[]),
    ...(aggCols('personal', 'Your', []) as ImColumn<JobRow>[]),
    ...(aggCols('teammate', 'Teammate', []) as ImColumn<JobRow>[]),
    ...(aggCols('opponent', 'Opponent', []) as ImColumn<JobRow>[]),
    ...(scoreCols() as ImColumn<JobRow>[]),
  ];

  type PlayerRow = SRow & { alias: string };
  const playerColumns: ImColumn<PlayerRow>[] = [
    {
      id: 'name',
      header: 'Name',
      align: 'left',
      width: 200,
      noHide: true,
      sort: (r) => r.name ?? '',
      render: (r) => r.name,
    },
    {
      id: 'world',
      header: 'Home World',
      align: 'left',
      width: 110,
      sort: (r) => r.world ?? '',
      render: (r) => r.world,
    },
    {
      id: 'favJob',
      header: 'Favored\nJob',
      align: 'center',
      width: 50,
      sort: (r) => r.favoredJob ?? '',
      render: (r) => (
        <span style={{ color: jobColor(r.favoredJob) }}>{r.favoredJob}</span>
      ),
    },
    ...(aggCols('all', 'Player', ['matches', 'wins', 'diff']).map((c, i) =>
      i === 0 ? { ...c, header: 'Total\nMatches' } : c,
    ) as ImColumn<PlayerRow>[]),
    ...(aggCols('personal', 'Your', []) as ImColumn<PlayerRow>[]),
    ...(aggCols('teammate', 'Teammate', []) as ImColumn<PlayerRow>[]),
    ...(aggCols('opponent', 'Opponent', []) as ImColumn<PlayerRow>[]),
    ...(scoreCols() as ImColumn<PlayerRow>[]),
  ];

  const sourceFilter = (src: StatSources, set: (s: StatSources) => void) => (
    <span style={{ display: 'inline-flex', gap: 12, alignItems: 'center' }}>
      <span>Stat source:</span>
      <ImCheckbox
        checked={src.local}
        label="Local Player"
        onChange={(v) => set({ ...src, local: v })}
      />
      <ImCheckbox
        checked={src.teammates}
        label="Teammates"
        onChange={(v) => set({ ...src, teammates: v })}
      />
      <ImCheckbox
        checked={src.opponents}
        label="Opponents"
        onChange={(v) => set({ ...src, opponents: v })}
      />
    </span>
  );

  const renderJobs = () => (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          gap: 10,
          alignItems: 'center',
          marginBottom: 4,
        }}
      >
        {sourceFilter(jobSrc, setJobSrc)}
        {logStatus}
      </div>
      <div className="im-child" style={{ flex: 1, padding: 0 }}>
        <ImTable
          tableId="cc-jobs"
          columns={jobColumns}
          rows={jobStats}
          rowKey={(r) => r.job}
          defaultSort={{ id: 'all.matches', asc: false }}
          hoverRows
        />
      </div>
    </div>
  );

  const renderPlayers = () => (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          gap: 14,
          alignItems: 'center',
          marginBottom: 4,
          flexWrap: 'wrap',
        }}
      >
        {sourceFilter(playerSrc, setPlayerSrc)}
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          Min. matches:
          <ImInput value={minMatches} onChange={setMinMatches} width={40} />
        </span>
        <ImInput
          value={playerSearch}
          onChange={setPlayerSearch}
          hint="Search..."
          width={160}
        />
        {logStatus}
      </div>
      <div className="im-child" style={{ flex: 1, padding: 0 }}>
        <ImTable
          tableId="cc-players"
          columns={playerColumns}
          rows={playerStats}
          rowKey={(r) => r.alias}
          defaultSort={{ id: 'all.matches', asc: false }}
          hoverRows
        />
      </div>
    </div>
  );

  /* ================================================================ */
  /* Credit                                                           */
  /* ================================================================ */

  const credit = useMemo(
    () => (tab === 'Credit' ? computeCredit(filtered) : []),
    [tab, filtered],
  );

  return (
    <div className="flex flex-col w-full h-full p-2" style={{ minHeight: 0 }}>
      <ImWindow
        title="Crystalline Conflict Tracker"
        style={{ flex: 1, minHeight: 0 }}
        bodyStyle={{ paddingTop: 6 }}
      >
        {!loading && status && !status.available ? (
          <div>
            <div style={{ color: CC.red }}>PvpStats database not found.</div>
            <div className="im-disabled">
              Install the PvpStats Dalamud plugin and play some Crystalline
              Conflict matches. Expected at:{' '}
              {status.databasePath ??
                '%APPDATA%\\XIVLauncher\\pluginConfigs\\PvpStats'}
            </div>
          </div>
        ) : (
          <>
            {renderFilters()}
            <ImTabBar tabs={TABS} active={tab} onChange={setTab} />
            {loading && (
              <div className="im-disabled">Loading PvpStats data...</div>
            )}
            {!loading && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  flex: 1,
                  minHeight: 0,
                }}
              >
                {tab === 'Matches' && renderMatches()}
                {tab === 'Summary' && renderSummary()}
                {tab === 'Records' && renderRecords()}
                {tab === 'Jobs' && renderJobs()}
                {tab === 'Players' && renderPlayers()}
                {tab === 'Credit' && (
                  <CreditGraph segs={credit} onOpen={setDetail} />
                )}
              </div>
            )}
          </>
        )}
      </ImWindow>

      {detail && (
        <CCMatchDetailWindow
          key={detail.id}
          match={detail}
          onClose={() => setDetail(null)}
          onWatchVideo={
            videoFor.has(detail.id)
              ? () => {
                  const v = videoFor.get(detail.id)!;
                  setDetail(null);
                  watch(v);
                }
              : undefined
          }
        />
      )}
    </div>
  );
};

/* ================================================================== */
/* Credit graph (CrystallineConflictRankGraph)                         */
/* ================================================================== */

const TIER_BANDS: [number, number, string][] = [
  [-5700, -4800, 'rgba(138,120,84,0.2)'],
  [-4800, -3900, 'rgba(230,232,250,0.2)'],
  [-3900, -2700, 'rgba(204,158,51,0.2)'],
  [-2700, -1500, 'rgba(230,232,250,0.2)'],
  [-1500, 0, 'rgba(38,245,204,0.2)'],
];

const CreditGraph = ({
  segs,
  onOpen,
}: {
  segs: ReturnType<typeof computeCredit>;
  onOpen: (m: PvpStatsMatch) => void;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 400 });
  const [hover, setHover] = useState<{
    x: number;
    y: number;
    i: number;
  } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);

  if (segs.length === 0) {
    return (
      <span className="im-disabled">No ranked matches for given filters.</span>
    );
  }

  const P = { l: 56, r: 12, t: 10, b: 40 };
  const pw = Math.max(50, size.w - P.l - P.r);
  const ph = Math.max(50, size.h - P.t - P.b);
  const x0 = segs[0].start;
  const x1 = segs[segs.length - 1].end;
  const vals = segs.flatMap((s) => [s.before, s.after]);
  const pad = Math.max(100, (Math.max(...vals) - Math.min(...vals)) * 0.08);
  const y0 = Math.min(...vals) - pad;
  const y1 = Math.max(...vals) + pad;
  const xs = (t: number) => P.l + ((t - x0) / Math.max(1, x1 - x0)) * pw;
  const ys = (v: number) => P.t + ((y1 - v) / Math.max(1, y1 - y0)) * ph;

  const line = segs
    .map(
      (s, i) =>
        `${i === 0 ? 'M' : 'L'}${xs(s.start)},${ys(s.before)} L${xs(s.end)},${ys(s.after)}`,
    )
    .join(' ');

  const yStep = Math.pow(10, Math.floor(Math.log10(Math.max(1, y1 - y0)))) / 2;
  const yTicks: number[] = [];
  for (let v = Math.ceil(y0 / yStep) * yStep; v <= y1; v += yStep)
    yTicks.push(v);
  const xTicks: number[] = [];
  for (let i = 0; i <= 5; i += 1) xTicks.push(x0 + ((x1 - x0) * i) / 5);

  return (
    <div ref={ref} style={{ flex: 1, minHeight: 300, position: 'relative' }}>
      <svg width={size.w} height={size.h} style={{ display: 'block' }}>
        <rect
          x={P.l}
          y={P.t}
          width={pw}
          height={ph}
          fill="rgba(255,255,255,0.04)"
          stroke="rgba(110,110,128,0.5)"
        />
        <clipPath id="cc-credit-clip">
          <rect x={P.l} y={P.t} width={pw} height={ph} />
        </clipPath>
        <g clipPath="url(#cc-credit-clip)">
          {TIER_BANDS.map(([lo, hi, c]) => (
            <rect
              key={lo}
              x={P.l}
              width={pw}
              y={ys(hi)}
              height={Math.max(0, ys(lo) - ys(hi))}
              fill={c}
            />
          ))}
          {yTicks.map((v) => (
            <line
              key={v}
              x1={P.l}
              x2={P.l + pw}
              y1={ys(v)}
              y2={ys(v)}
              stroke="rgba(255,255,255,0.12)"
            />
          ))}
          <path
            d={line}
            fill="none"
            stroke={CC.white}
            strokeWidth={5}
            strokeLinejoin="round"
          />
          {segs.map((s, i) => {
            const c =
              s.after > s.before ? CC.win : s.after < s.before ? CC.loss : null;
            if (!c) return null;
            return (
              <line
                // eslint-disable-next-line react/no-array-index-key
                key={i}
                x1={xs(s.start)}
                y1={ys(s.before)}
                x2={xs(s.end)}
                y2={ys(s.after)}
                stroke={c}
                strokeWidth={c === CC.loss ? 10 : 5}
                style={{ cursor: 'pointer' }}
                onMouseMove={(e) => {
                  const r = ref.current!.getBoundingClientRect();
                  setHover({
                    x: e.clientX - r.left + 14,
                    y: e.clientY - r.top + 14,
                    i,
                  });
                }}
                onMouseLeave={() => setHover(null)}
                onClick={() => onOpen(s.match)}
              />
            );
          })}
        </g>
        {yTicks.map((v) => (
          <text
            key={v}
            x={P.l - 6}
            y={ys(v) + 4}
            fill="#fff"
            fontSize={12}
            textAnchor="end"
          >
            {Math.round(v)}
          </text>
        ))}
        {xTicks.map((t) => (
          <text
            key={t}
            x={xs(t)}
            y={P.t + ph + 14}
            fill="#fff"
            fontSize={12}
            textAnchor="middle"
          >
            {new Date(t).toISOString().slice(0, 10)}
          </text>
        ))}
        <text
          x={P.l + pw / 2}
          y={size.h - 6}
          fill="#fff"
          fontSize={12}
          textAnchor="middle"
        >
          UTC Time
        </text>
      </svg>
      {hover && (
        <div
          className="im-tooltip"
          style={{ position: 'absolute', left: hover.x, top: hover.y }}
        >
          <div>{localDateTime(segs[hover.i].start)}</div>
          <div>{arenaName(segs[hover.i].match.arena)}</div>
          <div>
            {rankString(segs[hover.i].match.rankBefore)} →{' '}
            {rankString(segs[hover.i].match.rankAfter)}
          </div>
        </div>
      )}
    </div>
  );
};

export default CCStatsPage;
