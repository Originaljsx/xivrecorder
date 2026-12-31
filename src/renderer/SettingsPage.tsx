import { languages, t } from 'localisation/translations';
import { HardDrive } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  Field,
  HotkeySetting,
  PathSetting,
  SwitchSetting,
} from './components/Settings';
import {
  Input,
  Label,
  Progress,
  ScrollArea,
  Select,
  Separator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TextBanner,
  Tooltip,
} from './components/ui';
import { saveSettings, useApp, useSettings } from './store';

/** While recording, some settings can't be changed. */
export const useBusy = () =>
  ['recording', 'overrunning'].includes(useApp().status.kind);

export const BusyBanner = () => (
  <TextBanner>{t('SettingsDisabledText')}</TextBanner>
);

const MaxStorage = () => {
  const [text, setText] = useState(String(useSettings().maxStorage));
  const change = (value: string) => {
    if (!/^\d*$/.test(value)) return;
    setText(value);
    if (value) saveSettings({ maxStorage: Number(value) });
  };
  return (
    <Field
      className="flex flex-col w-40"
      label={t('MaxDiskStorageLabel')}
      info={t('MaxStorageDescription')}
      infoSide="top"
    >
      <Input
        name="maxDiskStorage"
        value={text}
        onChange={(e) => change(e.target.value)}
      />
    </Field>
  );
};

const DiskUsage = () => {
  const { diskStatus } = useApp();
  const usage = Math.round(diskStatus.usage / 1024 ** 3);
  const max = Math.round(diskStatus.limit / 1024 ** 3);
  return (
    <div className="flex-col">
      <Label className="flex items-center">{t('DiskUsageDescription')}</Label>
      <div className="flex flex-row items-center justify-start w-80 gap-x-2 py-2">
        <Tooltip content={t('DiskUsageDescription')}>
          <HardDrive size={24} className="text-foreground-lighter" />
        </Tooltip>
        <Progress
          value={max === 0 ? 100 : Math.min(100, (100 * usage) / max)}
          className="h-3"
        />
        <span className="text-[11px] text-foreground font-semibold whitespace-nowrap">
          {usage}GB / {max === 0 ? '∞' : `${max}GB`}
        </span>
      </div>
    </div>
  );
};

