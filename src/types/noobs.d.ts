declare module 'noobs' {
  export type ObsData = Record<string, string | number | boolean>;

  export type ObsListItem = { name: string; value: string };

  export type ObsProperty = {
    name: string;
    type: string;
    items?: ObsListItem[];
  };

  export type SceneItemPosition = {
    x: number;
    y: number;
    scaleX: number;
    scaleY: number;
    cropLeft: number;
    cropRight: number;
    cropTop: number;
    cropBottom: number;
  };

  export type PreviewInfo = {
    canvasWidth: number;
    canvasHeight: number;
    previewWidth: number;
    previewHeight: number;
  };

  /** Lagged frames weren't rendered in time, skipped ones weren't encoded. */
  export type PerformanceStats = {
    activeFps: number;
    targetFps: number;
    averageFrameTimeMs: number;
    renderedFrames: number;
    laggedFrames: number;
    encodedFrames: number;
    skippedFrames: number;
  };

  export type Signal = { type: string; id: string; value?: number };

  const noobs: {
    Init(noobsPath: string, logPath: string, cb: (s: Signal) => void): void;
    Shutdown(): void;
    SetBuffering(on: boolean, seconds: number, megabytes: number): void;
    ResetVideoContext(fps: number, width: number, height: number): void;
    SetRecordingCfg(dir: string, container: string): void;
    SetVideoEncoder(encoder: string, settings: ObsData): void;
    ListVideoEncoders(): string[];

    StartBuffer(): void;
    StartRecording(offsetSeconds: number): void;
    StopRecording(): void;
    ForceStopRecording(): void;
    GetLastRecording(): string;

    CreateSource(name: string, type: string): string;
    DeleteSource(name: string): void;
    AddSourceToScene(name: string): void;
    RemoveSourceFromScene(name: string): void;
    GetSourceSettings(name: string): ObsData;
    SetSourceSettings(name: string, settings: ObsData): void;
    GetSourceProperties(name: string): ObsProperty[];
    GetSourcePos(
      name: string,
    ): SceneItemPosition & { width: number; height: number };
    SetSourcePos(name: string, position: SceneItemPosition): void;

    SetSourceVolume(name: string, volume: number): void;
    SetSourceAudioTracks(name: string, tracks: number): void;
    SetForceMono(on: boolean): void;
    SetAudioSuppression(on: boolean): void;
    SetMuteAudioInputs(on: boolean): void;
    SetVolmeterEnabled(on: boolean): void;

    InitPreview(window: Buffer): void;
    SetDrawSourceOutline(on: boolean): void;
    ConfigurePreview(x: number, y: number, w: number, h: number): void;
    ShowPreview(): void;
    HidePreview(): void;
    DisablePreview(): void;
    GetPreviewInfo(): PreviewInfo;
    GetPerformanceStats(): PerformanceStats;
  };

  export default noobs;
}
