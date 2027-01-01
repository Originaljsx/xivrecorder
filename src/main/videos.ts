/** The recordings in the storage folder. */
import path from 'path';
import { getSetting } from '../config/settings';
import {
  deleteVideoFiles,
  exists,
  getSortedVideos,
  openInExplorer,
  readMetadata,
  updateMetadata,
} from './files';
import type { FileInfo, Metadata, RendererVideo } from './types';
import { reportError, send } from './window';

const GB = 1024 ** 3;

const getVideoFiles = async () => {
  const dir = getSetting('storagePath');
  return dir && (await exists(dir)) ? getSortedVideos(dir) : [];
};

const totalSize = (files: FileInfo[]) =>
  files.reduce((sum, f) => sum + f.size, 0);

const load = async (file: FileInfo): Promise<RendererVideo[]> => {
  try {
    const metadata = await readMetadata(file.name);
    const videoName = path.basename(file.name, '.mp4');
    return [
      {
        ...metadata,
        videoName,
        mtime: file.mtime,
        videoSource: file.name,
        isProtected: Boolean(metadata.protected),
        multiPov: [],
        uniqueId: `${videoName}-disk`,
      },
    ];
  } catch (error) {
    console.warn('[Videos] Could not load', file.name, String(error));
    return [];
  }
};

/** Sends the videos and how much space they take to the window. */
export const refreshVideos = async () => {
  const files = await getVideoFiles();
  const videos: RendererVideo[] = [];
  // Windows allows 16k open files.
  for (let i = 0; i < files.length; i += 1000) {
    const batch = await Promise.all(files.slice(i, i + 1000).map(load));
    videos.push(...batch.flat());
  }
  send(
    'videos',
    videos.filter((v) => !v.delete),
  );
  const deleted = videos.filter((v) => v.delete);
  const paths = new Set(deleted.map((v) => v.videoSource));
  send('diskStatus', {
    usage: totalSize(files.filter((f) => !paths.has(f.name))),
    limit: getSetting('maxStorage') * GB,
  });
  // These were open in the player when they were deleted. By then the window
  // has the new list.
  for (const video of deleted) {
    setTimeout(() => deleteVideoFiles(video.videoSource), 2000);
  }
};

/** Deletes the oldest unlocked recordings to stay under the size limit. */
export const enforceStorageLimit = async () => {
  const limit = getSetting('maxStorage') * GB;
  if (limit === 0) return;
  const files = await getVideoFiles();
  let excess = totalSize(files) - limit * 0.95;
  for (const file of files.reverse()) {
    if (excess <= 0) break;
    // Kept if the metadata can't be read, since that may be temporary.
    const metadata = await readMetadata(file.name).catch(() => undefined);
    if (!metadata || metadata.protected) continue;
    await deleteVideoFiles(file.name);
    excess -= file.size;
  }
};

/** The window shows a change right away, so correct it if it failed. */
const changeMetadata = async (videos: string[], changes: Partial<Metadata>) => {
  let failed = 0;
  for (const v of videos) if (!(await updateMetadata(v, changes))) failed++;
  if (failed === 0) return;
  reportError(`Could not change ${failed} recording(s).`);
  await refreshVideos();
};

export const videosApi = {
  openVideoFolder: openInExplorer,
  protectVideos: (videos: string[], isProtected: boolean) =>
    changeMetadata(videos, { protected: isProtected }),
  tagVideos: (videos: string[], text: string) =>
    changeMetadata(videos, { tag: text.trim() ? text : undefined }),
  deleteVideos: async (videos: string[]) => {
    for (const v of videos) {
      // If it's still open, it's deleted on the next refresh.
      if (!(await deleteVideoFiles(v)))
        await updateMetadata(v, { delete: true });
    }
    await refreshVideos();
  },
};
