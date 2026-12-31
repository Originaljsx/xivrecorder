/** Dalamud's ImGui widgets, for the CC Stats screens. */
import './imgui.css';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { getAction, getStatus, iconUrl } from './gameData';
import { getJob, jobColor } from './match';
import { parseJson } from 'utils/trust';

type Position = { x: number; y: number };

const inViewport = ({ x, y }: Position, width: number, height: number) => ({
  left: Math.min(x, window.innerWidth - width - 8),
  top: Math.min(y, window.innerHeight - height - 8),
});

export const Tooltip = ({
  x,
  y,
  children,
}: Position & { children: ReactNode }) =>
  createPortal(
    <div className="im-root">
      <div
        className="im-tooltip"
        style={inViewport({ x: x + 14, y: y + 16 }, 300, 120)}
      >
        {children}
      </div>
    </div>,
    document.body,
  );

export const Hover = ({
  tip,
  children,
  className,
  style,
  block = false,
}: {
  tip: ReactNode;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  block?: boolean;
}) => {
  const [at, setAt] = useState<Position>();
  const Tag = block ? 'div' : 'span';
  return (
    <Tag
      className={className}
      style={style}
      onMouseMove={(e) => setAt({ x: e.clientX, y: e.clientY })}
      onMouseLeave={() => setAt(undefined)}
    >
      {children}
      {tip && at && <Tooltip {...at}>{tip}</Tooltip>}
    </Tag>
  );
};

export const ImPopup = ({
  at,
  onClose,
  children,
}: {
  at: Position;
  onClose: () => void;
  children: ReactNode;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const listeners = new AbortController();
    const { signal } = listeners;
    window.addEventListener(
      'mousedown',
      ({ target }) => {
        if (target instanceof Node && !ref.current?.contains(target)) onClose();
      },
      { signal },
    );
    window.addEventListener(
      'keydown',
      ({ key }) => key === 'Escape' && onClose(),
      { signal },
    );
    return () => listeners.abort();
  }, [onClose]);
  return createPortal(
    <div className="im-root">
      <div ref={ref} className="im-popup" style={inViewport(at, 260, 420)}>
        {children}
      </div>
    </div>,
    document.body,
  );
};

export const HelpMarker = ({ text }: { text: string }) => (
  <Hover tip={text} className="im-help">
    (?)
  </Hover>
);

export const Separator = () => <div className="im-separator" />;

/** Text with line breaks. */
export const Lines = ({ text }: { text: string }) =>
  text.split('\n').map((line) => <div key={line}>{line}</div>);

export const ImButton = ({
  children,
  onClick,
  tip,
  icon = false,
  style,
}: {
  children: ReactNode;
  onClick: (e: ReactMouseEvent<HTMLButtonElement>) => void;
  tip?: string;
  icon?: boolean;
  style?: CSSProperties;
}) => (
  <Hover tip={tip}>
    <button
      type="button"
      className={`im-button${icon ? ' im-icon-button' : ''}`}
      onClick={onClick}
      style={style}
    >
      {children}
    </button>
  </Hover>
);

const CheckBox = ({ checked }: { checked: boolean }) => (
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
);

export const ImCheckbox = ({
  checked,
  onChange,
  label,
  tip,
  help,
  toggle = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  tip?: string;
  /** Behind a (?) after the label. */
  help?: string;
  toggle?: boolean;
}) => {
  return (
    <span className="inline-flex items-center">
      <Hover tip={tip}>
        <span
          className="im-checkbox"
          role={toggle ? 'switch' : 'checkbox'}
          aria-checked={checked}
          tabIndex={0}
          onClick={() => onChange(!checked)}
          onKeyDown={({ key }) => {
            if (key === ' ' || key === 'Enter') onChange(!checked);
          }}
        >
          {toggle ? (
            <span className={`im-toggle${checked ? ' on' : ''}`} />
          ) : (
            <CheckBox checked={checked} />
          )}
          {label && <span>{label}</span>}
        </span>
      </Hover>
      {help && <HelpMarker text={help} />}
    </span>
  );
};

