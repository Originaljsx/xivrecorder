import { t } from 'localisation/translations';
import {
  ArrowLeftFromLine,
  ArrowRightToLine,
  GripHorizontal,
  LayoutGrid,
  LockKeyhole,
  LockOpen,
  Trash,
  TvMinimal,
} from 'lucide-react';
import type { RendererVideo } from 'main/types';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { VideoCategory } from 'types/VideoCategory';
import MatchWindow from 'ccstats/stats/MatchWindow';
import { useMatches } from 'ccstats/stats/StatsPage';
import { Button, Label, Separator, Toggles, Tooltip } from './components/ui';
import { api } from './ipc';
import MatchStats from './MatchStats';
import { DateRangePicker, SearchBar } from './SearchBar';
import {
  player,
  protectVideos,
  saveSettings,
  setApp,
  useApp,
  useSettings,
} from './store';
import { trackPointer } from './utils';
import { DeleteDialog } from './VideoDialogs';
import VideoPlayer, { type VideoPlayerRef } from './VideoPlayer';
import {
  DEATH_MARKERS,
  groupVideos,
  LIMIT_BREAK_MARKERS,
  matchesFilters,
  viewpoints,
  withMatch,
} from './videos';
import VideoTable from './VideoTable';
import ViewpointSelection from './ViewpointSelection';

const NoVideos = ({ clips }: { clips: boolean }) => (
  <div className="flex flex-col items-center justify-center h-full w-full bg-background-higher pt-[32px]">
    <div className="flex items-center justify-center flex-col w-1/2 h-1/2 text-center font-sans text-foreground gap-y-6">
      <h1 className="text-xl font-bold">
        {t(clips ? 'NoClipsSaved' : 'NoVideosSaved')}
      </h1>
      <Separator className="my-2" />
      <h2 className="text-lg">
        {t(clips ? 'ClipsDisplayedHere' : 'FirstTimeHere')}
      </h2>
      {!clips && (
        <Button onClick={() => void api.openProjectPage()}>
          {t('SetupInstructions')}
        </Button>
      )}
    </div>
  </div>
);

type IndexTogglesProps<T extends string> = {
  label: string;
  names: readonly T[];
  text?: (name: T) => string;
  /** Index in `names`. */
  value: number;
  onChange: (value: number) => void;
};

const IndexToggles = <T extends string>({
  label,
  names,
  text = String,
  value,
  onChange,
}: IndexTogglesProps<T>) => (
  <div>
    <Label>{label}</Label>
    <Toggles
      value={String(value)}
      options={names
        .map((name, index) => ({ value: String(index), label: text(name) }))
        .reverse()}
      onChange={(chosen) => onChange(Number(chosen))}
    />
  </div>
);

const MarkerToggles = ({ category }: { category: VideoCategory }) => {
  const settings = useSettings();
  return (
    <div className="flex items-center gap-x-2">
      <IndexToggles
        label={t('ShowDeathsLabel')}
        names={DEATH_MARKERS}
        text={t}
        value={settings.deathMarkers}
        onChange={(deathMarkers) => saveSettings({ deathMarkers })}
      />
      {category === VideoCategory.CrystallineConflict && (
        <>
          <IndexToggles
            label="Limit Breaks"
            names={LIMIT_BREAK_MARKERS}
            value={settings.limitBreakMarkers}
            onChange={(limitBreakMarkers) =>
              saveSettings({ limitBreakMarkers })
            }
          />
          <IndexToggles
            label="Events"
            names={['Off', 'On']}
            value={Number(settings.matchEventMarkers)}
            onChange={(on) => saveSettings({ matchEventMarkers: on === 1 })}
          />
        </>
      )}
    </div>
  );
};

const DEFAULT_HEIGHT = 500;
/** Title bar, controls and grip. */
const AROUND_PLAYER = 96;

