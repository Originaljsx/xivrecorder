import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { t } from '../lang';
import { trackPointer } from '../utils';

/** Nothing clickable may be under this. */
const APP_TITLE_BAR = 34;

export type Size = { width: number; height: number };

const fit = ({ width, height }: Size): Size => ({
  width: Math.min(width, window.innerWidth - 20),
  height: Math.min(height, window.innerHeight - APP_TITLE_BAR - 10),
});

const FloatingWindow = ({
  title,
  size,
  minSize,
  layer,
  isOnTop,
  onFocus,
  onClose,
  onResize,
  collapsed = false,
  onCollapse,
  children,
}: {
  title: ReactNode;
  /** As large as what's in it if not set. */
  size: Size | undefined;
  minSize: Size;
  /** Windows below this one. */
  layer: number;
  isOnTop: boolean;
  onFocus: () => void;
  onClose: () => void;
  /** Dragged by its corner. */
  onResize: (size: Size) => void;
  collapsed?: boolean;
  onCollapse: (collapsed: boolean) => void;
  children: ReactNode;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({
    x: Math.max(20, (window.innerWidth - 935) / 2) + layer * 24,
    y: Math.max(40, (window.innerHeight - 900) / 2) + layer * 24,
  });
  const { width, height } = size ? fit(size) : {};

  /** Keeps the title bar on screen, so its buttons can always be clicked. */
  const moveTo = (x: number, y: number) => {
    const { offsetWidth = 0 } = ref.current ?? {};
    const maxX = Math.max(0, window.innerWidth - offsetWidth);
    const maxY = Math.max(APP_TITLE_BAR, window.innerHeight - 30);
    setPosition({
      x: Math.max(0, Math.min(x, maxX)),
      y: Math.max(APP_TITLE_BAR, Math.min(y, maxY)),
    });
  };
  const refit = () => {
    const tall = ref.current?.offsetHeight ?? 0;
    moveTo(position.x, Math.min(position.y, window.innerHeight - tall - 4));
  };
  useLayoutEffect(refit, [collapsed, width, height]);
  useEffect(() => {
    window.addEventListener('resize', refit);
    return () => window.removeEventListener('resize', refit);
  });

  useEffect(() => {
    const onKeyDown = ({ key }: KeyboardEvent) => {
      if (key === 'Escape' && isOnTop && !collapsed) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [collapsed, isOnTop, onClose]);

  const startDrag = (e: PointerEvent) => {
    if (e.target instanceof Element && e.target.closest('button')) return;
    const x = e.clientX - position.x;
    const y = e.clientY - position.y;
    trackPointer((move) => moveTo(move.clientX - x, move.clientY - y));
  };

  const minimums = fit(minSize);
  /** The browser writes the new size in the style. */
  const saveSize = () => {
    const { offsetWidth, offsetHeight, style } = ref.current ?? {};
    if (!style || !offsetWidth || !offsetHeight || collapsed) return;
    const isSet = (now: string, was?: number) =>
      now.endsWith('px') && now !== `${was}px`;
    if (isSet(style.width, width) || isSet(style.height, height)) {
      onResize({ width: offsetWidth, height: offsetHeight });
    }
  };

  return (
    <div
      ref={ref}
      onPointerDownCapture={onFocus}
      onPointerUp={saveSize}
      className="im-root im-window fixed overflow-hidden"
      style={{
        ...(collapsed
          ? { width: 360 }
          : {
              width: width ?? 'max-content',
              height,
              minWidth: minimums.width,
              minHeight: minimums.height,
              resize: 'both',
            }),
        left: position.x,
        top: position.y,
        maxWidth: '98vw',
        maxHeight: `calc(100vh - ${APP_TITLE_BAR}px)`,
        zIndex: 50 + layer,
        boxShadow: '0 8px 30px rgba(0,0,0,0.6)',
      }}
    >
      <div className="im-titlebar" onPointerDown={startDrag}>
        <button
          type="button"
          className="im-titlebar-btn"
          title={t(collapsed ? 'Expand' : 'Collapse (keeps your place)')}
          style={{ fontSize: 9 }}
          onClick={() => onCollapse(!collapsed)}
        >
          {collapsed ? '▶' : '▼'}
        </button>
        <span
          className="im-titlebar-title"
          onDoubleClick={() => onCollapse(!collapsed)}
        >
          {title}
        </span>
        <button type="button" className="im-titlebar-btn" onClick={onClose}>
          ✕
        </button>
      </div>
      <div
        className="im-window-body"
        style={{ display: collapsed ? 'none' : undefined }}
      >
        {children}
      </div>
    </div>
  );
};

export default FloatingWindow;
