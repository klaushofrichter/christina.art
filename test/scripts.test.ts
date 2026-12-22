import { execFileSync, spawn } from 'child_process';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { describe, expect, it, onTestFinished } from 'vitest';

/* The shell scripts a release runs, and the server as a process. */

const ROOT = path.join(__dirname, '..');
const script = (name: string) => path.join(ROOT, 'scripts', name);

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'christina-scripts-'));
  onTestFinished(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

describe('next-version.sh', () => {
  const next = (date: string, ...taken: string[]) =>
    execFileSync('bash', [script('next-version.sh'), date], { input: taken.join('\n') + '\n', encoding: 'utf8' }).trim();

  it('starts a day at 1 and goes on from the highest, not the count', () => {
    expect(next('2026.12.22')).toBe('2026.12.22.1');
    expect(next('2026.12.22', 'v2026.12.21.4', 'v2026.12.2.9')).toBe('2026.12.22.1');
    expect(next('2026.12.22', 'v2026.12.22.2', 'v2026.12.22.10')).toBe('2026.12.22.11');
  });

  it('does not reuse the number of a build that is live without a release', () => {
    expect(next('2026.12.22', 'v2026.12.21.1', '2026.12.22.1')).toBe('2026.12.22.2');
    expect(next('2026.12.22', 'v2026.12.22.1', 'dev', '')).toBe('2026.12.22.2');
  });
});

describe('commit-notes.sh', () => {
  it('lists the commits without turning @words into GitHub mentions', () => {
    const dir = tempDir();
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: dir });
    git('init', '-q');
    git('commit', '-q', '--allow-empty', '-m', 'Bump @types/node', '-m', 'Adds two @live tests; write to a@example.com.');
    const notes = execFileSync('bash', [script('commit-notes.sh'), '', ''], { cwd: dir, encoding: 'utf8' });
    expect(notes).toContain('- **Bump @\u200btypes/node**');
    expect(notes).toContain('  Adds two @\u200blive tests; write to a@example.com.');
  });
});

describe('check-changelog.sh', () => {
  /** Runs it in a copy of the repo's layout, with a gh that knows one release. */
  function check(unreleased: string, published: string) {
    const dir = tempDir();
    fs.mkdirSync(path.join(dir, 'scripts'));
    for (const f of ['check-changelog.sh', 'unreleased-notes.sh']) fs.copyFileSync(script(f), path.join(dir, 'scripts', f));
    fs.chmodSync(path.join(dir, 'scripts', 'unreleased-notes.sh'), 0o755);
    fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), `# Changelog\n\n## [Unreleased]\n\n${unreleased}\n`);
    fs.writeFileSync(path.join(dir, 'body.md'), published);
    fs.mkdirSync(path.join(dir, 'bin'));
    fs.writeFileSync(path.join(dir, 'bin', 'gh'), `#!/bin/sh\ncat "${dir}/body.md"\n`, { mode: 0o755 });
    try {
      execFileSync('bash', [path.join(dir, 'scripts', 'check-changelog.sh'), 'v1'], {
        env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}` },
        stdio: 'pipe',
      });
      return 'passes';
    } catch {
      return 'refuses';
    }
  }
  const note = '- A note that the last release already carried.';

  it('refuses a published note, however long the published notes are', () => {
    expect(check(note, `${note}\n`)).toBe('refuses');
    expect(check(note, `${note}\n${'Another line of the notes.\n'.repeat(8000)}`)).toBe('refuses');
  });

  it('lets a new note through', () => {
    expect(check('- Something nobody has read before.', `${note}\n`)).toBe('passes');
  });
});

describe('the server process', () => {
  it('stops by itself when asked to', async () => {
    const port = await new Promise<number>((resolve) => {
      const probe = net.createServer().listen(0, () => {
        const { port } = probe.address() as net.AddressInfo;
        probe.close(() => resolve(port));
      });
    });
    const server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(port) },
    });
    onTestFinished(() => void server.kill('SIGKILL'));
    const exit = new Promise((resolve) => server.on('exit', (code, signal) => resolve({ code, signal })));
    await new Promise<void>((resolve) => server.stdout.on('data', (d) => String(d).includes('listening') && resolve()));
    expect((await fetch(`http://127.0.0.1:${port}/health`)).status).toBe(200);
    server.kill('SIGTERM');
    // Exit code 0 from its own handler, not death by the signal.
    expect(await exit).toEqual({ code: 0, signal: null });
  }, 20_000);
});
