import { spawnSync } from 'node:child_process';
import { constants, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const testFile = 'test/agentReview.test.ts';
const cases = [
  {
    slug: 'stale-reply',
    test: 'records a late reply without marking an edited sent thread answered',
    source: 'src/domain/agent-review.ts',
    before: 'if (review.versions[commentId] === batch.versions[commentId]) {',
    after: '{',
    assertion: 'A logged reply to an older version leaves the edited thread sent',
  },
  {
    slug: 'submission-retry',
    test: 'reuses the published revision when retrying an identical submission',
    source: 'src/application/agent-review.ts',
    before: "          return { kind: 'submitted', reviewId: id, batchId, revisionId: batch.submission.revisionId };",
    after: '          // Mutant: fall through and publish a new revision.',
    assertion: 'An identical submission returns the published revision without appending history',
  },
];

function mutate(directory, { source, before, after }) {
  const path = join(directory, source);
  const contents = readFileSync(path, 'utf8');
  if (contents.split(before).length !== 2) {
    throw new Error(`Expected exactly one mutation site in ${source}`);
  }
  writeFileSync(path, contents.replace(before, after));
}

function typecheck(directory, dependencies, label) {
  const result = spawnSync(process.execPath, [join(dependencies, 'typescript/bin/tsc'), '--noEmit'], {
    cwd: directory, encoding: 'utf8', timeout: 45_000,
  });
  if (result.error || result.signal || result.status !== 0) {
    throw new Error(`${label}: TypeScript check failed\n${result.error?.message ?? ''}${result.stdout ?? ''}${result.stderr ?? ''}`);
  }
}

function runTest(directory, dependencies, scenario, mutant, originalTestCount) {
  const label = `${scenario.slug} (${mutant ? 'mutant' : 'original'})`;
  const reportPath = join(directory, `${scenario.slug}.json`);
  const result = spawnSync(process.execPath, [
    join(dependencies, 'vitest/vitest.mjs'), 'run', testFile,
    '--testNamePattern', `^${scenario.test}$`, '--reporter=json', `--outputFile=${reportPath}`,
  ], { cwd: directory, encoding: 'utf8', timeout: 45_000 });

  function mismatch(message) {
    throw new Error(`${label}: ${message}\n${result.stdout ?? ''}${result.stderr ?? ''}`);
  }
  if (result.error) mismatch(result.error.message);
  if (result.signal) mismatch(`Vitest terminated with signal ${result.signal}`);
  if (result.stderr.trim()) mismatch('Vitest reported an unexpected error outside the chosen assertion');
  if (result.status !== (mutant ? 1 : 0)) {
    mismatch(mutant && result.status === 0 ? 'mutation survived' : `unexpected Vitest exit code ${result.status}`);
  }

  let report;
  try {
    report = JSON.parse(readFileSync(reportPath, 'utf8'));
  } catch {
    mismatch('missing or invalid Vitest JSON report');
  }
  const suite = report.testResults?.[0];
  const assertions = suite?.assertionResults ?? [];
  const selected = assertions.filter(({ status }) => status !== 'skipped');
  const [test] = selected;
  const passed = mutant ? 0 : 1;
  const failed = mutant ? 1 : 0;
  const status = mutant ? 'failed' : 'passed';
  if (
    report.success !== !mutant || report.numTotalTestSuites !== 1 || report.testResults?.length !== 1 ||
    suite?.name !== join(directory, testFile) || suite.status !== status || selected.length !== 1 ||
    report.numPassedTests !== passed || report.numFailedTests !== failed || report.numTodoTests !== 0 ||
    report.numTotalTests !== assertions.length || report.numPendingTests !== assertions.length - 1 ||
    (originalTestCount !== undefined && originalTestCount !== assertions.length) ||
    test.fullName !== scenario.test || test.status !== status
  ) {
    mismatch(`unexpected test report: ${JSON.stringify(report)}`);
  }
  if (mutant && (test.failureMessages.length !== 1 || !test.failureMessages[0].startsWith(`AssertionError: ${scenario.assertion}: expected `))) {
    mismatch(`mutation failed on the wrong assertion: ${JSON.stringify(test.failureMessages)}`);
  }
  if (!mutant && test.failureMessages.length) mismatch('the original assertion was not green');

  console.log(mutant ? `${label}: rejected by "${scenario.assertion}"` : `${label}: passed`);
  return assertions.length;
}

const temporary = realpathSync(mkdtempSync(join(tmpdir(), 'reviewer-mutations-')));
try {
  // Vitest and Vite may write caches next to their installed dependencies.
  const dependencies = join(temporary, 'node_modules');
  cpSync(realpathSync(join(root, 'node_modules')), dependencies, {
    recursive: true, mode: constants.COPYFILE_FICLONE, verbatimSymlinks: true,
  });

  function sandbox(name) {
    const directory = join(temporary, name);
    mkdirSync(join(directory, 'test'), { recursive: true });
    cpSync(join(root, 'src'), join(directory, 'src'), { recursive: true, dereference: true });
    for (const path of ['package.json', 'tsconfig.json', 'vitest.config.ts', testFile]) {
      cpSync(join(root, path), join(directory, path), { dereference: true });
    }
    symlinkSync(dependencies, join(directory, 'node_modules'), 'dir');
    return directory;
  }

  const original = sandbox('original');
  typecheck(original, dependencies, 'original');
  const testCounts = cases.map(scenario => runTest(original, dependencies, scenario, false));
  for (const [index, scenario] of cases.entries()) {
    const directory = sandbox(scenario.slug);
    mutate(directory, scenario);
    typecheck(directory, dependencies, scenario.slug);
    runTest(directory, dependencies, scenario, true, testCounts[index]);
  }
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