const usePlayerHeight = () => {
  const [height, setHeight] = useState(player.height);
  player.height = height;
  useEffect(() => {
    const onResize = () => {
      if (player.height + AROUND_PLAYER > window.innerHeight) {
        setHeight(DEFAULT_HEIGHT);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return [height, setHeight] as const;
};

const CategoryPage = () => {
  const app = useApp();
  const { category, selected, multiPlayer, drawerOpen, tags, dates } = app;
  const videoPlayer = useRef<VideoPlayerRef>(null);
  const [height, setHeight] = usePlayerHeight();
  const [chosen, setChosen] = useState<string[]>([]);
  const [statsOpen, setStatsOpen] = useState(false);
  const closeStats = useCallback(() => setStatsOpen(false), []);

  const matches = useMatches();
  const groups = useMemo(
    () =>
      groupVideos(
        app.videos
          .filter((v) => v.category === category)
          .map((v) => withMatch(v, matches ?? [])),
      ),
    [app.videos, category, matches],
  );
  const shown = useMemo(() => {
    const { startDate: from, endDate: to } = dates ?? {};
    const values = tags.map((tag) => tag.value);
    return groups.filter((group) => {
      const date = group.start || group.mtime;
      if (from && to && (date < +from || date > +to)) return false;
      return matchesFilters(group, values);
    });
  }, [groups, tags, dates]);

  const chosenRows = shown.filter((group) => chosen.includes(group.uniqueId));
  const names = new Set(selected.map((v) => v.videoName));
  const current =
    chosenRows[0] ??
    groups.find((group) =>
      viewpoints(group).some((v) => names.has(v.videoName)),
    ) ??
    shown[0] ??
    groups[0];
  if (!current) return <NoVideos clips={category === VideoCategory.Clips} />;

  const povs = viewpoints(current);
  const [first = current] = povs;
  const all = groups.flatMap(viewpoints);
  const withStats = (video: RendererVideo) =>
    all.find((v) => v.videoName === video.videoName) ?? video;
  const [playing = first, ...others] = selected.map(withStats);
  const match = playing.pvpStats;

  const rows = chosenRows.length ? chosenRows : [current];
  const affected = rows.flatMap(viewpoints);
  const starred = affected.every((v) => v.isProtected);
  const LockIcon = starred ? LockOpen : LockKeyhole;

  const seekTo = (epoch: number) => videoPlayer.current?.seekTo(epoch);

  const drawer = drawerOpen ? (
    <div className="max-w-[500px] min-w-[500px] h-full bg-background-higher flex flex-col mx-2 gap-y-2">
      <div className="flex items-start">
        <Button
          onClick={() => setApp({ drawerOpen: false })}
          variant="ghost"
          className="mt-2"
          size="xs"
        >
          <ArrowRightToLine size={18} />
        </Button>
        {others.length === 0 && playing.appVersion && (
          <div className="flex items-center justify-start w-full h-[40px] pt-2 mx-2 text-sm font-bold text-foreground">
            {t('RecordedAt')} v{playing.appVersion}
          </div>
        )}
      </div>
      <div className="flex items-center justify-center w-full">
        <ViewpointSelection video={current} playing={playing} />
      </div>
      {category === VideoCategory.CrystallineConflict && (
        <div className="w-full overflow-y-auto scrollbar-thin">
          <MatchStats video={current} onOpen={() => setStatsOpen(true)} />
        </div>
      )}
    </div>
  ) : (
    <div className="h-full relative">
      <Button
        onClick={() => setApp({ drawerOpen: true })}
        variant="ghost"
        className="absolute top-0 right-0 m-2"
        size="xs"
      >
        <ArrowLeftFromLine size={18} />
      </Button>
    </div>
  );

  return (
    <div className="flex flex-col h-full w-full bg-background-higher pt-[32px]">
      <div
        className="relative w-full shrink-0"
        style={{ height, minHeight: drawerOpen ? DEFAULT_HEIGHT : undefined }}
      >
        <div className="flex h-full w-full">
          <VideoPlayer
            ref={videoPlayer}
            key={[playing, ...others].map((v) => v.videoName).join()}
            videos={[playing, ...others]}
            onOpenMatch={() => setStatsOpen(true)}
          />
          {drawer}
        </div>
        <div
          className="absolute left-1/4 -bottom-2.5 h-2.5 w-1/2 flex justify-center cursor-row-resize select-none"
          onPointerDown={(event) => {
            const bottom = height - event.clientY;
            trackPointer((move) =>
              setHeight(Math.max(100, bottom + move.clientY)),
            );
          }}
        >
          <GripHorizontal />
        </div>
      </div>

      {statsOpen && match && (
        <MatchWindow
          key={match.id}
          match={match}
          layer={0}
          isOnTop
          onFocus={() => undefined}
          onClose={closeStats}
          video={{
            seekTo,
            getTime: () => videoPlayer.current?.getTime(),
          }}
        />
      )}

      <div className="w-full flex justify-evenly items-center gap-x-2 px-4 py-2">
        <div>
          <Label>{t('PlayerModeLabel')}</Label>
          <Toggles
            value={multiPlayer ? 'many' : 'one'}
            options={[
              { value: 'one', label: <TvMinimal size={18} /> },
              {
                value: 'many',
                label: <LayoutGrid size={18} />,
                disabled: povs.length < 2,
              },
            ]}
            onChange={(mode) =>
              setApp({
                multiPlayer: mode === 'many',
                selected: mode === 'many' ? povs.slice(0, 2) : [playing],
              })
            }
          />
        </div>
        {category !== VideoCategory.Clips && (
          <MarkerToggles category={category} />
        )}
        <div className="flex flex-grow gap-x-2">
          <div className="flex-grow">
            <SearchBar videos={shown} />
          </div>
          <div>
            <Label>{t('DateFilter')}</Label>
            <DateRangePicker />
          </div>
        </div>
        <div>
          <Label>
            {t('Selection')}
            {chosenRows.length > 1 && ` (${chosenRows.length})`}
          </Label>
          <div className="flex gap-x-1 mr-2 py-[1px]">
            <Tooltip content={t(starred ? 'UnstarSelected' : 'StarSelected')}>
              <Button
                variant="secondary"
                size="sm"
                className="border border-background"
                onClick={() => protectVideos(affected, !starred)}
              >
                <LockIcon size={18} />
              </Button>
            </Tooltip>
            <Tooltip content={t('BulkDeleteButtonTooltip')}>
              <div>
                <DeleteDialog
                  key={affected.map((v) => v.videoName).join()}
                  videos={affected}
                  rows={rows.length}
                >
                  <Button
                    variant="secondary"
                    size="sm"
                    className="border border-background"
                  >
                    <Trash size={18} />
                  </Button>
                </DeleteDialog>
              </div>
            </Tooltip>
          </div>
        </div>
      </div>
      <div className="w-full h-full overflow-hidden">
        <VideoTable
          category={category}
          videos={shown}
          chosen={chosen}
          setChosen={setChosen}
          current={current}
          openStats={() => setStatsOpen(true)}
        />
      </div>
    </div>
  );
};

export default CategoryPage;
