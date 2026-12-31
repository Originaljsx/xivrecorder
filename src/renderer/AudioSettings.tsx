import { t } from 'localisation/translations';
import {
  AppWindow,
  AudioLines,
  Gamepad2,
  Info,
  MicVocal,
  PlusIcon,
  Speaker,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  defaultAudioTrack,
  ffxivAudioWindow,
  ffxivExecutable,
  obsAudioTracks,
} from 'main/constants';
import { AudioSourceType, type AudioSource } from 'main/types';
import type { ObsListItem } from 'noobs';
import { useEffect, useState } from 'react';
import { Field, HotkeySetting, SwitchSetting } from './components/Settings';
import {
  Button,
  Label,
  MultiToggles,
  Progress,
  Select,
  Slider,
  Tooltip,
} from './components/ui';
import { api, useEvent } from './ipc';
import { getSettings, saveSettings, useSettings } from './store';

const { INPUT, OUTPUT, PROCESS } = AudioSourceType;

/** By executable, since the title and class can vary. */
const isGame = ({ type, device }: AudioSource) =>
  type === PROCESS &&
  String(device).toLowerCase().endsWith(`:${ffxivExecutable}`);

/** As shown in OBS' window list. */
const GAME_NAME = `[${ffxivExecutable}]: FINAL FANTASY XIV`;

const TYPE_ICONS = {
  [OUTPUT]: <Speaker />,
  [INPUT]: <MicVocal />,
  [PROCESS]: <AppWindow />,
};

const changeSource = (id: string, changes: Partial<AudioSource>) =>
  saveSettings({
    audioSources: getSettings().audioSources.map((s) =>
      s.id === id ? { ...s, ...changes } : s,
    ),
  });

/** Devices or windows this source can record. */
const getChoices = async (id: string): Promise<ObsListItem[]> => {
  const properties = await api.getAudioSourceProperties(id);
  const list = properties.find((p) => ['device_id', 'window'].includes(p.name));
  return list?.type === 'list' ? (list.items ?? []) : [];
};

const nextName = () => {
  const used = getSettings().audioSources.map((s) => s.id);
  for (let i = 1; ; i += 1) {
    const name = `XIVRecorder Audio Source ${i}`;
    if (!used.includes(name)) return name;
  }
};

const addSource = async (kind: AudioSourceType | 'game') => {
  const type = kind === 'game' ? PROCESS : kind;
  // OBS can give it another name.
  const id = await api.createAudioSource(nextName(), type);
  const device = {
    // Also works before the game runs.
    game: { device: ffxivAudioWindow, friendly: GAME_NAME },
    [OUTPUT]: { device: 'default', friendly: 'default' },
    [INPUT]: { device: 'default', friendly: 'default' },
    [PROCESS]: {},
  }[kind];
  if (kind === 'game') void api.setAudioSourceWindow(id, ffxivAudioWindow);
  const source = { id, type, volume: 1, tracks: defaultAudioTrack, ...device };
  saveSettings({ audioSources: [...getSettings().audioSources, source] });
};

const removeSource = (id: string) => {
  saveSettings({
    audioSources: getSettings().audioSources.filter((s) => s.id !== id),
  });
  void api.deleteAudioSource(id);
};

type MenuProps = { onMenu: (open: boolean) => void };

const DeviceSelect = ({
  source,
  onMenu,
}: MenuProps & { source: AudioSource }) => {
  const [choices, setChoices] = useState<ObsListItem[] | undefined>();
  useEffect(() => {
    void getChoices(source.id).then(setChoices);
  }, [source.id]);

  const options = new Map(
    choices?.map((c) => [c.name, { value: c.value, label: c.name }]),
  );
  const device = source.device ? String(source.device) : undefined;
  const isListed = choices?.some((c) => c.value === device);
  if (choices && device && !isListed) {
    // Windows change all the time, and are matched by executable anyway.
    const unknown =
      source.type === PROCESS
        ? device
        : `⚠ ${t('UnknownDevice')}: ${source.friendly}`;
    const label = isGame(source) ? GAME_NAME : unknown;
    options.set('unlisted', { value: device, label });
  }

  const change = (value: string) => {
    const choice = choices?.find((c) => c.value === value);
    if (!choice) return;
    changeSource(source.id, { device: value, friendly: choice.name });
    if (source.type === PROCESS)
      void api.setAudioSourceWindow(source.id, value);
    else void api.setAudioSourceDevice(source.id, value);
  };

  return (
    <div className="flex flex-col w-[500px]">
      <Select
        value={device}
        options={[...options.values()]}
        placeholder={t(
          source.type === PROCESS ? 'SelectAnApplication' : 'SelectADevice',
        )}
        onChange={change}
        onOpenChange={onMenu}
      />
    </div>
  );
};

