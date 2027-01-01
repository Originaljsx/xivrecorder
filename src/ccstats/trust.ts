/* eslint-disable @typescript-eslint/no-unnecessary-type-parameters */

/** For JSON and other data without a type. The only cast in the code. */
export const trust = <T>(value: unknown): T =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion
  value as T;

export const parseJson = <T>(text: string) => trust<T>(JSON.parse(text));
