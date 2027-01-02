/** Dalamud's ImGui widgets, for the CC Stats screens. */
import './imgui.css';
import {
  Fragment,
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
import { t } from '../lang';
import { parseJson } from '../trust';

/** Fixed text is translated here, so the pages can pass it in English. */
const shown = (node: ReactNode) => (typeof node === 'string' ? t(node) : node);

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
        style={{
          left: Math.min(x + 14, window.innerWidth - 308),
          top: y + 16,
          // moved up by as much as its own height needs
          transform: `translateY(min(0px, calc(100vh - ${y + 24}px - 100%)))`,
        }}
      >
        {children}
      </div>
    </div>,
    document.body,
  );

/** Text with elements in place of `{0}`, `{1}`... */
export const Phrase = ({
  text,
  parts,
}: {
  text: string;
  parts: ReactNode[];
}) => (
  <span className="inline-flex flex-wrap items-center whitespace-pre-wrap">
    {t(text, ...parts.map((_, i) => `{${i}}`))
      .split(/(\{\d\})/)
      .filter(Boolean)
      .map((piece) => {
        const index = /^\{(\d)\}$/.exec(piece)?.[1];
        return (
          <Fragment key={piece}>
            {index ? parts[Number(index)] : <span>{piece}</span>}
          </Fragment>
        );
      })}
  </span>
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
      {tip && at && <Tooltip {...at}>{shown(tip)}</Tooltip>}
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
  disabled = false,
  style,
}: {
  children: ReactNode;
  onClick: (e: ReactMouseEvent<HTMLButtonElement>) => void;
  tip?: string;
  icon?: boolean;
  disabled?: boolean;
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
      {shown(children)}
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
          {label && <span>{shown(label)}</span>}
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
  <span
    className={`im-combo${typeof width === 'number' ? ' shrink-0' : ''}`}
    style={{ width }}
  >
    <select
      value={value}
      onChange={(e) => {
        const chosen = options[e.target.selectedIndex];
        if (chosen !== undefined) onChange(chosen);
      }}
    >
      {options.map((option) => (
        <option key={option} value={option}>
          {t(label(option))}
        </option>
      ))}
    </select>
    <span className="im-combo-arrow">▼</span>
  </span>
);

export const ImInput = ({
  value,
  onChange,
  onEnter,
  hint,
  width = 200,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  onEnter?: () => void;
  hint?: string;
  width?: number | string;
  autoFocus?: boolean;
}) => (
  <input
    className="im-input"
    style={{ width }}
    value={value}
    placeholder={hint && t(hint)}
    spellCheck={false}
    autoFocus={autoFocus}
    onChange={(e) => onChange(e.target.value)}
    onKeyDown={({ key }) => key === 'Enter' && onEnter?.()}
  />
);

export const ImSlider = ({
  value,
  onChange,
  min,
  max,
  step = 1,
  label,
  width,
}: {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  label: string;
  width: number | string;
}) => (
  <label className="im-slider">
    <span className="im-slider-bar" style={{ width }}>
      <input
        type="range"
        {...{ value, min, max, step }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span>{step < 1 ? value.toFixed(3) : value}</span>
    </span>
    {t(label)}
  </label>
);

/** Buttons under a long list, for the pages before and after. */
export const Pager = ({
  page,
  size,
  total,
  onChange,
}: {
  page: number;
  size: number;
  total: number;
  onChange: (page: number) => void;
}) => (
  <div className="flex justify-between mt-1" style={{ height: 22 }}>
    <span>
      {page > 0 && (
        <ImButton onClick={() => onChange(page - 1)}>
          {t('Previous {0}', size)}
        </ImButton>
      )}
    </span>
    {(page + 1) * size < total && (
      <ImButton onClick={() => onChange(page + 1)}>
        {t('Next {0}', size)}
      </ImButton>
    )}
  </div>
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
        {t(tab)}
      </button>
    ))}
  </div>
);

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
  const [failed, setFailed] = useState(false);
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
      onError={() => setFailed(true)}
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
  // Its corners reach past the square, as in the plugin.
  <img
    className="-m-[10px] max-w-none"
    src="icons/medkit.webp"
    alt=""
    width={44}
  />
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
  /** If it isn't the value it's sorted by. */
  csv?: (row: T) => string;
};

