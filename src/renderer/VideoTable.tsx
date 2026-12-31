import { t, type Phrase } from 'localisation/translations';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Eye,
  Gamepad2,
  Hourglass,
  Joystick,
  LockKeyhole,
  LockOpen,
  MapPinned,
  MessageSquare,
  MessageSquareMore,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import type { RendererVideo } from 'main/types';
import { useEffect, useState, type ReactNode } from 'react';
import { VideoCategory } from 'types/VideoCategory';
import { Button, ScrollArea, Tooltip } from './components/ui';
import { play, protectVideos, useApp } from './store';
import { TagDialog } from './VideoDialogs';
import {
  categoryLabel,
  duration,
  jobColor,
  jobName,
  nameOf,
  recordedAt,
  viewpoints,
} from './videos';

type Column = {
  id: string;
  icon?: LucideIcon;
  title?: Phrase;
  width?: number;
  /** Sorts by this. */
  key?: (video: RendererVideo) => number | string;
  cell: (video: RendererVideo, openStats: () => void) => ReactNode;
};

const Details = ({ video }: { video: RendererVideo }) => {
  const povs = viewpoints(video);
  const starred = povs.every((v) => v.isProtected);
  const tag = povs.find((v) => v.tag)?.tag;
  const TagIcon = tag ? MessageSquareMore : MessageSquare;
  const LockIcon = starred ? LockKeyhole : LockOpen;
  const shortTag = tag && tag.length > 50 ? `${tag.slice(0, 50)}...` : tag;
  return (
    <div className="inline-flex" onClick={(e) => e.stopPropagation()}>
      <Tooltip content={t(starred ? 'UnstarSelected' : 'StarSelected')}>
        <Button
          variant="ghost"
          size="xs"
          onClick={() => protectVideos(povs, !starred)}
        >
          <LockIcon size={20} />
        </Button>
      </Tooltip>
      <Tooltip content={shortTag ?? t('TagButtonTooltip')}>
        <div>
          <TagDialog key={tag} videos={povs}>
            <Button variant="ghost" size="xs">
              <TagIcon size={18} />
            </Button>
          </TagDialog>
        </div>
      </Tooltip>
    </div>
  );
};

const countPlayers = (video: RendererVideo) =>
  new Set(viewpoints(video).map(nameOf)).size;

const Viewpoints = ({ video }: { video: RendererVideo }) => {
  const count = countPlayers(video);
  const player = viewpoints(video)[0]?.player;
  if (!player?._name) return <div>{count}</div>;
  return (
    <div
      className="flex truncate font-sans"
      style={{ color: jobColor(player) }}
    >
      <span className="font-bold text-xs mx-1">[{jobName(player)}]</span>
      <div className="font-semibold text-md text-shadow-instance mx-1">
        {player._name}
      </div>
      {count > 1 && <div className="text-foreground">+{count - 1}</div>}
    </div>
  );
};

const shortDate = (time: number) => {
  const date = new Date(time);
  const month = date.toLocaleString('en-US', { month: 'short' });
  const clock = date.toLocaleTimeString('en-GB', { timeStyle: 'short' });
  return `${clock} ${date.getDate()} ${month}`;
};

const DETAILS: Column = {
  id: 'details',
  width: 80,
  key: (v) => Number(v.isProtected) + Number(Boolean(v.tag)),
  cell: (video) => <Details video={video} />,
};

const COMMON: Column[] = [
  {
    id: 'duration',
    icon: Hourglass,
    title: 'TableHeaderDuration',
    key: (v) => v.duration,
    cell: (v) => duration(v.duration),
  },
  {
    id: 'date',
    icon: CalendarDays,
    title: 'TableHeaderDate',
    key: recordedAt,
    cell: (v) => <div className="truncate">{shortDate(recordedAt(v))}</div>,
  },
];

