import ElectronStore from 'electron-store';
import { Channels } from 'main/preload';
import {
  AudioSourceType,
  CCLogDeath,
  CCLogShieldStat,
  CCLogActions,
  CCReplay,
  PvpStatsMatch,
  PvpStatsStatus,
  PvpStatsTimeline,
  SceneItem,
} from 'main/types';
import { ObsProperty, SceneItemPosition, SourceDimensions } from 'noobs';

declare global {
  interface Window {
    electron: {
      store: ElectronStore;
      ipcRenderer: {
        sendMessage(channel: Channels, args: unknown[]): void;
        sendSync(channel: Channels, args: unknown[]): any;
        invoke(channel: Channels, args: unknown[]): Promise<any>;
        on(
          channel: string,
          func: (...args: unknown[]) => void,
        ): (() => void) | undefined;
        once(channel: string, func: (...args: unknown[]) => void): void;
        removeAllListeners(channel: string): void;

        getDisplayInfo(): Promise<{
          canvasWidth: number;
          canvasHeight: number;
          previewWidth: number;
          previewHeight: number;
        }>;

        configurePreview(
          x: number,
          y: number,
          width: number,
          height: number,
        ): void;
        showPreview(): void;
        hidePreview(): void;
        disablePreview(): void;

        getSourcePosition(
          src: SceneItem,
        ): Promise<SceneItemPosition & SourceDimensions>;
        resetSourcePosition(src: SceneItem): void;
        setSourcePosition(
          src: SceneItem,
          target: {
            x: number;
            y: number;
            width: number;
            height: number;
            cropLeft: number;
            cropRight: number;
            cropTop: number;
            cropBottom: number;
          },
        ): void;

        audioSettingsOpen(): Promise<void>;
        audioSettingsClosed(): Promise<void>;
        createAudioSource(id: string, type: AudioSourceType): Promise<string>;
        getAudioSourceProperties(id: string): Promise<ObsProperty[]>;
        deleteAudioSource(id: string): void;
        setAudioSourceDevice(id: string, device: string): void;
        setAudioSourceWindow(id: string, window: string): void;
        setAudioSourceVolume(id: string, volume: number): void;
        setAudioSourceTracks(id: string, tracks: number): void;
        setForceMono(enabled: boolean): void;
        setAudioSuppression(enabled: boolean): void;

        reconfigureBase(): void;
        reconfigureVideo(): void;
        reconfigureAudio(): void;
        reconfigureOverlay(): void;

        getSensibleEncoderDefault(): Promise<string>;
        getHardwareAcceleration(): Promise<boolean>;
        toggleManualRecording(): void;
        forceStopRecording(): void;

        getPvpStatsStatus(): Promise<PvpStatsStatus>;
        getPvpStatsMatches(forceRefresh?: boolean): Promise<PvpStatsMatch[]>;
        getPvpStatsTimeline(
          timelineId: string,
        ): Promise<PvpStatsTimeline | null>;
        getPvpStatsLogDeaths(
          reqs: { id: string; start: number; end: number }[],
        ): Promise<Record<string, CCLogDeath[] | null>>;
        getPvpStatsLogShields(
          reqs: { id: string; start: number; end: number }[],
        ): Promise<Record<string, Record<string, CCLogShieldStat> | null>>;
        getPvpStatsLogActions(
          reqs: { id: string; start: number; end: number }[],
        ): Promise<Record<string, CCLogActions | null>>;
        getPvpStatsReplay(req: {
          id: string;
          start: number;
          end: number;
        }): Promise<CCReplay | null>;
        getWaveform(videoPath: string): Promise<Uint8Array | null>;
        getPvpStatsArenaModel(zone: number): Promise<Uint8Array | null>;
        getPvpStatsReplayModel(name: string): Promise<Uint8Array | null>;
        backfillPvpStats(): Promise<number>;
      };
    };
  }
}

export {};
