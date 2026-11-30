import React, { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import { Language, Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';

export type DrawingTool =
  | 'freedraw'
  | 'arrow'
  | 'rectangle'
  | 'ellipse'
  | 'text'
  | 'eraser';

interface DrawingToolbarProps {
  language: Language;
  tool: string;
  color: string;
  strokeWidth: number;
  onToolChange: (tool: DrawingTool) => void;
  onColorChange: (color: string) => void;
  onStrokeWidthChange: (width: number) => void;
  onClear: () => void;
}

type Position = { x: number; y: number };

const STORAGE_KEY = 'xivr-drawing-toolbar';
const DEFAULT_POSITION: Position = { x: 8, y: 56 };

export const DRAWING_COLORS = [
  '#ff4d4f', // red
  '#ffd43b', // yellow
  '#51cf66', // green
  '#4dabf7', // blue
  '#ffffff', // white
];

const STROKE_WIDTHS = [1, 2, 4];

const TOOLS: { tool: DrawingTool; phrase: Phrase; icon: React.ReactNode }[] = [
  { tool: 'freedraw', phrase: Phrase.DrawPen, icon: <Pencil size={16} /> },
  { tool: 'arrow', phrase: Phrase.DrawArrow, icon: <MoveUpRight size={16} /> },
  {
    tool: 'rectangle',
    phrase: Phrase.DrawRectangle,
    icon: <Square size={16} />,
  },
  { tool: 'ellipse', phrase: Phrase.DrawEllipse, icon: <Circle size={16} /> },
  { tool: 'text', phrase: Phrase.DrawText, icon: <Type size={16} /> },
  { tool: 'eraser', phrase: Phrase.DrawEraser, icon: <Eraser size={16} /> },
];

type SavedState = { position: Position; collapsed: boolean };

const loadSaved = (): SavedState => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        typeof parsed?.position?.x === 'number' &&
        typeof parsed?.position?.y === 'number'
      ) {
        return { position: parsed.position, collapsed: !!parsed.collapsed };
      }
    }
  } catch {
    // Storage can be unavailable; fall back to the defaults.
  }

  return { position: DEFAULT_POSITION, collapsed: false };
};

const save = (state: SavedState) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Not important if this fails.
  }
};

/**
 * A small floating toolbar for the drawing overlay. It replaces Excalidraw's
 * own UI, which is large, can't be moved and covers the top of the video.
 * It can be dragged by its handle and collapsed down to just the handle.
 */
export const DrawingToolbar: React.FC<DrawingToolbarProps> = ({
  language,
  tool,
  color,
  strokeWidth,
  onToolChange,
  onColorChange,
  onStrokeWidthChange,
  onClear,
}) => {
  const [saved] = useState(loadSaved);
  const [position, setPosition] = useState<Position>(saved.position);
  const [collapsed, setCollapsed] = useState(saved.collapsed);
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);

  const t = (phrase: Phrase) => getLocalePhrase(language, phrase);

  // Keep the toolbar inside the video area, e.g. after the window shrinks or
  // when it is expanded near the bottom edge.
  const clamp = (pos: Position): Position => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return pos;
    const maxX = Math.max(0, parent.clientWidth - el.offsetWidth);
    const maxY = Math.max(0, parent.clientHeight - el.offsetHeight);
    return {
      x: Math.min(Math.max(0, pos.x), maxX),
      y: Math.min(Math.max(0, pos.y), maxY),
    };
  };

  useEffect(() => {
    setPosition((prev) => clamp(prev));
    const onResize = () => setPosition((prev) => clamp(prev));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapsed]);

  useEffect(() => {
    save({ position, collapsed });
  }, [position, collapsed]);

  const onHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { dx: e.clientX - position.x, dy: e.clientY - position.y };
  };

  const onHandlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    e.stopPropagation();
    setPosition(
      clamp({ x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy }),
    );
  };

  const onHandlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    e.stopPropagation();
    e.currentTarget.releasePointerCapture(e.pointerId);
    drag.current = null;
  };

  const buttonClass = (active: boolean) =>
    `flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
      active
        ? 'bg-white/25 text-white'
        : 'text-white/70 hover:bg-white/10 hover:text-white'
    }`;

  return (
    <div
      ref={ref}
      className="absolute z-10 flex flex-col items-center gap-1 rounded-lg border border-white/10 bg-black/75 p-1 shadow-lg backdrop-blur-sm select-none"
      style={{ left: position.x, top: position.y }}
      // Don't let clicks on the toolbar start a stroke on the canvas.
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div
        className="flex h-5 w-8 cursor-grab items-center justify-center text-white/50 hover:text-white active:cursor-grabbing"
        title={t(Phrase.DrawMoveToolbar)}
        onPointerDown={onHandlePointerDown}
        onPointerMove={onHandlePointerMove}
        onPointerUp={onHandlePointerUp}
        onPointerCancel={onHandlePointerUp}
      >
        <GripHorizontal size={16} />
      </div>

      <button
        type="button"
        className={buttonClass(false)}
        title={t(
          collapsed ? Phrase.DrawExpandToolbar : Phrase.DrawCollapseToolbar,
        )}
        aria-label={t(
          collapsed ? Phrase.DrawExpandToolbar : Phrase.DrawCollapseToolbar,
        )}
        onClick={() => setCollapsed(!collapsed)}
      >
        {collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
      </button>

      {!collapsed && (
        <>
          <div className="my-0.5 h-px w-6 bg-white/15" />

          {TOOLS.map((item) => (
            <button
              key={item.tool}
              type="button"
              className={buttonClass(tool === item.tool)}
              title={t(item.phrase)}
              aria-label={t(item.phrase)}
              aria-pressed={tool === item.tool}
              onClick={() => onToolChange(item.tool)}
            >
              {item.icon}
            </button>
          ))}

          <div className="my-0.5 h-px w-6 bg-white/15" />

          {DRAWING_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={buttonClass(false)}
              title={c}
              aria-label={c}
              aria-pressed={color === c}
              onClick={() => onColorChange(c)}
            >
              <span
                className={`block h-4 w-4 rounded-full ${
                  color === c
                    ? 'ring-2 ring-white ring-offset-1 ring-offset-black'
                    : ''
                }`}
                style={{ backgroundColor: c }}
              />
            </button>
          ))}

          <div className="my-0.5 h-px w-6 bg-white/15" />

          {STROKE_WIDTHS.map((w) => (
            <button
              key={w}
              type="button"
              className={buttonClass(strokeWidth === w)}
              title={t(Phrase.DrawLineWidth)}
              aria-label={`${t(Phrase.DrawLineWidth)} ${w}`}
              aria-pressed={strokeWidth === w}
              onClick={() => onStrokeWidthChange(w)}
            >
              <span
                className="block w-4 rounded-full bg-current"
                style={{ height: w + 1 }}
              />
            </button>
          ))}

          <div className="my-0.5 h-px w-6 bg-white/15" />

          <button
            type="button"
            className={buttonClass(false)}
            title={t(Phrase.DrawClear)}
            aria-label={t(Phrase.DrawClear)}
            onClick={onClear}
          >
            <Trash2 size={16} />
          </button>
        </>
      )}
    </div>
  );
};
