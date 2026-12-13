import { CellContext } from '@tanstack/react-table';
import { RendererVideo } from 'main/types';
import {
  getVideoResultText,
  getResultColor,
  getFormattedDuration,
  dateToHumanReadable,
  stopPropagation,
  countUniqueViewpoints,
  getPlayerName,
  getPlayerJobId,
  getJobRoleColor,
  getJobAbbreviation,
  povNameSort,
} from 'renderer/rendererutils';
import { Box, Checkbox } from '@mui/material';
import { Language, Phrase } from 'localisation/phrases';
import { Button } from '../Button/Button';
import { Tooltip } from '../Tooltip/Tooltip';
import { getLocalePhrase } from 'localisation/translations';
import {
  BarChart3,
  LockKeyhole,
  LockOpen,
  MessageSquare,
  MessageSquareMore,
} from 'lucide-react';
import { Dispatch, SetStateAction } from 'react';
import TagDialog from 'renderer/TagDialog';

export const populateResultCell = (
  info: CellContext<RendererVideo, unknown>,
  language: Language,
) => {
  const video = info.getValue() as RendererVideo;
  const resultText = getVideoResultText(video, language);
  const resultColor = getResultColor(video);

  return (
    <span
      className="text-white font-sans font-semibold text-sm text-shadow-instance text-center"
      style={{ color: resultColor }}
    >
      {resultText}
    </span>
  );
};

export const populateDurationCell = (
  info: CellContext<RendererVideo, unknown>,
) => {
  const rawValue = info.getValue() as RendererVideo;
  return getFormattedDuration(rawValue);
};

export const populateEncounterNameCell = (
  info: CellContext<RendererVideo, unknown>,
) => {
  const encounter = info.getValue() as string;
  return <div className="truncate">{encounter}</div>;
};

export const populateMapCell = (info: CellContext<RendererVideo, unknown>) => {
  const map = info.getValue() as string;
  return <div className="truncate">{map}</div>;
};

export const populateDateCell = (info: CellContext<RendererVideo, unknown>) => {
  const date = info.getValue() as Date;
  return <div className="truncate">{dateToHumanReadable(date)}</div>;
};

/**
 * A button that opens the match's CC Stats details over the page. The click
 * is left to reach the row as well, so the row is selected and the details
 * window (which follows the selected recording) shows this match.
 */
export const populateMatchStatsCell = (
  info: CellContext<RendererVideo, unknown>,
  onOpen?: () => void,
) => {
  const video = info.getValue() as RendererVideo;
  if (!video.pvpStats || !onOpen) return null;
  return (
    <button
      type="button"
      title="Open CC Stats for this match"
      className="inline-flex items-center justify-center rounded p-1 text-foreground-lighter hover:bg-secondary hover:text-foreground"
      onClick={onOpen}
    >
      <BarChart3 size={18} />
    </button>
  );
};

export const populateActivityCell = (
  info: CellContext<RendererVideo, unknown>,
  language: Language,
) => {
  const video = info.getValue() as RendererVideo;
  let activity = getLocalePhrase(language, Phrase.Unknown);

  if (video.zoneName) {
    activity = video.zoneName;
  }

  return <div className="truncate">{activity}</div>;
};

