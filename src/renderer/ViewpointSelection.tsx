import { t } from 'localisation/translations';
import { Ban, X } from 'lucide-react';
import type { RawCombatant, RendererVideo } from 'main/types';
import { player, setApp, useApp } from './store';
import { isCC, jobColor, jobName, nameOf, viewpoints } from './videos';

const MAX_PLAYERS = 4;

type Props = { video: RendererVideo; playing: RendererVideo };

/** The players of a match. The ones with a recording can be clicked. */
const ViewpointSelection = ({ video, playing }: Props) => {
  const app = useApp();
  const { multiPlayer } = app;
  const selected = app.selected.length ? app.selected : [playing];
  const povs = viewpoints(video);
  const { player: own, combatants } = video;

  const choose = (pov: RendererVideo) => {
    const sameMatch = playing.uniqueHash === pov.uniqueHash;
    const isSelected = selected.some((v) => v.videoName === pov.videoName);
    if (!sameMatch) player.seconds = 0;
    let next = [pov];
    if (multiPlayer && sameMatch) {
      next = isSelected
        ? selected.filter((v) => v.videoName !== pov.videoName)
        : [...selected, pov];
      if (next.length === 0 || next.length > MAX_PLAYERS) return;
    }
    setApp({
      selected: next,
      multiPlayer: next.length > 1,
      playing: app.playing && sameMatch && !multiPlayer,
      preferredViewpoint: nameOf(pov),
    });
  };

  const combatant = (c: RawCombatant) => {
    const pov = povs.find((v) => nameOf(v) === c._name);
    const position = selected.findIndex((v) => nameOf(v) === c._name) + 1;
    return (
      <div
        className={`w-[100px] h-[50px] ${pov ? 'cursor-pointer' : ''} ${
          position ? 'border-2 border-[#bb4420] rounded-sm' : ''
        }`}
        key={c._name}
        onClick={() => pov && choose(pov)}
      >
        <div
          className="relative flex h-full w-full items-center justify-center rounded-sm border border-black font-sans font-bold text-black"
          style={{ background: pov ? jobColor(c) : 'gray' }}
        >
          <span className="absolute top-0.5 left-0.5 text-[8px]">
            {jobName(c)}
          </span>
          {multiPlayer && position > 0 && (
            <span className="absolute top-0.5 right-1 text-[10px]">
              {position}
            </span>
          )}
          <span className="text-[10px] truncate">{c._name}</span>
        </div>
      </div>
    );
  };

  if (combatants.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-2 text-foreground font-bold text-sm">
        <Ban size={35} className="mb-2" />
        {t('NoCombatants')}
      </div>
    );
  }

  if (isCC(video)) {
    const isFriendly = (c: RawCombatant) => c._teamId === own?._teamId;
    return (
      <div className="flex flex-col items-center">
        <div className="flex">
          {combatants.filter(isFriendly).map(combatant)}
        </div>
        <X />
        <div className="flex">
          {combatants.filter((c) => !isFriendly(c)).map(combatant)}
        </div>
      </div>
    );
  }

  const name = (c: RawCombatant) => c._name ?? '';
  return (
    <div className="grid grid-cols-5">
      {[...combatants]
        .sort((a, b) => name(a).localeCompare(name(b)))
        .map(combatant)}
    </div>
  );
};

export default ViewpointSelection;
