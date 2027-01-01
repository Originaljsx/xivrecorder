import { t } from 'localisation/translations';
import { Check, Wand } from 'lucide-react';
import { obsResolutions } from 'main/constants';
import { ENCODERS, isHighRes, type EncoderName } from 'main/obsEnums';
import { alignResolution } from 'main/resolution';
import { SceneItem } from 'main/types';
import { useEffect, useState, type FormEvent } from 'react';
import AudioSettings from './AudioSettings';
import { Field, PathSetting, SwitchSetting } from './components/Settings';
import {
  Button,
  Input,
  ScrollArea,
  Select,
  Slider,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Toggles,
  Tooltip,
} from './components/ui';
import { api, useEvent } from './ipc';
import PerformancePanel from './PerformancePanel';
import ScenePreview from './ScenePreview';
import { BusyBanner, useBusy } from './SettingsPage';
import { saveSettings, useSettings } from './store';

/** The preview is drawn on top of the window, so menus have to hide it. */
type MenuProps = { onMenu: (open: boolean) => void };

const SourceSettings = () => {
  const { obsCaptureMode, monitorIndex } = useSettings();
  const [monitors, setMonitors] = useState<number[]>([]);
  useEffect(() => {
    void api.getDisplays().then((all) => setMonitors(all.map((d) => d.index)));
  }, []);
  return (
    <div className="flex items-center w-full gap-x-8">
      <Field
        className=""
        label={t('CaptureModeLabel')}
        info={t('ObsCaptureModeDescription')}
      >
        <Toggles
          className="border-popover-border"
          value={obsCaptureMode}
          options={[
            { value: 'window_capture', label: t('WindowCaptureValue') },
            { value: 'game_capture', label: t('GameCaptureValue') },
            { value: 'monitor_capture', label: t('MonitorCaptureValue') },
          ]}
          onChange={(mode) => saveSettings({ obsCaptureMode: mode })}
        />
      </Field>
      {obsCaptureMode === 'monitor_capture' && (
        <Field
          className=""
          label={t('MonitorLabel')}
          info={t('MonitorIndexDescription')}
        >
          <Toggles
            className="border-popover-border"
            value={String(monitorIndex)}
            options={monitors.map((index) => ({
              value: String(index),
              label: index + 1,
            }))}
            onChange={(index) => saveSettings({ monitorIndex: Number(index) })}
          />
        </Field>
      )}
      <SwitchSetting
        className="flex flex-col w-[120px]"
        setting="captureCursor"
        label={t('CaptureCursorLabel')}
        info={t('CaptureCursorDescription')}
      />
      <SwitchSetting
        className="flex flex-col w-[120px]"
        setting="forceSdr"
        label={t('ForceSdrLabel')}
        info={t('ForceSdrDescription')}
      />
    </div>
  );
};

const ENCODER_NAMES: Record<EncoderName, string> = {
  [ENCODERS.OBS_X264]: 'OBS H.264',
  [ENCODERS.AMD_H264]: 'AMD H.264',
  [ENCODERS.AMD_H265]: 'AMD H.265 (HEVC)',
  [ENCODERS.AMD_AV1]: 'AMD AV1',
  [ENCODERS.NVENC_H264]: 'NVIDIA H.264',
  [ENCODERS.NVENC_H265]: 'NVIDIA H.265 (HEVC)',
  [ENCODERS.NVENC_AV1]: 'NVIDIA AV1',
  [ENCODERS.QSV_H264]: 'Intel H.264',
  [ENCODERS.QSV_AV1]: 'Intel AV1',
};

const { OBS_X264 } = ENCODERS;

const encoderOption = (value: EncoderName) => ({
  value,
  label: `${ENCODER_NAMES[value]} (${t(value === OBS_X264 ? 'Software' : 'Hardware')})`,
});

/** Cards can't encode H.264 or H.265 at 4000 pixels and more. */
const canEncode = (encoder: string, resolution: string) =>
  !isHighRes(resolution) || encoder === OBS_X264 || encoder.includes('av1');

