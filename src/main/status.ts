import { getSetting } from '../config/settings';
import type { Activity } from './activity';
import type { MicStatus, RecorderStatus } from './types';
import { redrawPreview, send } from './window';

export const state = {
  reconfiguring: false,
  /** Why the settings can't be used, if they can't. */
  configError: undefined as string | undefined,
  activity: undefined as Activity | undefined,
  /** An activity ended, and the last seconds are still being recorded. */
  overrunning: false,
  /** OBS is running, for the buffer or a recording. */
  obsActive: false,
  mic: 'none' as MicStatus,
};

const getStatus = (): RecorderStatus => {
  const { activity, configError } = state;
  if (!getSetting('recording')) return { kind: 'off' };
  if (state.reconfiguring) return { kind: 'reconfiguring' };
  if (configError !== undefined) return { kind: 'invalid', error: configError };
  if (state.overrunning) return { kind: 'overrunning' };
  if (activity) {
    const { start, category } = activity;
    return { kind: 'recording', start: start.getTime(), category };
  }
  return { kind: state.obsActive ? 'ready' : 'waiting' };
};

export const refreshStatus = () => {
  send('status', getStatus());
  send('micStatus', state.mic);
  redrawPreview();
};

export const setState = (change: Partial<typeof state>) => {
  Object.assign(state, change);
  refreshStatus();
};
