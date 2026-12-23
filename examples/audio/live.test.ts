import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { open, readFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { runExample, requireEnvironment } from '../../scripts/example-process.mts';

const directory = new URL('.', import.meta.url);
test('speech generation, playback, recording, and transcription use real audio', async () => {
  requireEnvironment('OPENAI_API_KEY', 'OPENAI_AUDIO_DEVICE', 'PULSE_SINK', 'PULSE_SOURCE');
  const speech = new URL('speech.wav', directory);
  // Reserve the name exclusively and verify the demo leaves the original file untouched.
  await using previous = await open(speech, 'wx');
  let player;
  let closed;
  try {
    await runExample(directory, 'audio', [/Finished streaming/u, /quick brown fox/iu, /renard/iu]);
    const original = await previous.stat();
    assert.equal(original.size, 0);
    const wav = await readFile(speech);
    assert.ok(wav.length > 44, 'Speech file must contain audio');
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.readUInt32LE(4), wav.length - 8);
    assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
    assert.equal(wav.readUInt16LE(22), 1);
    assert.equal(wav.readUInt32LE(24), 24_000);
    assert.equal(wav.readUInt16LE(34), 16);
    assert.equal(wav.readUInt32LE(40), wav.length - 44);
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
