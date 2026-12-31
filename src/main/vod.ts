/** The vod:// protocol, which lets the window play videos from disk. */
import fs from 'fs';
import { Readable } from 'stream';
import { trust } from '../utils/trust';

export const vodScheme = {
  scheme: 'vod',
  privileges: {
    bypassCSP: true,
    standard: true,
    stream: true,
    supportFetchAPI: true,
  },
};

export const handleVodRequest = async (request: Request) => {
  const url = decodeURIComponent(request.url.slice('vod://xivr/'.length));
  // After the # is a time for the player.
  const [file = ''] = url.split('#');
  if (!file.endsWith('.mp4')) return new Response('', { status: 400 });
  const stats = await fs.promises.stat(file).catch(() => undefined);
  if (!stats) return new Response('', { status: 404 });

  const range = /bytes=(\d+)-(\d*)/.exec(request.headers.get('Range') ?? '');
  const start = Number(range?.[1] ?? 0);
  const end = Number(range?.[2] || stats.size - 1);
  const stream = fs.createReadStream(file, range ? { start, end } : {});
  return new Response(trust<ReadableStream>(Readable.toWeb(stream)), {
    status: range ? 206 : 200,
    headers: {
      ...(range && { 'Content-Range': `bytes ${start}-${end}/${stats.size}` }),
      'Accept-Ranges': 'bytes',
      'Content-Length': String(end - start + 1),
      'Content-Type': 'video/mp4',
      'Cache-Control': 'no-cache',
    },
  });
};
