import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const frontendDir = path.resolve(process.cwd(), 'frontend');
const resultsPath = path.join(frontendDir, 'test-results', 'results.json');
const baseUrl = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:5173';

function collectSpecs(suite, out = []) {
  for (const spec of suite.specs || []) {
    for (const t of spec.tests || []) {
      out.push({
        title: spec.title,
        projectName: t.projectName,
        status: t.status,
        results: t.results || [],
      });
    }
  }
  for (const child of suite.suites || []) {
    collectSpecs(child, out);
  }
  return out;
}

let cachedReport = null;
async function ensurePlaywrightRun() {
  if (cachedReport) return cachedReport;

  let reachable = false;
  try {
    const res = await fetch(baseUrl);
    reachable = res.ok;
  } catch {
    reachable = false;
  }
  assert.equal(reachable, true, `Frontend server must be reachable at ${baseUrl}`);

  const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const exec = spawnSync(
    npxCmd,
    ['playwright', 'test', '--grep-invert=Visual'],
    {
      cwd: frontendDir,
      encoding: 'utf8',
      shell: process.platform === 'win32',
      env: { ...process.env, PLAYWRIGHT_BASE_URL: baseUrl },
    }
  );

  assert.ok(fs.existsSync(resultsPath), `Expected Playwright JSON report at ${resultsPath}`);
  const report = JSON.parse(fs.readFileSync(resultsPath, 'utf8'));
  const specs = [];
  for (const s of report.suites || []) collectSpecs(s, specs);

  cachedReport = { exec, report, specs };
  return cachedReport;
}

function assertIdPassed(specs, idTag) {
  const matching = specs.filter((s) => s.title.includes(idTag));
  assert.ok(matching.length > 0, `Expected at least one Playwright test tagged ${idTag}`);
  for (const m of matching) {
    assert.equal(m.status, 'expected', `Playwright test "${m.title}" (${m.projectName}) status=${m.status}`);
  }
}

test('[GATE4] executes Playwright E2E suite across desktop and mobile viewports', async () => {
  const { exec, report, specs } = await ensurePlaywrightRun();
  const stats = report.stats || {};
  assert.ok((stats.expected || 0) > 0, 'Expected nonzero passing Playwright tests');
  assert.equal(stats.unexpected || 0, 0, `Unexpected Playwright failures:\n${exec.stdout}\n${exec.stderr}`);
  assert.equal(stats.skipped || 0, 0, 'Expected zero skipped Playwright tests');
  assert.ok(specs.some((s) => s.projectName === 'chromium'), 'Expected chromium project coverage');
  assert.ok(specs.some((s) => s.projectName === 'mobile-chrome'), 'Expected mobile-chrome project coverage');
});

for (const id of [
  'QA3', 'QA4', 'UI1', 'UI2', 'UI3', 'UI4', 'UI5', 'UI6',
  'UI7', 'UI8', 'UI9', 'UI10', 'UI11', 'UI12', 'UI13', 'UI14', 'GATE5',
]) {
  test(`[${id}] verified by matching Playwright E2E execution`, async () => {
    const { specs } = await ensurePlaywrightRun();
    assertIdPassed(specs, `[${id}]`);
  });
}
