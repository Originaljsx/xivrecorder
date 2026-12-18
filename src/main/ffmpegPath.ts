import path from 'path';
import { fixPathWhenPackaged } from './util';

// Use the dynamically linked ffmpeg.exe we package with OBS in noobs. This
// allows us to avoid including a static ffmpeg.exe which is an extra 60MB.
const ffmpegPathRel = 'node_modules/noobs/dist/bin/ffmpeg.exe';

const ffmpegPath = fixPathWhenPackaged(
  process.env.NODE_ENV === 'development'
    ? path.resolve(__dirname, '../../release/app/', ffmpegPathRel)
    : path.resolve(__dirname, '../../', ffmpegPathRel),
);

export default ffmpegPath;
