import { autoUpdater } from 'electron-updater';
import { send } from './window';

const HOUR_MS = 60 * 60_000;

export const installUpdate = () => autoUpdater.quitAndInstall();

/** Asks before updating. */
export const watchForUpdates = () => {
  autoUpdater.logger = console;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on('update-downloaded', () => send('updateAvailable'));
  const check = () =>
    autoUpdater
      .checkForUpdates()
      .catch((e: unknown) => console.warn('[Updates] Check failed', String(e)));
  void check();
  setInterval(check, HOUR_MS);
};
