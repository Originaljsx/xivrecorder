import type { PvpStatsMatch, PvpStatsPlayer } from 'main/types';
import type { ReactNode } from 'react';
import { Hover, JobIcon } from './imgui';
import {
  arenaName,
  CC,
  isLocal,
  jobOrder,
  localDateTimeLong,
  matchDuration,
  matchResult,
  playerRankString,
  rankString,
  resultColor,
  teamColor,
  teamPlayers,
  TEAMS,
  timeSpan,
} from './match';

/** Mirrored for Umbra. */
const PlayerRow = ({
  match,
  player,
  compact,
}: {
  match: PvpStatsMatch;
  player: PvpStatsPlayer;
  compact: boolean;
}) => (
  <div
    className={`flex items-center gap-1.5 ${player.team === 'Astra' ? 'flex-row-reverse' : ''}`}
    style={{ height: compact ? 22 : 26 }}
  >
    <JobIcon job={player.job} size={compact ? 20 : 24} />
    <Hover
      tip={player.world}
      className="flex-1 truncate px-2"
      style={{
        color: isLocal(match, player)
          ? CC.yellow
          : teamColor(match.localTeam, player.team),
        textAlign: player.team === 'Astra' ? 'right' : 'left',
      }}
    >
      {player.name}
    </Hover>
    <span
      style={{
        width: compact ? 70 : 90,
        textAlign: player.team === 'Astra' ? 'right' : 'left',
      }}
    >
      {playerRankString(player)}
    </span>
  </div>
);

export const sortedTeam = (
  match: PvpStatsMatch,
  team: (typeof TEAMS)[number],
) =>
  [...teamPlayers(match, team)].sort(
    (a, b) => jobOrder(a.job) - jobOrder(b.job),
  );

const MatchHeader = ({
  match,
  children,
  compact = false,
}: {
  match: PvpStatsMatch;
  /** Buttons. */
  children: ReactNode;
  compact?: boolean;
}) => {
  const result = matchResult(match);
  const { matchType = 'Unknown', rankBefore, rankAfter } = match;
  return (
    <>
      <div className="grid grid-cols-3 gap-y-1">
        <span>{arenaName(match.arena)}</span>
        <span className="inline-flex justify-center gap-1">{children}</span>
        <span className="text-right">{localDateTimeLong(match.dutyStart)}</span>
        <span>{matchType}</span>
        <span className="text-center" style={{ color: resultColor(match) }}>
          {result === 'OTHER' ? 'UNKNOWN' : result}
        </span>
        <span className="text-right">{timeSpan(matchDuration(match))}</span>
      </div>
      <div className="grid grid-cols-2 gap-x-1 mt-1">
        {TEAMS.map((team) => (
          <div key={team} className="min-w-0">
            <div className="text-center">{team}</div>
            <div className="text-center mb-1">
              {(match.teams[team]?.progress ?? 0).toFixed(1)}%
            </div>
            {sortedTeam(match, team).map((player) => (
              <PlayerRow
                key={player.name}
                match={match}
                player={player}
                compact={compact}
              />
            ))}
          </div>
        ))}
      </div>
      <div className={compact ? 'my-2' : 'my-4'}>
        {(matchType === 'Ranked' || matchType === 'Unknown') &&
          rankBefore &&
          rankAfter &&
          `${rankString(rankBefore)} → ${rankString(rankAfter)}`}
      </div>
    </>
  );
};

export default MatchHeader;
