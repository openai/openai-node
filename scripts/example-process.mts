// Launch example package commands as child processes for live end-to-end tests.
// Capture output for assertions, enforce deadlines, and clean up owned processes
// without writing provider payloads or credentials to test logs.
/// <reference lib="es2021.string" />
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

export function requireEnvironment(...names: string[]) {
  for (const name of names) {
    assert.ok(
      process.env[name],
      `Live examples require ${name}; tests are never skipped for missing credentials.`,
    );
  }
}

interface ExampleOptions {
  terminal?: boolean;
  env?: NodeJS.ProcessEnv;
  shutdownTimeout?: number;
  timeout?: number;
  input?: string;
}

// Run the same package command a reader runs. Keep provider output in memory:
// failures name the command and assertion without copying credentials or API payloads to CI logs.
export function startExample(cwd: URL, script: string, args: string[] = [], options: ExampleOptions = {}) {
  const command = options.terminal ? 'script' : 'pnpm';
  const commandArgs = options.terminal
    ? [
        '--quiet',
        '--return',
        '--command',
        `pnpm --silent run ${[script, ...args].map((value) => `'${value.replaceAll("'", "'\\''")}'`).join(' ')}`,
        '/dev/null',
      ]
    : ['--silent', 'run', script, ...args];
  const child = spawn(command, commandArgs, {
    cwd,
    env: { ...process.env, OPENAI_LOG: 'off', ...options.env },
    stdio: ['pipe', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });
  let startupError: string | undefined;
  child.once('error', (error) => {
    startupError = 'code' in error ? String(error.code) : error.name;
  });
  let stdout = '';
  child.stdout.setEncoding('utf-8').on('data', (chunk) => {
    stdout += chunk;
  });
  child.stderr.resume();
  let exited = false;
  let timedOut = false;
  const finished = once(child, 'close')
    .then(([code, signal]) => ({ code, signal }))
    .catch(() => ({ code: 1, signal: null }))
    .finally(() => {
      exited = true;
    });
  function signalChild(signal: NodeJS.Signals) {
    if (exited || child.pid === undefined) {
      return;
    }
    if (process.platform === 'win32') {
      child.kill(signal);
    } else {
      try {
        process.kill(-child.pid, signal);
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) {
          throw error;
        }
      }
    }
  }
  async function close() {
    signalChild('SIGTERM');
    await Promise.race([finished, delay(options.shutdownTimeout ?? 10_000, undefined, { ref: false })]);
    signalChild('SIGKILL');
    await finished;
  }
  const timer = setTimeout(() => {
    timedOut = true;
    void close();
  }, options.timeout ?? 180_000);
  child.once('close', () => clearTimeout(timer));
  return {
    child,
    output: () => stdout,
    async wait() {
      try {
        const { code, signal } = await finished;
        assert.equal(startupError, undefined, `${script} could not launch ${command}: ${startupError}`);
        assert.equal(timedOut, false, `${script} timed out`);
        assert.equal(signal, null, `${script} was terminated`);
        assert.equal(code, 0, `${script} exited unsuccessfully (provider output withheld)`);
        return stdout;
      } finally {
        await close();
      }
    },
    close,
  };
}

export async function runExample(
  cwd: URL,
  script: string,
  patterns: RegExp[],
  args: string[] = [],
  options: ExampleOptions = {},
) {
  const running = startExample(cwd, script, args, options);
  running.child.stdin.end(options.input);
  const output = await running.wait();
  for (const pattern of patterns) {
    assert.ok(pattern.test(output), `${script} did not produce expected output matching ${pattern}`);
  }
  return output;
}

export async function waitForOutput(running: ReturnType<typeof startExample>, pattern: RegExp) {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (pattern.test(running.output())) {
      return;
    }
    assert.equal(running.child.exitCode, null, 'Example server exited before becoming ready');
    // oxlint-disable-next-line no-await-in-loop -- Poll the actual child process for readiness.
    await delay(100);
  }
  throw new Error('Example server did not become ready');
}
