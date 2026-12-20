import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const useShell = process.platform === 'win32';

test('[GATE1] runs backend typecheck and frontend lint with zero errors', () => {
  const backendCheck = spawnSync(npmCmd, ['run', 'typecheck'], {
    cwd: path.join(rootDir, 'backend'),
    encoding: 'utf8',
    shell: useShell,
  });
  assert.equal(backendCheck.status, 0, `Backend typecheck failed:\n${backendCheck.stderr || backendCheck.stdout}`);

  const frontendLint = spawnSync(npmCmd, ['run', 'lint'], {
    cwd: path.join(rootDir, 'frontend'),
    encoding: 'utf8',
    shell: useShell,
  });
  assert.equal(frontendLint.status, 0, `Frontend lint failed:\n${frontendLint.stderr || frontendLint.stdout}`);
});

test('[GATE2] builds frontend package without migrations or live credentials', () => {
  const buildRes = spawnSync(npmCmd, ['run', 'build'], {
    cwd: path.join(rootDir, 'frontend'),
    encoding: 'utf8',
    shell: useShell,
    env: {
      ...process.env,
      VITE_BASE_URL: 'http://localhost:5000',
      VITE_SITE_URL: 'http://localhost:5173',
    },
  });
  assert.equal(buildRes.status, 0, `Frontend build failed:\n${buildRes.stderr || buildRes.stdout}`);
  assert.ok(fs.existsSync(path.join(rootDir, 'frontend', 'dist', 'index.html')), 'Expected dist/index.html');
});

test('[GATE3] runs backend unit and integration suite with nonzero passing tests', () => {
  const cleanEnv = { ...process.env };
  delete cleanEnv.NODE_TEST_CONTEXT;
  const testRes = spawnSync(npmCmd, ['test'], {
    cwd: path.join(rootDir, 'backend'),
    encoding: 'utf8',
    shell: useShell,
    env: cleanEnv,
  });
  assert.equal(testRes.status, 0, `Backend tests failed:\n${testRes.stderr || testRes.stdout}`);
  const combined = `${testRes.stdout}\n${testRes.stderr}`;
  assert.match(combined, /(pass\s+[1-9]\d*|^ok\s+\d+)/im, 'Expected nonzero passing tests');
  assert.doesNotMatch(combined, /(fail\s+[1-9]\d*|^not ok\s+\d+)/im, 'Expected zero failing tests');
});

test('[GATE6] verifies GitHub Actions CI workflow covers required stages safely', () => {
  const ciPath = path.join(rootDir, '.github', 'workflows', 'ci.yml');
  assert.ok(fs.existsSync(ciPath), 'Expected .github/workflows/ci.yml');
  const content = fs.readFileSync(ciPath, 'utf8');
  assert.match(content, /typecheck/);
  assert.match(content, /lint/);
  assert.match(content, /build/);
  assert.match(content, /playwright/i);
  assert.doesNotMatch(content, /prisma migrate deploy|prisma db push/i);
});
