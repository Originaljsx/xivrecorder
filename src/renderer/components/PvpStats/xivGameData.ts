/**
 * Action and status names and icons from XIVAPI, cached in localStorage.
 * Only row ids are sent. Callers fall back to text if the lookup fails.
 */
import { useEffect, useState } from 'react';

const API = 'https://v2.xivapi.com/api';
const CACHE_KEY = 'xivr.ccstats.gamedata.v1';

export type GameRow = {
  name: string;
  icon: number;
  /** Statuses only. 1 is a buff, 2 a debuff. */
  category?: number;
  maxStacks?: number;
};

type Cache = {
  action: Record<string, GameRow | null>;
  status: Record<string, GameRow | null>;
};

const loadCache = (): Cache => {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return { action: {}, status: {} };
};

const cache: Cache = loadCache();
const inflight = new Set<string>();
const listeners = new Set<() => void>();

const saveCache = () => {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore quota errors
  }
};

const notify = () => listeners.forEach((l) => l());

/** PNG from XIVAPI. */
export const iconUrl = (iconId: number) => {
  const folder = String(Math.floor(iconId / 1000) * 1000).padStart(6, '0');
  const file = String(iconId).padStart(6, '0');
  return `${API}/asset?path=ui/icon/${folder}/${file}_hr1.tex&format=png`;
};

const fetchRows = async (sheet: 'Action' | 'Status', ids: number[]) => {
  const key = sheet === 'Action' ? 'action' : 'status';
  const todo = ids.filter(
    (id) =>
      !inflight.has(`${key}:${id}`) &&
      (!(String(id) in cache[key]) ||
        // Cached before `category` was added.
        (key === 'status' &&
          cache.status[id]?.category === undefined &&
          cache.status[id] !== null)),
  );
  if (todo.length === 0) return;
  todo.forEach((id) => inflight.add(`${key}:${id}`));

  try {
    for (let i = 0; i < todo.length; i += 100) {
      const chunk = todo.slice(i, i + 100);
      // eslint-disable-next-line no-await-in-loop
      const res = await fetch(
        `${API}/sheet/${sheet}?rows=${chunk.join(',')}&fields=${key === 'status' ? 'Name,Icon,StatusCategory,MaxStacks' : 'Name,Icon'}`,
      );
      if (!res.ok) throw new Error(`XIVAPI ${res.status}`);
      // eslint-disable-next-line no-await-in-loop
      const body = await res.json();
      const seen = new Set<number>();
      for (const row of body.rows ?? []) {
        seen.add(row.row_id);
        const name = row.fields?.Name;
        const icon = row.fields?.Icon?.id;
        cache[key][String(row.row_id)] =
          name && icon
            ? {
                name,
                icon,
                ...(key === 'status' && {
                  category: row.fields.StatusCategory ?? 0,
                  maxStacks: row.fields.MaxStacks ?? 0,
                }),
              }
            : null;
      }
      chunk.forEach((id) => {
        if (!seen.has(id)) cache[key][String(id)] = null;
      });
    }
    saveCache();
  } catch (e) {
    console.warn('[CCStats] Game data lookup failed:', e);
  } finally {
    todo.forEach((id) => inflight.delete(`${key}:${id}`));
    notify();
  }
};

export const getAction = (id: number) => cache.action[String(id)] ?? undefined;
export const getStatus = (id: number) => cache.status[String(id)] ?? undefined;

/** Loads missing names and icons, and re-renders when they arrive. */
export const useGameData = (actionIds: number[], statusIds: number[] = []) => {
  const [, setTick] = useState(0);
  const actionKey = actionIds.join(',');
  const statusKey = statusIds.join(',');

  useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  useEffect(() => {
    if (actionIds.length) fetchRows('Action', actionIds);
    if (statusIds.length) fetchRows('Status', statusIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actionKey, statusKey]);
};
