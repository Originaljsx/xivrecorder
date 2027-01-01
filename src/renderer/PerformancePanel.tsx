import { t, type Phrase } from 'localisation/translations';
import type { FrameCounts, RecorderPerformance } from 'main/types';
import { useEffect, useState } from 'react';
import { Field } from './components/Settings';
import { cn, TextBanner } from './components/ui';
import { api } from './ipc';

type Level = 'ok' | 'warning' | 'error';

const TEXT = { ok: '', warning: 'text-warning', error: 'text-error-text' };
const LINE = { ...TEXT, ok: 'text-success' };

/** The limits are the ones of OBS' stats window. */
const levelOf = (value: number, warning: number, error: number): Level => {
  if (value > error) return 'error';
  return value > warning ? 'warning' : 'ok';
};

const WIDTH = 240;
const HEIGHT = 48;

/** Values from 0 to 1, oldest first. */
const Graph = ({ values, max }: { values: number[]; max: string }) => {
  const step = WIDTH / Math.max(1, values.length - 1);
  const points = values.map((value, i) => {
    const y = HEIGHT - Math.min(1, value) * HEIGHT;
    return `${i * step},${y}`;
  });
  return (
    <div className="flex flex-1 min-w-0 gap-x-2">
      <span className="text-[10px] text-card-foreground/60 whitespace-nowrap">
        {max}
      </span>
      <svg
        className="w-0 flex-1 h-12 overflow-visible"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
      >
        <path
          d={`M0,0H${WIDTH}M0,${HEIGHT}H${WIDTH}`}
          stroke="hsl(var(--foreground))"
          strokeOpacity={0.3}
          vectorEffect="non-scaling-stroke"
        />
        {points.length > 1 && (
          <polyline
            points={points.join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
    </div>
  );
};

type StatProps = {
  label: Phrase;
  info: Phrase;
  value: string;
  detail: string;
  level: Level;
  /** Of the last two minutes, if it can differ. */
  graphLevel?: Level;
  values: number[];
  max: string;
};

const Stat = ({ label, info, level, ...stat }: StatProps) => (
  <Field className="flex flex-col min-w-0" label={t(label)} info={t(info)}>
    <div className="flex items-center h-20 px-4 gap-x-2 rounded-md border border-background bg-card/50 tabular-nums">
      <div
        className={cn(
          'flex items-baseline w-36 shrink-0 gap-x-1.5 whitespace-nowrap text-foreground-lighter',
          TEXT[level],
        )}
      >
        <span className="text-3xl font-semibold">{stat.value}</span>
        <span className="text-xs text-card-foreground/70">{stat.detail}</span>
      </div>
      <div
        className={cn('flex flex-1 min-w-0', LINE[stat.graphLevel ?? level])}
      >
        <Graph values={stat.values} max={stat.max} />
      </div>
    </div>
  </Field>
);

/** 31000 as 31K */
const compact = new Intl.NumberFormat('en', { notation: 'compact' });

/** At the top of the graphs of lost frames. */
const MAX_LOST = 0.1;

const LOST = {
  missed: {
    total: 'rendered',
    label: 'PerformanceMissedFramesLabel',
    info: 'PerformanceMissedFramesDescription',
  },
  skipped: {
    total: 'encoded',
    label: 'PerformanceSkippedFramesLabel',
    info: 'PerformanceSkippedFramesDescription',
  },
} as const;

type LostProps = { kind: keyof typeof LOST; performance: RecorderPerformance };

const LostFrames = ({ kind, performance }: LostProps) => {
  const { total, label, info } = LOST[kind];
  const share = (frames: FrameCounts) =>
    frames[total] > 0 ? frames[kind] / frames[total] : 0;
  const shares = performance.history.map(({ frames }) => share(frames));
  const average = shares.reduce((a, b) => a + b, 0) / (shares.length || 1);
  return (
    <Stat
      label={label}
      info={info}
      value={String(performance.frames[kind])}
      detail={`/ ${compact.format(performance.frames[total])}`}
      level={levelOf(share(performance.frames), 0.01, 0.05)}
      graphLevel={levelOf(average, 0.01, 0.05)}
      values={shares.map((s) => s / MAX_LOST)}
      max={`${MAX_LOST * 100}%`}
    />
  );
};

/** Undefined until the first answer, null if nothing is recorded. */
const usePerformance = () => {
  const [latest, setLatest] = useState<RecorderPerformance | null>();
  useEffect(() => {
    let open = true;
    const load = async () => {
      const performance = await api.getPerformance();
      if (open) setLatest(performance ?? null);
    };
    void load();
    const timer = setInterval(load, 1000);
    return () => {
      open = false;
      clearInterval(timer);
    };
  }, []);
  return latest;
};

const PerformancePanel = () => {
  const latest = usePerformance();
  if (latest === undefined) return null;
  if (latest === null) {
    return <TextBanner>{t('PerformanceInactive')}</TextBanner>;
  }
  const { fps, targetFps, renderMs, history } = latest;
  const available = 1000 / targetFps;
  return (
    <div className="grid w-full max-w-4xl grid-cols-2 gap-x-8 gap-y-4">
      <Stat
        label="PerformanceFpsLabel"
        info="PerformanceFpsDescription"
        value={fps.toFixed(0)}
        detail={`/ ${targetFps.toFixed(0)} fps`}
        level={levelOf(1 - fps / targetFps, 0.05, 0.2)}
        values={history.map((h) => h.fps / targetFps)}
        max={`${targetFps.toFixed(0)} fps`}
      />
      <Stat
        label="PerformanceRenderTimeLabel"
        info="PerformanceRenderTimeDescription"
        value={renderMs.toFixed(1)}
        detail={`/ ${available.toFixed(1)} ms`}
        level={levelOf(renderMs / available, 0.75, 1)}
        values={history.map((h) => h.renderMs / available)}
        max={`${available.toFixed(1)} ms`}
      />
      <LostFrames kind="missed" performance={latest} />
      <LostFrames kind="skipped" performance={latest} />
    </div>
  );
};

export default PerformancePanel;