const VIEWPOINTS: Column = {
  id: 'viewpoints',
  icon: Eye,
  title: 'TableHeaderViewpoints',
  key: (v) => `${countPlayers(v)}${nameOf(v)}`,
  cell: (video) => <Viewpoints video={video} />,
};

const MATCHES: Column[] = [
  DETAILS,
  {
    id: 'map',
    icon: MapPinned,
    title: 'TableHeaderMap',
    width: 300,
    key: (v) => v.zoneName ?? '',
    cell: (v) => <div className="truncate">{v.zoneName}</div>,
  },
  {
    id: 'result',
    icon: Trophy,
    title: 'TableHeaderResult',
    key: (v) => Number(!v.result),
    cell: (v) => (
      <span
        className="font-sans font-semibold text-sm text-shadow-instance"
        style={{ color: `hsl(var(--${v.result ? 'success' : 'error'}))` }}
      >
        {t(v.result ? 'Win' : 'Loss')}
      </span>
    ),
  },
  ...COMMON,
  {
    id: 'stats',
    icon: BarChart3,
    width: 50,
    cell: (v, openStats) =>
      v.pvpStats && (
        // The click also selects the row, and the window shows that match.
        <button
          type="button"
          title="Open CC Stats for this match"
          className="inline-flex items-center justify-center rounded p-1 text-foreground-lighter hover:bg-secondary hover:text-foreground"
          onClick={openStats}
        >
          <BarChart3 size={18} />
        </button>
      ),
  },
  VIEWPOINTS,
];

const typeColumn = (key: (video: RendererVideo) => string): Column => ({
  id: 'type',
  icon: Joystick,
  title: 'TableHeaderType',
  key,
  cell: key,
});

const COLUMNS: Record<VideoCategory, Column[]> = {
  [VideoCategory.CrystallineConflict]: MATCHES,
  [VideoCategory.Raids]: MATCHES,
  [VideoCategory.Manual]: [DETAILS, typeColumn(() => 'Manual'), ...COMMON],
  [VideoCategory.Clips]: [
    DETAILS,
    typeColumn((v) =>
      v.parentCategory ? categoryLabel(v.parentCategory) : '',
    ),
    {
      id: 'activity',
      icon: Gamepad2,
      title: 'Activity',
      key: (v) => v.zoneName ?? '',
      cell: (v) => <div className="truncate">{v.zoneName ?? t('Unknown')}</div>,
    },
    ...COMMON,
    VIEWPOINTS,
  ],
};

const PAGE_SIZE = 100;

type Order = { column: string; up: boolean };

const sortVideos = (
  videos: RendererVideo[],
  columns: Column[],
  order?: Order,
) => {
  const key = columns.find((c) => c.id === order?.column)?.key;
  if (!key || !order) return videos;
  const sign = order.up ? 1 : -1;
  return [...videos].sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    if (typeof x === 'string') return sign * x.localeCompare(String(y));
    return sign * (x - Number(y));
  });
};

/** The table shows these three one after the other. */
const nextOrder = (column: string, order?: Order): Order | undefined => {
  if (order?.column !== column) return { column, up: true };
  return order.up ? { column, up: false } : undefined;
};

type Props = {
  category: VideoCategory;
  videos: RendererVideo[];
  /** Ids of the selected rows. */
  chosen: string[];
  setChosen: (ids: string[]) => void;
  /** Shown as selected if there are none. */
  current: RendererVideo;
  openStats: () => void;
};

type Keys = { shiftKey: boolean; ctrlKey: boolean };