/** Applied by hand, since OBS restarts for it. */
const CustomResolution = ({
  resolution,
  onApply,
}: {
  resolution: string;
  onApply: (resolution: string) => void;
}) => {
  const [size, setSize] = useState(resolution);
  const [width = '', height = ''] = size.split('x');
  const aligned = alignResolution(size);
  const apply = (event: FormEvent) => {
    event.preventDefault();
    if (!aligned) return;
    setSize(aligned);
    onApply(aligned);
  };
  const side = (label: string, value: string, change: (v: string) => void) => (
    <Input
      className="w-[68px] text-center"
      aria-label={label}
      aria-invalid={!aligned}
      inputMode="numeric"
      maxLength={4}
      value={value}
      onChange={(e) => change(e.target.value.replace(/\D/g, ''))}
    />
  );
  return (
    <form className="flex flex-col mt-7" onSubmit={apply}>
      <div className="flex h-10 items-center gap-x-2 text-foreground-lighter">
        {side(t('ResolutionWidth'), width, (w) => setSize(`${w}x${height}`))}×
        {side(t('ResolutionHeight'), height, (h) => setSize(`${width}x${h}`))}
        {size !== resolution && (
          <Tooltip content={t('Apply')}>
            <Button
              type="submit"
              size="icon"
              disabled={!aligned}
              aria-label={t('Apply')}
            >
              <Check size={18} />
            </Button>
          </Tooltip>
        )}
      </div>
      {!aligned && (
        <span role="alert" className="mt-2 text-error text-sm">
          {t('CustomResolutionRange')}
        </span>
      )}
    </form>
  );
};

const CUSTOM = 'custom';

const ResolutionSettings = ({ onMenu }: MenuProps) => {
  const { obsOutputResolution, obsRecEncoder } = useSettings();
  const [custom, setCustom] = useState(
    !obsResolutions.includes(obsOutputResolution),
  );
  const save = (resolution: string) =>
    saveSettings({
      obsOutputResolution: resolution,
      obsRecEncoder: canEncode(obsRecEncoder, resolution)
        ? obsRecEncoder
        : OBS_X264,
    });
  return (
    <div className="flex items-start w-full gap-x-4">
      <Field
        className="flex flex-col w-1/4 min-w-40 max-w-60"
        label={t('CanvasResolutionLabel')}
        info={t('ObsOutputResolutionDescription')}
      >
        <Select
          value={custom ? CUSTOM : obsOutputResolution}
          options={[
            { value: CUSTOM, label: t('CustomResolution') },
            ...obsResolutions.map((r) => ({ value: r, label: r })),
          ]}
          placeholder={t('SelectResolution')}
          onOpenChange={onMenu}
          onChange={(resolution) => {
            setCustom(resolution === CUSTOM);
            if (resolution !== CUSTOM) save(resolution);
          }}
        />
      </Field>
      {custom && (
        <CustomResolution resolution={obsOutputResolution} onApply={save} />
      )}
    </div>
  );
};

