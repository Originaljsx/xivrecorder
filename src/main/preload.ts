import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';
import { ObsProperty, SceneItemPosition, SourceDimensions } from 'noobs';
import { AudioSourceType, SceneItem } from './types';

export type Channels =
  | 'window'
  | 'videoButton'
  | 'logPath'
  | 'openURL'
  | 'test'
  | 'getAllDisplays'
  | 'videoPlayerSettings'
  | 'recorder'
  | 'config'
  | 'getEncoders'
  | 'selectPath'
  | 'selectImage'
  | 'selectFile'
  | 'getNextKeyPress'
  | 'clip'
  | 'deleteVideos'
  | 'writeClipboard'
  | 'doAppUpdate'
  | 'volmeter'
  | 'audioSettingsOpen'
  | 'audioSettingsClosed'
  | 'updateSourcePos'
  | 'createAudioSource'
  | 'getAudioSourceProperties'
  | 'deleteAudioSource'
  | 'setAudioSourceDevice'
  | 'setAudioSourceWindow'
  | 'setAudioSourceTracks'
  | 'getDisplayInfo'
  | 'configurePreview'
  | 'showPreview'
  | 'hidePreview'
  | 'disablePreview'
  | 'getSourcePosition'
  | 'setSourcePosition'
  | 'resetSourcePosition'
  | 'setForceMono'
  | 'setAudioSuppression'
  | 'setCaptureCursor'
  | 'reconfigureBase'
  | 'reconfigureVideo'
  | 'reconfigureAudio'
  | 'reconfigureOverlay'
  | 'getSensibleEncoderDefault'
  | 'getHardwareAcceleration'
  | 'pvpstats:getStatus'
  | 'pvpstats:getMatches'
  | 'pvpstats:getTimeline'
  | 'pvpstats:getLogDeaths'
  | 'pvpstats:getLogShields'
  | 'pvpstats:getLogActions'
  | 'pvpstats:getReplay'
  | 'pvpstats:getArenaModel'
  | 'pvpstats:getReplayModel'
  | 'pvpstats:backfill';

