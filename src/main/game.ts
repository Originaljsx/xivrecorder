/** Checks if the game is running. */
import { exec } from 'child_process';
import { ffxivExecutable } from './constants';

const INTERVAL_MS = 5000;

let running = false;
let timer: NodeJS.Timeout | undefined;

export const isGameRunning = () => running;

export const stopGameWatch = () => {
  clearInterval(timer);
  running = false;
};

export const startGameWatch = (onChange: (running: boolean) => void) => {
  stopGameWatch();
  const check = () =>
    exec(
      `tasklist /FI "IMAGENAME eq ${ffxivExecutable}" /NH`,
      (error, stdout) => {
        if (error) {
          console.warn('[Game] tasklist failed:', error.message);
          return;
        }
        const found = stdout.toLowerCase().includes(ffxivExecutable);
        if (running === found) return;
        running = found;
        console.info('[Game] Running:', running);
        onChange(running);
      },
    );
  check();
  timer = setInterval(check, INTERVAL_MS);
};