const VideoSettings = ({ onMenu }: MenuProps) => {
  const {
    obsFPS,
    obsOutputResolution,
    obsQuality,
    obsRecEncoder,
    hardwareAcceleration,
  } = useSettings();
  const busy = useBusy();
  const [available, setAvailable] = useState<string[]>([]);
  const [accelerated, setAccelerated] = useState(true);
  useEffect(() => {
    void api.getEncoders().then(setAvailable);
    void api.getHardwareAcceleration().then(setAccelerated);
  }, []);

  const encoders = Object.values(ENCODERS).filter(
    (e) => available.includes(e) && canEncode(e, obsOutputResolution),
  );
  const needsAcceleration = /av1|h265|hevc/.test(obsRecEncoder);

  return (
    <div className="flex flex-col items-center w-full gap-y-4">
      {busy ? (
        <BusyBanner />
      ) : (
        <div className="flex items-center w-full gap-x-8">
          <Field
            className=""
            label={t('FPSLabel')}
            info={t('ObsFPSDescription')}
          >
            <Toggles
              className="border-popover-border"
              value={String(obsFPS)}
              options={['10', '20', '30', '60'].map((fps) => ({
                value: fps,
                label: fps,
              }))}
              onChange={(fps) => saveSettings({ obsFPS: Number(fps) })}
            />
          </Field>
          <Field
            className="flex flex-col w-1/4 min-w-40 max-w-60"
            label={t('QualityLabel')}
            info={t('ObsQualityDescription')}
          >
            <Select
              value={obsQuality}
              options={(['Ultra', 'High', 'Moderate', 'Low'] as const).map(
                (quality) => ({ value: quality, label: t(quality) }),
              )}
              placeholder={t('SelectQuality')}
              onOpenChange={onMenu}
              onChange={(quality) => saveSettings({ obsQuality: quality })}
            />
          </Field>
          <Field
            className="flex flex-col w-1/4 min-w-60 max-w-80"
            label={t('VideoEncoderLabel')}
            info={t('ObsRecEncoderDescription')}
          >
            <div className="flex flex-row gap-x-2">
              <Select
                value={obsRecEncoder}
                options={encoders.map(encoderOption)}
                placeholder={t('SelectEncoder')}
                onOpenChange={onMenu}
                onChange={(encoder) => saveSettings({ obsRecEncoder: encoder })}
              />
              <Tooltip content={t('AutoSelectEncoderTooltip')} side="right">
                <Button
                  variant="ghost"
                  onClick={async () =>
                    saveSettings({
                      obsRecEncoder: await api.getDefaultEncoder(),
                    })
                  }
                >
                  <Wand />
                </Button>
              </Tooltip>
            </div>
          </Field>
        </div>
      )}
      {!busy && <ResolutionSettings onMenu={onMenu} />}
      {needsAcceleration && !(accelerated && hardwareAcceleration) && (
        <span className="text-error text-sm w-full">
          {t('CodecNeedsHardwareRendering')}
        </span>
      )}
    </div>
  );
};

type Side = 'x' | 'y';

const OverlaySettings = () => {
  const settings = useSettings();
  const { chatOverlayEnabled, chatOverlayOwnImage, chatOverlayOwnImagePath } =
    settings;
  const [max, setMax] = useState({ x: 0, y: 0 });

  const loadMax = async () => {
    const { width, height } = await api.getSourcePosition(SceneItem.OVERLAY);
    // At least a fifth stays visible.
    setMax({
      x: 0.8 * Math.round(width / 2),
      y: 0.8 * Math.round(height / 2),
    });
  };
  useEvent('initCropSliders', loadMax);
  useEffect(() => void loadMax(), []);

  const crop = async (side: Side, value: number) => {
    saveSettings(
      side === 'x' ? { chatOverlayCropX: value } : { chatOverlayCropY: value },
    );
    const position = await api.getSourcePosition(SceneItem.OVERLAY);
    await api.setSourcePosition(SceneItem.OVERLAY, {
      ...position,
      ...(side === 'x'
        ? { cropLeft: value, cropRight: value }
        : { cropTop: value, cropBottom: value }),
    });
  };

  const cropSlider = (side: Side, label: string, info: string) => (
    <Field
      className="flex gap-x-3 items-center"
      labelClass="flex items-center w-[75px] mb-0"
      label={label}
      info={info}
    >
      <div className="flex w-[150px] items-center">
        <Slider
          value={
            side === 'x' ? settings.chatOverlayCropX : settings.chatOverlayCropY
          }
          max={max[side]}
          onChange={(value) => void crop(side, value)}
        />
      </div>
    </Field>
  );

  return (
    <div className="flex flex-col items-center content-center w-full flex-wrap gap-4">
      <div className="flex items-center content-center w-full gap-8">
        <SwitchSetting
          setting="chatOverlayEnabled"
          label={t('ChatOverlayLabel')}
          info={t('ChatOverlayEnabledDescription')}
        />
        {chatOverlayEnabled && (
          <SwitchSetting
            setting="chatOverlayOwnImage"
            label={t('OwnImageLabel')}
            info={t('ChatOverlayOwnImageDescription')}
          />
        )}
        {chatOverlayEnabled && chatOverlayOwnImage && (
          <PathSetting
            className="flex flex-col w-1/3 min-w-60 max-w-80"
            setting="chatOverlayOwnImagePath"
            choose={api.chooseImage}
            label={t('ImagePathLabel')}
            info={t('ChatOverlayOwnImagePathDescription')}
          />
        )}
      </div>
      {chatOverlayOwnImage && !/\.(png|gif)$/.test(chatOverlayOwnImagePath) && (
        <p className="flex w-full text-red-500 text-sm">
          {t('ErrorCustomImageFileType')}
        </p>
      )}
      {chatOverlayEnabled && (
        <div className="flex flex-col gap-y-4 w-full mt-2">
          {cropSlider('x', t('WidthLabel'), t('ChatOverlayCropXDescription'))}
          {cropSlider('y', t('HeightLabel'), t('ChatOverlayCropYDescription'))}
        </div>
      )}
    </div>
  );
};