const VideoTable = ({
  category,
  videos,
  chosen,
  setChosen,
  current,
  openStats,
}: Props) => {
  const { preferredViewpoint } = useApp();
  const [order, setOrder] = useState<Order>();
  const [page, setPage] = useState(0);
  const columns = COLUMNS[category];
  const rows = sortVideos(videos, columns, order);
  const ids = rows.map((v) => v.uniqueId);
  const lastPage = Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1);
  const shownPage = Math.min(page, lastPage);

  const choose = (video: RendererVideo, { shiftKey, ctrlKey }: Keys) => {
    const id = video.uniqueId;
    if (shiftKey) {
      const from = Math.max(0, ids.indexOf(chosen[0] ?? ''));
      const to = ids.indexOf(id);
      const range = ids.slice(Math.min(from, to), Math.max(from, to) + 1);
      setChosen([...new Set([...chosen, ...range])]);
    } else if (ctrlKey) {
      setChosen(
        chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id],
      );
    } else {
      const povs = viewpoints(video);
      setChosen([id]);
      play(
        povs.find((v) => nameOf(v) === preferredViewpoint) ?? povs[0] ?? video,
      );
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (event.key === 'a' && event.ctrlKey) {
        setChosen(ids);
      } else if (step && !event.repeat && chosen.length) {
        const at = chosen.map((id) => ids.indexOf(id));
        const edge = step > 0 ? Math.max(...at) : Math.min(...at);
        const next = rows[edge + step];
        if (next) choose(next, event);
      } else return;
      event.preventDefault();
      event.stopPropagation();
    };
    // Shift and ctrl would select the text.
    const onMouseDown = (event: MouseEvent) => {
      if (event.shiftKey || event.ctrlKey) event.preventDefault();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  });

  const header = ({ id, icon: Icon, title, width, key }: Column) => {
    const next = nextOrder(id, order);
    const sort = next?.up ? 'ClickToSortAsc' : 'ClickToSortDec';
    const tooltip = next ? sort : 'ClickToClearSort';
    return (
      <th key={id} style={{ width }}>
        <div
          className="flex flex-row p-2 items-center cursor-pointer select-none"
          onClick={key && (() => setOrder(next))}
          title={key ? t(tooltip) : 'CC Stats'}
        >
          <span className="inline-flex gap-x-1">
            {Icon && <Icon />}
            {title && t(title)}
          </span>
          {order?.column === id && (order.up ? <ArrowUp /> : <ArrowDown />)}
        </div>
      </th>
    );
  };

  const row = (video: RendererVideo, index: number) => {
    const selected = chosen.length
      ? chosen.includes(video.uniqueId)
      : video === current;
    const color = selected
      ? 'bg-secondary/100'
      : index % 2 === 0 && 'bg-secondary/15';
    return (
      <tr
        key={video.uniqueId}
        className={`cursor-pointer hover:bg-secondary/80 ${color || ''}`}
        onClick={(event) => choose(video, event)}
      >
        {columns.map(({ id, width, cell }) => (
          <td className="px-2" key={id} style={{ width }}>
            {cell(video, openStats)}
          </td>
        ))}
      </tr>
    );
  };

  const pageButton = (Icon: LucideIcon, to: number) => (
    <Button
      className="p-1"
      onClick={() => setPage(to)}
      disabled={to < 0 || to > lastPage || to === shownPage}
      size="sm"
      variant="secondary"
    >
      <Icon />
    </Button>
  );

  return (
    <div className="w-full h-full overflow-hidden px-2">
      <ScrollArea className="h-full w-full">
        <div className="pb-2 px-4">
          <table className="table-fixed w-full">
            <thead className="border-video-border border-b border-t mx-2">
              <tr>{columns.map(header)}</tr>
            </thead>
            <tbody>
              {rows
                .slice(shownPage * PAGE_SIZE, (shownPage + 1) * PAGE_SIZE)
                .map(row)}
            </tbody>
          </table>
          <div className="flex w-full justify-center items-center gap-2 border-t border-video-border pt-2">
            {pageButton(ChevronsLeft, 0)}
            {pageButton(ChevronLeft, shownPage - 1)}
            {pageButton(ChevronRight, shownPage + 1)}
            {pageButton(ChevronsRight, lastPage)}
            <strong>{`${shownPage + 1} of ${lastPage + 1}`}</strong>
          </div>
        </div>
      </ScrollArea>
    </div>
  );
};

export default VideoTable;
