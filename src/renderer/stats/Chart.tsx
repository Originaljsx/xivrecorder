import {
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import type { Range } from './match';

const PAD = { left: 56, right: 12, top: 10, bottom: 40 };

type Tick = { at: number; label: string };

type Scales = {
  /** From values to pixels. */
  x: (value: number) => number;
  y: (value: number) => number;
  /** Mouse handlers of something with a tooltip. */
  hover: (tip: ReactNode) => {
    onMouseMove: (e: MouseEvent) => void;
    onMouseLeave: () => void;
  };
};

/** Fills its parent. */
const Chart = ({
  xRange: [x0, x1],
  yRange: [y0, y1],
  xTicks,
  yTicks,
  xLabel,
  verticalLines = false,
  drawing,
  icons,
}: {
  xRange: Range;
  yRange: Range;
  xTicks: Tick[];
  yTicks: Tick[];
  xLabel: string;
  verticalLines?: boolean;
  /** SVG inside the plot. */
  drawing: (scales: Scales) => ReactNode;
  /** HTML on top of it. */
  icons?: (scales: Scales) => ReactNode;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 800, height: 400 });
  const [tip, setTip] = useState<{ x: number; y: number; node: ReactNode }>();

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(() =>
      setSize({ width: element.clientWidth, height: element.clientHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const width = Math.max(50, size.width - PAD.left - PAD.right);
  const height = Math.max(50, size.height - PAD.top - PAD.bottom);
  const plot = { x: PAD.left, y: PAD.top, width, height };
  const scales: Scales = {
    x: (value) => PAD.left + ((value - x0) / Math.max(1, x1 - x0)) * width,
    y: (value) => PAD.top + ((y1 - value) / Math.max(1, y1 - y0)) * height,
    hover: (node) => ({
      onMouseMove: ({ clientX, clientY }) => {
        const rect = ref.current?.getBoundingClientRect();
        if (!rect) return;
        setTip({
          x: clientX - rect.left + 14,
          y: clientY - rect.top + 14,
          node,
        });
      },
      onMouseLeave: () => setTip(undefined),
    }),
  };
  const { x, y } = scales;

  return (
    <div ref={ref} className="relative h-full" style={{ minHeight: 300 }}>
      <svg
        width={size.width}
        height={size.height}
        className="absolute"
        fill="#fff"
        fontSize={12}
        textAnchor="middle"
      >
        <rect
          {...plot}
          fill="rgba(255,255,255,0.04)"
          stroke="rgba(110,110,128,0.5)"
        />
        <g stroke="rgba(255,255,255,0.12)">
          {yTicks.map(({ at }) => (
            <line
              key={at}
              x1={PAD.left}
              x2={PAD.left + width}
              y1={y(at)}
              y2={y(at)}
            />
          ))}
          {verticalLines &&
            xTicks.map(({ at }) => (
              <line
                key={at}
                x1={x(at)}
                x2={x(at)}
                y1={PAD.top}
                y2={PAD.top + height}
              />
            ))}
        </g>
        <g textAnchor="end">
          {yTicks.map(({ at, label }) => (
            <text key={at} x={PAD.left - 6} y={y(at) + 4}>
              {label}
            </text>
          ))}
        </g>
        {xTicks.map(({ at, label }) => (
          <text key={at} x={x(at)} y={PAD.top + height + 14}>
            {label}
          </text>
        ))}
        <text x={PAD.left + width / 2} y={size.height - 6}>
          {xLabel}
        </text>
        <clipPath id="chart-plot">
          <rect {...plot} />
        </clipPath>
        <g clipPath="url(#chart-plot)" fill="none">
          {drawing(scales)}
        </g>
      </svg>
      {icons?.(scales)}
      {tip && (
        <div
          className="im-tooltip"
          style={{ position: 'absolute', left: tip.x, top: tip.y }}
        >
          {tip.node}
        </div>
      )}
    </div>
  );
};

export default Chart;
