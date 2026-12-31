/** Starts and stops recordings of activities. */
import { getSetting } from '../config/settings';
import { VideoCategory } from '../types/VideoCategory';
import { sleep } from '../utils/async';
import {
  fileNameOf,
  metadataOf,
  type Activity,
  type Outcome,
} from './activity';
import { isGameRunning } from './game';
import * as recorder from './recorder';
import { setState, state } from './status';
import { SoundAlerts } from './types';
import { queueVideo } from './videoQueue';
import { reportError, send } from './window';

const SETTING_OF = {
  [VideoCategory.CrystallineConflict]: 'recordCrystallineConflict',
  [VideoCategory.Raids]: 'recordRaids',
  [VideoCategory.Manual]: 'manualRecord',
} as const;

/** False if it's turned off in the settings or OBS failed. */
export const startActivity = async (activity: Activity) => {
  if (!getSetting(SETTING_OF[activity.category])) {
    console.info('[Recording] Turned off in settings:', activity.category);
    return false;
  }
  console.info('[Recording] Start', activity.category);
  const sinceStart = (Date.now() - activity.start.getTime()) / 1000;
  setState({ activity });
  try {
    await recorder.startRecording(sinceStart + activity.lead);
    return true;
  } catch {
    setState({ activity: undefined });
    return false;
  }
};

export const endActivity = async (outcome: Outcome) => {
  const { activity } = state;
  if (!activity) return;
  console.info('[Recording] End', activity.category, outcome);

  // Cleared before waiting, since the next activity can start in the meantime.
  setState({ activity: undefined, overrunning: activity.overrun > 0 });
  if (activity.overrun > 0) await sleep(1000 * activity.overrun);
  setState({ overrunning: false });

  const stopped = recorder.stop();
  // Queued right away, in case another activity starts soon.
  if (isGameRunning()) void recorder.startBuffer();
  const source = await stopped.catch(() => null);
  const suffix = fileNameOf(activity);
  if (!source) {
    reportError(`No video file produced, discarding: ${suffix}`);
    return;
  }
  const metadata = metadataOf(activity, outcome);
  const { duration } = metadata;
  void queueVideo({
    source,
    suffix,
    offset: 0,
    duration,
    metadata,
    clip: false,
  });
};

/** Without the seconds after the end. */
export const forceEndActivity = async (
  outcome: Outcome = { end: new Date(), result: false },
) => {
  if (!state.activity) return;
  state.activity.overrun = 0;
  await endActivity(outcome);
};

/** Manual recordings only end by hand or when the game closes. */
export const isManual = () => state.activity?.category === VideoCategory.Manual;

const toggle = async (): Promise<SoundAlerts> => {
  if (isManual()) {
    await endActivity({ end: new Date(), result: true });
    return SoundAlerts.MANUAL_RECORDING_STOP;
  }
  // The stop of an overrunning recording would cut this one short.
  if (state.activity || state.overrunning) {
    return SoundAlerts.MANUAL_RECORDING_ERROR;
  }
  const started = await startActivity({
    category: VideoCategory.Manual,
    start: new Date(),
    overrun: 0,
    lead: 0,
    combatants: new Map(),
    deaths: [],
  });
  return started
    ? SoundAlerts.MANUAL_RECORDING_START
    : SoundAlerts.MANUAL_RECORDING_ERROR;
};

export const toggleManualRecording = async () => {
  if (!getSetting('manualRecord')) return;
  if (!isGameRunning() || !state.obsActive) {
    console.warn('[Recording] Not ready for a manual recording');
    return;
  }
  const alert = await toggle();
  console.info('[Recording] Manual recording:', alert);
  if (getSetting('manualRecordSoundAlert')) send('playAudio', alert);
};
