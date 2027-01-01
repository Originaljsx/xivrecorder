/** Helpers for the website's format: whole numbers, gzipped. */

export const tenths = (value: number) => Math.round(value * 10);

/** The first value, then the differences. */
export const steps = (values: number[]) =>
  values.map((v, i) => v - (values[i - 1] ?? 0));

/** Gzipped JSON in base64. */
export const packed = async (content: unknown) => {
  const stream = new Blob([JSON.stringify(content)])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
};

/** A player's place in the list of players that is sent, or -1. */
export type PlaceOf = (name: string | undefined) => number;
