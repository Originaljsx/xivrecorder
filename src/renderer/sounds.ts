import { SoundAlerts } from 'main/types';
import error from '../../assets/sounds/manual-recording-error.mp3';
import start from '../../assets/sounds/manual-recording-start.mp3';
import stop from '../../assets/sounds/manual-recording-stop.mp3';

const FILES = {
  [SoundAlerts.MANUAL_RECORDING_START]: start,
  [SoundAlerts.MANUAL_RECORDING_STOP]: stop,
  [SoundAlerts.MANUAL_RECORDING_ERROR]: error,
};

export const playSound = (sound: SoundAlerts) =>
  void new Audio(FILES[sound]).play();
