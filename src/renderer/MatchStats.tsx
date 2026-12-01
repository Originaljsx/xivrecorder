/**
 * Side-drawer scoreboard for a Crystalline Conflict recording, drawn like
 * the top of PvpStats' match window (header, roster, scoreboard). The full
 * window (Timeline / Graphs / Actions) opens from the "Match Details" button.
 */
import React from 'react';
import { ExternalLink } from 'lucide-react';
import { PvpStatsPlayer, RendererVideo } from 'main/types';
import {
  CC,
  TeamName,
  playerAlias,
  teamColor,
  timeSpan,
  withAlpha,
} from './components/PvpStats/ccData';
import { teamBoard } from './components/PvpStats/ccStats';
import { ImButton } from './components/PvpStats/imgui';
import { CCMatchHeader } from './components/PvpStats/CCMatchDetail';

interface IProps {
  video: RendererVideo;
  onOpenFullModal?: () => void;
  onSeekToEpoch?: (epochMs: number) => void;
}

const TEAMS: TeamName[] = ['Astra', 'Umbra'];

const MatchStats = ({ video, onOpenFullModal }: IProps) => {
  const match = video.pvpStats;

  if (!match) {
    return (
      <div className="im-root" style={{ padding: '6px 10px' }}>
        <span className="im-disabled">
          No PvpStats data linked for this match.
          {video.resultSource ? ` Result source: ${video.resultSource}.` : ''}
        </span>
      </div>
    );
  }

  const local = match.localTeam;
  const hasStats = TEAMS.some((t) =>
    (match.teams[t]?.players ?? []).some((p) => p.kills !== undefined),
  );

  const cells = (
    b: {
      kills?: number;
      deaths?: number;
      assists?: number;
      damageDealt?: number;
      damageTaken?: number;
      hpRestored?: number;
      timeOnCrystal?: number;
    },
    color: string,
  ) => (
    <>
      <td className="im-num" style={{ color }}>
        {b.kills ?? ''}
      </td>
      <td className="im-num" style={{ color }}>
        {b.deaths ?? ''}
      </td>
      <td className="im-num" style={{ color }}>
        {b.assists ?? ''}
      </td>
      <td className="im-num" style={{ color }}>
        {b.damageDealt ?? ''}
      </td>
      <td className="im-num" style={{ color }}>
        {b.damageTaken ?? ''}
      </td>
      <td className="im-num" style={{ color }}>
        {b.hpRestored ?? ''}
      </td>
      <td className="im-num" style={{ color }}>
        {timeSpan(b.timeOnCrystal)}
      </td>
    </>
  );

  const playerRow = (p: PvpStatsPlayer, t: TeamName) => {
    const isLocal = playerAlias(p) === match.localPlayer;
    const text = isLocal ? CC.localPlayer : CC.white;
    return (
      <tr
        key={playerAlias(p)}
        style={{
          background: withAlpha(teamColor(local, t), CC.playerRowAlpha),
        }}
      >
        <td
          style={{
            color: text,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: 130,
          }}
        >
          {p.name}
        </td>
        <td style={{ color: text, textAlign: 'center' }}>{p.job}</td>
        {cells(p, text)}
      </tr>
    );
  };

  return (
    <div
      className="im-root"
      style={{
        background: 'var(--im-window-bg)',
        border: '1px solid var(--im-border)',
        padding: 8,
        fontSize: 12,
        lineHeight: '16px',
      }}
    >
      <CCMatchHeader
        match={match}
        compact
        buttons={
          onOpenFullModal ? (
            <ImButton
              tip="Open the full match window (Timeline, Graphs, Actions)"
              onClick={onOpenFullModal}
            >
              <ExternalLink size={12} />
              Match Details
            </ImButton>
          ) : null
        }
      />

      {!hasStats ? (
        <div>Post game statistics unavailable.</div>
      ) : (
        <>
          <table className="im-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Name</th>
                <th style={{ textAlign: 'center' }}>Job</th>
                {[
                  'Kills',
                  'Deaths',
                  'Assists',
                  'Damage\nDealt',
                  'Damage\nTaken',
                  'HP\nRestored',
                  'Time on\nCrystal',
                ].map((h) => (
                  <th key={h} style={{ textAlign: 'right' }}>
                    {h.split('\n').map((l) => (
                      <div key={l}>{l}</div>
                    ))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {TEAMS.filter((t) => match.teams[t]).map((t) => (
                <tr
                  key={t}
                  style={{
                    background: withAlpha(teamColor(local, t), CC.teamRowAlpha),
                  }}
                >
                  <td>{t}</td>
                  <td />
                  {cells(teamBoard(match.teams[t]), CC.white)}
                </tr>
              ))}
              {TEAMS.flatMap((t) =>
                (match.teams[t]?.players ?? []).map((p) => ({ p, t })),
              )
                .sort((a, b) => a.p.name.localeCompare(b.p.name))
                .map(({ p, t }) => playerRow(p, t))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
};

export default MatchStats;
