declare module '@excalidraw/excalidraw' {
  export const Excalidraw: React.FC<any>;

  export const CaptureUpdateAction: {
    readonly IMMEDIATELY: 'IMMEDIATELY';
    readonly NEVER: 'NEVER';
    readonly EVENTUALLY: 'EVENTUALLY';
  };

  /** Only the parts we use. */
  export interface ExcalidrawImperativeAPI {
    updateScene: (sceneData: {
      elements?: readonly any[];
      appState?: Record<string, any>;
      captureUpdate?: 'IMMEDIATELY' | 'NEVER' | 'EVENTUALLY';
    }) => void;
    setActiveTool: (tool: { type: string; locked?: boolean }) => void;
  }

  /** Only the parts we use. */
  export interface ExcalidrawAppState {
    activeTool: { type: string };
    currentItemStrokeColor: string;
    currentItemStrokeWidth: number;
    [key: string]: any;
  }
}

declare module '@excalidraw/excalidraw/index.css' {}

declare module '@excalidraw/excalidraw/dist/types/excalidraw/element/types' {
  export interface ExcalidrawElement {
    [key: string]: any;
  }
}
