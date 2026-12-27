/**
 * Small set of React widgets that reproduce Dalamud's ImGui look so the
 * CC Stats screens match the PvpStats plugin windows.
 */
import React, {
  CSSProperties,
  ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import './imgui.css';
import { CC, getJob, jobColor } from './ccData';
import { getAction, getStatus, iconUrl } from './xivGameData';

/* ------------------------------------------------------------------ */
/* Tooltip / popup                                                     */
/* ------------------------------------------------------------------ */

const clampToViewport = (x: number, y: number, w = 300, h = 120) => ({
  left: Math.min(x, window.innerWidth - w - 8),
  top: Math.min(y, window.innerHeight - h - 8),
});

/** An ImGui tooltip next to the mouse. */
export const Tooltip = ({
  x,
  y,
  children,
}: {
  x: number;
  y: number;
  children: ReactNode;
}) =>
  createPortal(
    <div className="im-root">
      <div className="im-tooltip" style={clampToViewport(x + 14, y + 16)}>
        {children}
      </div>
    </div>,
    document.body,
  );

/** Wraps children; shows an ImGui tooltip next to the mouse on hover. */
export const Hover = ({
  tip,
  children,
  className,
  style,
  block,
}: {
  tip: ReactNode;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  block?: boolean;
}) => {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const Tag = block ? 'div' : 'span';
  if (tip === null || tip === undefined || tip === '') {
    return (
      <Tag className={className} style={style}>
        {children}
      </Tag>
    );
  }
  return (
    <Tag
      className={className}
      style={style}
      onMouseMove={(e) => setPos({ x: e.clientX, y: e.clientY })}
      onMouseLeave={() => setPos(null)}
    >
      {children}
      {pos && (
        <Tooltip x={pos.x} y={pos.y}>
          {tip}
        </Tooltip>
      )}
    </Tag>
  );
};

/** Floating popup (ImGui.BeginPopup) at a screen position. */
export const ImPopup = ({
  x,
  y,
  onClose,
  children,
}: {
  x: number;
  y: number;
  onClose: () => void;
  children: ReactNode;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', down);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('mousedown', down);
      window.removeEventListener('keydown', key);
    };
  }, [onClose]);
  return createPortal(
    <div className="im-root">
      <div
        ref={ref}
        className="im-popup"
        style={clampToViewport(x, y, 260, 420)}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
};

/* ------------------------------------------------------------------ */
/* Basic widgets                                                       */
/* ------------------------------------------------------------------ */

export const HelpMarker = ({ text }: { text: ReactNode }) => (
  <Hover tip={text} className="im-help">
    (?)
  </Hover>
);

export const Separator = () => <div className="im-separator" />;

export const HeaderText = ({ children }: { children: ReactNode }) => (
  <div style={{ color: CC.header }}>{children}</div>
);

export const ImButton = ({
  children,
  onClick,
  tip,
  disabled,
  icon,
  style,
}: {
  children: ReactNode;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  tip?: ReactNode;
  disabled?: boolean;
  icon?: boolean;
  style?: CSSProperties;
}) => (
  <Hover tip={tip}>
    <button
      type="button"
      className={`im-button${icon ? ' im-icon-button' : ''}`}
      onClick={onClick}
      disabled={disabled}
      style={style}
    >
      {children}
    </button>
  </Hover>
);

