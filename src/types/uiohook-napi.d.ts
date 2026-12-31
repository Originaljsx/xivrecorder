declare module 'uiohook-napi' {
  export type UiohookEvent = {
    altKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
  } & (
    | { keycode: number; button?: undefined }
    | { button: number; keycode?: undefined }
  );

  type InputEvent = 'keydown' | 'keyup' | 'mousedown' | 'mouseup';

  export const uIOhook: {
    start(): void;
    stop(): void;
    on(event: InputEvent, callback: (event: UiohookEvent) => void): void;
    off(event: InputEvent, callback: (event: UiohookEvent) => void): void;
    once(event: InputEvent, callback: (event: UiohookEvent) => void): void;
  };
}