export type Sort = { id: string; ascending: boolean };

const compare = (a: string | number, b: string | number) =>
  typeof a === 'string' || typeof b === 'string'
    ? String(a).localeCompare(String(b))
    : a - b;

export const sortRows = <T,>(
  rows: T[],
  columns: ImColumn<T>[],
  sort: Sort | undefined,
  isPinned: (row: T) => boolean = () => false,
) => {
  const valueOf = columns.find((c) => c.id === sort?.id)?.sort;
  if (!sort || !valueOf) return rows;
  const direction = sort.ascending ? 1 : -1;
  const body = rows
    .filter((row) => !isPinned(row))
    .map((row) => ({ row, value: valueOf(row) ?? -Infinity }))
    .sort((a, b) => direction * compare(a.value, b.value));
  return [...rows.filter(isPinned), ...body.map(({ row }) => row)];
};

const useHiddenColumns = (tableId: string) => {
  const key = `ccstats.cols.${tableId}`;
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
  isPinned,
  defaultSort,
  sort: chosenSort,
  onSort,
  sortable = true,
  header = true,
  borders = false,
  hoverRows = false,
  stretch = false,
  freeze = false,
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
  /** If the page sorts the rows itself. */
  sort?: Sort;
  onSort?: (sort: Sort | undefined) => void;
  sortable?: boolean;
  header?: boolean;
  borders?: boolean;
  hoverRows?: boolean;
  /** All columns share the space. */
  stretch?: boolean;
  /** Keeps the first column in view. */
  freeze?: boolean;
  style?: CSSProperties;
}) => {
  const [ownSort, setOwnSort] = useState(defaultSort);
  const sort = onSort ? chosenSort : ownSort;
  const setSort = onSort ?? setOwnSort;
  const [menu, setMenu] = useState<Position>();
  const { hidden, setHidden } = useHiddenColumns(tableId);

  const isHidden = (c: ImColumn<T>) =>
    !c.fixed && (hidden[c.id] ?? c.optional ?? false);
  const visible = columns.filter((c) => !isHidden(c));

  const sorted = useMemo(
    () => (onSort ? rows : sortRows(rows, columns, sort, isPinned)),
    [rows, sort, columns],
  );
  const totalWidth = visible.reduce((sum, c) => sum + (c.width ?? 0), 0);
  const widthOf = (c: ImColumn<T>) =>
    stretch ? `${((c.width ?? 0) / totalWidth) * 100}%` : c.width;

  const sortBy = ({ id, sort: value }: ImColumn<T>) => {
    if (!sortable || !value) return;
    setSort({ id, ascending: sort?.id !== id || !sort.ascending });
  };

  return (
    <>
      <table
        className={`im-table${sortable ? ' im-sortable' : ''}${borders ? ' im-borders' : ''}${freeze ? ' im-freeze' : ''}`}
        style={stretch ? { ...style, width: '100%' } : style}
      >
        {!header && (
          <colgroup>
            {visible.map((c) => (
              <col
                key={c.id}
                style={{ width: c.stretch ? undefined : (c.width ?? 0) + 8 }}
              />
            ))}
          </colgroup>
        )}
        {header && (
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
                    width: c.stretch ? undefined : widthOf(c),
                  }}
                  onClick={() => sortBy(c)}
                >
                  <Hover tip={c.tip} block>
                    {t(c.header)
                      .split('\n')
                      .map((line, i, lines) => (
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
        )}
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
              {t(c.header).replaceAll('\n', ' ')}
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
            {t('Reset to defaults')}
          </div>
        </ImPopup>
      )}
    </>
  );
};
