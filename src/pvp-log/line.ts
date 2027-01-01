type Strings<N extends number, T extends string[] = []> = T['length'] extends N
  ? T
  : Strings<N, [...T, string]>;

const FIELDS = 54;
const EMPTY = new Array<string>(FIELDS).fill('');
type Fields = [...Strings<typeof FIELDS>, ...string[]];
/** The fields of a log line. The ones it doesn't have are empty. */
export type LogLine = Readonly<Fields>;

export const splitLine = (line: string) => {
  const fields = line.split('|');
  const missing = FIELDS - fields.length;
  if (missing > 0) fields.push(...EMPTY.slice(0, missing));
  // The lines above make sure of the length.
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion
  return fields as unknown as Fields;
};
