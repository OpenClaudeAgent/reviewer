import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Command, CommanderError } from 'commander';
import { createAgentCommand } from './agent-cli';
import { createApp } from './app';
import { assertGitRepo, ReviewerError } from './git';

export const PREFERRED_PORT = 51000;

export type ReviewOptions = { dataDir?: string; open?: boolean; preferredPort?: number };
export type ReviewResult = { url: string; port: number; repoId: string; reused: boolean; close?: () => Promise<void> };

export const defaultDataDir = () => process.env.REVIEWER_DATA_DIR ?? join(homedir(), 'Library', 'Application Support', 'reviewer');

function readInfo(file: string): { port: number; pid: number } | null {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

async function alive(port: number): Promise<boolean> {
  try {
    return (await fetch(`http://127.0.0.1:${port}/api/repos`, { signal: AbortSignal.timeout(1000) })).ok;
  } catch {
    return false;
  }
}

function openBrowser(url: string) {
  execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], () => undefined);
}

/** Start (or reuse) the Reviewer server and register the repo with it. */
export async function review(repoPath: string, opts: ReviewOptions = {}): Promise<ReviewResult> {
  const dataDir = opts.dataDir ?? defaultDataDir();
  const path = resolve(repoPath);
  await assertGitRepo(path); // fail fast with a readable message
  mkdirSync(dataDir, { recursive: true });
  const infoFile = join(dataDir, 'server.json');
  const finish = (r: ReviewResult) => {
    if (opts.open ?? true) openBrowser(r.url);
    return r;
  };
  const urlFor = (port: number, id: string) => `http://127.0.0.1:${port}/?repo=${id}`;

  const info = readInfo(infoFile);
  if (info && (await alive(info.port))) {
    const res = await fetch(`http://127.0.0.1:${info.port}/api/repos`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    const body = (await res.json()) as { id?: string; error?: string };
    if (!res.ok || !body.id) throw new ReviewerError(body.error ?? 'Could not register the repository');
    return finish({ url: urlFor(info.port, body.id), port: info.port, repoId: body.id, reused: true });
  }

  const app = createApp({ dataDir });
  let port: number;
  try {
    port = await app.start(opts.preferredPort ?? PREFERRED_PORT);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e;
    port = await app.start(0);
  }
  writeFileSync(infoFile, JSON.stringify({ port, pid: process.pid }));
  const repoId = await app.registerRepo(path);
  return finish({
    url: urlFor(port, repoId),
    port,
    repoId,
    reused: false,
    close: async () => {
      await app.close();
      if (readInfo(infoFile)?.pid === process.pid) rmSync(infoFile, { force: true });
    },
  });
}

type CliProcess = {
  on(signal: 'SIGINT' | 'SIGTERM', listener: () => Promise<void>): void;
  exit(code: number): void;
};

export async function runCli(args = process.argv.slice(2), cliProcess: CliProcess = process) {
  const classic = new Command()
    .name('review')
    .description('Start or reuse the local Reviewer server for a Git repository.')
    .argument('[path]', 'Git repository to review', '.')
    .option('--no-open', 'Print the review URL without opening a browser')
    .showHelpAfterError('Run review --help for usage.')
    .addHelpText('after', '\nAgent reviews: review --agent --help\n\nExamples:\n  review                Review the current repository\n  review ./project --no-open')
    .exitOverride()
    .action(async (path: string, { open }: { open: boolean }) => {
      const r = await review(path, { open });
      console.log(`Reviewer: ${r.url}`);
      if (r.reused) {
        console.log('(added to the Reviewer server that is already running)');
        return;
      }
      console.log('Press Ctrl-C to stop.');
      const stop = async () => {
        await r.close?.();
        cliProcess.exit(0);
      };
      cliProcess.on('SIGINT', stop);
      cliProcess.on('SIGTERM', stop);
    });

  try {
    const [first, ...remaining] = args;
    if (first === '--agent') {
      await createAgentCommand(defaultDataDir()).parseAsync(remaining, { from: 'user' });
    } else {
      await classic.parseAsync(args, { from: 'user' });
    }
  } catch (e) {
    if (e instanceof CommanderError) {
      cliProcess.exit(e.exitCode);
      return;
    }
    console.error(`review: ${e instanceof Error ? e.message : String(e)}`);
    cliProcess.exit(1);
  }
}

try {
  if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) void runCli();
} catch {
  /* not run as a script */
}
