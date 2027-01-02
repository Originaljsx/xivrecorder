import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp, useSettings as useAppSettings, watch } from 'renderer/store';
import { findVideo, isCC } from 'renderer/videos';
import type { Match } from '../types';
import { api } from '../api';
import { LANGS, lang, setLang, t, type Lang } from '../lang';
import CreditGraph from './CreditGraph';
import {
  DEFAULT_FILTERS,
  filterMatches,
  remembered,
  type CCFilters,
} from './filter';
import Filters from './Filters';
import { ImTabBar } from './imgui';
import { CC, hasWinner, matchTime } from './match';
import Matches from './Matches';
import MatchWindow from './MatchWindow';
import Records from './Records';
import { Jobs, Players } from './StatTables';
import { useSettings } from './settings';
import SettingsWindow, { type Tab as SettingsTab } from './SettingsWindow';
import Summary from './Summary';
import { parseJson, trust } from '../trust';
import { useWaiting } from '../oldLogs';
import { ShareQuestion } from '../upload/WebsiteSettings';

const TABS = [
  'Matches',
  'Summary',
  'Records',
  'Jobs',
  'Players',
  'Credit',
] as const;

const FILTERS_KEY = 'ccstats.filters.v2';

const Tracker = ({ matches }: { matches: Match[] }) => {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Matches');
  /** The last one is on top. */
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [filters, setFilters] = useState<CCFilters>(() => ({
    ...DEFAULT_FILTERS,
    ...parseJson<Partial<CCFilters>>(localStorage.getItem(FILTERS_KEY) ?? '{}'),
  }));
  const [settingsTab, setSettingsTab] = useState<SettingsTab>();
  const changeFilters = (changes: Partial<CCFilters>) => {
    const next = { ...filters, ...changes };
    setFilters(next);
    localStorage.setItem(FILTERS_KEY, JSON.stringify(remembered(next)));
  };

  const { videos } = useApp();
  const recordings = useMemo(() => videos.filter(isCC), [videos]);
  const videoOf = useMemo(
    () => new Map(matches.map((m) => [m.id, findVideo(m, recordings)])),
    [matches, recordings],
  );
  const watcherOf = (match: Match) => {
    const video = videoOf.get(match.id);
    return video && (() => watch(video));
  };

  const settings = useSettings();
  const filtered = useMemo(
    () =>
      filterMatches(matches, filters, matches[0]?.localPlayer, (m) =>
        Boolean(videoOf.get(m.id)),
      ),
    // Linked players count in the player filter.
    [matches, filters, videoOf, settings],
  );
  const close = useCallback(
    (id: string) => setOpenIds((ids) => ids.filter((other) => other !== id)),
    [],
  );
  const open = useCallback(
    ({ id }: Match) =>
      setOpenIds((ids) =>
        ids.at(-1) === id ? ids : [...ids.filter((other) => other !== id), id],
      ),
    [],
  );

  return (
    <>
      <Filters
        filters={filters}
        change={changeFilters}
        hasVideos={recordings.length > 0}
      />
      <ImTabBar tabs={TABS} active={tab} onChange={setTab} />
      {tab === 'Matches' && (
        <Matches
          matches={filtered}
          onOpen={open}
          onCloseAll={() => setOpenIds([])}
          onOpenSettings={() => setSettingsTab('Interface')}
          watcherOf={recordings.length ? watcherOf : undefined}
        />
      )}
      {tab === 'Summary' && <Summary matches={filtered} />}
      {tab === 'Records' && <Records matches={filtered} onOpen={open} />}
      {tab === 'Jobs' && <Jobs matches={filtered} filters={filters} />}
      {tab === 'Players' && <Players matches={filtered} filters={filters} />}
      {tab === 'Credit' && <CreditGraph matches={filtered} onOpen={open} />}
      {matches
        .filter(({ id }) => openIds.includes(id))
        .map((match) => (
          <MatchWindow
            key={match.id}
            match={match}
            layer={openIds.indexOf(match.id)}
            isOnTop={openIds.at(-1) === match.id}
            onFocus={open}
            onClose={close}
            onWatch={watcherOf(match)}
          />
        ))}
      <ShareQuestion onShare={() => setSettingsTab('Website')} />
      {settingsTab && (
        <SettingsWindow
          first={settingsTab}
          layer={openIds.length}
          onClose={() => setSettingsTab(undefined)}
        />
      )}
    </>
  );
};

/** Newest first. Undefined while loading. */
export const useMatches = () => {
  const [matches, setMatches] = useState<Match[]>();
  useEffect(() => {
    const load = () =>
      void api
        .getAllMatches()
        .then((all) =>
          setMatches(all.toSorted((a, b) => matchTime(b) - matchTime(a))),
        );
    load();
    return api.onMatches(load);
  }, []);
  return matches;
};

const LanguageSwitch = () => (
  <span className="flex gap-2">
    {trust<Lang[]>(Object.keys(LANGS)).map((code) => (
      <button
        key={code}
        type="button"
        className={code === lang ? '' : 'im-disabled'}
        onClick={() => setLang(code)}
      >
        {LANGS[code]}
      </button>
    ))}
  </span>
);

/** Read in a moment, so it's not worth a line. */
const FEW = 10;

/** `left` is how many matches aren't in the list. */
const LogStatus = ({ left }: { left: number }) => {
  const waiting = useWaiting();
  if (waiting > FEW)
    return (
      <div className="im-disabled">
        {t('Reading matches from the logs: {0} left', waiting)}
      </div>
    );
  if (!left) return null;
  return (
    <div className="im-disabled">
      {t("Matches left out because the log doesn't say who won: {0}", left)}
    </div>
  );
};

/** Same layout as the plugin's window. */
const StatsPage = () => {
  const all = useMatches();
  const matches = useMemo(() => all?.filter(hasWinner), [all]);
  const left = (all?.length ?? 0) - (matches?.length ?? 0);
  const { iinactLogPath } = useAppSettings();
  return (
    <div className="im-root im-window flex flex-col w-full min-h-0 self-end h-[calc(100%-32px)]">
      <div className="im-titlebar">
        <span className="im-titlebar-title">
          {t('Crystalline Conflict Tracker')}
        </span>
        <LanguageSwitch />
      </div>
      <div className="im-window-body">
        {!iinactLogPath && (
          <div style={{ color: CC.orange }}>
            {t('Choose the log folder of ACT or IINACT in the settings.')}
          </div>
        )}
        <LogStatus left={left} />
        {matches ? (
          <Tracker matches={matches} />
        ) : (
          <div className="im-disabled">{t('Loading...')}</div>
        )}
      </div>
    </div>
  );
};

export default StatsPage;
