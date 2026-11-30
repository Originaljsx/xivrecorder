declare module '@excalidraw/excalidraw' {
  export const Excalidraw: React.FC<any>;

  export const CaptureUpdateAction: {
    readonly IMMEDIATELY: 'IMMEDIATELY';
    readonly NEVER: 'NEVER';
    readonly EVENTUALLY: 'EVENTUALLY';
  };

  /** The subset of Excalidraw's imperative API that we use. */
  export interface ExcalidrawImperativeAPI {
    updateScene: (sceneData: {
      elements?: readonly any[];
      appState?: Record<string, any>;
      captureUpdate?: 'IMMEDIATELY' | 'NEVER' | 'EVENTUALLY';
    }) => void;
    setActiveTool: (tool: { type: string; locked?: boolean }) => void;
  }

  /** The subset of Excalidraw's app state that we read in onChange. */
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
