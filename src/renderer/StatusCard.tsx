import { t } from 'localisation/translations';
import { HardDriveDownload, Mic, MicOff, ShieldAlert } from 'lucide-react';
import type { RecorderStatus } from 'main/types';
import { useEffect, useState, type ReactNode } from 'react';
import { Button, cn, HoverCard, Separator, Tooltip } from './components/ui';
import { api } from './ipc';
import { mmSs } from './videos';
import { useApp, useSettings } from './store';

const TITLES = {
  recording: 'StatusTitleRecording',
  waiting: 'StatusTitleWaiting',
  invalid: 'StatusTitleInvalid',
  ready: 'StatusTitleReady',
  overrunning: 'StatusTitleOverrunning',
  reconfiguring: 'StatusTitleReconfiguring',
  off: 'StatusTitleOff',
} as const;

const GREEN = 'bg-success shadow-[0px_0px_4px_2px_rgba(45,216,127,0.5)]';
const LIGHTS = {
  recording: `${GREEN} animate-pulse`,
  ready: GREEN,
  invalid: 'bg-warning shadow-[0px_0px_4px_2px_rgba(234,179,8,0.5)]',
  overrunning: 'bg-orange-500 shadow-[0px_0px_4px_2px_rgba(249,115,22,0.66)]',
  waiting: 'bg-zinc-400',
  reconfiguring: 'bg-zinc-400',
  off: 'bg-zinc-400',
};

const Text = ({ children }: { children: ReactNode }) => (
  <p className="text-xs text-popover-foreground/60">{children}</p>
);

const Details = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <div className="flex flex-col gap-y-2">
    <h2 className="text-sm font-semibold">{title}</h2>
    <Separator className="my-1" />
    {children}
  </div>
);

const StatusDetails = ({ status }: { status: RecorderStatus }) => {
  const { iinactLogPath, recordCrystallineConflict } = useSettings();
  switch (status.kind) {
    case 'recording':
      return (
        <Details title={t('StatusDescriptionRecording')}>
          <Text>{t('StatusDescriptionForceEnd')}</Text>
          <div className="flex w-full justify-end">
            <Button
              size="sm"
              onClick={() => void api.forceStopRecording()}
              className="mt-2 w-1/3"
            >
              {t('StatusButtonForceEndLabel')}
            </Button>
          </div>
        </Details>
      );
    case 'waiting':
      return (
        <Details title={t('StatusDescriptionWaiting')}>
          <Text>
            {t('StatusDescriptionConfiguredToRecord')}{' '}
            {recordCrystallineConflict
              ? 'Crystalline Conflict.'
              : t('StatusDescriptionNothing')}
          </Text>
        </Details>
      );
    case 'invalid':
      return (
        <Details title={t('StatusDescriptionMisconfigured')}>
          <Text>{t('StatusDescriptionPleaseResolve')}</Text>
          <p className="text-xs text-error-text">{status.error}</p>
        </Details>
      );
    case 'ready':
      return (
        <Details title={t('StatusDescriptionDetectedRunning')}>
          <Text>{t('StatusDescriptionWatchingLogs')}: </Text>
          <ul className="text-xs text-popover-foreground/60 list-disc pl-4">
            {iinactLogPath && (
              <li>
                <code>{iinactLogPath}</code>
              </li>
            )}
          </ul>
          <Separator className="my-1" />
          <Text>
            <span className="font-bold">{t('StatusDescriptionTip')}: </span>
            {t('StatusDescriptionIfNoRecording')}
          </Text>
        </Details>
      );
    case 'overrunning':
      return (
        <Details title="Overrunning ...">
          <Text>{t('StatusDescriptionOverrunning')}</Text>
        </Details>
      );
    case 'off':
      return (
        <Details title={t('StatusDescriptionOff')}>
          <Text>{t('StatusDescriptionOffText')}</Text>
        </Details>
      );
    case 'reconfiguring':
      return null;
  }
};