const ResetButton = ({
  text,
  onClick,
}: {
  text: string;
  onClick: () => void;
}) => (
  <Button
    className="flex w-[80px] text-xs text-foreground-lighter whitespace-normal break-words text-center"
    variant="ghost"
    size="xs"
    onClick={onClick}
  >
    {text}
  </Button>
);

const resetGame = () => void api.resetSourcePosition(SceneItem.GAME);

const resetOverlay = () => {
  saveSettings({ chatOverlayCropX: 0, chatOverlayCropY: 0 });
  void api.resetSourcePosition(SceneItem.OVERLAY);
};

const SceneEditor = () => {
  const { chatOverlayEnabled } = useSettings();
  const [menuOpen, setMenuOpen] = useState(false);
  const [snap, setSnap] = useState(true);
  const tabs = [
    ['source', t('SourceHeading'), <SourceSettings />],
    ['video', t('VideoHeading'), <VideoSettings onMenu={setMenuOpen} />],
    ['audio', t('AudioHeading'), <AudioSettings onMenu={setMenuOpen} />],
    ['overlay', t('OverlayHeading'), <OverlaySettings />],
    ['performance', t('PerformanceHeading'), <PerformancePanel />],
  ] as const;
  return (
    <div className="flex flex-col w-full h-full rounded-bl-[6px] bg-background-higher pt-[32px]">
      <div className="w-full h-[60%]">
        <ScenePreview hidden={menuOpen} snap={snap} />
      </div>
      <Tabs defaultValue="source" className="w-full h-[40%] px-4">
        <TabsList>
          {tabs.map(([value, title]) => (
            <TabsTrigger key={value} value={value}>
              {title}
            </TabsTrigger>
          ))}
          <div className="flex ml-auto items-center justify-center gap-x-4">
            <ResetButton text={t('ResetGameButtonText')} onClick={resetGame} />
            {chatOverlayEnabled && (
              <ResetButton
                text={t('ResetOverlayButtonText')}
                onClick={resetOverlay}
              />
            )}
            <Tooltip content={t('SourceSnappingSwitchTooltip')} side="bottom">
              <div className="flex items-center justify-center text-xs text-card-foreground font-medium gap-x-2">
                {t('SourceSnappingSwitchText')}
                <Switch checked={snap} onCheckedChange={setSnap} />
              </div>
            </Tooltip>
          </div>
        </TabsList>
        <ScrollArea className="h-[calc(100%-48px)] pb-8">
          {tabs.map(([value, , content]) => (
            <TabsContent key={value} value={value}>
              <div className="p-4">{content}</div>
            </TabsContent>
          ))}
        </ScrollArea>
      </Tabs>
    </div>
  );
};

export default SceneEditor;
