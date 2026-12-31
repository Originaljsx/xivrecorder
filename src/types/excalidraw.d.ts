/** Only the parts we use. Its own types need a newer moduleResolution. */
declare module '@excalidraw/excalidraw' {
  type Style = {
    currentItemStrokeColor: string;
    currentItemStrokeWidth: number;
  };
  type Tool = { type: string };

  export type ExcalidrawImperativeAPI = {
    updateScene: (scene: {
      elements?: readonly never[];
      appState?: Partial<Style>;
      captureUpdate?: 'IMMEDIATELY' | 'NEVER' | 'EVENTUALLY';
    }) => void;
    setActiveTool: (tool: Tool & { locked: boolean }) => void;
  };

  export const Excalidraw: import('react').FC<{
    theme: 'light' | 'dark';
    langCode: string;
    excalidrawAPI: (api: ExcalidrawImperativeAPI) => void;
    onChange: (
      elements: readonly unknown[],
      state: Style & { activeTool: Tool },
    ) => void;
    initialData: {
      appState: Style & {
        viewBackgroundColor: string;
        activeTool: Tool & {
          lastActiveTool: null;
          locked: boolean;
          customType: null;
        };
      };
    };
    UIOptions: { tools: { image: boolean } };
  }>;

  export const CaptureUpdateAction: {
    readonly IMMEDIATELY: 'IMMEDIATELY';
    readonly NEVER: 'NEVER';
    readonly EVENTUALLY: 'EVENTUALLY';
  };
}

declare module '@excalidraw/excalidraw/index.css';
