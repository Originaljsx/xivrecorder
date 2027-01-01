/** Recordings on disk. Each video has its metadata in a .json next to it. */
import { exec } from 'child_process';
import fs from 'fs';
import path from 'path';
import checkDiskSpace from 'check-disk-space';
import type { FileInfo, Metadata } from './types';
import { parseJson } from '../utils/trust';

export const exists = (file: string) =>
  fs.promises.access(file).then(
    () => true,
    () => false,
  );

/** Newest first. */
export const getSortedFiles = async (dir: string, pattern: RegExp) => {
  const names = await fs.promises.readdir(dir);
  const files: FileInfo[] = [];
  for (const name of names.filter((n) => pattern.test(n))) {
    const file = path.join(dir, name);
    // One at a time, otherwise the window freezes with many files.
    const { size, mtimeMs } = await fs.promises.stat(file);
    files.push({ name: file, size, mtime: mtimeMs });
  }
  return files.sort((a, b) => b.mtime - a.mtime);
};

export const getSortedVideos = (dir: string) => getSortedFiles(dir, /\.mp4$/);

const metadataPath = (video: string) =>
  path.join(path.dirname(video), `${path.basename(video, '.mp4')}.json`);

export const readMetadata = async (video: string): Promise<Metadata> =>
  parseJson(await fs.promises.readFile(metadataPath(video), 'utf-8'));

export const writeMetadata = (video: string, metadata: Metadata) =>
  fs.promises.writeFile(metadataPath(video), JSON.stringify(metadata, null, 2));

/** False if the metadata can't be read or written. */
export const updateMetadata = async (
  video: string,
  changes: Partial<Metadata>,
) => {
  try {
    await writeMetadata(video, { ...(await readMetadata(video)), ...changes });
    return true;
  } catch (error) {
    console.error('[Files] Could not change metadata of', video, error);
    return false;
  }
};

export const tryUnlink = async (file: string) => {
  try {
    console.info('[Files] Deleting', file);
    await fs.promises.unlink(file);
    return true;
  } catch (error) {
    console.error('[Files] Could not delete', file, error);
    return false;
  }
};

export const deleteVideoFiles = async (video: string) =>
  (await tryUnlink(video)) && tryUnlink(metadataPath(video));

export const openInExplorer = (file: string) => {
  exec(`explorer.exe /select,"${file.replace(/\//g, '\\')}"`);
};

/** Throws if there's less than `gb` free, counting what's in `dir` as free. */
export const checkDisk = async (dir: string, gb: number) => {
  const files = await getSortedFiles(dir, /./);
  const used = files.reduce((sum, f) => sum + f.size, 0);
  const space = await checkDiskSpace(dir).catch((error: unknown) => {
    console.warn('[Files] Could not get the free disk space', error);
    return undefined;
  });
  if (space && space.free < gb * 1024 ** 3 - used) {
    throw new Error(
      `Disk '${space.diskPath}' does not have enough free space, needs ${gb}GB.`,
    );
  }
};

const isOurs = {
  storage: (file: string, all: string[]) =>
    /^(.*\.(json|png)|\.temp|desktop\.ini)$/.test(file) ||
    (file.endsWith('.mp4') && all.includes(file.replace(/mp4$/, 'json'))),
  buffer: (file: string) =>
    /^\d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}\.(mp4|mkv)$/.test(file),
};

/**
 * Marks a folder as ours, since files in it get deleted. Throws if it has files
 * that didn't come from here.
 */
export const takeOwnership = async (dir: string, kind: keyof typeof isOurs) => {
  const marker = path.join(dir, 'managed.txt');
  if (await exists(marker)) return;
  const files = await fs.promises.readdir(dir);
  const unexpected = files.filter((f) => !isOurs[kind](f, files));
  if (unexpected.length > 0) {
    console.warn('[Files] Unexpected files in', dir, unexpected);
    throw new Error(
      `Can not take ownership of ${dir}. If you are setting up XIV Recorder for the first time, this folder should be empty.`,
    );
  }
  await fs.promises.writeFile(
    marker,
    'This folder is managed by XIV Recorder, files in it may be automatically created, modified or deleted.',
  );
};
