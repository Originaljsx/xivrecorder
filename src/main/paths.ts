import path from 'path';
import { app } from 'electron';

/** Native files are kept outside of the archive. */
export const unpacked = (p: string) =>
  p.replace('app.asar', 'app.asar.unpacked');

export const getAssetPath = (...parts: string[]) =>
  path.join(
    app.isPackaged ? process.resourcesPath : path.join(__dirname, '../..'),
    'assets',
    ...parts,
  );

/** Comes with OBS, so it isn't packaged twice. */
export const ffmpegPath = unpacked(
  path.resolve(
    __dirname,
    process.env.NODE_ENV === 'development' ? '../../release/app' : '../..',
    'node_modules/noobs/dist/bin/ffmpeg.exe',
  ),
);