export const ImCheckbox = ({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: ReactNode;
}) => (
  <span
    className="im-checkbox"
    role="checkbox"
    aria-checked={checked}
    tabIndex={0}
    onClick={() => onChange(!checked)}
    onKeyDown={(e) => {
      if (e.key === ' ' || e.key === 'Enter') onChange(!checked);
    }}
  >
    <span className="im-checkbox-box">
      {checked && (
        <svg className="im-checkbox-mark" viewBox="0 0 12 12">
          <path
            d="M1.5 6.5 L4.5 9.5 L10.5 2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      )}
    </span>
    {label !== undefined && <span>{label}</span>}
  </span>
);

export const ImToggle = ({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: ReactNode;
}) => (
  <span
    className="im-checkbox"
    role="switch"
    aria-checked={checked}
    tabIndex={0}
    onClick={() => onChange(!checked)}
    onKeyDown={(e) => {
      if (e.key === ' ' || e.key === 'Enter') onChange(!checked);
    }}
  >
    <span className={`im-toggle${checked ? ' on' : ''}`} />
    {label !== undefined && <span>{label}</span>}
  </span>
);

export const ImCombo = <T extends string>({
  value,
  options,
  onChange,
  width = 160,
}: {
  value: T;
  options: readonly T[] | { value: T; label: string }[];
  onChange: (v: T) => void;
  width?: number | string;
}) => {
  const opts = (options as readonly unknown[]).map((o) =>
    typeof o === 'string'
      ? { value: o as T, label: o }
      : (o as { value: T; label: string }),
  );
  return (
    <span className="im-combo" style={{ width }}>
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {opts.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <span className="im-combo-arrow">▼</span>
    </span>
  );
};

export const ImInput = ({
  value,
  onChange,
  hint,
  width = 200,
}: {
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  width?: number | string;
}) => (
  <input
    className="im-input"
    style={{ width }}
    value={value}
    placeholder={hint}
    spellCheck={false}
    onChange={(e) => onChange(e.target.value)}
  />
);

export const ImTabBar = <T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: readonly T[];
  active: T;
  onChange: (t: T) => void;
}) => (
  <div className="im-tabbar">
    {tabs.map((t) => (
      <button
        key={t}
        type="button"
        className={`im-tab${t === active ? ' active' : ''}`}
        onClick={() => onChange(t)}
      >
        {t}
      </button>
    ))}
  </div>
);

/* ------------------------------------------------------------------ */
/* Icons                                                               */
/* ------------------------------------------------------------------ */

let remoteIconsBroken = false;

const RemoteIcon = ({
  src,
  size,
  fallback,
  alt,
}: {
  src: string;
  size: number;
  fallback: ReactNode;
  alt: string;
}) => {
  const [failed, setFailed] = useState(remoteIconsBroken);
  if (failed) return <>{fallback}</>;
  return (
    <img
      className="im-job-icon"
      src={src}
      alt={alt}
      width={size}
      height={size}
      // Status icons are 3:4.
      style={{ objectFit: 'contain' }}
      draggable={false}
      onError={() => {
        remoteIconsBroken = true;
        setFailed(true);
      }}
    />
  );
};

export const JobIcon = ({
  job,
  size = 24,
}: {
  job?: string;
  size?: number;
}) => {
  const info = getJob(job);
  const fallback = (
    <span
      className="im-job-fallback"
      style={{ width: size, height: size, background: jobColor(job) }}
    >
      {job ?? '?'}
    </span>
  );
  if (!info) return fallback;
  return (
    <RemoteIcon
      src={iconUrl(info.icon)}
      size={size}
      alt={info.abbr}
      fallback={fallback}
    />
  );
};

export const ActionIcon = ({
  id,
  status,
  size = 24,
}: {
  id: number;
  status?: boolean;
  size?: number;
}) => {
  const row = status ? getStatus(id) : getAction(id);
  const fallback = (
    <span
      className="im-job-fallback"
      style={{ width: size, height: size, background: '#555', color: '#ddd' }}
    >
      ?
    </span>
  );
  if (!row) return fallback;
  return (
    <RemoteIcon
      src={iconUrl(row.icon)}
      size={size}
      alt={row.name}
      fallback={fallback}
    />
  );
};

/** Medicine kit stand-in (PvpStats draws a cropped world texture). */
export const MedkitIcon = ({ size = 24 }: { size?: number }) => (
  <span
    className="im-job-fallback"
    style={{
      width: size,
      height: size,
      background: '#2f7d32',
      color: '#fff',
      fontSize: size * 0.7,
    }}
  >
    +
  </span>
);

/* ------------------------------------------------------------------ */
/* Window                                                              */
/* ------------------------------------------------------------------ */

export const ImWindow = ({
  title,
  onClose,
  children,
  className,
  style,
  bodyStyle,
  onTitleMouseDown,
  collapsed,
  onToggleCollapse,
  rootRef,
}: {
  title: ReactNode;
  rootRef?: React.Ref<HTMLDivElement>;
  /** Shows only the title bar; the body stays mounted, so nothing resets. */
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  bodyStyle?: CSSProperties;
  onTitleMouseDown?: (e: React.MouseEvent) => void;
}) => (
  <div
    ref={rootRef}
    className={`im-root im-window ${className ?? ''}`}
    style={style}
  >
    <div className="im-titlebar" onMouseDown={onTitleMouseDown}>
      {onToggleCollapse ? (
        <button
          type="button"
          className="im-titlebar-btn"
          title={collapsed ? 'Expand' : 'Collapse (keeps your place)'}
          style={{ fontSize: 9 }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={onToggleCollapse}
        >
          {collapsed ? '▶' : '▼'}
        </button>
      ) : (
        <span style={{ fontSize: 9 }}>▼</span>
      )}
      <span className="im-titlebar-title" onDoubleClick={onToggleCollapse}>
        {title}
      </span>
      {onClose && (
        <button
          type="button"
          className="im-titlebar-btn"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={onClose}
        >
          ✕
        </button>
      )}
    </div>
    <div
      className="im-window-body"
      style={collapsed ? { ...bodyStyle, display: 'none' } : bodyStyle}
    >
      {children}
    </div>
  </div>
);

/* ------------------------------------------------------------------ */
/* Table                                                               */
/* ------------------------------------------------------------------ */

export type ImColumn<T> = {
  id: string;
  /** Header text; `\n` breaks lines like PvpStats headers. */
  header: string;
  /** Shown when the header is pointed at. */
  tip?: string;
  /** Name in the right-click column menu. */
  name?: string;
  align?: 'left' | 'center' | 'right';
  width?: number;
  defaultHide?: boolean;
  noHide?: boolean;
  /** ImGuiTableColumnFlags.WidthStretch: takes the leftover width. */
  stretch?: boolean;
  render: (row: T) => ReactNode;
  sort?: (row: T) => number | string | undefined;
};

type SortState = { id: string; asc: boolean } | null;

const hiddenKey = (tableId: string) => `xivr.ccstats.cols.${tableId}`;

export function ImTable<T>({
  tableId,
  columns,
  rows,
  rowKey,
  rowStyle,
  onRowClick,
  onRowContextMenu,
  pinTop,
  defaultSort = null,
  sortable = true,
  hideable = true,
  borders = false,
  hoverRows = false,
  style,
  headerStyle,
}: {
  tableId: string;
  columns: ImColumn<T>[];
  rows: T[];
  rowKey: (row: T, i: number) => string;
  rowStyle?: (row: T) => CSSProperties | undefined;
  onRowClick?: (row: T) => void;
  onRowContextMenu?: (row: T, e: React.MouseEvent) => void;
  /** Rows that stay above the sorted body (e.g. team totals). */
  pinTop?: (row: T) => boolean;
  defaultSort?: SortState;
  sortable?: boolean;
  hideable?: boolean;
  borders?: boolean;
  hoverRows?: boolean;
  style?: CSSProperties;
  headerStyle?: CSSProperties;
}) {
  const [sort, setSort] = useState<SortState>(defaultSort);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [hidden, setHidden] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem(hiddenKey(tableId));
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return {};
  });

  const isHidden = (c: ImColumn<T>) =>
    !c.noHide && (hidden[c.id] ?? Boolean(c.defaultHide));

  const toggleHidden = (c: ImColumn<T>) => {
    const next = { ...hidden, [c.id]: !isHidden(c) };
    setHidden(next);
    try {
      window.localStorage.setItem(hiddenKey(tableId), JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const visible = columns.filter((c) => !isHidden(c));

  const sorted = useMemo(() => {
    const top = pinTop ? rows.filter(pinTop) : [];
    const body = pinTop ? rows.filter((r) => !pinTop(r)) : [...rows];
    const col = sort && columns.find((c) => c.id === sort.id);
    if (col && col.sort) {
      const f = col.sort;
      body.sort((a, b) => {
        const va = f(a);
        const vb = f(b);
        if (va === vb) return 0;
        if (va === undefined) return 1;
        if (vb === undefined) return -1;
        const cmp =
          typeof va === 'string' && typeof vb === 'string'
            ? va.localeCompare(vb)
            : (va as number) - (vb as number);
        return sort!.asc ? cmp : -cmp;
      });
    }
    return [...top, ...body];
  }, [rows, sort, columns, pinTop]);

  const clickHeader = (c: ImColumn<T>) => {
    if (!sortable || !c.sort) return;
    setSort((s) =>
      s && s.id === c.id ? { id: c.id, asc: !s.asc } : { id: c.id, asc: true },
    );
  };

  const alignOf = (c: ImColumn<T>) => c.align ?? 'right';

  return (
    <>
      <table
        className={`im-table${sortable ? ' im-sortable' : ''}${borders ? ' im-borders' : ''}`}
        style={style}
      >
        <thead>
          <tr
            onContextMenu={(e) => {
              if (!hideable) return;
              e.preventDefault();
              setMenu({ x: e.clientX, y: e.clientY });
            }}
          >
            {visible.map((c) => (
              <th
                key={c.id}
                style={{
                  textAlign: alignOf(c),
                  minWidth: c.width,
                  width: c.stretch ? undefined : c.width,
                  ...headerStyle,
                }}
                onClick={() => clickHeader(c)}
              >
                <Hover tip={c.tip} block>
                  {c.header.split('\n').map((line, i) => (
                    // eslint-disable-next-line react/no-array-index-key
                    <div key={i}>
                      {line}
                      {i === c.header.split('\n').length - 1 &&
                        sort?.id === c.id && (
                          <span className="im-sort-arrow">
                            {sort.asc ? '▲' : '▼'}
                          </span>
                        )}
                    </div>
                  ))}
                </Hover>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, i) => (
            <tr
              key={rowKey(row, i)}
              className={hoverRows || onRowClick ? 'im-row-hover' : undefined}
              style={rowStyle?.(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              onContextMenu={
                onRowContextMenu
                  ? (e) => {
                      e.preventDefault();
                      onRowContextMenu(row, e);
                    }
                  : undefined
              }
            >
              {visible.map((c) => (
                <td
                  key={c.id}
                  className={alignOf(c) === 'right' ? 'im-num' : undefined}
                  style={{ textAlign: alignOf(c) }}
                >
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {menu && (
        <ImPopup x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          {columns.map((c) => (
            <div
              key={c.id}
              className="im-menu-item"
              style={
                c.noHide ? { color: 'var(--im-text-disabled)' } : undefined
              }
              onClick={() => {
                if (!c.noHide) toggleHidden(c);
              }}
            >
              <span style={{ width: 12 }}>{isHidden(c) ? '' : '✓'}</span>
              {c.name ?? c.header.replace(/\n/g, ' ')}
            </div>
          ))}
          <div className="im-separator" />
          <div
            className="im-menu-item"
            onClick={() => {
              setHidden({});
              setSort(defaultSort);
              try {
                window.localStorage.removeItem(hiddenKey(tableId));
              } catch {
                // ignore
              }
              setMenu(null);
            }}
          >
            <span style={{ width: 12 }} />
            Reset to defaults
          </div>
        </ImPopup>
      )}
    </>
  );
}
