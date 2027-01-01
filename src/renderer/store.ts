import type { Settings } from 'config/settings';
import { setLanguage } from 'localisation/translations';
import type {
  DiskStatus,
  ErrorReport,
  MicStatus,
  RecorderStatus,
  RendererVideo,
} from 'main/types';
import { useSyncExternalStore } from 'react';
import type { DateValueType } from 'react-tailwindcss-datepicker';
import type { Tag } from 'react-tag-autocomplete';
import { VideoCategory } from 'types/VideoCategory';
import { api } from './ipc';
import { trust } from 'utils/trust';

const createStore = <T extends object>(initial: T) => {
  let state = initial;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    get: () => state,
    set: (changes: Partial<T>) => {
      state = { ...state, ...changes };
      listeners.forEach((listener) => listener());
    },
    use: () => useSyncExternalStore(subscribe, () => state),
  };
};

const settings = createStore(trust<Settings>(window.electron.getSettings()));
setLanguage(settings.get().language);

export const getSettings = settings.get;
export const useSettings = settings.use;
/** Changed by the app itself. */
export const loadSettings = settings.set;
export const saveSettings = (changes: Partial<Settings>) => {
  if (changes.language) setLanguage(changes.language);
  settings.set(changes);
  void api.setSettings(changes);
};

export type Page = 'videos' | 'ccStats' | 'settings' | 'scene';

type AppState = {
  page: Page;
  category: VideoCategory;
  /** Without grouping. */
  videos: RendererVideo[];
  /** Playing now. The first one of the table if empty. */
  selected: RendererVideo[];
  /** Shows more than one viewpoint at once. */
  multiPlayer: boolean;
  playing: boolean;
  /** Player name, kept when another match is clicked. */
  preferredViewpoint: string | undefined;
  drawerOpen: boolean;
  tags: Tag[];
  dates: DateValueType;
  status: RecorderStatus;
  micStatus: MicStatus;
  saving: boolean;
  errorReports: ErrorReport[];
  diskStatus: DiskStatus;
  updateAvailable: boolean;
};

export const categories = Object.values(VideoCategory);

const app = createStore<AppState>({
  page: 'ccStats',
  category:
    categories[settings.get().selectedCategory] ??
    VideoCategory.CrystallineConflict,
  videos: [],
  selected: [],
  multiPlayer: false,
  playing: false,
  preferredViewpoint: undefined,
  drawerOpen: false,
  tags: [],
  dates: { startDate: null, endDate: null },
  status: { kind: 'waiting' },
  micStatus: 'none',
  saving: false,
  errorReports: [],
  diskStatus: { usage: 0, limit: 0 },
  updateAvailable: false,
});

export const getApp = app.get;
export const useApp = app.use;
export const setApp = app.set;

/** Kept when the player is replaced. Nothing has to redraw for these. */
export const player = { seconds: 0, height: 500, volume: 1, muted: false };

export const play = (video: RendererVideo) => {
  player.seconds = 0;
  setApp({ selected: [video], multiPlayer: false, playing: false });
};

/** Opens and plays a CC recording. */
export const watch = (video: RendererVideo) => {
  play(video);
  setApp({
    page: 'videos',
    category: VideoCategory.CrystallineConflict,
    playing: true,
    tags: [],
  });
};

const isIn = (videos: RendererVideo[]) => {
  const names = new Set(videos.map((v) => v.videoName));
  return (video: RendererVideo) => names.has(video.videoName);
};

const sources = (videos: RendererVideo[]) => videos.map((v) => v.videoSource);

const changeVideos = (
  videos: RendererVideo[],
  changes: Partial<RendererVideo>,
) => {
  const changed = isIn(videos);
  setApp({
    videos: getApp().videos.map((v) => (changed(v) ? { ...v, ...changes } : v)),
  });
};

export const protectVideos = (
  videos: RendererVideo[],
  isProtected: boolean,
) => {
  void api.protectVideos(sources(videos), isProtected);
  changeVideos(videos, { isProtected });
};

export const tagVideos = (videos: RendererVideo[], tag: string) => {
  void api.tagVideos(sources(videos), tag);
  changeVideos(videos, { tag });
};

export const deleteVideos = (videos: RendererVideo[]) => {
  void api.deleteVideos(sources(videos));
  const deleted = isIn(videos);
  const { videos: all, selected } = app.get();
  setApp({
    videos: all.filter((v) => !deleted(v)),
    selected: selected.filter((v) => !deleted(v)),
  });
};
