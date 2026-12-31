import { trust } from '../utils/trust';
type Strings<N extends number, T extends string[] = []> = T['length'] extends N
  ? T
  : Strings<N, [...T, string]>;

const FIELDS = 54;
type Fields = [...Strings<typeof FIELDS>, ...string[]];
/** The fields of a log line. The ones it doesn't have are empty. */
export type LogLine = Readonly<Fields>;

export const splitLine = (line: string) => {
  const fields = line.split('|');
  while (fields.length < FIELDS) fields.push('');
  // The loop above makes sure of the length.
  return trust<Fields>(fields);
};
