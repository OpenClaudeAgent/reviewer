import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createApp } from './app';
import { writePrivateFile } from './agent-store';

async function start(dataDir: string) {
  const metadata = join(dataDir, 'server.json');
  const app = createApp({ dataDir });
  const port = await app.start();
  try {
    await writePrivateFile(metadata, { port, pid: process.pid });
  } catch (error) {
    await app.close();
    throw error;
  }
  const stop = async () => {
    await app.close();
    const owner: { pid?: number } = await readFile(metadata, 'utf8').then(JSON.parse).catch(() => ({}));
    if (owner.pid === process.pid) await rm(metadata, { force: true });
  };
  const shutdown = () => { void stop().catch(() => { process.exitCode = 1; }); };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

const dataDir = process.argv[2];
if (!dataDir) throw new Error('Agent server needs a data directory');
await start(dataDir);