const TrackSelect = ({ id, tracks = defaultAudioTrack }: AudioSource) => (
  <MultiToggles
    value={obsAudioTracks.filter((track) => tracks & track).map(String)}
    options={obsAudioTracks.map((track, i) => ({
      value: String(track),
      label: i + 1,
    }))}
    onChange={(chosen) => {
      if (chosen.length === 0) return;
      const mask = chosen.reduce((sum, track) => sum + Number(track), 0);
      changeSource(id, { tracks: mask });
      void api.setAudioSourceTracks(id, mask);
    }}
  />
);

const Volume = ({ id, volume, muted = false }: AudioSource) => {
  const percent = Math.round(volume * 100);
  const change = (changed: { volume: number; muted: boolean }) => {
    changeSource(id, changed);
    void api.setAudioSourceVolume(id, changed.muted ? 0 : changed.volume);
  };
  const tooltip = t(muted ? 'UnmuteSourceTooltip' : 'MuteSourceTooltip');
  const Icon = percent < 50 ? Volume1 : Volume2;
  return (
    <div className="flex items-center gap-x-2">
      <Tooltip content={tooltip} side="top">
        <Button
          variant="ghost"
          size="sm"
          aria-label={tooltip}
          aria-pressed={muted}
          onClick={() =>
            // Unmuting at 0% would do nothing.
            change({
              muted: !muted,
              volume: muted && volume === 0 ? 1 : volume,
            })
          }
        >
          {muted || percent === 0 ? (
            <VolumeX color={muted ? 'red' : undefined} />
          ) : (
            <Icon />
          )}
        </Button>
      </Tooltip>
      <Slider
        value={percent}
        max={100}
        className={`w-[90px] ${muted ? 'opacity-40' : ''}`}
        onChange={(value) => change({ volume: value / 100, muted: false })}
      />
      <span className="text-sm text-foreground-lighter tabular-nums w-[40px] text-right">
        {muted ? '-' : `${percent}%`}
      </span>
    </div>
  );
};

const LevelBar = ({ id, muted }: AudioSource) => {
  const [level, setLevel] = useState(0);
  useEvent('volmeter', (source, value) => {
    if (source === id) setLevel(value);
  });
  return (
    <div className="relative h-[38px] w-[150px]">
      <Progress
        className="h-full w-full rounded-sm"
        value={muted ? 0 : 100 * level}
      />
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <AudioLines className="text-foreground-lighter" size={18} />
      </div>
    </div>
  );
};

const SourceRow = ({ source, onMenu }: MenuProps & { source: AudioSource }) => (
  <tr>
    <td className="px-2">
      <div className="flex justify-center items-center text-foreground-lighter gap-x-1">
        {isGame(source) ? <Gamepad2 /> : TYPE_ICONS[source.type]}
      </div>
    </td>
    <td className="px-2">
      <DeviceSelect source={source} onMenu={onMenu} />
    </td>
    <td className="px-2">
      <TrackSelect {...source} />
    </td>
    <td className="px-2">
      <LevelBar {...source} />
    </td>
    <td className="px-2">
      <Volume {...source} />
    </td>
    <td>
      <Button onClick={() => removeSource(source.id)} variant="ghost" size="sm">
        <X color="red" opacity={0.5} />
      </Button>
    </td>
  </tr>
);

