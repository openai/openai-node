import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { setTimeout as delay } from 'node:timers/promises';
import { startExample, waitForOutput, requireEnvironment } from '../../scripts/example-process.mts';

async function cancelInitialLaunch(launch: URL, token: string, api: string) {
  const controlHeaders = { 'X-Demo-Token': token, 'Content-Type': 'application/json' };
  const started = await fetch(new URL('/api/start', launch), {
    method: 'POST',
    headers: controlHeaders,
    body: JSON.stringify({ taskId: 'reservation', api, mode: 'live' }),
  });
  assert.equal(started.status, 200);
  const initial = await started.json();
  assert.ok(initial && typeof initial === 'object' && typeof initial.id === 'string');
  const stopped = await fetch(new URL('/api/stop', launch), {
    method: 'POST',
    headers: controlHeaders,
    body: JSON.stringify({ runId: initial.id }),
  });
  assert.equal(stopped.status, 200);
  let cleaned = false;
  for (let attempt = 0; attempt < 300; attempt += 1) {
    // oxlint-disable-next-line no-await-in-loop -- Wait for the cancelled real browser launch to be reaped.
    const state = await fetch(new URL('/api/state', launch), { headers: controlHeaders }).then((response) =>
      response.json(),
    );
    if (state.run?.owner === 'stopped' && state.run.closing === false) {
      cleaned = true;
      break;
    }
    assert.notEqual(state.run?.status, 'cleanup_failed');
    // oxlint-disable-next-line no-await-in-loop -- Observe cleanup before starting the next live task.
    await delay(100);
  }
  assert.ok(cleaned, 'Cancelled browser launch must complete cleanup before another task');
}

for (const api of ['responses', 'decisions']) {
  test(`browser booking uses live ${api} and verifies the synthetic reservation`, async () => {
    requireEnvironment('OPENAI_API_KEY');
    // A PTY exercises the normal private launch link without publishing it in CI logs.
    const server = startExample(new URL('.', import.meta.url), 'start', [], {
      terminal: true,
      timeout: 600_000,
    });
    let browser;
    let stage = 'starting browser';
    try {
      await waitForOutput(server, /http:\/\/127\.0\.0\.1:\d+\/[^\s]*token=/u);
      const launchMatch = server.output().match(/http:\/\/127\.0\.0\.1:\d+\/[^\s]+/u);
      assert.ok(launchMatch, 'Server must print its launch URL');
      const launch = new URL(launchMatch[0]);
      const token = launch.hash.slice('#token='.length);
      stage = 'cancelling initial browser launch';
      await cancelInitialLaunch(launch, token, api);
      stage = 'starting browser';
      const channel = process.env['OPENAI_EXAMPLE_BROWSER_CHANNEL'];
      assert.ok(channel === undefined || channel === 'chrome', 'Browser channel must be unset or chrome');
      browser = await chromium.launch({
        ...(channel ? { channel } : {}),
        chromiumSandbox: true,
      });
      const page = await browser.newPage();
      await page.goto(launch.href);
      await page.selectOption('#api', api);
      await page.selectOption('#mode', 'live');
      stage = 'starting task';
      await page.locator('#start').click();
      stage = 'waiting for verified reservation';
      let verified = false;
      for (let attempt = 0; attempt < 300; attempt += 1) {
        // oxlint-disable-next-line no-await-in-loop -- Observe one real browser task until completion.
        const state = await fetch(new URL('/api/state', launch), { headers: { 'X-Demo-Token': token } }).then(
          (response) => response.json(),
        );
        assert.ok(state && typeof state === 'object' && 'run' in state);
        const { run } = state;
        if (!run) {
          // oxlint-disable-next-line no-await-in-loop -- Wait for the live task to start.
          await delay(1000);
          continue;
        }
        assert.ok(typeof run === 'object');
        if ('approval' in run && run.approval) {
          assert.ok(typeof run.approval === 'object' && 'label' in run.approval);
          assert.equal(run.approval.label, 'Reserve table', 'Only approve the local synthetic booking');
          stage = 'approving reservation';
          // oxlint-disable-next-line no-await-in-loop -- Approve the currently displayed fixture action.
          await page.locator('#approve').click();
          stage = 'waiting for verified reservation';
        }
        if ('result' in run && run.result === 'verified') {
          assert.ok(
            'requests' in run && typeof run.requests === 'number' && run.requests > 0,
            'The task must actually call the API',
          );
          verified = true;
          break;
        }
        assert.notEqual(
          'owner' in run ? run.owner : undefined,
          'stopped',
          'Live booking stopped without a verified result',
        );
        // oxlint-disable-next-line no-await-in-loop -- Poll the browser task without replacing its transport.
        await delay(1000);
      }
      assert.ok(verified, 'Live task must verify the reservation fields and confirmation');
    } catch {
      throw new Error(`Live browser booking failed while ${stage}; browser and provider details withheld`);
    } finally {
      await browser?.close();
      await server.close();
    }
  });
}
