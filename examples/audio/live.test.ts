import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { stat, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { runExample, requireEnvironment } from '../../scripts/example-process.mts';

const directory = new URL('.', import.meta.url);
test('speech generation, playback, recording, and transcription use real audio', async () => {
  requireEnvironment('OPENAI_API_KEY', 'OPENAI_AUDIO_DEVICE', 'PULSE_SINK', 'PULSE_SOURCE');
  const speech = new URL('speech.wav', directory);
  assert.equal(
    await stat(speech)
      .then(() => true)
      .catch(() => false),
    false,
    'Move existing speech.wav before testing',
  );
  let player;
  let closed;
  try {
    await runExample(directory, 'audio', [/Finished streaming/u, /quick brown fox/iu, /renard/iu]);
    const speechInfo = await stat(speech);
    assert.ok(speechInfo.size > 44, 'Speech file must contain audio');
    await runExample(directory, 'text-to-speech', [/Finished playback/u]);
    player = spawn(
      'ffmpeg',
      ['-nostdin', '-re', '-stream_loop', '-1', '-i', speech.pathname, '-f', 'pulse', 'example-input'],
      {
        stdio: 'ignore',
      },
    );
    closed = once(player, 'close');
    await runExample(directory, 'speech-to-text', [/quick brown fox/iu]);
    assert.equal(player.exitCode, null, 'Audio feeder must remain running while recording');
  } finally {
    player?.kill('SIGTERM');
    if (closed) {
      await closed;
    }
    await rm(speech, { force: true });
  }
});
