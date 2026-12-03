import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Anchor, Comment, CommentStatus, FileDiff, Mode } from '../shared/types';

export type StoreKey = { mode: Mode; branch?: string; base?: string };
export type StoreData = { comments: Comment[]; viewed: Record<string, string> };
export type CommentInput = Pick<Comment, 'scope' | 'text'> & Partial<Pick<Comment, 'anchor' | 'path'>>;

export function storeKey(k: StoreKey): string {
  return k.mode === 'uncommitted' ? 'uncommitted' : `branch:${k.branch ?? ''}:${k.base ?? ''}`;
}

export function createStore(dataDir: string) {
  const locks = new Map<string, Promise<unknown>>();

  const fileFor = (repo: string, key: StoreKey) =>
    join(dataDir, 'repos', `${createHash('sha1').update(`${repo}|${storeKey(key)}`).digest('hex').slice(0, 20)}.json`);

  async function read(file: string): Promise<StoreData> {
    try {
      const d = JSON.parse(await readFile(file, 'utf8')) as Partial<StoreData>;
      return { comments: d.comments ?? [], viewed: d.viewed ?? {} };
    } catch {
      return { comments: [], viewed: {} };
    }
  }

  async function write(file: string, data: StoreData): Promise<void> {
    await mkdir(join(dataDir, 'repos'), { recursive: true });
    const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2));
    await rename(tmp, file);
  }

  /** Serialise read-modify-write per file so concurrent calls never lose or corrupt data. */
  function mutate<T>(repo: string, key: StoreKey, fn: (d: StoreData) => T): Promise<T> {
    const file = fileFor(repo, key);
    const run = (locks.get(file) ?? Promise.resolve()).then(async () => {
      const data = await read(file);
      const result = fn(data);
      await write(file, data);
      return result;
    });
    locks.set(file, run.catch(() => undefined));
    return run;
  }

  return {
    load: (repo: string, key: StoreKey) => read(fileFor(repo, key)),

    addComment: (repo: string, key: StoreKey, input: CommentInput) =>
      mutate(repo, key, (d) => {
        const c: Comment = {
          id: randomUUID(), status: 'open', outdated: false, createdAt: new Date().toISOString(), ...input,
        };
        d.comments.push(c);
        return c;
      }),

    updateComment: (repo: string, key: StoreKey, id: string, patch: { text?: string; anchor?: Anchor }) =>
      mutate(repo, key, (d) => {
        const c = d.comments.find((x) => x.id === id);
        if (c) Object.assign(c, patch);
        return c;
      }),

    deleteComment: (repo: string, key: StoreKey, id: string) =>
      mutate(repo, key, (d) => {
        d.comments = d.comments.filter((x) => x.id !== id);
      }),

    setStatus: (repo: string, key: StoreKey, ids: string[], status: CommentStatus) =>
      mutate(repo, key, (d) => {
        for (const c of d.comments) if (ids.includes(c.id)) c.status = status;
      }),

    setViewed: (repo: string, key: StoreKey, path: string, hash: string | null) =>
      mutate(repo, key, (d) => {
        if (hash === null) delete d.viewed[path];
        else d.viewed[path] = hash;
      }),

    pruneViewed: (repo: string, key: StoreKey, files: FileDiff[]) =>
      mutate(repo, key, (d) => {
        const current = new Map(files.map((f) => [f.path, f.hash]));
        for (const [p, h] of Object.entries(d.viewed)) if (current.get(p) !== h) delete d.viewed[p];
      }),
  };
}