const GeneralSettings = () => {
  const { separateBufferPath } = useSettings();
  if (useBusy()) {
    return (
      <div className="flex flex-col gap-y-6">
        <BusyBanner />
        <DiskUsage />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-y-6">
      <PathSetting
        className="flex flex-col w-[500px]"
        setting="storagePath"
        label={t('DiskStorageFolderLabel')}
        info={t('StoragePathDescription')}
        infoSide="top"
        missing={t('MustNotBeEmpty')}
      />
      <div className="flex flex-row items-center gap-x-10">
        <MaxStorage />
        <DiskUsage />
      </div>
      <div className="flex flex-row items-center gap-x-10">
        <SwitchSetting
          setting="separateBufferPath"
          label={t('SeparateBufferFolderLabel')}
          info={t('SeparateBufferPathDescription')}
          infoSide="top"
          onChange={(checked) =>
            saveSettings({ separateBufferPath: checked, bufferStoragePath: '' })
          }
        />
        {separateBufferPath && (
          <PathSetting
            className="flex flex-col w-1/3 min-w-60 max-w-80"
            setting="bufferStoragePath"
            label={t('BufferFolderLabel')}
            info={t('BufferStoragePathDescription')}
            infoSide="top"
          />
        )}
      </div>
    </div>
  );
};

const WindowsSettings = () => (
  <div className="flex flex-row flex-wrap gap-x-8">
    <SwitchSetting setting="startUp" label={t('RunOnStartupLabel')} />
    <SwitchSetting setting="startMinimized" label={t('StartMinimizedLabel')} />
    <SwitchSetting setting="minimizeOnQuit" label={t('MinimizeOnQuitLabel')} />
    <SwitchSetting setting="minimizeToTray" label={t('MinimizeToTrayLabel')} />
    <SwitchSetting
      setting="hardwareAcceleration"
      label={t('HardwareAccelerationLabel')}
      info={t('HardwareAccelerationDescription')}
    />
  </div>
);

const LocaleSettings = () => (
  <div className="flex flex-col y-2 gap-y-4">
    <Field
      className="flex flex-col w-1/4 min-w-40 max-w-60"
      label={t('LanguageLabel')}
      info={t('LanguageDescription')}
    >
      <Select
        value={useSettings().language}
        options={languages.map((value) => ({ value, label: value }))}
        placeholder={t('SelectLanguage')}
        onChange={(language) => saveSettings({ language })}
      />
    </Field>
    <SwitchSetting
      setting="hideEmptyCategories"
      label={t('HideEmptyCategoriesLabel')}
    />
  </div>
);

const GameSettings = () => (
  <div className="flex flex-col gap-y-6">
    <PathSetting
      className="flex flex-col w-[500px]"
      setting="iinactLogPath"
      label={t('IINACTLogPathLabel')}
      info={t('IINACTLogPathDescription')}
      infoSide="top"
      missing={t('InvalidIINACTLogPathText')}
    />
    <div className="flex gap-x-8">
      <SwitchSetting
        className="flex flex-col w-[200px]"
        setting="recordCrystallineConflict"
        label={t('RecordCrystallineConflictLabel')}
        info={t('RecordCrystallineConflictDescription')}
      />
      <SwitchSetting
        className="flex flex-col w-[200px]"
        setting="recordRaids"
        label={t('RecordRaidsLabel')}
        info={t('RecordRaidsDescription')}
      />
      <SwitchSetting
        className="flex flex-col w-[220px]"
        setting="linkPvpStats"
        label="Import PvpStats results"
        info="If the PvpStats Dalamud plugin is installed, pull the real match result, teams and scoreboard into each Crystalline Conflict recording."
      />
    </div>
  </div>
);

const ManualSettings = () => {
  const { manualRecord, manualRecordHotKey, manualRecordHotKeyModifiers } =
    useSettings();
  return (
    <div className="flex flex-row flex-wrap gap-x-4">
      <SwitchSetting
        className="flex flex-col w-[140px]"
        setting="manualRecord"
        label={t('ManualRecordSwitchLabel')}
        info={t('ManualRecordDescription')}
      />
      {manualRecord && (
        <>
          <SwitchSetting
            className="flex flex-col w-[140px]"
            setting="manualRecordSoundAlert"
            label={t('ManualRecordSoundAlertLabel')}
            info={t('ManualRecordSoundAlertDescription')}
          />
          <HotkeySetting
            label={t('ManualRecordHotKeyLabel')}
            info={t('ManualRecordHotKeyDescription')}
            withMouse={false}
            hotkey={{
              key: manualRecordHotKey,
              mouseButton: -1,
              modifiers: manualRecordHotKeyModifiers,
            }}
            onChange={({ key, modifiers }) =>
              saveSettings({
                manualRecordHotKey: key,
                manualRecordHotKeyModifiers: modifiers,
              })
            }
          />
        </>
      )}
    </div>
  );
};

const Section = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <div>
    <h2 className="text-foreground-lighter font-bold">{title}</h2>
    <Separator className="mt-2 mb-4" />
    {children}
  </div>
);

const SettingsPage = () => (
  <div className="w-full h-full bg-background-higher pt-[32px] px-4">
    <Tabs defaultValue="application" className="w-full">
      <TabsList>
        <TabsTrigger value="application">
          {t('SettingsPageApplicationHeader')}
        </TabsTrigger>
        <TabsTrigger value="game">{t('SettingsPageGameHeader')}</TabsTrigger>
      </TabsList>
      <ScrollArea className="h-[calc(100svh-48px)] pb-8">
        <TabsContent value="application">
          <div className="p-4 flex flex-col gap-y-8">
            <Section title={t('GeneralSettingsLabel')}>
              <GeneralSettings />
            </Section>
            <Section title={t('WindowsSettingsLabel')}>
              <WindowsSettings />
            </Section>
            <Section title={t('LocaleSettingsLabel')}>
              <LocaleSettings />
            </Section>
          </div>
        </TabsContent>
        <TabsContent value="game">
          <div className="p-4 flex flex-col gap-y-8">
            <Section title={t('GameSettingsLabel')}>
              <GameSettings />
            </Section>
            <Section title={t('ManualRecordSettingsLabel')}>
              <ManualSettings />
            </Section>
          </div>
        </TabsContent>
      </ScrollArea>
    </Tabs>
  </div>
);

export default SettingsPage;
