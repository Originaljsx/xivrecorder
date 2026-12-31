import { t } from 'localisation/translations';
import { SceneItem, type BoxDimensions } from 'main/types';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { api, useEvent } from './ipc';
import { useSettings } from './store';

/** In pixels. */
const SNAP_DISTANCE = 15;

const EMPTY = {
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  cropLeft: 0,
  cropRight: 0,
  cropTop: 0,
  cropBottom: 0,
};

const visibleSize = (box: BoxDimensions) => ({
  width: box.width - box.cropLeft - box.cropRight,
  height: box.height - box.cropTop - box.cropBottom,
});

const snapTo = (at: number, room: number) => {
  if (Math.abs(at) < SNAP_DISTANCE) return 0;
  return Math.abs(at - room) < SNAP_DISTANCE ? room : at;
};

type Props = {
  hidden: boolean;
  /** To the edges. */
  snap: boolean;
};

/** OBS draws the preview over this. The boxes are what can be dragged. */
const ScenePreview = ({ hidden, snap }: Props) => {
  const { chatOverlayEnabled, chatOverlayCropX, chatOverlayCropY } =
    useSettings();
  const area = useRef<HTMLDivElement>(null);
  /** Size of the canvas on screen, and its margins. */
  const [canvas, setCanvas] = useState({ width: 0, height: 0, x: 0, y: 0 });
  const [boxes, setBoxes] = useState<Record<SceneItem, BoxDimensions>>({
    [SceneItem.GAME]: EMPTY,
    [SceneItem.OVERLAY]: EMPTY,
  });

  const load = async () => {
    const info = await api.getDisplayInfo();
    const scale = Math.min(
      info.previewWidth / info.canvasWidth,
      info.previewHeight / info.canvasHeight,
    );
    const width = scale * info.canvasWidth;
    const height = scale * info.canvasHeight;
    setCanvas({
      width,
      height,
      x: (info.previewWidth - width) / 2,
      y: (info.previewHeight - height) / 2,
    });
    setBoxes({
      [SceneItem.GAME]: await api.getSourcePosition(SceneItem.GAME),
      [SceneItem.OVERLAY]: chatOverlayEnabled
        ? await api.getSourcePosition(SceneItem.OVERLAY)
        : EMPTY,
    });
  };
  useEvent('redrawPreview', load);
  useEffect(
    () => void load(),
    [chatOverlayEnabled, chatOverlayCropX, chatOverlayCropY],
  );

  useEffect(() => {
    if (!area.current) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { x, y, width, height } = entry.target.getBoundingClientRect();
      const ratio = window.devicePixelRatio;
      const size = [width * ratio, height * ratio] as const;
      void api.configurePreview(x * ratio, y * ratio, ...size);
    });
    observer.observe(area.current);
    return () => {
      observer.disconnect();
      // Saves the GPU some work.
      void api.disablePreview();
    };
  }, []);

  useEffect(() => {
    if (hidden) void api.hidePreview();
    else void api.showPreview();
  }, [hidden]);

  const snapped = (box: BoxDimensions) => {
    if (!snap) return box;
    const { width, height } = visibleSize(box);
    return {
      ...box,
      x: snapTo(box.x, canvas.width - width),
      y: snapTo(box.y, canvas.height - height),
    };
  };

  const drag =
    (item: SceneItem, action: 'move' | 'scale') => (e: MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      let box = boxes[item];
      const onMove = ({ movementX, movementY }: globalThis.MouseEvent) => {
        const dx = movementX * window.devicePixelRatio;
        const dy = movementY * window.devicePixelRatio;
        const width = Math.max(20, box.width + dx);
        box =
          action === 'move'
            ? { ...box, x: box.x + dx, y: box.y + dy }
            : { ...box, width, height: (width * box.height) / box.width };
        setBoxes((prev) => ({ ...prev, [item]: box }));
        void api.setSourcePosition(
          item,
          action === 'move' ? snapped(box) : box,
        );
      };
      // On the document, since the mouse can leave the box.
      document.addEventListener('mousemove', onMove);
      document.addEventListener(
        'mouseup',
        () => document.removeEventListener('mousemove', onMove),
        { once: true },
      );
    };

  const renderBox = (item: SceneItem, label: string) => {
    const box = boxes[item];
    if (box.width < 1 && box.height < 1) return null;
    const { x, y } = snapped(box);
    const { width, height } = visibleSize(box);
    const zoom = window.devicePixelRatio;
    return (
      <div
        id={item === SceneItem.OVERLAY ? 'overlay-box' : 'game-box'}
        className="absolute cursor-move outline outline-2 -outline-offset-4 outline-[#bb4420]"
        style={{
          left: (x + canvas.x) / zoom,
          top: (y + canvas.y) / zoom,
          width: width / zoom,
          height: height / zoom,
        }}
        onMouseDown={drag(item, 'move')}
      >
        <div className="flex w-full h-full items-center justify-center bg-black text-lg text-foreground-lighter">
          {label}
        </div>
        <div
          className="absolute right-[2px] bottom-[2px] w-[25px] h-[25px] bg-[#bb4420] cursor-se-resize"
          onMouseDown={drag(item, 'scale')}
        />
      </div>
    );
  };

  return (
    <div className="w-full h-full box-border bg-black">
      <div
        ref={area}
        className="relative h-full mx-12 overflow-hidden border border-black"
      >
        {renderBox(SceneItem.GAME, t('GameWindowLabel'))}
        {chatOverlayEnabled &&
          renderBox(SceneItem.OVERLAY, t('ChatOverlayLabel'))}
      </div>
    </div>
  );
};

export default ScenePreview;
