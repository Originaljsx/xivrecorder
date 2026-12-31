import { t } from 'localisation/translations';
import type { RendererVideo } from 'main/types';
import { useState, type ReactNode } from 'react';
import { Button, Dialog, DialogClose, Input } from './components/ui';
import { deleteVideos, tagVideos } from './store';

const Cancel = () => (
  <DialogClose asChild>
    <Button variant="ghost">{t('CancelTooltip')}</Button>
  </DialogClose>
);

type Props = { videos: RendererVideo[]; children: ReactNode };

export const TagDialog = ({ videos, children }: Props) => {
  const current = videos.find((v) => v.tag)?.tag ?? '';
  const [tag, setTag] = useState(current);
  return (
    <Dialog
      title={t('AddADescription')}
      description={t('TagDialogText')}
      trigger={children}
      buttons={
        <>
          <Cancel />
          <DialogClose asChild>
            <Button onClick={() => tagVideos(videos, '')} variant="ghost">
              {t('Clear')}
            </Button>
          </DialogClose>
          <DialogClose asChild>
            <Button onClick={() => tagVideos(videos, tag)} type="submit">
              {t('Save')}
            </Button>
          </DialogClose>
        </>
      }
    >
      <Input
        autoFocus
        name="newTag"
        defaultValue={current}
        spellCheck={false}
        // The letters are shortcuts of the player.
        onKeyDown={(e) => e.stopPropagation()}
        onChange={(e) => setTag(e.target.value)}
      />
    </Dialog>
  );
};

/** Length of the date at the start of a file name. */
const DATE_LENGTH = 22;

export const DeleteDialog = ({
  videos,
  rows,
  children,
}: Props & { rows: number }) => {
  const [kept, setKept] = useState<string[]>([]);
  const deleted = videos.filter((v) => !kept.includes(v.videoName));
  const toggle = (name: string) =>
    setKept(
      kept.includes(name) ? kept.filter((k) => k !== name) : [...kept, name],
    );
  return (
    <Dialog
      title={t('AreYouSure')}
      trigger={children}
      buttons={
        <>
          <Cancel />
          <DialogClose asChild>
            <Button
              variant="destructive"
              type="submit"
              onClick={() => deleteVideos(deleted)}
              disabled={deleted.length === 0}
            >
              {t('DeleteButtonTooltip')}
            </Button>
          </DialogClose>
        </>
      }
    >
      {rows === 1 &&
        videos.map(({ videoName }) => (
          <label key={videoName} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="cursor-pointer accent-[#bb4420]"
              checked={!kept.includes(videoName)}
              onChange={() => toggle(videoName)}
            />
            {videoName.slice(DATE_LENGTH)}
          </label>
        ))}
      <div className="text-sm">
        {`${t('ThisWillPermanentlyDelete')} ${deleted.length} ${t('Recordings')} ${t('From')} ${rows} ${t('Rows')}.`}
      </div>
    </Dialog>
  );
};
