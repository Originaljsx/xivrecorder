import type { Settings } from 'config/settings';
import { t } from 'localisation/translations';
import { Info } from 'lucide-react';
import type { Hotkey } from 'main/types';
import { useState, type ReactNode } from 'react';
import { UiohookKeyMap } from 'types/KeyTypesUIOHook';
import { api } from '../ipc';
import { saveSettings, useSettings } from '../store';
import { Input, Label, Switch, Tooltip } from './ui';

type FieldProps = {
  label: string;
  /** Behind an icon next to the label. */
  info?: string;
  infoSide?: 'top' | 'right';
  className?: string;
  labelClass?: string;
};

export const Field = ({
  label,
  info,
  infoSide = 'right',
  className = 'flex flex-col',
  labelClass = 'flex items-center',
  children,
}: FieldProps & { children: ReactNode }) => (
  <div className={className}>
    <Label className={labelClass}>
      {label}
      {info && (
        <Tooltip content={info} side={infoSide}>
          <Info size={20} className="inline-flex ml-2" />
        </Tooltip>
      )}
    </Label>
    {children}
  </div>
);

/** Settings with values of type `T`. */
type SettingOf<T> = {
  [K in keyof Settings]: Settings[K] extends T ? K : never;
}[keyof Settings];

export const SwitchSetting = ({
  setting,
  onChange = (checked) => saveSettings({ [setting]: checked }),
  ...field
}: FieldProps & {
  setting: SettingOf<boolean>;
  onChange?: (checked: boolean) => void;
}) => (
  <Field {...field}>
    <div className="flex h-10 items-center">
      <Switch
        name={setting}
        checked={useSettings()[setting]}
        onCheckedChange={onChange}
      />
    </div>
  </Field>
);

type PathSetting =
  | 'storagePath'
  | 'bufferStoragePath'
  | 'iinactLogPath'
  | 'chatOverlayOwnImagePath';

export const PathSetting = ({
  setting,
  choose = api.chooseFolder,
  missing,
  ...field
}: FieldProps & {
  setting: PathSetting;
  choose?: (current: string) => Promise<string>;
  /** Shown while it's empty. */
  missing?: string;
}) => {
  const path = useSettings()[setting];
  const change = async () => {
    const chosen = await choose(path);
    if (chosen) saveSettings({ [setting]: chosen });
  };
  return (
    <Field {...field}>
      <Input name={setting} value={path} onClick={change} readOnly />
      {missing && path === '' && (
        <span className="text-error text-sm">{missing}</span>
      )}
    </Field>
  );
};

const KEY_NAMES = new Map(
  Object.entries(UiohookKeyMap).map(([name, code]) => [code, name]),
);

const hotkeyName = ({ key, mouseButton, modifiers }: Hotkey) => {
  const held = modifiers
    .split(',')
    .filter(Boolean)
    .map((name) => name.charAt(0).toUpperCase() + name.slice(1));
  const pressed =
    key > 0
      ? KEY_NAMES.get(key)
      : mouseButton > 0 && `${t('Mouse')} ${mouseButton}`;
  return [...held, pressed].filter(Boolean).join('+');
};

export const HotkeySetting = ({
  hotkey,
  withMouse,
  onChange,
  ...field
}: FieldProps & {
  hotkey: Hotkey;
  withMouse: boolean;
  onChange: (hotkey: Hotkey) => void;
}) => {
  const [choosing, setChoosing] = useState(false);
  const choose = async (input: HTMLInputElement) => {
    setChoosing(true);
    let chosen = await api.getNextKeyPress();
    while (chosen.key < 0 && !withMouse) chosen = await api.getNextKeyPress();
    onChange(chosen);
    input.blur();
  };
  return (
    <Field {...field}>
      <Input
        value={
          choosing
            ? t('PressAnyKeyCombination')
            : `${hotkeyName(hotkey)} (${t('ClickToRebind')})`
        }
        onFocus={(e) => void choose(e.currentTarget)}
        onBlur={() => setChoosing(false)}
        readOnly
      />
    </Field>
  );
};
