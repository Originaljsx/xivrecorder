import { spawn } from 'child_process';
import { ffmpegPath } from './paths';

/** Per second of video. */
export const PEAKS_PER_SECOND = 50;

const SAMPLE_RATE = 4000;
const SAMPLES_PER_PEAK = SAMPLE_RATE / PEAKS_PER_SECOND;

/** Peak of each slice of 16-bit mono samples, 0-255. */
export const toPeaks = (pcm: Buffer): Uint8Array => {
  const samples = Math.floor(pcm.length / 2);
  const peaks = new Uint8Array(Math.ceil(samples / SAMPLES_PER_PEAK));
  for (let i = 0; i < samples; i++) {
    const level = Math.min(255, Math.abs(pcm.readInt16LE(i * 2)) >> 7);
    const slot = Math.floor(i / SAMPLES_PER_PEAK);
    peaks[slot] = Math.max(peaks[slot] ?? 0, level);
  }
  return peaks;
};

/**
 * Waveform for the clip editor, from the first audio track. Null if there's no
 * readable audio.
 */
export const getWaveform = (videoPath: string): Promise<Uint8Array | null> =>
  new Promise((resolve) => {
    const chunks: Uint8Array[] = [];
    const proc = spawn(
      ffmpegPath,
      // prettier-ignore
      [
        '-v', 'error', '-i', videoPath, '-map', '0:a:0', '-vn',
        '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 's16le', 'pipe:1',
      ],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
    );
    proc.stdout.on('data', (d: Uint8Array) => chunks.push(d));
    proc.on('error', (e) => {
      console.warn('[ClipWaveform] Failed to run FFmpeg', String(e));
      resolve(null);
    });
    proc.on('close', (code) => {
      const pcm = Buffer.concat(chunks);
      resolve(code === 0 && pcm.length > 1 ? toPeaks(pcm) : null);
    });
  });
