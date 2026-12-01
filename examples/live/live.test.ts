import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { test, before } from 'node:test';
import {
  runExample,
  requireEnvironment,
  startExample,
  waitForOutput,
} from '../../scripts/example-process.mts';

const directory = new URL('.', import.meta.url);
before(() => requireEnvironment('OPENAI_API_KEY'));

test('transcript-grouper produces its expected live result', async () => {
  await runExample(directory, 'transcript-grouper', [/\[user;/u, /\[assistant;/u, /[1-9]\d* final bubbles/u]);
});

test('browser WebRTC example connects to Live and receives a transcript', async () => {
  requireEnvironment('OPENAI_EXAMPLE_AUDIO_WAV');
  const server = startExample(directory, 'webrtc');
  let browser;
  try {
    await waitForOutput(server, /Live browser: http:\/\/127\.0\.0\.1:\d+/u);
    const originMatch = server.output().match(/http:\/\/127\.0\.0\.1:\d+/u);
    assert.ok(originMatch, 'Server must print its origin');
    const [origin] = originMatch;
    const rejected = await fetch(`${origin}/session/live`, {
      method: 'POST',
      headers: { Origin: 'https://example.invalid', 'Content-Type': 'application/sdp' },
      body: 'invalid offer',
    });
    assert.equal(rejected.status, 403, 'Cross-origin callers must not create Live sessions');
    const channel = process.env['OPENAI_EXAMPLE_BROWSER_CHANNEL'];
    assert.ok(channel === undefined || channel === 'chrome', 'Browser channel must be unset or chrome');
    browser = await chromium.launch({
      ...(channel ? { channel } : {}),
      chromiumSandbox: true,
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        `--use-file-for-fake-audio-capture=${process.env['OPENAI_EXAMPLE_AUDIO_WAV']}`,
      ],
    });
    const page = await browser.newPage();
    await page.goto(origin);
    await page.locator('#connect').click();
    await page
      .locator('#status')
      .filter({ hasText: /^Connected$/u })
      .waitFor();
    await page
      .locator('#transcript')
      .filter({ hasText: /quick brown fox/iu })
      .waitFor({ timeout: 120_000 });
    const segmentIds = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLDivElement>('#transcript > div[data-segment-id]'),
        (row) => row.dataset['segmentId'],
      ),
    );
    assert.ok(segmentIds.length > 0, 'Live speech must produce a displayed segment');
    assert.equal(new Set(segmentIds).size, segmentIds.length, 'Render one row per transcript segment');
    assert.equal(await page.locator('#connect').isDisabled(), true);
    await page.locator('#stop').click();
    assert.equal(await page.locator('#connect').isDisabled(), false);
    assert.equal(await page.locator('#status').textContent(), 'Closed');
    // Cancel a real pending microphone request, then immediately start a fresh session.
    await page.evaluate(() => {
      const connect = document.querySelector('#connect');
      const stop = document.querySelector('#stop');
      if (!(connect instanceof HTMLButtonElement) || !(stop instanceof HTMLButtonElement)) {
        throw new TypeError('Missing controls');
      }
      connect.click();
      stop.click();
    });
    assert.equal(await page.locator('#status').textContent(), 'Closed');
    await page.locator('#connect').click();
    await page
      .locator('#status')
      .filter({ hasText: /^Connected$/u })
      .waitFor();
    assert.equal(await page.locator('#connect').isDisabled(), true);
    await page.locator('#stop').click();
    assert.equal(await page.locator('#status').textContent(), 'Closed');
  } finally {
    await browser?.close();
    await server.close();
  }
});