export const populateDetailsCell = (
  ctx: CellContext<RendererVideo, unknown>,
  language: Language,
  setVideoState: Dispatch<SetStateAction<RendererVideo[]>>,
) => {
  const video = ctx.getValue() as RendererVideo;

  const renderProtectedIcon = () => {
    // If any videos in our selection are not protected, then the button's
    // action is to protect.
    const toProtect = [video, ...video.multiPov];
    const lock = !toProtect.every((v) => v.isProtected);

    const disabled = toProtect.length < 1;
    const icon = lock ? <LockOpen size={20} /> : <LockKeyhole size={20} />;

    const tooltip = lock
      ? getLocalePhrase(language, Phrase.StarSelected)
      : getLocalePhrase(language, Phrase.UnstarSelected);

    const toggleProtected = (e: React.MouseEvent<HTMLButtonElement>) => {
      stopPropagation(e);

      window.electron.ipcRenderer.sendMessage('videoButton', [
        'protect',
        lock,
        toProtect,
      ]);

      setVideoState((prev) => {
        const state = [...prev];

        state.forEach((rv) => {
          // A video is uniquely identified by its name.
          const match = toProtect.find((v) => v.videoName === rv.videoName);

          if (match) {
            rv.isProtected = lock;
          }
        });

        return state;
      });
    };

    return (
      <Tooltip content={tooltip}>
        <div>
          <Button
            variant="ghost"
            size="xs"
            onClick={toggleProtected}
            disabled={disabled}
          >
            {icon}
          </Button>
        </div>
      </Tooltip>
    );
  };

  const renderTagIcon = () => {
    const toTag = [video, ...video.multiPov];

    let tag = '';
    let icon = <MessageSquare size={18} />;
    let tooltip = getLocalePhrase(language, Phrase.TagButtonTooltip);

    const foundTag = toTag.map((v) => v.tag).find((t) => t);

    if (foundTag) {
      tag = foundTag;
      icon = <MessageSquareMore size={18} />;

      if (tag.length > 50) {
        tooltip = `${tag.slice(0, 50)}...`;
      } else {
        tooltip = tag;
      }
    }

    return (
      <Tooltip content={tooltip}>
        <div onClick={(e) => e.stopPropagation()}>
          <TagDialog
            initialTag={tag}
            videos={toTag}
            setVideoState={setVideoState}
            language={language}
          >
            <Button variant="ghost" size="xs">
              {icon}
            </Button>
          </TagDialog>
        </div>
      </Tooltip>
    );
  };

  return (
    <Box className="inline-flex">
      {renderProtectedIcon()}
      {renderTagIcon()}
    </Box>
  );
};

export const populateViewpointCell = (
  info: CellContext<RendererVideo, unknown>,
) => {
  const video = info.getValue() as RendererVideo;
  const count = countUniqueViewpoints(video);

  // Prioritize the any videos with a disk copy as that's likely to be the
  // local users viewpoint so most relevant to them.
  const povs = [video, ...video.multiPov].sort(povNameSort);
  const first = povs[0];

  const { player } = first;

  if (!player || !player._name) {
    // We don't have enough to render a name so
    // just return the viewpoint count.
    return <div>{count}</div>;
  }

  const playerName = getPlayerName(first);
  const playerJobId = getPlayerJobId(first);
  const jobColor = getJobRoleColor(playerJobId);
  const jobAbbr = getJobAbbreviation(playerJobId);

  const renderJobAndName = () => {
    return (
      <>
        {jobAbbr && (
          <span
            className="font-sans font-bold text-xs mx-1"
            style={{ color: jobColor }}
          >
            [{jobAbbr}]
          </span>
        )}
        <div
          className="font-sans font-semibold text-md text-shadow-instance mx-1"
          style={{ color: jobColor }}
        >
          {playerName}
        </div>
      </>
    );
  };

  const renderRemainingCount = () => {
    if (count > 1) return <div>{`+${count - 1}`}</div>;
    return <></>;
  };

  return (
    <div className="flex truncate">
      {renderJobAndName()}
      {renderRemainingCount()}
    </div>
  );
};

export const populateSelectCell = (
  ctx: CellContext<RendererVideo, unknown>,
) => {
  const { row } = ctx;
  return (
    <Checkbox
      checked={row.getIsSelected()}
      onClick={row.getToggleSelectedHandler()}
      onDoubleClick={stopPropagation}
      sx={{
        color: 'gray',
        '&.Mui-checked': {
          color: 'gray',
        },
        '&:hover': {
          backgroundColor: 'rgba(128, 128, 128, 0.05)',
        },
      }}
    />
  );
};
