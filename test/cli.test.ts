import { describe, it, expect, afterEach, vi } from 'vitest';
import net from 'node:net';
import { createServer } from 'node:http';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { review, runCli } from '../src/server/cli';
import { makeTmpRepo } from './helpers/tmpRepo';

const closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
const dataDir = () => mkdtemp(join(tmpdir(), 'reviewer-cli-'));
const base = { open: false };

describe('review()', () => {
  it('starts a server and writes server.json', async () => {
    const dir = await dataDir();
    const repo = await makeTmpRepo({ 'a.txt': 'x\n' });
    const r = await review(repo.dir, { ...base, dataDir: dir, preferredPort: 0 });
    closers.push(r.close!);
    expect(r.reused).toBe(false);
    expect(r.url).toBe(`http://127.0.0.1:${r.port}/?repo=${r.repoId}`);
    const info = JSON.parse(await readFile(join(dir, 'server.json'), 'utf8'));
    expect(info).toMatchObject({ port: r.port, pid: process.pid });
    expect((await fetch(`http://127.0.0.1:${r.port}/api/repos`)).status).toBe(200);
  });

  it('second invocation reuses the running server', async () => {
    const dir = await dataDir();
    const a = await makeTmpRepo({ 'a.txt': 'x\n' });
    const b = await makeTmpRepo({ 'b.txt': 'y\n' });
    const first = await review(a.dir, { ...base, dataDir: dir, preferredPort: 0 });
    closers.push(first.close!);
    const second = await review(b.dir, { ...base, dataDir: dir, preferredPort: 0 });
    expect(second.reused).toBe(true);
    expect(second.port).toBe(first.port);
    const list = await (await fetch(`http://127.0.0.1:${first.port}/api/repos`)).json();
    expect(list.map((x: { id: string }) => x.id)).toEqual(expect.arrayContaining([first.repoId, second.repoId]));
  });

  it('stale server.json (dead pid) is replaced', async () => {
    const dir = await dataDir();
    await writeFile(join(dir, 'server.json'), JSON.stringify({ port: 1, pid: 999999 }));
    const repo = await makeTmpRepo({ 'a.txt': 'x\n' });
    const r = await review(repo.dir, { ...base, dataDir: dir, preferredPort: 0 });
    closers.push(r.close!);
    expect(r.reused).toBe(false);
    expect(JSON.parse(await readFile(join(dir, 'server.json'), 'utf8')).port).toBe(r.port);
  });

  it('non-git path rejects with a readable message', async () => {
    const dir = await dataDir();
    const notRepo = await mkdtemp(join(tmpdir(), 'reviewer-nogit-'));
    await expect(review(notRepo, { ...base, dataDir: dir, preferredPort: 0 })).rejects.toThrow(/not a git repository/);
  });

  it('falls back to a free port when the preferred port is busy', async () => {
    const blocker = net.createServer();
    await new Promise<void>((ok) => blocker.listen(0, '127.0.0.1', () => ok()));
    const busy = (blocker.address() as net.AddressInfo).port;
    closers.push(() => new Promise<void>((ok) => blocker.close(() => ok())));
    const repo = await makeTmpRepo({ 'a.txt': 'x\n' });
    const r = await review(repo.dir, { ...base, dataDir: await dataDir(), preferredPort: busy });
    closers.push(r.close!);
    expect(r.port).not.toBe(busy);
    expect(r.port).toBeGreaterThan(0);
  });
});


describe('the CLI entry point', () => {
  it('prints its server address, reuses that server and closes it on termination', async () => {
    const dir = await dataDir();
    vi.stubEnv('REVIEWER_DATA_DIR', dir);
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const cliProcess = {
      on: vi.fn<(signal: 'SIGINT' | 'SIGTERM', listener: () => Promise<void>) => void>(),
      exit: vi.fn<(code: number) => void>(),
    };
    const repo = await makeTmpRepo({ 'a.txt': 'file\n' });
    await runCli([repo.dir, '--no-open'], cliProcess);
    const stop = cliProcess.on.mock.calls.find(([signal]) => signal === 'SIGTERM')?.[1];
    expect(stop).toBeTypeOf('function');
    closers.push(stop!);
    expect(cliProcess.on).toHaveBeenCalledWith('SIGINT', stop);
    const info = JSON.parse(await readFile(join(dir, 'server.json'), 'utf8'));
    const response = await fetch(`http://127.0.0.1:${info.port}/api/repos`);
    expect(response.ok).toBe(true);
    const repos = await response.json();
    expect(repos).toHaveLength(1);
    expect(log).toHaveBeenCalledWith(`Reviewer: http://127.0.0.1:${info.port}/?repo=${repos[0].id}`);
    expect(log).toHaveBeenCalledWith('Press Ctrl-C to stop.');

    const reused = { on: vi.fn(), exit: vi.fn() };
    await runCli([repo.dir, '--no-open'], reused);
    expect(log).toHaveBeenCalledWith('(added to the Reviewer server that is already running)');
    expect(reused.on).not.toHaveBeenCalled();
    expect(reused.exit).not.toHaveBeenCalled();

    closers.pop();
    await stop!();
    expect(cliProcess.exit).toHaveBeenCalledExactlyOnceWith(0);
    await expect(readFile(join(dir, 'server.json'))).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(fetch(`http://127.0.0.1:${info.port}/api/repos`)).rejects.toThrow();
  });

  it('reports an invalid repo and exits with status 1 without registering signal handlers', async () => {
    const dir = await dataDir();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const cliProcess = { on: vi.fn(), exit: vi.fn() };
    await runCli([dir, '--no-open'], cliProcess);
    expect(error).toHaveBeenCalledWith(`review: ${dir} is not a git repository`);
    expect(cliProcess.exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(cliProcess.on).not.toHaveBeenCalled();
  });

  it('reports registration errors returned by an existing server', async () => {
    const dir = await dataDir();
    const server = createServer((request, response) => {
      response.setHeader('content-type', 'application/json');
      if (request.method === 'POST') {
        response.statusCode = 422;
        response.end(JSON.stringify({ error: 'Repository rejected' }));
      } else {
        response.end('[]');
      }
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    closers.push(() => new Promise<void>(resolve => server.close(() => resolve())));
    const { port } = server.address() as net.AddressInfo;
    await writeFile(join(dir, 'server.json'), JSON.stringify({ port, pid: process.pid }));
    const repo = await makeTmpRepo({ 'a.txt': 'file\n' });
    await expect(review(repo.dir, { ...base, dataDir: dir })).rejects.toThrow('Repository rejected');
  });
});
