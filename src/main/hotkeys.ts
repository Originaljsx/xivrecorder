import { uIOhook, type UiohookEvent } from 'uiohook-napi';
import { getSettings } from '../config/settings';
import type { Hotkey } from './types';

const HELD = {
  alt: 'altKey',
  ctrl: 'ctrlKey',
  shift: 'shiftKey',
  win: 'metaKey',
} as const;

/** Other modifiers may be held too. */
export const hotkeyMatches = (
  event: UiohookEvent,
  hotkey: 'pushToTalk' | 'manualRecord',
  withModifiers = true,
) => {
  const s = getSettings();
  const [key, button, modifiers] =
    hotkey === 'pushToTalk'
      ? [s.pushToTalkKey, s.pushToTalkMouseButton, s.pushToTalkModifiers]
      : [s.manualRecordHotKey, 0, s.manualRecordHotKeyModifiers];
  const pressed =
    event.keycode !== undefined
      ? key > 0 && event.keycode === key
      : button > 0 && event.button === button;
  if (!pressed || !withModifiers) return pressed;
  return Object.entries(HELD).every(
    ([name, field]) => !modifiers.split(',').includes(name) || event[field],
  );
};

/** Set while the user chooses a hotkey, so it doesn't start a recording. */
let choosing = false;

export const isChoosingHotkey = () => choosing;

/** The next key released or mouse button pressed. */
export const getNextKeyPress = async (): Promise<Hotkey> => {
  choosing = true;
  const event = await new Promise<UiohookEvent>((resolve) => {
    const done = (e: UiohookEvent) => {
      uIOhook.off('keyup', done);
      // Not on release, which would be the click on the field.
      uIOhook.off('mousedown', done);
      resolve(e);
    };
    uIOhook.on('keyup', done);
    uIOhook.on('mousedown', done);
  });
  choosing = false;
  const modifiers = Object.entries(HELD).flatMap(([name, field]) =>
    event[field] ? name : [],
  );
  return {
    key: event.keycode ?? -1,
    mouseButton: event.button ?? -1,
    modifiers: modifiers.join(','),
  };
};
