import { t } from '../lang';
import type { Match, MatchPlayer } from '../types';
import type { ReactNode } from 'react';
import { Hover, JobIcon } from './imgui';
import {
  arenaName,
  isLocal,
  jobOrder,
  localDateTimeLong,
  matchDuration,
  NO_CRYSTAL,
  matchResult,
  percent,
  playerRankString,
  rankString,
  resultColor,
  teamColor,
  teamPlayers,
  TEAMS,
  timeSpan,
} from './match';
import { getSettings, useSettings } from './settings';

/** Mirrored on the left. */
const PlayerRow = ({
  match,
  player,
  isLeft,
  compact,
}: {
  match: Match;
  player: MatchPlayer;
  isLeft: boolean;
  compact: boolean;
}) => (
  <div
    className={`flex items-center gap-1.5 ${isLeft ? 'flex-row-reverse' : ''}`}
    style={{ height: compact ? 22 : 26 }}
  >
    <JobIcon job={player.job} size={compact ? 20 : 24} />
    <Hover
      tip={player.world}
      className="flex-1 truncate px-2"
      style={{
        color: isLocal(match, player)
          ? getSettings().colors.localPlayer
          : teamColor(match.localTeam, player.team),
        textAlign: isLeft ? 'right' : 'left',
      }}
    >
      {player.name}
    </Hover>
    <span
      style={{
        width: compact ? 65 : 75,
        textAlign: isLeft ? 'right' : 'left',
      }}
    >
      {playerRankString(player)}
    </span>
  </div>
);

export const sortedTeam = (match: Match, team: (typeof TEAMS)[number]) =>
  [...teamPlayers(match, team)].sort(
    (a, b) => jobOrder(a.job) - jobOrder(b.job),
  );

const Result = ({ match }: { match: Match }) => {
  const result = matchResult(match);
  const { localTeam, winner } = match;
  const text = result === 'OTHER' ? 'UNKNOWN' : result;
  const isSpectated = !localTeam && winner !== 'Unknown';
  const color = isSpectated ? teamColor(undefined, winner) : undefined;
  return (
    <span
      className="text-center"
      style={{ color: color ?? resultColor(match) }}
    >
      {isSpectated ? t('{0} WINS', t(winner)) : t(text)}
    </span>
  );
};

const MatchHeader = ({
  match,
  children,
  compact = false,
}: {
  match: Match;
  /** Buttons. */
  children: ReactNode;
  compact?: boolean;
}) => {
  const { showBackgroundImage, playerTeamLeft } = useSettings();
  const isSwapped = playerTeamLeft && match.localTeam === 'Umbra';
  const teams = isSwapped ? TEAMS.toReversed() : TEAMS;
  const { matchType = 'Unknown', rankBefore, rankAfter } = match;
  return (
    <>
      {showBackgroundImage && !compact && (
        <img
          className="absolute pointer-events-none opacity-10"
          style={{ top: 70, left: 'calc(50% - 121px)' }}
          src="logo.webp"
          alt=""
          width={243}
          height={275}
        />
      )}
      <div className="grid grid-cols-3 gap-y-1">
        <span>{arenaName(match.arena)}</span>
        <span className="inline-flex justify-center gap-2">{children}</span>
        <span className="text-right">{localDateTimeLong(match.dutyStart)}</span>
        <span>{t(matchType)}</span>
        <Result match={match} />
        <span className="text-right">{timeSpan(matchDuration(match))}</span>
      </div>
      <div className="grid grid-cols-2 gap-x-1 mt-1">
        {teams.map((team, i) => (
          <div key={team} className="min-w-0">
            <div className="text-center">{t(team)}</div>
            <div className="text-center mb-1">
              {percent(match.teams[team]?.progress, '%')}
            </div>
            {sortedTeam(match, team).map((player) => (
              <PlayerRow
                key={player.name}
                match={match}
                player={player}
                isLeft={i === 0}
                compact={compact}
              />
            ))}
          </div>
        ))}
      </div>
      {match.estimated && (
        <div className="im-disabled text-center mt-2">
          {t('Scores are added up from the log and can be slightly off.')}
          {match.teams.Astra?.progress === undefined && (
            <div>{t(NO_CRYSTAL)}</div>
          )}
        </div>
      )}
      <div className="my-4 whitespace-pre" style={{ minHeight: 18 }}>
        {(matchType === 'Ranked' || matchType === 'Unknown') &&
          rankBefore &&
          rankAfter &&
          `${rankString(rankBefore)} → ${rankString(rankAfter)}`}
      </div>
    </>
  );
};

export default MatchHeader;
