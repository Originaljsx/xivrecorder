import clipEncoders from '../../main/clipEncoders';
import { PEAKS_PER_SECOND, toPeaks } from '../../main/ClipWaveform';

jest.mock('../../main/paths', () => ({ ffmpegPath: 'ffmpeg' }));

describe('clipEncoders', () => {
  it('uses the card the recording was made with, then the processor', () => {
    const codecs = (e?: string) => clipEncoders(e).map((o) => o[0]);
    expect(codecs('obs_nvenc_hevc_tex')).toEqual([
      '-c:v hevc_nvenc',
      '-c:v libx264',
    ]);
    expect(codecs('av1_texture_amf')[0]).toBe('-c:v av1_amf');
    expect(codecs('h264_texture_amf')[0]).toBe('-c:v h264_amf');
    expect(codecs('obs_x264')).toEqual(['-c:v libx264']);
    expect(codecs(undefined)).toEqual(['-c:v libx264']);
  });
});

describe('toPeaks', () => {
  it('keeps the loudest moment of each slice', () => {
    const second = Buffer.alloc(4000 * 2);
    second.writeInt16LE(-32768, 0);
    second.writeInt16LE(12800, 3999 * 2);
    const peaks = toPeaks(second);
    expect(peaks.length).toBe(PEAKS_PER_SECOND);
    expect(peaks[0]).toBe(255);
    expect(peaks[1]).toBe(0);
    expect(peaks[PEAKS_PER_SECOND - 1]).toBe(100);
  });
});
