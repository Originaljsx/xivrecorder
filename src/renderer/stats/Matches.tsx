import { Clipboard, Film, Link2, RefreshCw } from 'lucide-react';
import type { PvpStatsMatch } from 'main/types';
import { useState } from 'react';
import { api } from '../ipc';
import { Hover, ImButton, ImPopup, ImTable, type ImColumn } from './imgui';
import {
  arenaName,
  CC,
  jobColor,
  localDateTime,
  localPlayer,
  matchTime,
  rankString,
  resultColor,
  resultText,
  timeSpan,
  withAlpha,
} from './match';

const PAGE = 100;

const rankAfter = ({ matchType, rankAfter: rank }: PvpStatsMatch) =>
  matchType === 'Ranked' ? rankString(rank) : '';

const columnsOf = (
  hasVideo: (match: PvpStatsMatch) => boolean,
): ImColumn<PvpStatsMatch>[] => [
  {
    id: 'start',
    header: 'Start Time',
    align: 'left',
    width: 125,
    fixed: true,
    render: (m) => localDateTime(matchTime(m)),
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
      const job = localPlayer(m)?.job;
      return <span style={{ color: jobColor(job) }}>{job}</span>;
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
    render: (m) => (
      <span style={{ color: resultColor(m) }}>{resultText(m)}</span>
    ),
  },
  {
    id: 'rank',
    header: 'RankAfter',
    align: 'left',
    width: 125,
    render: rankAfter,
  },
  {
    id: 'vod',
    header: 'VOD',
    align: 'center',
    width: 30,
    render: (m) =>
      hasVideo(m) && (
        <Hover tip="Recorded by XIV Recorder">
          <Film size={13} className="inline" />
        </Hover>
      ),
  },
  {
    id: 'tags',
    header: 'Tags',
    align: 'left',
    width: 80,
    stretch: true,
    render: (m) => m.tags,
  },
];

const matchesCsv = (matches: PvpStatsMatch[]) =>
  [
    'Start Time,Arena,Job,Queue,Duration,Result,Rank After,\n',
    ...matches.map((m) => {
      const cells = [
        localDateTime(m.dutyStart),
        arenaName(m.arena),
        localPlayer(m)?.job,
        m.matchType,
        timeSpan(m.duration),
        resultText(m),
        rankAfter(m),
      ];
      return `${cells.join(',')},\n`;
    }),
  ].join('');

const linkMessage = (count: number) => {
  if (count === 0) return 'All recordings already linked.';
  return `Linked ${count} recording${count === 1 ? '' : 's'}.`;
};

const Matches = ({
  matches,
  onReload,
  onOpen,
  watcherOf,
}: {
  matches: PvpStatsMatch[];
  onReload: () => void;
  onOpen: (match: PvpStatsMatch) => void;
  /** Plays the recording. Undefined if there is none. */
  watcherOf: (match: PvpStatsMatch) => (() => void) | undefined;
}) => {
  const [chosenPage, setPage] = useState(0);
  const [notice, setNotice] = useState('');
  const [menu, setMenu] = useState<{
    match: PvpStatsMatch;
    at: { x: number; y: number };
  }>();
  const page = Math.min(chosenPage, Math.floor(matches.length / PAGE));
  const watch = menu && watcherOf(menu.match);

  const link = async () => {
    setNotice('');
    setNotice(
      await api
        .linkAllVideos()
        .then(linkMessage)
        .catch(() => 'Failed to link recordings.'),
    );
  };

  return (
    <>
      <div className="flex items-center gap-1 mb-1">
        <ImButton
          icon
          tip="Copy CSV to clipboard"
          onClick={() =>
            void navigator.clipboard.writeText(matchesCsv(matches))
          }
        >
          <Clipboard size={13} />
        </ImButton>
        <ImButton icon tip="Reload PvpStats database" onClick={onReload}>
          <RefreshCw size={13} />
        </ImButton>
        <ImButton
          icon
          tip="Link CC recordings to PvpStats matches"
          onClick={() => void link()}
        >
          <Link2 size={13} />
        </ImButton>
        <span className="im-disabled ml-1.5">{notice}</span>
        <span className="im-disabled ml-auto">
          {matches.length} match{matches.length === 1 ? '' : 'es'}
        </span>
      </div>
      <div className="im-child flex-1 !p-0">
        <ImTable
          tableId="cc-matches"
          columns={columnsOf((m) => Boolean(watcherOf(m)))}
          rows={matches.slice(page * PAGE, (page + 1) * PAGE)}
          rowKey={(m) => m.id}
          sortable={false}
          rowStyle={(m) => ({
            background: m.isBookmarked ? withAlpha(CC.yellow, 0.3) : undefined,
          })}
          onRowClick={onOpen}
          onRowContextMenu={(match, at) => setMenu({ match, at })}
        />
      </div>
      <div className="flex justify-between mt-1" style={{ height: 22 }}>
        <span>
          {page > 0 && (
            <ImButton onClick={() => setPage(page - 1)}>
              Previous {PAGE}
            </ImButton>
          )}
        </span>
        {(page + 1) * PAGE < matches.length && (
          <ImButton onClick={() => setPage(page + 1)}>Next {PAGE}</ImButton>
        )}
      </div>
      {menu && (
        <ImPopup at={menu.at} onClose={() => setMenu(undefined)}>
          <div
            className="im-menu-item"
            onClick={() => {
              onOpen(menu.match);
              setMenu(undefined);
            }}
          >
            Open match details
          </div>
          {watch && (
            <div className="im-menu-item" onClick={watch}>
              Watch recording
            </div>
          )}
        </ImPopup>
      )}
    </>
  );
};

export default Matches;
