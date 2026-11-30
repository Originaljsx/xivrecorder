import React, { useState } from 'react';
import {
  CaptureUpdateAction,
  Excalidraw,
  ExcalidrawAppState,
  ExcalidrawImperativeAPI,
} from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import './DrawingOverlay.css';
import { AppState } from 'main/types';
import { Language } from 'localisation/phrases';
import { DRAWING_COLORS, DrawingTool, DrawingToolbar } from './DrawingToolbar';

interface DrawingOverlayProps {
  isDrawingEnabled: boolean;
  onDrawingChange: (elements: readonly any[]) => void;
  appState: AppState;
}

// Convert the current language to a language code supported by Excalidraw.
const langCodeMap = {
  [Language.ENGLISH]: 'en',
  [Language.KOREAN]: 'ko-KR',
  [Language.GERMAN]: 'de-DE',
  [Language.CHINESE_SIMPLIFIED]: 'zh-CN',
};

const DEFAULT_COLOR = DRAWING_COLORS[0];
const DEFAULT_STROKE_WIDTH = 2;

const DrawingCanvas: React.FC<
  Omit<DrawingOverlayProps, 'isDrawingEnabled'>
> = ({ onDrawingChange, appState }) => {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const [tool, setTool] = useState<string>('freedraw');
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [strokeWidth, setStrokeWidth] = useState(DEFAULT_STROKE_WIDTH);

  const langCode = langCodeMap[appState.language];

  const selectTool = (next: DrawingTool) => {
    api?.setActiveTool({ type: next, locked: true });
  };

  const selectColor = (next: string) => {
    api?.updateScene({
      appState: { currentItemStrokeColor: next },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  };

  const selectStrokeWidth = (next: number) => {
    api?.updateScene({
      appState: { currentItemStrokeWidth: next },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  };

  const clear = () => {
    // Undoable with Ctrl+Z.
    api?.updateScene({
      elements: [],
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };

  return (
    <>
      <Excalidraw
        theme="dark"
        gridModeEnabled={false}
        viewModeEnabled={false}
        zenModeEnabled={false}
        name="Drawing Overlay"
        key={langCode} // Re-render when the language changes.
        excalidrawAPI={setApi}
        onChange={(elements: readonly any[], state: ExcalidrawAppState) => {
          onDrawingChange(elements);
          // Mirror Excalidraw's state so the toolbar stays in sync, e.g. after
          // using a keyboard shortcut. Same values don't cause a re-render.
          setTool(state.activeTool.type);
          setColor(state.currentItemStrokeColor);
          setStrokeWidth(state.currentItemStrokeWidth);
        }}
        langCode={langCode}
        initialData={{
          appState: {
            viewBackgroundColor: 'transparent',
            currentItemStrokeColor: DEFAULT_COLOR,
            currentItemStrokeWidth: DEFAULT_STROKE_WIDTH,
            activeTool: {
              type: 'freedraw',
              lastActiveTool: null,
              locked: true,
              customType: null,
            },
          },
        }}
        UIOptions={{
          canvasActions: {
            changeViewBackgroundColor: false,
            clearCanvas: false,
            export: false,
            loadScene: false,
            saveToActiveFile: false,
            toggleTheme: false,
            saveAsImage: false,
          },
          tools: {
            image: false,
          },
        }}
      />
      <DrawingToolbar
        language={appState.language}
        tool={tool}
        color={color}
        strokeWidth={strokeWidth}
        onToolChange={selectTool}
        onColorChange={selectColor}
        onStrokeWidthChange={selectStrokeWidth}
        onClear={clear}
      />
    </>
  );
};

export const DrawingOverlay: React.FC<DrawingOverlayProps> = ({
  isDrawingEnabled,
  onDrawingChange,
  appState,
}) => {
  if (!isDrawingEnabled) return null;

  return (
    <div
      className="drawing-overlay h-full w-full"
      onKeyDown={(e) => {
        e.stopPropagation();
      }}
    >
      <div className="drawing-overlay-content">
        <DrawingCanvas onDrawingChange={onDrawingChange} appState={appState} />
      </div>
    </div>
  );
};
