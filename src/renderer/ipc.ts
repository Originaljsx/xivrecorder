import type { Api } from 'main/main';
import type { Bridge } from 'main/preload';
import type { Events } from 'main/window';
import { useEffect, useRef } from 'react';
import { trust } from 'utils/trust';

declare global {
  interface Window {
    electron: Bridge;
  }
}

type AsyncApi = {
  [K in keyof Api]: (
    ...args: Parameters<Api[K]>
  ) => Promise<Awaited<ReturnType<Api[K]>>>;
};

/** Everything in `api` of main.ts. */
export const api = new Proxy(trust<AsyncApi>({}), {
  get:
    (_, name: string) =>
    (...args: unknown[]) =>
      window.electron.invoke(name, args),
});

type Listener<E extends keyof Events> = (...args: Events[E]) => void;

/** Returns a function that stops listening. */
export const on = <E extends keyof Events>(event: E, listener: Listener<E>) =>
  window.electron.on(event, (...args) => listener(...trust<Events[E]>(args)));

export const useEvent = <E extends keyof Events>(
  event: E,
  listener: Listener<E>,
) => {
  const latest = useRef(listener);
  latest.current = listener;
  useEffect(() => on(event, (...args) => latest.current(...args)), [event]);
};
