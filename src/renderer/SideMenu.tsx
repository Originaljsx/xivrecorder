import { faGithub } from '@fortawesome/free-brands-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { t } from 'localisation/translations';
import {
  ArrowBigUpDash,
  Clapperboard,
  Cog,
  FileText,
  HardHat,
  MonitorCog,
  Play,
  Shield,
  Square,
  Swords,
  Trophy,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { VideoCategory } from 'types/VideoCategory';
import { Button, cn, ScrollArea, Separator, Tooltip } from './components/ui';
import { api } from './ipc';
import { categoryLabel } from './videos';
import StatusCard from './StatusCard';
import {
  categories,
  player,
  saveSettings,
  setApp,
  useApp,
  useSettings,
  type Page,
} from './store';

const { CrystallineConflict, Raids, Manual, Clips } = VideoCategory;

const CATEGORY_ICONS = {
  [CrystallineConflict]: <Swords />,
  [Raids]: <Shield />,
  [Manual]: <HardHat />,
  [Clips]: <Clapperboard />,
};

const openCategory = (category: VideoCategory) => {
  saveSettings({ selectedCategory: categories.indexOf(category) });
  player.seconds = 0;
  setApp({
    page: 'videos',
    category,
    tags: [],
    selected: [],
    multiPlayer: false,
    playing: false,
  });
};

const ManualRecordButton = () => {
  const { status } = useApp();
  const lastClick = useRef(0);
  const recording = status.kind === 'recording';
  const toggle = (event: MouseEvent) => {
    event.stopPropagation();
    // Ignores a double click.
    if (event.timeStamp - lastClick.current < 1000) return;
    lastClick.current = event.timeStamp;
    void api.toggleManualRecording();
  };
  return (
    <Tooltip
      content={t(
        recording
          ? 'StopManualRecordingTooltip'
          : 'StartManualRecordingTooltip',
      )}
    >
      <Button
        size="sm"
        variant="ghost"
        className="mx-2 p-1 h-6 w-6 hover:bg-secondary"
        onClick={toggle}
      >
        {recording ? (
          <Square size={14} fill="currentColor" />
        ) : (
          <Play size={14} fill="currentColor" />
        )}
      </Button>
    </Tooltip>
  );
};

type ItemProps = {
  active: boolean;
  icon: ReactNode;
  onClick: () => void;
  children: ReactNode;
};

const MenuItem = ({ active, icon, onClick, children }: ItemProps) => (
  <div
    className={cn(
      'w-full flex flex-row bg-transparent rounded-md px-4 py-1.5 items-center transition-all text-foreground font-semibold text-sm font-sans border-t border-t-transparent [text-shadow:_0px_1px_1px_rgba(0,0,0,66)]',
      active
        ? 'bg-card text-card-foreground border-t-[rgba(255,255,255,0.2)] shadow-[0_1px_2px_rgba(0,0,0,0.5)]'
        : 'hover:bg-card/60',
    )}
    onClick={onClick}
    role="button"
  >
    <div className="mr-4 w-6 h-6">{icon}</div>
    {children}
  </div>
);

const Menu = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="flex flex-col items-center gap-y-2 w-full">
    <small className="text-xs font-extrabold leading-none text-foreground pl-4 self-start font-sans mb-2">
      {title}
    </small>
    {children}
  </div>
);

const Categories = () => {
  const { page, category, videos, status } = useApp();
  const { hideEmptyCategories, manualRecord, recording } = useSettings();
  const canToggle =
    status.kind === 'ready' ||
    (status.kind === 'recording' && status.category === Manual);
  return (
    <Menu title={t('RecordingsHeading')}>
      {categories.map((c) => {
        const count = videos.filter((v) => v.category === c).length;
        const isManual = c === Manual && manualRecord && recording;
        if (hideEmptyCategories && videos.length > 0 && !count && !isManual) {
          return null;
        }
        return (
          <MenuItem
            key={c}
            active={page === 'videos' && category === c}
            icon={CATEGORY_ICONS[c]}
            onClick={() => openCategory(c)}
          >
            {categoryLabel(c)}
            {isManual && canToggle && <ManualRecordButton />}
            {count > 0 && (
              <div className="inline-flex items-center rounded-full border border-transparent bg-primary text-primary-foreground hover:bg-primary/80 px-2.5 py-0.5 text-xs font-semibold transition-colors [text-shadow:_none] ml-auto">
                {count <= 99999 ? count : '99999+'}
              </div>
            )}
          </MenuItem>
        );
      })}
    </Menu>
  );
};

const PageItem = ({
  target,
  icon,
  children,
}: {
  target: Page;
  icon: ReactNode;
  children: ReactNode;
}) => (
  <MenuItem
    active={useApp().page === target}
    icon={icon}
    onClick={() => setApp({ page: target })}
  >
    {children}
  </MenuItem>
);

const IconButton = ({
  tooltip,
  icon,
  onClick,
}: {
  tooltip: string;
  icon: ReactNode;
  onClick: () => void;
}) => (
  <Tooltip content={tooltip} side="top">
    <Button onClick={onClick} variant="ghost" size="icon">
      {icon}
    </Button>
  </Tooltip>
);

const SideMenu = () => {
  const { updateAvailable, videos } = useApp();
  const { recording } = useSettings();
  const [version, setVersion] = useState('');
  useEffect(() => {
    void api.getVersion().then((v) => setVersion(v.split('v')[1] ?? ''));
  }, []);
  return (
    <div className="flex flex-col h-full bg-background w-80 px-4 items-center pt-4 pb-2">
      <StatusCard />
      <Separator className="mb-4" />
      <ScrollArea className="w-full h-[calc(100%-80px)]">
        <PageItem target="ccStats" icon={<Trophy />}>
          CC Stats
        </PageItem>
        <Separator className="my-5" />
        {(recording || videos.length > 0) && (
          <>
            <Categories />
            <Separator className="my-5" />
          </>
        )}
        <Menu title={t('SettingsHeading')}>
          <PageItem target="settings" icon={<Cog />}>
            {t('GeneralButtonText')}
          </PageItem>
          {recording && (
            <PageItem target="scene" icon={<MonitorCog />}>
              {t('SceneButtonText')}
            </PageItem>
          )}
        </Menu>
      </ScrollArea>
      <div className="mt-auto w-full">
        <Separator className="mb-4" />
        <div className="flex items-center justify-center gap-x-4">
          {updateAvailable && (
            <IconButton
              tooltip={t('UpdateAvailableTooltip')}
              icon={<ArrowBigUpDash />}
              onClick={() => void api.installUpdate()}
            />
          )}
          <IconButton
            tooltip={t('LogsButtonLabel')}
            icon={<FileText size={20} />}
            onClick={() => void api.openAppLogs()}
          />
          <IconButton
            tooltip={t('GitHubButtonLabel')}
            icon={<FontAwesomeIcon icon={faGithub} size="lg" />}
            onClick={() => void api.openProjectPage()}
          />
        </div>
        <div className="w-full mt-1 text-foreground font-sans text-[11px] font-bold text-center opacity-75">
          {t('Version')} {version}
        </div>
      </div>
    </div>
  );
};

export default SideMenu;
