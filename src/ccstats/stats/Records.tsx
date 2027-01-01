import { t } from '../lang';
import { faMagnifyingGlass } from '@fortawesome/free-solid-svg-icons/faMagnifyingGlass';
import FaIcon from './FaIcon';
import type { Match } from '../types';
import { useMemo } from 'react';
import { computeRecords } from './compute';
import { HelpMarker, ImButton, Separator } from './imgui';
import {
  arenaName,
  jobColor,
  localDateTime,
  localPlayer,
  resultColor,
  resultText,
} from './match';
import { getSettings } from './settings';

const Records = ({
  matches,
  onOpen,
}: {
  matches: Match[];
  onOpen: (match: Match) => void;
}) => {
  const records = useMemo(() => computeRecords(matches), [matches]);
  return (
    <div className="overflow-auto flex-1 min-h-0">
      <HelpMarker text="Records marked with an asterisk (*) not all matches are eligible for." />
      <Separator />
      {records.map(({ match, items }) => {
        const job = localPlayer(match)?.job;
        return (
          <div key={match.id}>
            {items.map(({ label, text }, i) => (
              <div
                key={label}
                className="flex items-center"
                style={{ height: 24 }}
              >
                <span
                  className="whitespace-nowrap"
                  style={{ width: 193, color: getSettings().colors.header }}
                >
                  {t(label)}:
                </span>
                <span className="im-num pr-2" style={{ width: 88 }}>
                  {text}
                </span>
                {i === items.length - 1 && (
                  <ImButton icon onClick={() => onOpen(match)}>
                    <FaIcon icon={faMagnifyingGlass.icon} size={12} />
                  </ImButton>
                )}
              </div>
            ))}
            <div className="flex">
              <span style={{ width: 118 }}>
                {localDateTime(match.dutyStart)}
              </span>
              <span style={{ width: 163 }}>{arenaName(match.arena)}</span>
              {match.localTeam ? (
                <>
                  <span
                    className="text-center"
                    style={{ width: 48, color: jobColor(job) }}
                  >
                    {job}
                  </span>
                  <span
                    className="text-center"
                    style={{ width: 48, color: resultColor(match) }}
                  >
                    {resultText(match)}
                  </span>
                </>
              ) : (
                t('Spectated')
              )}
            </div>
            <Separator />
          </div>
        );
      })}
    </div>
  );
};

export default Records;