contextBridge.exposeInMainWorld('electron', {
  ipcRenderer: {
    sendMessage(channel: Channels, args: unknown[]) {
      ipcRenderer.send(channel, args);
    },

    sendSync(channel: Channels, args: unknown[]) {
      return ipcRenderer.sendSync(channel, args);
    },

    invoke(channel: Channels, args: unknown[]) {
      return ipcRenderer.invoke(channel, args);
    },

    on(channel: Channels, func: (...args: unknown[]) => void) {
      const subscription = (_event: IpcRendererEvent, ...args: unknown[]) =>
        func(...args);
      ipcRenderer.on(channel, subscription);

      return () => ipcRenderer.removeListener(channel, subscription);
    },

    once(channel: Channels, func: (...args: unknown[]) => void) {
      ipcRenderer.once(channel, (_event, ...args) => func(...args));
    },

    removeAllListeners(channel: Channels) {
      ipcRenderer.removeAllListeners(channel);
    },

    getDisplayInfo(): Promise<{
      canvasWidth: number;
      canvasHeight: number;
      previewWidth: number;
      previewHeight: number;
    }> {
      return ipcRenderer.invoke('getDisplayInfo');
    },

    // This is async as it's useful to wait for the configuration to complete
    // before triggering frontend updates.
    configurePreview(x: number, y: number, width: number, height: number) {
      ipcRenderer.send('configurePreview', x, y, width, height);
    },

    showPreview() {
      ipcRenderer.send('showPreview');
    },

    hidePreview() {
      ipcRenderer.send('hidePreview');
    },

    disablePreview() {
      ipcRenderer.send('disablePreview');
    },

    getSourcePosition(
      src: SceneItem,
    ): Promise<SourceDimensions & SceneItemPosition> {
      return ipcRenderer.invoke('getSourcePosition', src);
    },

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
    ) {
      ipcRenderer.send('setSourcePosition', src, target);
    },

    resetSourcePosition(src: SceneItem) {
      ipcRenderer.send('resetSourcePosition', src);
    },

    audioSettingsOpen(): Promise<void> {
      return ipcRenderer.invoke('audioSettingsOpen');
    },

    audioSettingsClosed(): Promise<void> {
      return ipcRenderer.invoke('audioSettingsClosed');
    },

    // Also returns the properties.
    createAudioSource(id: string, type: AudioSourceType): Promise<string> {
      return ipcRenderer.invoke('createAudioSource', id, type);
    },

    getAudioSourceProperties(id: string): Promise<ObsProperty[]> {
      return ipcRenderer.invoke('getAudioSourceProperties', id);
    },

    deleteAudioSource(id: string): void {
      ipcRenderer.send('deleteAudioSource', id);
    },

    setAudioSourceDevice(id: string, device: string): void {
      ipcRenderer.send('setAudioSourceDevice', id, device);
    },

    setAudioSourceWindow(id: string, window: string): void {
      ipcRenderer.send('setAudioSourceWindow', id, window);
    },

    setAudioSourceVolume(id: string, volume: number): void {
      ipcRenderer.send('setAudioSourceVolume', id, volume);
    },

    setAudioSourceTracks(id: string, tracks: number): void {
      ipcRenderer.send('setAudioSourceTracks', id, tracks);
    },

    setForceMono(enabled: boolean) {
      ipcRenderer.send('setForceMono', enabled);
    },

    setAudioSuppression(enabled: boolean) {
      ipcRenderer.send('setAudioSuppression', enabled);
    },

    reconfigureBase() {
      ipcRenderer.send('reconfigureBase');
    },

    reconfigureVideo() {
      ipcRenderer.send('reconfigureVideo');
    },

    reconfigureAudio() {
      ipcRenderer.send('reconfigureAudio');
    },

    reconfigureOverlay() {
      ipcRenderer.send('reconfigureOverlay');
    },

    getSensibleEncoderDefault(): Promise<string> {
      return ipcRenderer.invoke('getSensibleEncoderDefault');
    },

    getHardwareAcceleration(): Promise<boolean> {
      return ipcRenderer.invoke('getHardwareAcceleration');
    },

    toggleManualRecording() {
      ipcRenderer.send('toggleManualRecording');
    },

    forceStopRecording() {
      ipcRenderer.send('forceStopRecording');
    },

    getPvpStatsStatus() {
      return ipcRenderer.invoke('pvpstats:getStatus');
    },

    getPvpStatsMatches(forceRefresh = false) {
      return ipcRenderer.invoke('pvpstats:getMatches', forceRefresh);
    },

    getPvpStatsTimeline(timelineId: string) {
      return ipcRenderer.invoke('pvpstats:getTimeline', timelineId);
    },

    getPvpStatsLogDeaths(reqs: { id: string; start: number; end: number }[]) {
      return ipcRenderer.invoke('pvpstats:getLogDeaths', reqs);
    },

    getPvpStatsLogShields(reqs: { id: string; start: number; end: number }[]) {
      return ipcRenderer.invoke('pvpstats:getLogShields', reqs);
    },

    getPvpStatsLogActions(reqs: { id: string; start: number; end: number }[]) {
      return ipcRenderer.invoke('pvpstats:getLogActions', reqs);
    },

    getPvpStatsReplay(req: { id: string; start: number; end: number }) {
      return ipcRenderer.invoke('pvpstats:getReplay', req);
    },

    getWaveform(videoPath: string) {
      return ipcRenderer.invoke('getWaveform', videoPath);
    },

    getPvpStatsArenaModel(zone: number) {
      return ipcRenderer.invoke('pvpstats:getArenaModel', zone);
    },

    getPvpStatsReplayModel(name: string) {
      return ipcRenderer.invoke('pvpstats:getReplayModel', name);
    },

    backfillPvpStats() {
      return ipcRenderer.invoke('pvpstats:backfill');
    },
  },
});