export const ImCombo = <T extends string>({
  value,
  options,
  onChange,
  label = (option) => option,
  width = 160,
}: {
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
  label?: (option: T) => string;
  width?: number | string;
}) => (
  <span className="im-combo" style={{ width }}>
    <select
      value={value}
      onChange={(e) => {
        const chosen = options[e.target.selectedIndex];
        if (chosen !== undefined) onChange(chosen);
      }}
    >
      {options.map((option) => (
        <option key={option} value={option}>
          {label(option)}
        </option>
      ))}
    </select>
    <span className="im-combo-arrow">▼</span>
  </span>
);

export const ImInput = ({
  value,
  onChange,
  hint,
  width = 200,
}: {
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  width?: number;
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
  onChange: (tab: T) => void;
}) => (
  <div className="im-tabbar">
    {tabs.map((tab) => (
      <button
        key={tab}
        type="button"
        className={`im-tab${tab === active ? ' active' : ''}`}
        onClick={() => onChange(tab)}
      >
        {tab}
      </button>
    ))}
  </div>
);

/** Once one icon fails, the others show text right away. */
let offline = false;

const Icon = ({
  icon,
  name,
  size,
  color,
}: {
  icon: number | undefined;
  /** Shown if there's no icon. */
  name: string;
  size: number;
  color: string;
}) => {
  const [failed, setFailed] = useState(offline);
  if (!icon || failed) {
    return (
      <span
        className="im-job-fallback"
        style={{ width: size, height: size, background: color }}
      >
        {name}
      </span>
    );
  }
  return (
    <img
      className="im-job-icon"
      src={iconUrl(icon)}
      alt={name}
      width={size}
      height={size}
      draggable={false}
      onError={() => {
        offline = true;
        setFailed(true);
      }}
    />
  );
};

export const JobIcon = ({
  job = '?',
  size = 24,
}: {
  job?: string | undefined;
  size?: number;
}) => (
  <Icon icon={getJob(job)?.icon} name={job} size={size} color={jobColor(job)} />
);

export const ActionIcon = ({
  id,
  size = 24,
}: {
  id: number;
  size?: number;
}) => <Icon icon={getAction(id)?.icon} name="?" size={size} color="#555" />;

export const StatusIcon = ({
  id,
  size = 24,
}: {
  id: number;
  size?: number;
}) => <Icon icon={getStatus(id)?.icon} name="?" size={size} color="#555" />;

export const MedkitIcon = () => (
  <span
    className="im-job-fallback"
    style={{
      width: 24,
      height: 24,
      background: '#2f7d32',
      color: '#fff',
      fontSize: 17,
    }}
  >
    +
  </span>
);

export type ImColumn<T> = {
  id: string;
  /** `\n` for line breaks. */
  header: string;
  tip?: string;
  /** Right if not set, with numbers of equal width. */
  align?: 'left' | 'center';
  width?: number;
  /** Off until it's chosen in the menu. */
  optional?: boolean;
  /** Can't be hidden. */
  fixed?: boolean;
  /** Fills the space that's left. */
  stretch?: boolean;
  render: (row: T) => ReactNode;
  sort?: (row: T) => number | string | undefined;
};

type Sort = { id: string; ascending: boolean };

const compare = (a: string | number, b: string | number) =>
  typeof a === 'string' || typeof b === 'string'
    ? String(a).localeCompare(String(b))
    : a - b;

const useHiddenColumns = (tableId: string) => {
  const key = `xivr.ccstats.cols.${tableId}`;
  const [hidden, setHidden] = useState<Partial<Record<string, boolean>>>(() =>
    parseJson(localStorage.getItem(key) ?? '{}'),
  );
  return {
    hidden,
    setHidden: (next: typeof hidden) => {
      setHidden(next);
      localStorage.setItem(key, JSON.stringify(next));
    },
  };
};

