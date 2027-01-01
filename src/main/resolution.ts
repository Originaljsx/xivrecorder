/** Resolutions like "1920x1080". */
const MIN = { width: 640, height: 480 };
/** 8K, the most that encoders support. */
const MAX = { width: 7680, height: 4320 };

/** Undefined if it's not a resolution or out of range. */
export const parseResolution = (resolution: string) => {
  const match = /^(\d+)x(\d+)$/.exec(resolution);
  const width = Number(match?.[1]);
  const height = Number(match?.[2]);
  const valid =
    width >= MIN.width &&
    width <= MAX.width &&
    height >= MIN.height &&
    height <= MAX.height;
  return valid ? { width, height } : undefined;
};

/** OBS rounds the width down to a multiple of 4 and the height to one of 2. */
export const alignResolution = (resolution: string) => {
  const size = parseResolution(resolution);
  if (!size) return undefined;
  const { width, height } = size;
  return `${width - (width % 4)}x${height - (height % 2)}`;
};
