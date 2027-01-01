/** Calls `onMove` until the mouse button is released. */
export const trackPointer = (
  onMove: (event: PointerEvent) => void,
  onEnd?: () => void,
) => {
  const listeners = new AbortController();
  const { signal } = listeners;
  const end = () => {
    listeners.abort();
    onEnd?.();
  };
  window.addEventListener('pointermove', onMove, { signal });
  window.addEventListener('pointerup', end, { signal });
  window.addEventListener('pointercancel', end, { signal });
};
