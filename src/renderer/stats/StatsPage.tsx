import type { PvpStatsMatch } from 'main/types';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../ipc';
import { useApp, watch } from '../store';
import { findVideo, isCC } from '../videos';
import { DEFAULT_FILTERS, filterMatches, type CCFilters } from './compute';
import CreditGraph from './CreditGraph';
import Filters from './Filters';
import { ImTabBar } from './imgui';
import { CC, matchTime } from './match';
import Matches from './Matches';
import MatchWindow from './MatchWindow';
import Records from './Records';
import { Jobs, Players } from './StatTables';
import Summary from './Summary';
import { parseJson } from 'utils/trust';

const TABS = [
  'Matches',
  'Summary',
  'Records',
  'Jobs',
  'Players',
  'Credit',
] as const;

const FILTERS_KEY = 'xivr.ccstats.filters.v1';

type Loaded =
  | { kind: 'loading' }
  | { kind: 'missing'; expected: string }
  | { kind: 'loaded'; matches: PvpStatsMatch[] };

const loadMatches = async (refresh: boolean): Promise<Loaded> => {
  const { available, databasePath } = await api.getPvpStatsStatus();
  if (!available) {
    const expected =
      databasePath ?? '%APPDATA%\\XIVLauncher\\pluginConfigs\\PvpStats';
    return { kind: 'missing', expected };
  }
  const matches = await api.getMatches(refresh);
  return {
    kind: 'loaded',
    matches: matches.sort((a, b) => matchTime(b) - matchTime(a)),
  };
};

const Tracker = ({
  matches,
  onReload,
}: {
  matches: PvpStatsMatch[];
  onReload: () => void;
}) => {
  const { videos } = useApp();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Matches');
  const [open, setOpen] = useState<PvpStatsMatch>();
  const [filters, setFilters] = useState<CCFilters>(() => ({
    ...DEFAULT_FILTERS,
    ...parseJson<Partial<CCFilters>>(localStorage.getItem(FILTERS_KEY) ?? '{}'),
  }));
  const changeFilters = (changes: Partial<CCFilters>) => {
    const next = { ...filters, ...changes };
    setFilters(next);
    localStorage.setItem(FILTERS_KEY, JSON.stringify(next));
  };

  const videoOf = useMemo(() => {
    const recordings = videos.filter(isCC);
    return new Map(matches.map((m) => [m.id, findVideo(m, recordings)]));
  }, [matches, videos]);

  const filtered = useMemo(
    () =>
      filterMatches(matches, filters, {
        currentPlayer: matches[0]?.localPlayer,
        isRecorded: (m) => Boolean(videoOf.get(m.id)),
      }),
    [matches, filters, videoOf],
  );

  const watcherOf = (match: PvpStatsMatch) => {
    const video = videoOf.get(match.id);
    return video && (() => watch(video));
  };
  const close = useCallback(() => setOpen(undefined), []);

  return (
    <>
      <Filters filters={filters} change={changeFilters} />
      <ImTabBar tabs={TABS} active={tab} onChange={setTab} />
      {tab === 'Matches' && (
        <Matches
          matches={filtered}
          onReload={onReload}
          onOpen={setOpen}
          watcherOf={watcherOf}
        />
      )}
      {tab === 'Summary' && <Summary matches={filtered} />}
      {tab === 'Records' && <Records matches={filtered} onOpen={setOpen} />}
      {tab === 'Jobs' && <Jobs matches={filtered} allMatches={matches} />}
      {tab === 'Players' && <Players matches={filtered} allMatches={matches} />}
      {tab === 'Credit' && <CreditGraph matches={filtered} onOpen={setOpen} />}
      {open && (
        <MatchWindow
          key={open.id}
          match={open}
          onClose={close}
          onWatch={watcherOf(open)}
        />
      )}
    </>
  );
};

/** Same layout as the plugin's window. */
const StatsPage = () => {
  const [state, setState] = useState<Loaded>({ kind: 'loading' });
  const load = (refresh: boolean) => {
    setState({ kind: 'loading' });
    loadMatches(refresh)
      .then(setState)
      .catch((error: unknown) => {
        console.warn('[CCStats] load failed', error);
        setState({ kind: 'loaded', matches: [] });
      });
  };
  useEffect(() => load(false), []);

  return (
    <div className="flex flex-col w-full h-full p-2 min-h-0">
      <div className="im-root im-window flex-1">
        <div className="im-titlebar">
          <span style={{ fontSize: 9 }}>▼</span>
          <span className="im-titlebar-title">
            Crystalline Conflict Tracker
          </span>
        </div>
        <div className="im-window-body">
          {state.kind === 'loading' && (
            <div className="im-disabled">Loading PvpStats data...</div>
          )}
          {state.kind === 'missing' && (
            <>
              <div style={{ color: CC.red }}>PvpStats database not found.</div>
              <div className="im-disabled">
                Install the PvpStats Dalamud plugin and play some Crystalline
                Conflict matches. Expected at: {state.expected}
              </div>
            </>
          )}
          {state.kind === 'loaded' && (
            <Tracker matches={state.matches} onReload={() => load(true)} />
          )}
        </div>
      </div>
    </div>
  );
};

export default StatsPage;
