/**
 * Action and status names and icons from XIVAPI, cached in localStorage.
 * Only row ids are sent.
 */
import { useEffect, useState } from 'react';
import { parseJson, trust } from 'utils/trust';

const API = 'https://v2.xivapi.com/api';
const CACHE_KEY = 'xivr.ccstats.gamedata.v1';

type GameRow = {
  name: string;
  icon: number;
  /** Statuses only. 1 is a buff, 2 a debuff. */
  category?: number;
  maxStacks?: number;
};

type Kind = 'action' | 'status';
type Cache = Record<Kind, Partial<Record<number, GameRow | null>>>;

const loadCache = (): Cache => {
  try {
    return parseJson(localStorage.getItem(CACHE_KEY) ?? '');
  } catch {
    return { action: {}, status: {} };
  }
};

const cache = loadCache();
const requested = new Set<string>();
const listeners = new Set<() => void>();

export const iconUrl = (icon: number) => {
  const pad = (n: number) => String(n).padStart(6, '0');
  const path = `ui/icon/${pad(icon - (icon % 1000))}/${pad(icon)}_hr1.tex`;
  return `${API}/asset?path=${path}&format=png`;
};

const SHEETS = {
  action: 'Action',
  status: 'Status',
};
const FIELDS = {
  action: 'Name,Icon',
  status: 'Name,Icon,StatusCategory,MaxStacks',
};

type ApiRow = {
  row_id: number;
  fields?: {
    Name?: string;
    Icon?: { id: number };
    StatusCategory?: number;
    MaxStacks?: number;
  };
};

const toGameRow = ({ fields }: ApiRow, kind: Kind): GameRow | null => {
  if (!fields?.Name || !fields.Icon?.id) return null;
  const row = { name: fields.Name, icon: fields.Icon.id };
  if (kind === 'action') return row;
  const { StatusCategory: category = 0, MaxStacks: maxStacks = 0 } = fields;
  return { ...row, category, maxStacks };
};

const isMissing = (kind: Kind, id: number) => {
  const row = cache[kind][id];
  if (row === undefined) return true;
  // Older versions saved statuses without a category.
  return kind === 'status' && row !== null && row.category === undefined;
};

const PAGE = 100;

const load = async (kind: Kind, ids: number[]) => {
  const keyOf = (id: number) => `${kind}${id}`;
  const missing = ids.filter(
    (id) => isMissing(kind, id) && !requested.has(keyOf(id)),
  );
  if (missing.length === 0) return;
  missing.forEach((id) => requested.add(keyOf(id)));
  try {
    for (let i = 0; i < missing.length; i += PAGE) {
      const page = missing.slice(i, i + PAGE);
      const response = await fetch(
        `${API}/sheet/${SHEETS[kind]}?rows=${page.join(',')}&fields=${FIELDS[kind]}`,
      );
      if (!response.ok) throw new Error(`XIVAPI ${response.status}`);
      const { rows = [] } = trust<{ rows?: ApiRow[] }>(await response.json());
      page.forEach((id) => (cache[kind][id] = null));
      rows.forEach((row) => (cache[kind][row.row_id] = toGameRow(row, kind)));
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch (error) {
    console.warn('[CCStats] Game data lookup failed:', error);
  } finally {
    missing.forEach((id) => requested.delete(keyOf(id)));
    listeners.forEach((listener) => listener());
  }
};

/** Undefined until it's loaded with useGameData. */
export const getAction = (id: number) => cache.action[id] ?? undefined;
export const getStatus = (id: number) => cache.status[id] ?? undefined;

/** Loads missing names and icons, and renders again when they arrive. */
export const useGameData = (actions: number[], statuses: number[] = []) => {
  const [, setLoads] = useState(0);
  useEffect(() => {
    const listener = () => setLoads((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  useEffect(() => {
    void load('action', actions);
    void load('status', statuses);
  }, [actions.join(), statuses.join()]);
};
