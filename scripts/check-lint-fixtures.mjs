import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const fixtures = [
  {
    folder: 'src/server',
    filename: 'promise.ts',
    diagnostic: 'typescript(no-floating-promises)',
    fault: 'async function run() {}\nrun();',
    control: 'export {};\nasync function run() {}\nawait run();',
  },
  {
    folder: 'src/web',
    filename: 'hooks.tsx',
    diagnostic: 'react-hooks(rules-of-hooks)',
    fault: `import { useState } from 'preact/hooks';
export function Component({ show }: { show: boolean }) {
  if (!show) return null;
  const [value] = useState(0);
  return <div>{value}</div>;
}`,
    control: `import { useState } from 'preact/hooks';
export function Component({ show }: { show: boolean }) {
  const [value] = useState(0);
  if (!show) return null;
  return <div>{value}</div>;
}`,
  },
  {
    folder: 'src/domain',
    filename: 'import.ts',
    diagnostic: 'eslint(no-restricted-imports)',
    fault: "import '../../server/app';",
    control: "import type { Mode } from '../../shared/types';\nexport type { Mode };",
  },
  {
    folder: 'src/application',
    filename: 'storage-adapter.ts',
    diagnostic: 'eslint(no-restricted-imports)',
    fault: "import '../../server/store';",
    control: "import type { ReviewStorage } from '../review';\nexport type { ReviewStorage };",
  },
  {
    folder: 'src/domain',
    filename: 'platform-storage.ts',
    diagnostic: 'eslint(no-restricted-imports)',
    fault: "import 'node:fs/promises';",
    control: "import type { Mode } from '../../shared/types';\nexport type { Mode };",
  },
  {
    folder: 'src/domain',
    filename: 'framework.ts',
    diagnostic: 'eslint(no-restricted-imports)',
    fault: "import 'preact';",
    control: "import type { Comment } from '../../shared/types';\nexport type { Comment };",
  },
  {
    folder: 'src/web/components',
    filename: 'network-import.tsx',
    diagnostic: 'eslint(no-restricted-imports)',
    fault: "import { api } from '../../api';\nexport const load = api.repos;",
    control: "import type { RepoInfo } from '../../../shared/review-contract';\nexport type { RepoInfo };",
  },
  {
    folder: 'src/web/components',
    filename: 'agent-client-import.tsx',
    diagnostic: 'eslint(no-restricted-imports)',
    fault: "import { createAgentClient } from '../../agent-client';\nexport { createAgentClient };",
    control: "import type { AgentReview } from '../../../shared/agent-contract';\nexport type { AgentReview };",
  },
  {
    folder: 'src/web/components',
    filename: 'network-fetch.tsx',
    diagnostic: 'eslint(no-restricted-globals)',
    fault: "export const load = () => fetch('/api/repos');",
    control: "export const load = (read: () => Promise<unknown>) => read();",
  },
  {
    folder: 'src/web/components',
    filename: 'network-events.tsx',
    diagnostic: 'eslint(no-restricted-globals)',
    fault: "export const subscribe = () => new window.EventSource('/api/repos/repo/events');",
    control: "export const subscribe = (listen: () => () => void) => listen();",
  },
];

for (const { folder, filename, diagnostic, fault, control } of fixtures) {
  const createdParent = mkdirSync(folder, { recursive: true });
  const directory = mkdtempSync(join(folder, 'lint-fixture-'));
  const file = join(directory, filename);
  try {
    for (const [contents, expectedStatus, expectedDiagnostics] of [
      [fault, 1, [diagnostic]],
      [control, 0, []],
    ]) {
      writeFileSync(file, contents);
      // npm adds the repository's pinned Oxlint binary to PATH.
      const result = spawnSync('oxlint', ['--type-aware', '--format', 'json', file], {
        encoding: 'utf8',
      });
      if (result.error) throw result.error;
      if (result.status !== expectedStatus) {
        throw new Error(`${file}: expected exit ${expectedStatus}, got ${result.status}\n${result.stdout}${result.stderr}`);
      }
      const errors = JSON.parse(result.stdout).diagnostics
        .filter(({ severity }) => severity === 'error')
        .map(({ code }) => code);
      if (JSON.stringify(errors) !== JSON.stringify(expectedDiagnostics)) {
        throw new Error(`${file}: expected errors ${expectedDiagnostics}, got ${errors}\n${result.stdout}`);
      }
    }
    console.log(`${diagnostic}: rejected fault, accepted control`);
  } finally {
    rmSync(directory, { recursive: true });
    if (createdParent) rmdirSync(createdParent);
  }
}

// The composition root is the one web entry point allowed to assemble both clients.
const entry = spawnSync('oxlint', ['--type-aware', '--format', 'json', 'src/web/composition.ts'], { encoding: 'utf8' });
if (entry.error) throw entry.error;
const entryErrors = JSON.parse(entry.stdout).diagnostics.filter(({ severity }) => severity === 'error');
if (entry.status !== 0 || entryErrors.length) throw new Error(`Composition root rejected: ${entry.stdout}${entry.stderr}`);
console.log('composition root: accepted classic and agent clients');
