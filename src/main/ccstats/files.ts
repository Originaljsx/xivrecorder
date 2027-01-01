/** The matches read from the logs, in the app's own folder. */
import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import { exists } from '../files';

/** Like "details/1798347619060.json.gz". Nothing that leaves the folder. */
const isSafe = (name: string) => /^(?:[\w-][\w.-]*\/)*[\w-][\w.-]*$/.test(name);

const pathOf = (name: string) => {
  if (!isSafe(name)) throw new Error(`Bad file name: ${name}`);
  return path.join(app.getPath('userData'), 'ccstats', name);
};

/** Undefined if it isn't there. */
export const readFile = async (name: string) => {
  const file = pathOf(name);
  return (await exists(file)) ? fs.promises.readFile(file) : undefined;
};

/** Written to another file first, so a crash can't leave half of it. */
export const writeFile = async (name: string, bytes: Uint8Array) => {
  const file = pathOf(name);
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await fs.promises.writeFile(`${file}.tmp`, bytes);
  await fs.promises.rename(`${file}.tmp`, file);
};
