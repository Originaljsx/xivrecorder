import type { Match } from '../types';
import { splitTags } from './filter';

export const TAG_OPERATIONS = ['Append', 'Remove', 'Overwrite'] as const;
export type TagOperation = (typeof TAG_OPERATIONS)[number];

const same = (a: string) => (b: string) => a.toLowerCase() === b.toLowerCase();

export const changeTags = (
  { tags = '' }: Match,
  typed: string,
  operation: TagOperation,
) => {
  const [old, given] = [splitTags(tags), splitTags(typed)];
  const added = given.filter((tag) => !old.some(same(tag)));
  return {
    Append: [...old, ...added].join(','),
    Remove: old.filter((tag) => !given.some(same(tag))).join(','),
    Overwrite: typed.trim(),
  }[operation];
};
