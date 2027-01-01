/** The plugin's settings tab for the website, and its question. */
import { useEffect, useState } from 'react';
import { api } from '../api';
import { lang, t } from '../lang';
import FloatingWindow from '../stats/FloatingWindow';
import {
  HelpMarker,
  ImButton,
  ImCheckbox,
  ImInput,
  Separator,
} from '../stats/imgui';
import { aliasOf } from '../stats/match';
import { useSettings } from '../stats/settings';
import { useWebsite, website, type Character } from './service';

const WHAT_IS_SENT =
  'Uploads the scoreboard, advanced stats, 2D replay, timeline, graphs, actions and your rank for ranked Crystalline Conflict matches from Season 12 on.\n\n' +
  "All ten players' character names are public on the website.\n\n" +
  'Chat, account IDs and other game modes are never uploaded.';

const LODESTONE = `https://${lang === 'ja' ? 'jp' : 'na'}.finalfantasyxiv.com/lodestone`;

const Step = ({ children }: { children: string }) => (
  <div style={{ color: useSettings().colors.header }}>{t(children)}</div>
);

const ProfileLink = () => {
  const { link, isBusy } = useWebsite();
  if (!link)
    return (
      <div className="flex items-center gap-2">
        <span className="im-disabled">
          {t(isBusy ? 'Getting your link...' : 'No link yet.')}
        </span>
        {!isBusy && <ImButton onClick={website.refresh}>Try again</ImButton>}
      </div>
    );
  return (
    <div className="flex items-center gap-2">
      <ImInput value={link} onChange={() => undefined} width={330} />
      <ImButton onClick={() => void navigator.clipboard.writeText(link)}>
        Copy
      </ImButton>
      <ImButton
        onClick={() => api.openLink(`${LODESTONE}/my/setting/profile/`)}
      >
        Open Lodestone
      </ImButton>
    </div>
  );
};

const CharacterRow = ({ character }: { character: Character }) => {
  const { link, isBusy, notFound } = useWebsite();
  const { win } = useSettings().colors;
  const [page, setPage] = useState('');
  const { page: known } = character;
  const canCheck = !isBusy && link !== undefined;
  return (
    <>
      <div className="flex items-center gap-2">
        {known ? (
          <ImButton onClick={() => api.openLink(known)}>View</ImButton>
        ) : (
          <ImButton
            disabled={!canCheck}
            onClick={() => website.check(character)}
          >
            Check
          </ImButton>
        )}
        {character.name} ({character.world})
        {known && <span style={{ color: win }}>{t('Verified')}</span>}
      </div>
      {!known && notFound === aliasOf(character) && (
        <>
          <div>
            {t(
              "Hidden from the Lodestone search? Paste the link to this character's Lodestone page. The profile only has to be public until it's verified.",
            )}
          </div>
          <div className="flex items-center gap-2">
            <ImInput
              value={page}
              onChange={setPage}
              hint={`${LODESTONE}/character/...`}
              width={330}
            />
            <ImButton
              disabled={!canCheck || !page.trim()}
              onClick={() => website.check(character, page.trim())}
            >
              Check link
            </ImButton>
          </div>
        </>
      )}
    </>
  );
};

const Sharing = () => {
  const { sharing, characters, unsent, isBusy } = useWebsite();
  return (
    <>
      <div>
        <ImCheckbox
          checked={sharing.details ?? false}
          onChange={website.setDetails}
          label="Include advanced stats and 2D replays"
          help="Without these, matches only show the default scoreboard. Turning this on uploads your matches again to add them."
        />
      </div>
      {sharing.details && (
        <div>
          <ImCheckbox
            checked={sharing.timeline ?? false}
            onChange={website.setTimeline}
            label="Include timeline, graphs and actions"
            help="The same as those tabs in the match details. Turning this on uploads your matches again to add them."
          />
        </div>
      )}
      <Separator />
      <Step>2. Put this link in your Lodestone profile</Step>
      <div>
        {t(
          'Paste it into your character profile text. This proves the character is yours, and nothing is uploaded until you do. The same link works for all your characters.',
        )}
      </div>
      <ProfileLink />
      <Separator />
      <Step>3. Check</Step>
      <div>
        {t(
          "Save your profile, then press Check. Ranked matches you played with ccstats open will upload and your credit will show on the website. Your characters aren't linked to each other publicly.",
        )}
      </div>
      {characters.map((character) => (
        <CharacterRow key={aliasOf(character)} character={character} />
      ))}
      {!characters.length && (
        <div className="im-disabled">
          {t('Your characters show here once you played a match.')}
        </div>
      )}
      {unsent > 0 && (
        <div className="flex items-center gap-2">
          {t('Matches not uploaded: {0}.', unsent)}
          <ImButton disabled={isBusy} onClick={website.sendPast}>
            Upload now
          </ImButton>
        </div>
      )}
    </>
  );
};

const useCtrl = () => {
  const [isHeld, setIsHeld] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => setIsHeld(e.ctrlKey);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, []);
  return isHeld;
};

export const WebsiteSettings = () => {
  const { sharing, status, isBusy } = useWebsite();
  const isCtrlHeld = useCtrl();
  useEffect(website.refresh, []);
  return (
    <>
      <Step>1. Share</Step>
      <div>
        <ImCheckbox
          checked={sharing.matches ?? false}
          onChange={website.setSharing}
          label="Share my ranked Crystalline Conflict matches"
          help={WHAT_IS_SENT}
        />
      </div>
      {sharing.matches && <Sharing />}
      {status && (
        <>
          <Separator />
          <div>{status}</div>
        </>
      )}
      <Separator />
      <div>
        <ImButton
          disabled={isBusy || !sharing.token || !isCtrlHeld}
          onClick={website.deleteData}
        >
          Delete my data
        </ImButton>{' '}
        <HelpMarker text="Hold Ctrl to click. Turns off sharing and deletes your uploads from the website. Matches someone else also uploaded stay up, with your name in them. Your local match history isn't affected." />
      </div>
    </>
  );
};

/** Asked once. Closing it without an answer asks again the next time. */
export const ShareQuestion = ({ onShare }: { onShare: () => void }) => {
  const { sharing } = useWebsite();
  const [isClosed, setIsClosed] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  if (isClosed || sharing.matches !== undefined) return null;
  const paragraph = (text: string) => (
    <div style={{ whiteSpace: 'pre-line' }}>{t(text)}</div>
  );
  return (
    <FloatingWindow
      title={t('Share your ranked matches?')}
      size={{ width: 440, height: 400 }}
      minSize={{ width: 420, height: 300 }}
      layer={20}
      isOnTop
      onFocus={() => undefined}
      onClose={() => setIsClosed(true)}
      onResize={() => undefined}
      collapsed={isCollapsed}
      onCollapse={setIsCollapsed}
    >
      <div className="flex flex-col gap-3 overflow-auto">
        {paragraph(
          'Upload your ranked matches to ccstats.vercel.app? It has standings, player profiles and match history.',
        )}
        {paragraph(WHAT_IS_SENT)}
        {paragraph(
          "To verify your character, you'll get a link to put in your Lodestone profile. Matches you already played with ccstats open upload after that. You can turn this off or delete your data in Settings > Website.",
        )}
        <div className="flex gap-2">
          <ImButton
            onClick={() => {
              website.setSharing(true);
              onShare();
            }}
          >
            Share
          </ImButton>
          <ImButton onClick={() => website.setSharing(false)}>
            Don't share
          </ImButton>
        </div>
      </div>
    </FloatingWindow>
  );
};
