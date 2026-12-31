import {
  CaptureUpdateAction,
  Excalidraw,
  type ExcalidrawImperativeAPI,
} from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import { t, type Language, type Phrase } from 'localisation/translations';
import {
  ChevronDown,
  ChevronUp,
  Circle,
  Eraser,
  GripHorizontal,
  MoveUpRight,
  Pencil,
  Square,
  Trash2,
  Type,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import './DrawingOverlay.css';
import { getSettings } from './store';
import { trackPointer } from './utils';
import { parseJson } from 'utils/trust';

const LANGUAGE_CODES: Record<Language, string> = {
  English: 'en',
  한국어: 'ko-KR',
  German: 'de-DE',
  简体中文: 'zh-CN',
};

const COLORS = ['#ff4d4f', '#ffd43b', '#51cf66', '#4dabf7', '#ffffff'];
const LINE_WIDTHS = [1, 2, 4];

type Tool = 'freedraw' | 'arrow' | 'rectangle' | 'ellipse' | 'text' | 'eraser';

const TOOLS: [Tool, Phrase, LucideIcon][] = [
  ['freedraw', 'DrawPen', Pencil],
  ['arrow', 'DrawArrow', MoveUpRight],
  ['rectangle', 'DrawRectangle', Square],
  ['ellipse', 'DrawEllipse', Circle],
  ['text', 'DrawText', Type],
  ['eraser', 'DrawEraser', Eraser],
];

type Position = { x: number; y: number };
type Saved = { position: Position; collapsed: boolean };

const SAVED = 'xivr-drawing-toolbar';

const loadToolbar = (): Saved => ({
  position: { x: 8, y: 56 },
  collapsed: false,
  ...parseJson<Partial<Saved>>(localStorage.getItem(SAVED) ?? '{}'),
});

type ToolButtonProps = {
  title: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
};

const ToolButton = ({ active, ...props }: ToolButtonProps) => (
  <button
    type="button"
    className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
      active
        ? 'bg-white/25 text-white'
        : 'text-white/70 hover:bg-white/10 hover:text-white'
    }`}
    aria-pressed={active}
    {...props}
  />
);

const Line = () => <div className="my-0.5 h-px w-6 bg-white/15" />;

/**
 * Excalidraw's own toolbar can't be moved and covers the top of the video.
 */
const Toolbar = ({ children }: { children: ReactNode }) => {
  const [{ position, collapsed }, setToolbar] = useState(loadToolbar);
  const ref = useRef<HTMLDivElement>(null);

  const update = (changes: Partial<Saved>) =>
    setToolbar((old) => {
      const next = { ...old, ...changes };
      const parent = ref.current?.parentElement;
      if (ref.current && parent) {
        const { offsetWidth, offsetHeight } = ref.current;
        const inside = (at: number, max: number) =>
          Math.max(0, Math.min(at, max));
        next.position = {
          x: inside(next.position.x, parent.clientWidth - offsetWidth),
          y: inside(next.position.y, parent.clientHeight - offsetHeight),
        };
      }
      localStorage.setItem(SAVED, JSON.stringify(next));
      return next;
    });

  // Keep it inside the video.
  useEffect(() => {
    const onResize = () => update({});
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [collapsed]);

  const drag = (event: PointerEvent) => {
    event.preventDefault();
    const x = event.clientX - position.x;
    const y = event.clientY - position.y;
    trackPointer((move) =>
      update({ position: { x: move.clientX - x, y: move.clientY - y } }),
    );
  };

  const Chevron = collapsed ? ChevronDown : ChevronUp;
  return (
    <div
      ref={ref}
      className="absolute z-10 flex flex-col items-center gap-1 rounded-lg border border-white/10 bg-black/75 p-1 shadow-lg backdrop-blur-sm select-none"
      style={{ left: position.x, top: position.y }}
    >
      <div
        className="flex h-5 w-8 cursor-grab items-center justify-center text-white/50 hover:text-white active:cursor-grabbing"
        title={t('DrawMoveToolbar')}
        onPointerDown={drag}
      >
        <GripHorizontal size={16} />
      </div>
      <ToolButton
        title={t(collapsed ? 'DrawExpandToolbar' : 'DrawCollapseToolbar')}
        onClick={() => update({ collapsed: !collapsed })}
      >
        <Chevron size={16} />
      </ToolButton>
      {!collapsed && children}
    </div>
  );
};

const DrawingOverlay = () => {
  const [excalidraw, setExcalidraw] = useState<ExcalidrawImperativeAPI>();
  const [tool, setTool] = useState<string>('freedraw');
  const [style, setStyle] = useState({
    currentItemStrokeColor: '#ff4d4f',
    currentItemStrokeWidth: 2,
  });

  const changeStyle = (changes: Partial<typeof style>) =>
    excalidraw?.updateScene({
      appState: { ...style, ...changes },
      captureUpdate: CaptureUpdateAction.NEVER,
    });

  return (
    <div
      className="drawing-overlay absolute inset-0 pointer-events-auto"
      onKeyDown={(event) => event.stopPropagation()}
    >
      <Excalidraw
        theme="dark"
        langCode={LANGUAGE_CODES[getSettings().language]}
        excalidrawAPI={setExcalidraw}
        // The keyboard changes these too.
        onChange={(_, state) => {
          setTool(state.activeTool.type);
          setStyle({
            currentItemStrokeColor: state.currentItemStrokeColor,
            currentItemStrokeWidth: state.currentItemStrokeWidth,
          });
        }}
        initialData={{
          appState: {
            ...style,
            viewBackgroundColor: 'transparent',
            activeTool: {
              type: 'freedraw',
              lastActiveTool: null,
              locked: true,
              customType: null,
            },
          },
        }}
        UIOptions={{ tools: { image: false } }}
      />
      <Toolbar>
        <Line />
        {TOOLS.map(([type, phrase, Icon]) => (
          <ToolButton
            key={type}
            title={t(phrase)}
            active={tool === type}
            onClick={() => excalidraw?.setActiveTool({ type, locked: true })}
          >
            <Icon size={16} />
          </ToolButton>
        ))}
        <Line />
        {COLORS.map((color) => (
          <ToolButton
            key={color}
            title={color}
            onClick={() => changeStyle({ currentItemStrokeColor: color })}
          >
            <span
              className={`block h-4 w-4 rounded-full ${
                style.currentItemStrokeColor === color
                  ? 'ring-2 ring-white ring-offset-1 ring-offset-black'
                  : ''
              }`}
              style={{ backgroundColor: color }}
            />
          </ToolButton>
        ))}
        <Line />
        {LINE_WIDTHS.map((width) => (
          <ToolButton
            key={width}
            title={`${t('DrawLineWidth')} ${width}`}
            active={style.currentItemStrokeWidth === width}
            onClick={() => changeStyle({ currentItemStrokeWidth: width })}
          >
            <span
              className="block w-4 rounded-full bg-current"
              style={{ height: width + 1 }}
            />
          </ToolButton>
        ))}
        <Line />
        <ToolButton
          title={t('DrawClear')}
          onClick={() =>
            excalidraw?.updateScene({
              elements: [],
              captureUpdate: CaptureUpdateAction.IMMEDIATELY,
            })
          }
        >
          <Trash2 size={16} />
        </ToolButton>
      </Toolbar>
    </div>
  );
};

export default DrawingOverlay;