export const ImTable = <T,>({
  tableId,
  columns,
  rows,
  rowKey,
  rowStyle,
  onRowClick,
  onRowContextMenu,
  isPinned = () => false,
  defaultSort,
  sortable = true,
  borders = false,
  hoverRows = false,
  style = { width: '100%' },
}: {
  tableId: string;
  columns: ImColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  rowStyle?: (row: T) => CSSProperties;
  onRowClick?: (row: T) => void;
  onRowContextMenu?: (row: T, at: Position) => void;
  /** Rows to keep above the sorted ones. */
  isPinned?: (row: T) => boolean;
  defaultSort?: Sort;
  sortable?: boolean;
  borders?: boolean;
  hoverRows?: boolean;
  style?: CSSProperties;
}) => {
  const [sort, setSort] = useState(defaultSort);
  const [menu, setMenu] = useState<Position>();
  const { hidden, setHidden } = useHiddenColumns(tableId);

  const isHidden = (c: ImColumn<T>) =>
    !c.fixed && (hidden[c.id] ?? c.optional ?? false);
  const visible = columns.filter((c) => !isHidden(c));

  const sorted = useMemo(() => {
    const valueOf = columns.find((c) => c.id === sort?.id)?.sort;
    if (!sort || !valueOf) return rows;
    const direction = sort.ascending ? 1 : -1;
    const body = rows
      .filter((row) => !isPinned(row))
      .map((row) => ({ row, value: valueOf(row) ?? -Infinity }))
      .sort((a, b) => direction * compare(a.value, b.value));
    return [...rows.filter(isPinned), ...body.map(({ row }) => row)];
  }, [rows, sort, columns]);

  const sortBy = ({ id, sort: value }: ImColumn<T>) => {
    if (!sortable || !value) return;
    setSort({ id, ascending: sort?.id !== id || !sort.ascending });
  };

  return (
    <>
      <table
        className={`im-table${sortable ? ' im-sortable' : ''}${borders ? ' im-borders' : ''}`}
        style={style}
      >
        <thead>
          <tr
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu({ x: e.clientX, y: e.clientY });
            }}
          >
            {visible.map((c) => (
              <th
                key={c.id}
                style={{
                  textAlign: c.align ?? 'right',
                  minWidth: c.width,
                  width: c.stretch ? undefined : c.width,
                }}
                onClick={() => sortBy(c)}
              >
                <Hover tip={c.tip} block>
                  {c.header.split('\n').map((line, i, lines) => (
                    <div key={line}>
                      {line}
                      {i === lines.length - 1 && sort?.id === c.id && (
                        <span className="im-sort-arrow">
                          {sort.ascending ? '▲' : '▼'}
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
          {sorted.map((row) => (
            <tr
              key={rowKey(row)}
              className={hoverRows || onRowClick ? 'im-row-hover' : ''}
              style={rowStyle?.(row)}
              onClick={() => onRowClick?.(row)}
              onContextMenu={(e) => {
                if (!onRowContextMenu) return;
                e.preventDefault();
                onRowContextMenu(row, { x: e.clientX, y: e.clientY });
              }}
            >
              {visible.map((c) => (
                <td
                  key={c.id}
                  className={c.align ? undefined : 'im-num'}
                  style={{ textAlign: c.align }}
                >
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {menu && (
        <ImPopup at={menu} onClose={() => setMenu(undefined)}>
          {columns.map((c) => (
            <div
              key={c.id}
              className={`im-menu-item${c.fixed ? ' im-disabled' : ''}`}
              onClick={() => {
                if (!c.fixed) setHidden({ ...hidden, [c.id]: !isHidden(c) });
              }}
            >
              <span style={{ width: 12 }}>{isHidden(c) ? '' : '✓'}</span>
              {c.header.replaceAll('\n', ' ')}
            </div>
          ))}
          <Separator />
          <div
            className="im-menu-item"
            onClick={() => {
              setHidden({});
              setSort(defaultSort);
              setMenu(undefined);
            }}
          >
            <span style={{ width: 12 }} />
            Reset to defaults
          </div>
        </ImPopup>
      )}
    </>
  );
};