const Timer = ({ start }: { start: number }) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const seconds = Math.floor((now - start) / 1000);
  if (seconds <= 0) return null;
  return <div className="mx-2 text-foreground">{mmSs(seconds)}</div>;
};

const Status = () => {
  const { status, saving } = useApp();
  return (
    <HoverCard
      openDelay={300}
      className="w-[260px] mx-4"
      trigger={
        <div className="w-full h-full flex relative rounded-md border-t border-[rgba(255,255,255,10%)] hover:cursor-pointer">
          <div
            className={cn(
              'w-1.5 h-full rounded-l-md rounded-r-none',
              LIGHTS[status.kind],
            )}
          />
          <div className="ml-4 py-2 font-sans flex flex-col justify-around">
            <span className="text-foreground-lighter font-bold text-xs drop-shadow-sm opacity-60">
              {t('StatusTitleRec')}
            </span>
            <div className="flex items-center text-popover-foreground font-semibold text-sm">
              {t(TITLES[status.kind])}
              {status.kind === 'recording' && <Timer start={status.start} />}
              {saving && (
                <HardDriveDownload size={14} className="mx-1 animate-pulse" />
              )}
            </div>
          </div>
        </div>
      }
    >
      {status.kind !== 'reconfiguring' && <StatusDetails status={status} />}
    </HoverCard>
  );
};

const Errors = () => {
  const { errorReports } = useApp();
  if (errorReports.length === 0) return null;
  return (
    <HoverCard
      trigger={
        <div className="flex flex-col items-center text-destructive">
          <ShieldAlert size={20} />
          <span className="text-[10px] leading-none">
            {errorReports.length}
          </span>
        </div>
      }
    >
      <div className="flex flex-col gap-y-2">
        <p className="text-xs text-popover-foreground/75">
          {t('CrashHappenedText')}
        </p>
        <ul className="text-xs text-popover-foreground/60 list-disc pl-4">
          {errorReports.map(({ date, reason }) => (
            <li key={date.toISOString()}>
              <span className="font-bold">{date.toLocaleString()}:</span>{' '}
              <code>{reason}</code>
            </li>
          ))}
        </ul>
      </div>
    </HoverCard>
  );
};

const StatusCard = () => {
  const { micStatus, errorReports } = useApp();
  const hasBar = micStatus !== 'none' || errorReports.length > 0;
  return (
    <div className="w-full h-14 rounded-md mb-2 flex relative">
      <div
        className={cn(
          'w-[calc(100%-5px)] h-full rounded-md border border-background-dark-gradient-from relative z-10 transition-all',
          hasBar && 'w-[calc(100%-30px)]',
        )}
      >
        <div className="w-full h-full rounded-md bg-background-dark-gradient-to bg-[url('../../assets/icon/large-icon.png')] bg-contain bg-no-repeat absolute bg-[calc(100%+20px)] opacity-65" />
        <div className="w-full h-full rounded-md bg-gradient-to-r from-background-dark-gradient-from to-transparent absolute" />
        <Status />
      </div>
      <div className="bg-background-higher h-full w-[40px] rounded-r-md absolute top-0 right-0 z-1 border border-background-dark-gradient-to">
        <div
          className={cn(
            'w-[30px] h-full flex flex-col items-center justify-around absolute right-0 top-0 rounded-tr-md border-t border-transparent',
            hasBar && 'border-[rgba(255,255,255,10%)]',
          )}
        >
          {micStatus === 'listening' && (
            <Tooltip content={t('MicListeningTooltip')} side="right">
              <Mic size={20} />
            </Tooltip>
          )}
          {micStatus === 'muted' && (
            <Tooltip content={t('MicMutedTooltip')} side="right">
              <MicOff size={20} />
            </Tooltip>
          )}
          <Errors />
        </div>
      </div>
    </div>
  );
};

export default StatusCard;
