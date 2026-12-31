import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

/** Typed in renderer/ipc.ts. */
const bridge = {
  /** Sync, since nothing can be shown without the settings. */
  getSettings: (): unknown => ipcRenderer.sendSync('getSettings'),
  invoke: (name: string, args: unknown[]): Promise<unknown> =>
    ipcRenderer.invoke(name, ...args),
  /** Returns a function that stops listening. */
  on: (event: string, callback: (...args: unknown[]) => void) => {
    const listener = (_event: IpcRendererEvent, ...args: unknown[]) =>
      callback(...args);
    ipcRenderer.on(event, listener);
    return () => {
      ipcRenderer.removeListener(event, listener);
    };
  },
};

export type Bridge = typeof bridge;

contextBridge.exposeInMainWorld('electron', bridge);
