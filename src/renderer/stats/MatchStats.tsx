import { ExternalLink } from 'lucide-react';
import type { RendererVideo, Scores, TeamName } from 'main/types';
import { teamBoard } from './compute';
import { ImButton, Lines } from './imgui';
import {
  CC,
  hasScores,
  isLocal,
  matchPlayers,
  num,
  teamColor,
  TEAMS,
  timeSpan,
  withAlpha,
} from './match';
import MatchHeader from './MatchHeader';

type Row = {
  name: string;
  job?: string;
  team: TeamName;
  scores: Scores;
  color: string;
};

const HEADERS = [
  'Name',
  'Job',
  'Kills',
  'Deaths',
  'Assists',
  'Damage\nDealt',
  'Damage\nTaken',
  'HP\nRestored',
  'Time on\nCrystal',
];

const cellsOf = ({ name, job, scores: s }: Row) => [
  name,
  job,
  num(s.kills),
  num(s.deaths),
  num(s.assists),
  num(s.damageDealt),
  num(s.damageTaken),
  num(s.hpRestored),
  timeSpan(s.timeOnCrystal),
];

const cellClass = (column: number) =>
  ['truncate max-w-[130px] !text-left', '!text-center'][column] ?? 'im-num';

/** Header and scoreboard next to the video. */
const MatchStats = ({
  video,
  onOpen,
}: {
  video: RendererVideo;
  onOpen: () => void;
}) => {
  const match = video.pvpStats;
  if (!match) {
    return (
      <div className="im-root im-disabled px-2.5 py-1.5">
        No PvpStats data linked for this match.
        {video.resultSource && ` Result source: ${video.resultSource}.`}
      </div>
    );
  }
  const teams = TEAMS.filter((team) => match.teams[team]).map((team) => ({
    name: team,
    team,
    scores: teamBoard(match.teams[team]),
    color: CC.white,
  }));
  const players = matchPlayers(match)
    .map((p) => ({
      name: p.name,
      job: p.job,
      team: p.team,
      scores: p,
      color: isLocal(match, p) ? CC.yellow : CC.white,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const rows: Row[] = [...teams, ...players];
  return (
    <div
      className="im-root p-2"
      style={{
        background: 'var(--im-window-bg)',
        border: '1px solid var(--im-border)',
        fontSize: 12,
        lineHeight: '16px',
      }}
    >
      <MatchHeader match={match} compact>
        <ImButton
          tip="Open the full match window (Timeline, Graphs, Actions)"
          onClick={onOpen}
        >
          <ExternalLink size={12} />
          Match Details
        </ImButton>
      </MatchHeader>
      {hasScores(match) ? (
        <table className="im-table w-full">
          <thead>
            <tr>
              {HEADERS.map((header, i) => (
                <th key={header} className={cellClass(i)}>
                  <Lines text={header} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.name}
                style={{
                  color: row.color,
                  background: withAlpha(
                    teamColor(match.localTeam, row.team),
                    row.job ? 0.3 : 0.6,
                  ),
                }}
              >
                {cellsOf(row).map((cell, i) => (
                  <td key={HEADERS[i]} className={cellClass(i)}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        'Post game statistics unavailable.'
      )}
    </div>
  );
};

export default MatchStats;
