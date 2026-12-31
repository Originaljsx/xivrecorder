/** Cuts finished recordings and clips, and moves them to the storage folder. */
import fs from 'fs';
import path from 'path';
import ffmpeg from 'fluent-ffmpeg';
import { getSetting } from '../config/settings';
import { VideoCategory } from '../types/VideoCategory';
import { oneAtATime, sleep } from '../utils/async';
import clipEncoders from './clipEncoders';
import { tryUnlink, writeMetadata } from './files';
import { ffmpegPath } from './paths';
import { linkVideo } from './pvpStats';
import { cleanBuffer } from './recorder';
import { bufferPath } from './setup';
import type { VideoQueueItem } from './types';
import { enforceStorageLimit, refreshVideos } from './videos';
import { send } from './window';

ffmpeg.setFfmpegPath(ffmpegPath);

const run = (command: ffmpeg.FfmpegCommand) =>
  new Promise<void>((resolve, reject) => {
    command
      .on('start', (cmd) => console.info('[VideoQueue] FFmpeg:', cmd))
      .on('end', () => resolve())
      .on('error', reject)
      .run();
  });

const outputPath = ({ source, suffix }: VideoQueueItem) => {
  const { name } = path.parse(source);
  const fileName = `${name} - ${suffix}`.replace(/[<>:"/|?* ]+/g, ' ');
  return path.join(getSetting('storagePath'), `${fileName}.mp4`);
};

/** False if no encoder worked. */
const encodeClip = async (item: VideoQueueItem, output: string) => {
  for (const video of clipEncoders(item.metadata.encoder)) {
    const command = ffmpeg(item.source)
      // Count from zero like the player does.
      .inputOptions('-seek_timestamp 1')
      .setStartTime(item.offset)
      .setDuration(item.duration)
      .outputOptions([
        '-map 0',
        ...video,
        // A constant frame rate can add or drop a frame at the end.
        '-fps_mode passthrough',
        '-enc_time_base:v demux',
        '-c:a aac',
        '-b:a 192k',
        '-movflags +faststart',
      ])
      .output(output);
    try {
      await run(command);
      return true;
    } catch (error) {
      console.warn('[VideoQueue] Could not clip with', video[0], error);
    }
  }
  return false;
};

/** Without encoding, so clips start slightly early. */
const copy = (item: VideoQueueItem, output: string) => {
  const command = ffmpeg(item.source)
    .setStartTime(item.offset)
    .withVideoCodec('copy')
    .withAudioCodec('copy')
    .outputOptions([
      // All audio tracks.
      '-map 0',
      '-avoid_negative_ts make_zero',
      '-movflags +faststart',
    ])
    .output(output);
  // Not for recordings. They have some extra video at the start, so it would
  // cut off the end.
  if (item.clip) command.setDuration(item.duration);
  return run(command);
};

const save = async (item: VideoQueueItem) => {
  const output = outputPath(item);
  const encoded = item.clip && (await encodeClip(item, output));
  if (!encoded) await copy(item, output);
  const encoder = item.metadata.encoder || getSetting('obsRecEncoder');
  await writeMetadata(output, {
    ...item.metadata,
    encoder: item.clip ? item.metadata.encoder : encoder,
    size: (await fs.promises.stat(output)).size,
  });
  if (item.metadata.category === VideoCategory.CrystallineConflict) {
    // Can take minutes.
    void linkVideo(output);
  }
};

const queue = oneAtATime();
let waiting = 0;

export const queueVideo = (item: VideoQueueItem) => {
  waiting++;
  return queue(async () => {
    console.info('[VideoQueue] Processing', item);
    send('saving', true);
    await save(item).catch((error: unknown) =>
      console.error('[VideoQueue] Could not process video', error),
    );
    send('saving', false);
    if (!item.clip && !(await tryUnlink(item.source))) {
      await sleep(2000);
      await tryUnlink(item.source);
    }
    waiting--;
    if (waiting === 0) {
      await enforceStorageLimit();
      await cleanBuffer(bufferPath());
    }
    await refreshVideos();
  });
};
