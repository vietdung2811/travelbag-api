import { createHash, randomUUID } from 'node:crypto';

export const newRevision = (): string => randomUUID().replace(/-/g, '');

export const pairIdOf = (a: string, b: string): string => {
  const ordered = [a, b].sort((left, right) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
  return createHash('sha256').update(JSON.stringify(ordered)).digest('hex');
};
