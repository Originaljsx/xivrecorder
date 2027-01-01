import { t } from 'localisation/translations';
import { RefreshCcw } from 'lucide-react';
import { useEffect } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import icon from '../../assets/icon.png';
import './App.css';
import CategoryPage from './CategoryPage';
import { startReader } from 'ccstats/reader';
import CCStatsPage from 'ccstats/stats/StatsPage';
import { Button, TooltipProvider } from './components/ui';
import { api, useEvent } from './ipc';
import SceneEditor from './SceneEditor';
import SettingsPage from './SettingsPage';
import SideMenu from './SideMenu';
import { playSound } from './sounds';
import { getApp, loadSettings, setApp, useApp, useSettings } from './store';
import { showToast, ToastClose, Toasts } from './toasts';

const PAGES = {
  videos: <CategoryPage />,
  ccStats: <CCStatsPage />,
  settings: <SettingsPage />,
  scene: <SceneEditor />,
};

const offerUpdate = () => {
  if (getApp().updateAvailable) return;
  setApp({ updateAvailable: true });
  showToast({
    title: t('UpdateAvailableTitle'),
    description: t('UpdateAvailableText'),
    duration: 60_000,
    action: (
      <div className="flex gap-2">
        <ToastClose asChild>
          <Button onClick={() => void api.installUpdate()}>
            {t('UpdateAvailableInstallButtonText')}
          </Button>
        </ToastClose>
        <ToastClose asChild>
          <Button variant="secondary">
            {t('UpdateAvailableRemindButtonText')}
          </Button>
        </ToastClose>
      </div>
    ),
  });
};

const DAY_MS = 24 * 60 * 60_000;

const useMainEvents = () => {
  useEvent('settings', loadSettings);
  useEvent('status', (status) => setApp({ status }));
  useEvent('micStatus', (micStatus) => setApp({ micStatus }));
  useEvent('saving', (saving) => setApp({ saving }));
  useEvent('diskStatus', (diskStatus) => setApp({ diskStatus }));
  useEvent('videos', (videos) => setApp({ videos }));
  useEvent('errorReport', (report) => {
    setApp({ errorReports: [...getApp().errorReports, report] });
    setTimeout(
      () =>
        setApp({
          errorReports: getApp().errorReports.filter((r) => r !== report),
        }),
      DAY_MS,
    );
  });
  useEvent('updateAvailable', offerUpdate);
  useEvent('playAudio', playSound);
};

const TITLE_BUTTON =
  'w-8 h-8 bg-transparent border-0 text-white text-base outline-none';

const TitleBar = () => (
  <div
    id="title-bar"
    className="w-full h-[32px] bg-background flex items-center justify-center px-2 pr-0 absolute top-0 left-0"
  >
    <img src={icon} className="w-5 h-5 mr-2" />
    <div className="text-popover-foreground font-semibold text-sm font-sans">
      XIV Recorder
    </div>
    <div id="title-bar-btns" className="ml-auto absolute right-0 top-0">
      <button
        className={`${TITLE_BUTTON} hover:bg-foreground`}
        onClick={() => void api.minimize()}
      >
        🗕
      </button>
      <button
        className={`${TITLE_BUTTON} hover:bg-foreground`}
        onClick={() => void api.toggleMaximize()}
      >
        🗗
      </button>
      <button
        className={`${TITLE_BUTTON} hover:bg-destructive`}
        onClick={() => void api.quit()}
      >
        ✖
      </button>
    </div>
  </div>
);

const ErrorPage = () => (
  <div className="flex flex-col items-center justify-center h-screen bg-background">
    <h1 className="text-2xl font-bold text-secondary-foreground">
      It&apos;s a wipe, blame the <s>healer</s> programmer.
    </h1>
    <h2 className="text-md font-semibold text-foreground">
      You hit a bug in the code. Please try refreshing.
    </h2>
    <Button className="m-2" onClick={() => window.location.reload()}>
      <RefreshCcw />
    </Button>
  </div>
);

const Window = () => {
  useMainEvents();
  const { page } = useApp();
  const { language } = useSettings();
  useEffect(() => void startReader(), []);
  return (
    <div className="flex flex-col w-full h-full">
      <Toasts />
      <TitleBar />
      <div
        // Draws everything again in the new language.
        key={language}
        className="flex flex-row items-center h-full w-full font-sans"
      >
        <SideMenu />
        {PAGES[page]}
      </div>
    </div>
  );
};

const App = () => (
  <ErrorBoundary fallbackRender={ErrorPage}>
    <TooltipProvider>
      <Window />
    </TooltipProvider>
  </ErrorBoundary>
);

export default App;