const Sources = ({ onMenu }: MenuProps) => {
  const { audioSources } = useSettings();
  /** OBS doesn't list devices before that. */
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void api.audioSettingsOpen().then(() => setReady(true));
    return () => void api.audioSettingsClosed();
  }, []);

  // One at a time.
  const undecided = audioSources.some((s) => !s.device);
  const addButton = (
    kind: AudioSourceType | 'game',
    label: string,
    disabled = undecided,
  ) => (
    <Button
      onClick={() => void addSource(kind)}
      disabled={disabled}
      variant="outline"
    >
      <PlusIcon className="px-0" />
      {label}
    </Button>
  );
  return (
    <div className="flex flex-col gap-y-2">
      {audioSources.length > 0 ? (
        <table className="table-auto w-max">
          <thead>
            <tr>
              <th />
              <th className="px-2 pb-1 text-left">
                <Label className="flex items-center">
                  {t('SourceHeading')}
                </Label>
              </th>
              <th className="px-2 pb-1 text-left">
                <Label className="flex items-center">
                  {t('AudioTracksLabel')}
                  <Tooltip content={t('AudioTracksDescription')} side="top">
                    <Info size={16} className="inline-flex ml-2" />
                  </Tooltip>
                </Label>
              </th>
              <th />
              <th className="px-2 pb-1 text-left">
                <Label className="flex items-center">
                  {t('AudioVolumeLabel')}
                </Label>
              </th>
              <th />
            </tr>
          </thead>
          <tbody>
            {audioSources.map((source) => (
              <SourceRow
                key={`${source.id} ${ready}`}
                source={source}
                onMenu={onMenu}
              />
            ))}
          </tbody>
        </table>
      ) : (
        <div className="flex flex-col text-sm text-foreground-lighter mx-2">
          {t('NoAudioSourcesText')}
        </div>
      )}
      <div className="flex gap-2 mx-2">
        <Tooltip content={t('GameAudioDescription')}>
          <div>
            {addButton(
              'game',
              t('GameAudioLabel'),
              undecided || audioSources.some(isGame),
            )}
          </div>
        </Tooltip>
        {addButton(OUTPUT, t('AddSpeakerButtonText'))}
        {addButton(INPUT, t('AddMicrophoneButtonText'))}
        {addButton(PROCESS, t('AddApplicationButtonText'))}
      </div>
      <div className="flex flex-col text-sm text-foreground-lighter mx-2 max-w-[900px]">
        {t('AudioSourcesHelpText')}
      </div>
    </div>
  );
};

const ReleaseDelay = () => {
  const [delay, setDelay] = useState(useSettings().pushToTalkReleaseDelay);
  return (
    <Field
      className="flex flex-col w-[300px]"
      label={t('PushToTalkReleaseDelayLabel')}
      info={t('PushToTalkReleaseDelayDescription')}
    >
      <div className="flex h-10 items-center gap-x-2 text-foreground-lighter">
        <Slider
          value={delay}
          max={2000}
          className="w-[80px]"
          onChange={setDelay}
          onCommit={(ms) => saveSettings({ pushToTalkReleaseDelay: ms })}
        />
        <span className="text-sm text-foreground-lighter tabular-nums min-w-[60px] text-right whitespace-nowrap">
          {delay > 999 ? `${(delay / 1000).toFixed(2)}s` : `${delay} ms`}
        </span>
      </div>
    </Field>
  );
};

const AudioSettings = ({ onMenu }: MenuProps) => {
  const settings = useSettings();
  return (
    <div className="flex flex-col w-full h-full gap-4">
      <Sources onMenu={onMenu} />
      <div className="flex items-center content-start w-full gap-10 flex-wrap p-4">
        <SwitchSetting
          className="flex flex-col w-[140px]"
          setting="obsAudioSuppression"
          label={t('AudioSuppressionLabel')}
          info={t('ObsAudioSuppressionDescription')}
        />
        <SwitchSetting
          className="flex flex-col w-[140px]"
          setting="obsForceMono"
          label={t('MonoInputLabel')}
          info={t('ObsForceMonoDescription')}
        />
        <SwitchSetting
          className="flex flex-col w-[140px]"
          setting="pushToTalk"
          label={t('PushToTalkLabel')}
          info={t('PushToTalkDescription')}
        />
        {settings.pushToTalk && (
          <>
            <HotkeySetting
              label={t('PushToTalkKeyLabel')}
              info={t('PushToTalkKeyDescription')}
              withMouse
              hotkey={{
                key: settings.pushToTalkKey,
                mouseButton: settings.pushToTalkMouseButton,
                modifiers: settings.pushToTalkModifiers,
              }}
              onChange={({ key, mouseButton, modifiers }) =>
                saveSettings({
                  pushToTalkKey: key,
                  pushToTalkMouseButton: mouseButton,
                  pushToTalkModifiers: modifiers,
                })
              }
            />
            <ReleaseDelay />
          </>
        )}
      </div>
    </div>
  );
};

export default AudioSettings;
